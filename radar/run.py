"""python -m radar.run      : collect -> clean -> score -> audit -> write site/events.json, .csv, .xlsx
python -m radar.run add  : save the one event in $EVENT to data/manual.json and add it to the dataset
CHECK_ONLY=1 reads and reports but publishes nothing (it only keeps its saved pages in .cache). FAIL_SOURCE=<name> fails that source on purpose, as a test.
"""
import copy
import csv
import hashlib
import json
import os
import re
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit

from openpyxl import Workbook

from . import clean, score, sources

SITE = Path(__file__).resolve().parent.parent / "site"
KEEP_DAYS = 7  # how long events of a failed source survive


def collect(jobs):
    """Run every source; one failing never stops the others. Returns (raws, status rows, drops)."""
    def one(item):
        name, job = item
        status = {"name": name, "status": "OK", "count": 0, "checked_at": clean.now().isoformat(timespec="minutes"),
                  "note": None}
        sources.LOG.rows = log = []
        sources.LOG.meter = meter = {}
        status["log"], status["meter"] = log, meter
        started = time.monotonic()
        try:
            if name == os.environ.get("FAIL_SOURCE"):
                raise RuntimeError("failed on purpose, as a test")
            events, drops = job()
        except sources.Unreachable as e:
            return e.events, {**status, "status": "Announcement" if e.events else "Failed", "note": str(e)}, []
        except sources.Blocked as e:
            return [], {**status, "status": "Blocked", "note": str(e)}, []
        except Exception as e:  # any surprise in one site must show as a failed source, not kill the run
            return [], {**status, "status": "Failed", "note": sources.told(e)[:200]}, []
        finally:
            meter["seconds"] = round(time.monotonic() - started, 1)
        return events, status, drops

    with ThreadPoolExecutor(len(jobs)) as pool:  # each thread waits on a different site
        results = list(pool.map(one, jobs.items()))
    return ([r for raws, _, _ in results for r in raws], [s for _, s, _ in results],
            [d for _, _, drops in results for d in drops])


def settle(rows, previous, horizon=()):
    """Rows -> (sorted events, number merged away, what changed since the previous dataset)."""
    before = previous.get("events", [])
    first_seen = {s["url"]: e["first_seen"] for e in before for s in e["sources"]}
    by_id = {e["id"]: e for e in before}
    total = len(before)
    events, merged = clean.merge(rows)
    # One official page can list several events, so there the title is part of the id.
    page = lambda e: (e["sources"][0]["name"], e["event_url"])
    pages = Counter(map(page, [*events, *horizon]))
    for e in [*events, *horizon]:
        if pages[page(e)] > 1:
            e["id"] = hashlib.sha256(f"{e['event_url']} {e['title']}".encode()).hexdigest()[:12]
    new, changed = [], []
    for e in events:
        score.score(e)
        known = [first_seen[s["url"]] for s in e["sources"] if s["url"] in first_seen and pages[page(e)] == 1]
        # Its page may have moved, for example from an announcement to the official site.
        known = known or [old["first_seen"] for old in before if clean.same_event(e, old)]
        e["first_seen"] = min(known + [e["first_seen"]])
        if not known:
            new.append(e["id"])
        old = by_id.get(e["id"])
        e["changed"] = moved(e, old)
        if e["changed"] and e["changed"] != old.get("changed"):
            changed.append(e["id"])
    events.sort(key=lambda e: (-e["score"], e["start"], e["title"]))
    # The page waits for its own run id to appear here before it says "Done".
    return events, merged, {"id": os.environ.get("GITHUB_RUN_ID"), "new": len(new), "new_ids": new, "changed_ids": changed,
                            "removed": max(0, total + len(new) - len(events))}


def moved(e, old):
    """{"at", "what": [[field, before, now]]} when a date or venue the team may have planned around changed.
    Shown for a week. A repeating event moving on to its next date is not a change."""
    if not old:
        return None
    what = []
    if e["start"][:10] != old["start"][:10] and not (e["more_dates"] or old["more_dates"]):
        what.append(["date", old["start"][:10], e["start"][:10]])
    elif e["has_time"] and old["has_time"] and e["start"][:10] == old["start"][:10] and e["start"] != old["start"]:
        what.append(["time", old["start"][11:16], e["start"][11:16]])
    if e["venue"] and old["venue"] and clean.squash(e["venue"]) != clean.squash(old["venue"]):
        what.append(["venue", old["venue"], e["venue"]])
    if what:
        return {"at": clean.now().isoformat(timespec="minutes"), "what": what}
    last = old.get("changed")
    return last if last and clean.now() - datetime.fromisoformat(last["at"]) < timedelta(days=KEEP_DAYS) else None


def count_sources(events):
    """Events per source. What an announcement gave counts for its official site."""
    return Counter(n for e in events for n in {s["name"].replace("Announcement:", "Official:") for s in e["sources"]})


def build(raws, previous, statuses, drops):
    """Raw events -> the dataset."""
    rows, horizon = [], []
    for raw in raws:
        reason = clean.reject(raw)
        if reason is None:
            rows.append(clean.row(raw))
        elif raw.get("flagship") and reason in ("beyond 6 months", "no exact date"):
            horizon.append(score.score(clean.row(raw)))
        else:
            drops.append((raw["source"], raw.get("title"), reason, raw["url"]))

    # A source or page that failed today keeps its earlier, still valid events for a week, marked as such.
    down = {s["name"] for s in statuses if s["status"] in ("Failed", "Blocked", "Announcement")}
    down |= {n.replace("Official:", "Announcement:") for n in down}
    shut = {clean.canonical(d[3]) for d in drops if "did not open" in d[2]}
    oldest = (clean.now() - timedelta(days=KEEP_DAYS)).isoformat()
    for old in previous.get("events", []) + previous.get("horizon", []):
        if not any(s["name"] in down or s["url"] in shut for s in old["sources"]) or datetime.fromisoformat(
                old["last_seen"]) < datetime.fromisoformat(oldest):
            continue
        reason = clean.timing(old)[3]
        if reason is None:
            rows.append({**old, "is_last_seen": True})
        elif old["is_flagship"] and reason in ("beyond 6 months", "no exact date") and (
                old["event_url"], old["title"]) not in {(h["event_url"], h["title"]) for h in horizon}:
            horizon.append({**old, "is_last_seen": True})

    events, merged, changes = settle(rows, previous, horizon)
    horizon.sort(key=lambda e: (e["start"] or "9999", e["title"]))

    counts = count_sources(events)
    ahead = Counter(s["name"] for e in horizon for s in e["sources"])
    was = {s["name"]: s for s in previous.get("sources", [])}
    for s in statuses:
        log, meter, old = s.pop("log", []), s.pop("meter", {}), was.get(s["name"], {})
        # How hard the source was to read, for the Sources panel: seconds, kilobytes, and pages not asked for again.
        s["cost"] = {"seconds": meter.get("seconds", 0), "kb": round(meter.get("bytes", 0) / 1024), "reused": meter.get("reused", 0)}
        s["before"] = old.get("count")
        fine = s["status"] not in ("Failed", "Blocked")
        s["last_ok"] = s["checked_at"] if fine else old.get("last_ok") or (old.get("checked_at") if old.get("status") in ("OK", "Empty") else None)
        s["attempts"] = {"total": len(log), "problems": [x for x in log if x["outcome"] != "OK"][:10]}
        s["count"] = counts[s["name"]]
        if s["status"] == "OK" and not counts[s["name"]] + ahead[s["name"]]:
            s["status"] = "Empty"
        if ahead[s["name"]]:
            s["note"] = f"{ahead[s['name']]} on Horizon"
    statuses = statuses + [
        {"name": "10times", "status": "Blocked", "count": 0, "checked_at": None, "note": "Refuses automated reading. https://10times.com/egypt"}]
    data = {"generated_at": clean.now().isoformat(timespec="seconds"), "run": changes, "sources": statuses,
            "events": events, "horizon": horizon,
            "review": [{"source": d[0], "title": d[1], "url": d[3]} for d in drops if d[2] == sources.REVIEW][:30]}
    return data, drops, merged


def audit(data):
    """Problems that must stop publication."""
    bad, seen = [], set()
    for e in data["events"]:
        if e["id"] in seen:
            bad.append(f"duplicate id: {e['title']}")
        seen.add(e["id"])
        if not clean.title_ok(e["title"]):
            bad.append(f"blank title: {e['event_url']}")
        if clean.timing(e)[3]:
            bad.append(f"{clean.timing(e)[3]}: {e['title']}")
        if e["category"] in ("Medical or B2B", "Tour, kids or private") and e["score"] > 4:
            bad.append(f"score too high: {e['title']}")
        if not e["event_url"].startswith("https://"):
            bad.append(f"bad link: {e['title']}")
    for i, a in enumerate(data["events"]):
        bad += [f"duplicate: {a['title']} / {b['title']}" for b in data["events"][i + 1:] if clean.same_event(a, b)]
    return bad


COLUMNS = ["score", "priority", "title", "category", "start", "end", "more_dates", "city", "venue", "is_online", "organizer",
           "price_text", "footfall", "event_url", "registration_url", "sources", "proof", "is_last_seen", "contacts", "action",
           "first_seen", "last_seen", "id"]


def cell(value):
    """Spreadsheets run text that starts like a formula; a leading quote stops that."""
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def flat(e):
    special = {
        "more_dates": ", ".join(e["more_dates"]), "organizer": e["organizer"]["name"],
        "footfall": e["footfall"] and e["footfall"]["number"], "sources": ", ".join(s["name"] for s in e["sources"]),
        "proof": e["proof"]["kind"], "contacts": ", ".join(c["value"] for c in e["organizer"]["contacts"]),
    }
    return [cell(special.get(c, e.get(c))) for c in COLUMNS]


def write(data, site):
    table = [COLUMNS] + [flat(e) for e in data["events"]]
    with open(site / "events.csv", "w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f).writerows(table)
    book = Workbook()
    sheet = book.active
    sheet.title = "Events"
    for line in table:
        sheet.append(line)
    sheet.freeze_panes = "A2"
    book.save(site / "events.xlsx")
    (site / "events.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


TRACKING = re.compile(r"utm_\w+|fbclid|gclid|igsh|igshid|mibextid|ref|aff|si")
LIMITS = {"url": 500, "title": 200, "start": 40, "end": 40, "when_text": 200, "place": 200, "address": 300,
          "organizer": 200, "registration_url": 500, "price_text": 100, "description": 1500}


def manual_row(event):
    """What the add form sent -> a data/manual.json row. Anyone can craft a form link, so nothing is trusted."""
    row = {}
    for k, limit in LIMITS.items():
        value = event.get(k)
        if value is not None and not isinstance(value, str):
            raise ValueError(f"{k} is not text")
        row[k] = clean.text(value, limit)
    link = urlsplit(row["url"] or "")
    if link.scheme != "https" or "." not in (link.hostname or "") or "@" in link.netloc or re.search(r"\s", row["url"]):
        raise ValueError("the link must be a full https address")
    if not link.path.strip("/") and not link.query:
        raise ValueError("the link is a home page, not the event's own page")
    keep = [] if re.search(r"(^|\.)facebook\.com$", link.hostname) and link.path.startswith("/events/") else [
        (k, v) for k, v in parse_qsl(link.query) if not TRACKING.fullmatch(k)]
    row["url"] = clean.canonical(row["url"]) + (f"?{urlencode(keep)}" if keep else "")
    row["hosts"] = [row.pop("organizer")] if row["organizer"] else []
    row["country"] = "Egypt" if event.get("in_egypt") is True else None
    row["is_online"] = event.get("is_online") is True
    return {**row, "seen_on": clean.now().date().isoformat()}


def add(event, previous, saved):
    """One event a person added. Returns (dataset, rows for manual.json); ValueError says why not."""
    row = manual_row(event)
    raw = sources.from_clip(row)
    reason = clean.reject(raw)
    if reason:
        raise ValueError(reason)
    old = [e for e in previous["events"] if clean.timing(e)[3] is None]
    # Sending the same link again corrects the earlier entry.
    kept = [e for e in old if [(s["name"], s["url"]) for s in e["sources"]] != [("Added by team", row["url"])]]
    same = lambda events: [{k: v for k, v in e.items() if k != "last_seen"} for e in events]
    without = settle(copy.deepcopy(old), previous)[0]
    events, _, changes = settle(copy.deepcopy(kept) + [clean.row(raw)], previous)
    if same(events) == same(without):
        raise ValueError("this event is already on the radar")
    counts, statuses = count_sources(events), copy.deepcopy(previous["sources"])
    for s in statuses:
        s["count"] = counts[s["name"]]
        if s["name"] == "Added by team":
            s.update(status="OK", checked_at=clean.now().isoformat(timespec="minutes"))
    return ({**previous, "run": changes, "sources": statuses, "events": events},
            [r for r in saved if r["url"] != row["url"] or r.get("fallback_for")] + [row])


def main_add(previous):
    try:
        event = json.loads(os.environ["EVENT"])
        if not isinstance(event, dict):
            raise ValueError("the event is not readable")
        data, rows = add(event, previous, sources.by_hand())
        problems = audit(data)
        if problems:
            raise ValueError("; ".join(problems))
    except ValueError as e:
        print(f"::error::Not added: {' '.join(str(e).split())}")
        return 1
    write(data, SITE)
    (sources.DATA / "manual.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Added. {len(data['events'])} events.")
    return 0


def summary(data):
    """The per-source table on the run's page on GitHub."""
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(f"{len(data['events'])} events, {data['run']['new']} new, {data['run']['removed']} removed\n\n"
                    "| Source | Status | Events | Requests | Seconds | KB | Reused | Note |\n|---|---|---|---|---|---|---|---|\n")
            for s in data["sources"]:
                note = (s["note"] or "").replace("|", "/").replace("\n", " ")
                cost = s.get("cost", {})
                f.write(f"| {s['name']} | {s['status']} | {s['count']} | {s.get('attempts', {}).get('total', '')} | "
                        f"{cost.get('seconds', '')} | {cost.get('kb', '')} | {cost.get('reused', '')} | {note} |\n")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    saved = SITE / "events.json"
    previous = json.loads(saved.read_text(encoding="utf-8")) if saved.exists() else {}
    if sys.argv[1:] == ["add"]:
        return main_add(previous)
    saved_pages = sources.Saved(sources.PAGES)
    web = sources.Web(saved=saved_pages)
    jobs = sources.all_sources(web)
    if os.environ.get("FAIL_SOURCE") and os.environ["FAIL_SOURCE"] not in jobs:
        print("::error::FAIL_SOURCE must be one of:", ", ".join(jobs))
        return 1
    started = time.monotonic()
    raws, statuses, drops = collect(jobs)
    print(f"Read in {time.monotonic() - started:.0f} s\n")
    attempts = [[cell(v) for v in (s["name"], *x.values())] for s in statuses for x in s["log"]]
    data, drops, merged = build(raws, previous, statuses, drops)
    sources.LOG.rows, sources.LOG.meter, started = [], {}, time.monotonic()
    sources.find_contacts(web, data["events"], previous.get("events", []))
    attempts += [[cell(v) for v in ("Organizer contacts", *x.values())] for x in sources.LOG.rows]
    saved_pages.write()
    good = [e for e in data["events"] if e["score"] >= 6]
    reach = sum(any(c["type"] in sources.CHANNELS for c in e["organizer"]["contacts"]) for e in good)
    print(f"Contacts: {reach} of {len(good)} events at 6.0 or more have a direct one "
          f"({len(sources.LOG.rows)} requests, {time.monotonic() - started:.0f} s)\n")
    for s in data["sources"]:
        cost = s.get("cost", {"seconds": 0, "kb": 0, "reused": 0})
        print(f"{s['status']:8} {s['count']:4} {cost['seconds']:6} s {s.get('attempts', {}).get('total', 0):4} requests "
              f"{cost['kb']:6} KB {cost['reused']:3} reused  {s['name']}  {s['note'] or ''}")
    print(f"\n{len(raws)} read + {len(drops)} dropped in all; {merged} merged; "
          f"{len(data['events'])} events, {len(data['horizon'])} on Horizon")
    for (source, reason), n in Counter((d[0], d[2]) for d in drops).most_common():
        print(f"  dropped {n:3}  {source}: {reason}")
    for e in data["events"]:
        if e["id"] in data["run"]["new_ids"]:
            print(f"  new {e['score']:4} {e['start'][:10]} {e['city']}  {e['title']}  {e['event_url']}")
    summary(data)
    problems = audit(data)
    if problems or not data["events"]:
        print("\nAUDIT FAILED, nothing written:", *(problems or ["no events at all"]), sep="\n  ")
        return 1
    if os.environ.get("CHECK_ONLY"):
        print("\nCheck only: nothing written.")
        return 0
    write(data, SITE)
    with open(sources.DATA / "attempts.csv", "w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f).writerows([["source", "time", "url", "how", "outcome"], *attempts])
    return 0


if __name__ == "__main__":
    sys.exit(main())
