"""Collect raw events. Each collector returns (events, drops); it raises if the source is unusable.

A raw event is a dict of what the page states. Anything the page does not state is None.
"""
import gzip
import hashlib
import json
import re
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import httpx
from bs4 import BeautifulSoup

from . import clean, score

DATA = Path(__file__).resolve().parent.parent / "data"
SITE = DATA.parent / "site"
PAGES = DATA.parent / ".cache" / "pages.json.gz"  # pages kept between runs; never published
POSTS = PAGES.parent / "instagram.json"  # written by radar/instagram.py just before this runs
# Two honest names for the same reader. Some firewalls drop one form, some the other.
AGENTS = ("event-reader/1.0", "Mozilla/5.0 (compatible; event-reader/1.0)")


class Blocked(Exception):
    """The site refuses automated reading (robots.txt, 401, 403, 405, 429)."""


# ---------- polite fetching ----------

def parse_robots(text):
    """Rules for 'User-agent: *'. The standard library parser ignores * and $ inside paths."""
    rules, delay, agents, in_rules = [], 1.0, [], False
    for line in text.splitlines():
        key, _, value = line.split("#")[0].partition(":")
        key, value = key.strip().lower(), value.strip()
        if key == "user-agent":
            agents = [value] if in_rules else agents + [value]
            in_rules = False
        elif key in ("allow", "disallow", "crawl-delay"):
            in_rules = True
            if "*" not in agents or not value:
                continue
            if key == "crawl-delay":
                delay = max(delay, float(value))
            else:
                rules.append((value, key == "allow"))
    return rules, delay


def robots_allow(rules, url):
    parts = urlsplit(url)
    path = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
    best = (-1, True)  # longest matching rule wins; Allow wins a tie
    for rule, allow in rules:
        pattern = re.escape(rule).replace(r"\*", ".*")
        pattern = pattern[:-2] + "$" if pattern.endswith(r"\$") else pattern
        if re.match(pattern, path):
            best = max(best, (len(rule), allow))
    return best[1]


LOG = threading.local()  # each source runs in its own thread and gets its own list of attempts and its own meter


def note(url, how, outcome):
    if hasattr(LOG, "rows"):
        LOG.rows.append({"time": clean.now().isoformat(timespec="seconds"), "url": url, "how": how, "outcome": outcome[:160]})


def count(what, n=1):
    if hasattr(LOG, "meter"):
        LOG.meter[what] = LOG.meter.get(what, 0) + n


def spread(work, items, workers=4):
    """work(item) for each item, several at once, results in order. Web decides how fast each site is asked."""
    log = dict(LOG.__dict__)
    with ThreadPoolExecutor(workers, initializer=lambda: LOG.__dict__.update(log)) as pool:
        return list(pool.map(work, items))


class Saved:
    """Pages read in earlier runs: {url: {at, final, html, mark, etag, modified}}, and hosts that were dead."""

    def __init__(self, path=None):
        self.path, self.pages, self.dead = path, {}, {}
        try:
            data = json.loads(gzip.decompress(path.read_bytes())) if path else {}
            self.pages, self.dead = data["pages"], data["dead"]
        except (OSError, EOFError, ValueError, KeyError, TypeError):
            pass  # none yet, or damaged: every page is simply read again

    def age(self, url):
        """Hours since this page was read."""
        return (clean.now() - datetime.fromisoformat(self.pages[url]["at"])) / timedelta(hours=1)

    def write(self):
        """One write for the whole run."""
        keep = {u: p for u, p in self.pages.items() if self.age(u) < 7 * 24}
        self.path.parent.mkdir(exist_ok=True)
        self.path.write_bytes(gzip.compress(json.dumps({"pages": keep, "dead": self.dead}).encode(), 6))


DAILY = 20  # hours: a page that is read on the first run of a day and reused on the second


def keep_for(url):
    """Hours an event page is reused while its row in the list stays the same: 24 to 60, spread out so that
    they do not all fall due in one run."""
    return 24 + int(hashlib.sha256(url.encode()).hexdigest(), 16) % 37


def mark(start, *row):
    """Fingerprint of an event's row in a list. None, which means always open the page, when it starts within 3 days."""
    try:
        if clean.day(clean.when(start)[0]) <= clean.now().date() + timedelta(days=3):
            return None
    except (TypeError, ValueError, AttributeError):
        return None
    return hashlib.sha256(json.dumps([start, *row], sort_keys=True, default=str).encode()).hexdigest()[:16]


class Web:
    """One polite client: checks robots.txt, spaces out the requests to each host, reuses pages, retries."""

    def __init__(self, pause=time.sleep, saved=None):
        self.client = httpx.Client(headers={"Accept-Language": "en"}, timeout=httpx.Timeout(20, connect=5))
        self.hosts, self.cache, self.guard, self.pause = {}, {}, threading.Lock(), pause
        self.saved = saved or Saved()

    def get(self, url, mark=None, hours=0):
        """Return (final_url, html). A copy younger than `hours` is reused if it was saved under the same mark."""
        url = url.split("#")[0]
        if url in self.cache:
            return self.cache[url]
        old = self.saved.pages.get(url)
        if old and old["mark"] == mark and self.saved.age(url) < hours:
            count("reused")
            self.cache[url] = self.cache[old["final"]] = (old["final"], old["html"])
            return self.cache[url]
        asked = url
        for _ in range(6):
            r = self._one(url, old if old and old["final"] == url else None)
            if r.status_code == 304 or not r.is_redirect:
                break
            url = urljoin(url, r.headers["location"])
        if r.status_code in (401, 403, 405, 429):  # 405 is how Eventbrite turns servers away
            raise Blocked(f"HTTP {r.status_code} from {urlsplit(url).hostname}")
        if r.status_code == 202:  # a "wait, are you a person" page, not the site: its events are not gone
            raise Blocked(f"{urlsplit(url).hostname} answered with a waiting page")
        if r.status_code == 304:
            html = old["html"]
        else:
            r.raise_for_status()
            html = r.text
        self.cache[asked] = self.cache[url] = (url, html)
        tags = {"etag": r.headers.get("etag"), "modified": r.headers.get("last-modified")}
        if hours or any(tags.values()):  # otherwise the copy could never be used again
            self.saved.pages[asked] = {"at": clean.now().isoformat(timespec="seconds"), "final": url, "html": html, "mark": mark, **tags}
        return self.cache[asked]

    def checked_at(self, url):
        """When this page was really read: earlier than now if a saved copy was used."""
        page = self.saved.pages.get(url.split("#")[0])
        return page and page["at"][:16] + page["at"][19:]

    def _one(self, url, old=None):
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https"):
            raise ValueError("not a web link")
        with self.guard:
            host = self.hosts.setdefault(parts.netloc, {"lock": threading.Lock(), "next": 0.0, "agent": AGENTS[0], "name": parts.netloc})
        with host["lock"]:
            if "rules" not in host and "dead" not in host:
                host["rules"], host["delay"] = parse_robots(self._robots(f"{parts.scheme}://{parts.netloc}/robots.txt", host))
                # A site that states its own pace gets one request at a time. Others: two open, starting a second apart.
                host["open"] = threading.Semaphore(1 if host["delay"] > 1 else 2)
            if "dead" in host:
                raise host["dead"]
        if not robots_allow(host["rules"], url):
            note(url, "robots.txt", "not allowed, not opened")
            raise Blocked(f"robots.txt disallows {parts.path}")
        with host["open"]:
            with host["lock"]:
                if "dead" in host:
                    raise host["dead"]
                wait = max(0, host["next"] - time.monotonic())
                host["next"] = time.monotonic() + wait + host["delay"]
            self.pause(wait)
            tags = {"If-None-Match": old["etag"], "If-Modified-Since": old["modified"]} if old else {}
            try:
                r = self._try(url, host, {k: v for k, v in tags.items() if v})
            finally:
                if host["delay"] > 1:
                    host["next"] = time.monotonic() + host["delay"]
        if r.status_code in (401, 403, 405, 429):
            # A refusal may be about one page (401, 403) or the whole site: after the second one, or a 405 or 429,
            # nothing more is asked of this host in this run.
            host["refused"] = host.get("refused", 0) + (1 if r.status_code < 405 else 2)
            if host["refused"] > 1:
                host["dead"] = Blocked(f"HTTP {r.status_code} from {parts.hostname}")
        return r

    def _robots(self, url, host):
        """robots.txt, read at most once a day; the standard allows 24 hours."""
        old = self.saved.pages.get(url)
        if old and self.saved.age(url) < DAILY:
            return old["html"]
        r = self._try(url, host, follow_redirects=True)
        if r.status_code >= 500:
            r.raise_for_status()
        text = r.text if r.status_code == 200 else ""
        self.saved.pages[url] = {"at": clean.now().isoformat(timespec="seconds"), "final": url, "html": text, "mark": None,
                                 "etag": None, "modified": None}
        return text

    def _try(self, url, host, tags=None, **options):
        """Three tries with growing waits, the last under our other name.

        Only dropped connections and server errors are retried. A refusal (robots.txt, 401, 403, 405, 429)
        is an answer: it is never argued with under another name. A host that could not be reached in the
        last run either gets one try, so a dead site does not hold up everyone else.
        """
        tries = ((0, host["agent"]), (3, host["agent"]), (8, next(a for a in AGENTS if a != host["agent"])))
        for wait, agent in tries[:1] if host["name"] in self.saved.dead else tries:
            self.pause(wait)
            how = f"as {agent}" + (f", after {wait}s" if wait else "")
            try:
                r = self.client.get(url, headers={"User-Agent": agent, **(tags or {})}, **options)
            except httpx.TransportError as e:
                error = e
                note(url, how, f"{type(e).__name__}: {e}")
                continue
            error = None
            count("bytes", r.num_bytes_downloaded)
            self.saved.dead.pop(host["name"], None)
            note(url, how + (", unchanged" if r.status_code == 304 else ""), "OK" if r.status_code < 400 else f"HTTP {r.status_code}")
            if r.status_code < 500:
                host["agent"] = agent
                return r
        if error is None:
            return r
        if isinstance(error, (httpx.ConnectError, httpx.ConnectTimeout)):
            host["dead"] = error  # do not wait again for every other page of this host
            self.saved.dead[host["name"]] = clean.now().isoformat(timespec="seconds")
        raise error


def why(e):
    """Reason for the drop log. Only a page that is really gone may take its event with it."""
    gone = isinstance(e, httpx.HTTPStatusError) and e.response.status_code in (404, 410)
    return f"page is gone (HTTP {e.response.status_code})" if gone else f"page did not open: {type(e).__name__}"


def told(e):
    """An error in plain words, for the Sources panel on the site."""
    if isinstance(e, httpx.HTTPStatusError):
        return f"{e.request.url.host}: HTTP {e.response.status_code}"
    if isinstance(e, httpx.TransportError):
        host = e._request.url.host if e._request else "the site"
        return f"{host}: " + ("did not answer" if isinstance(e, httpx.TimeoutException) else "could not connect")
    return str(e) if isinstance(e, (Blocked, RuntimeError)) else f"{type(e).__name__}: {e}"


# ---------- reading pages ----------

def soup_of(html):
    return BeautifulSoup(html, "html.parser")


def page_text(soup):
    """Visible text, with ' | ' between elements."""
    return " | ".join(s.strip() for s in soup.find_all(string=True)
                      if s.parent.name not in ("script", "style", "noscript", "title", "template")
                      and type(s).__name__ == "NavigableString" and s.strip())


def ld_events(soup):
    """Every schema.org event in the page, at any depth."""
    found = []

    def walk(o):
        if isinstance(o, list):
            for x in o:
                walk(x)
        elif isinstance(o, dict):
            # By shape, not by @type: Eventbrite also uses Festival and SocialInteraction.
            if o.get("startDate") and o.get("name") and ("location" in o or "Event" in str(o.get("@type"))):
                found.append(o)
            else:
                for x in o.values():
                    walk(x)

    for tag in soup.find_all("script", type="application/ld+json"):
        try:
            walk(json.loads(tag.string or "", strict=False))
        except ValueError:
            continue  # broken block on the page; other blocks may still be fine
    return found


def first(x):
    return (x[0] if x else None) if isinstance(x, list) else x


def plain(x):
    """Pages are untrusted: where text is expected, anything else counts as not stated."""
    return str(x) if isinstance(x, (str, int, float)) else None


def from_ld(ld, url, source):
    """schema.org event -> raw event."""
    places = ld.get("location") or []
    places = places if isinstance(places, list) else [places]
    place = next((p for p in places if isinstance(p, dict) and p.get("@type") != "VirtualLocation"), {})
    addr = place.get("address")
    addr = addr if isinstance(addr, dict) else {"streetAddress": addr}
    country = addr.get("addressCountry")
    country = country.get("name") if isinstance(country, dict) else country
    org = first(ld.get("organizer")) or {}
    org = org if isinstance(org, dict) else {"name": str(org)}
    offer = first(ld.get("offers"))
    offer = offer if isinstance(offer, dict) else {}
    low = offer.get("lowPrice", offer.get("price"))
    high = offer.get("highPrice", low)
    price, free = None, ld.get("isAccessibleForFree")
    try:
        low, high = float(low), float(high)
        free = high == 0
        cur = offer.get("priceCurrency") or ""
        price = "Free" if free else f"{cur} {low:,.0f}" + (f" - {high:,.0f}" if high > low else "")
    except (TypeError, ValueError):
        price = "Free" if free is True else None
    start, end, told = plain(ld.get("startDate")), plain(ld.get("endDate")), None
    # An on-site event saved in, say, US time: the page shows that wall clock, so the date is right
    # but the hour in Cairo is unknown.
    if place and re.search(r"T.*(?!\+0[023]:?00)[+-]\d\d:?\d\d$", start or ""):
        told, start, end = f"{start} (organizer's time zone)", start[:10], end and end[:10]
    return {
        "source": source, "url": url, "title": plain(ld.get("name")), "description": plain(ld.get("description")),
        "start": start, "end": end, "when_text": told,
        "venue": plain(place.get("name")), "country": plain(country),
        "address": [plain(addr.get(k)) for k in ("addressLocality", "addressRegion", "streetAddress")],
        "is_online": not place and "Online" in str(ld.get("eventAttendanceMode", "")),
        "canceled": "Cancel" in str(ld.get("eventStatus", "")) or "Postponed" in str(ld.get("eventStatus", "")),
        "organizer": plain(org.get("name")), "organizer_url": plain(org.get("url")),
        "registration_url": plain(offer.get("url")), "price_text": price, "is_free": free,
    }


def read_all(web, urls, marks=None, hours=0):
    """[(url, (final_url, html) or the error)]. marks: {url: fingerprint of the event's row in the list};
    while the row is the same as last time, the page saved then is used."""
    marks = marks or {}

    def one(url):
        try:
            return web.get(url, marks.get(url), keep_for(url) if marks.get(url) else hours)
        except (httpx.HTTPError, Blocked) as e:
            return e

    return list(zip(urls, spread(one, urls)))


def open_events(web, source, found, drops, marks=None):
    """Open each event page; keep it only if the page's own event has a matching title.

    found: {url: listing title, or listing text that must contain the title; None if the list prints no title}.
    """
    events, errors = [], 0
    for url, page in read_all(web, found, marks):
        listed = found[url]
        if isinstance(page, Exception):
            errors += 1
            drops.append((source, (listed or url)[:80], why(page), url))
            continue
        on_page = [e for e in ld_events(soup_of(page[1])) if listed is None or clean.similar(e["name"], listed)]
        if on_page:
            events.append({**from_ld(on_page[0], page[0], source), "checked_at": web.checked_at(url)})
        else:
            drops.append((source, (listed or url)[:80], "event page title does not match", url))
    if found and errors == len(found):
        raise RuntimeError("no event page could be opened")
    return events


def ld_mark(e):
    """Fingerprint of a structured event in a list."""
    return mark(e.get("startDate"), e.get("name"), e.get("endDate"), e.get("eventStatus"), plain(e.get("location")) or json.dumps(e.get("location"), sort_keys=True))


# ---------- sources ----------

def known(source):
    """{link: title} of this source's events in the last dataset that are not over. Search pages show a changing
    selection, so an event missing from them is opened again before it is let go."""
    saved = SITE / "events.json"
    rows = json.loads(saved.read_text(encoding="utf-8"))["events"] if saved.exists() else []
    return {s["url"]: e["title"] for e in rows for s in e["sources"] if s["name"] == source and clean.timing(e)[3] is None}


EVENTBRITE_WORDS = ["events", "student", "university", "career-fair", "hackathon", "conference", "workshop",
                    "festival", "networking", "education", "technology", "startup", "volunteer", "music", "youth"]


def eventbrite(web):
    found, drops, seen, marks = {}, [], set(), {}
    for _, html in spread(web.get, [f"https://www.eventbrite.com/d/egypt/{word}/" for word in EVENTBRITE_WORDS]):
        for e in ld_events(soup_of(html)):
            url = clean.canonical(str(e.get("url")))
            if url in seen:
                continue
            seen.add(url)
            raw = from_ld(e, url, "Eventbrite")
            # The listing mixes in promoted foreign webinars; skip what it already rules out.
            reason = clean.reject(raw)
            if reason:
                drops.append(("Eventbrite", e["name"], reason, url))
            else:
                found[url], marks[url] = e["name"], ld_mark(e)
    if not seen:
        raise RuntimeError("listing pages held no structured events; layout may have changed")
    return open_events(web, "Eventbrite", known("Eventbrite") | found, drops, marks), drops


def meetup(web):
    found, drops, marks, listed = {}, [], {}, 0
    pages = [page for _, page in read_all(web, [f"https://www.meetup.com/find/eg--{p}/" for p in ("cairo", "cairo/technology", "alexandria")])]
    errors = [page for page in pages if isinstance(page, Exception)]
    # Events on a list that did not open are still opened through known(), so one missing list is not a failure.
    if len(errors) == len(pages) or any(isinstance(e, Blocked) for e in errors):
        raise errors[0]
    for _, html in (page for page in pages if not isinstance(page, Exception)):
        for e in ld_events(soup_of(html)):
            listed += 1
            url = clean.canonical(str(e.get("url")))
            reason = clean.reject(from_ld(e, url, "Meetup"))
            if reason:  # the search mixes in online meetups from abroad; the row itself rules them out
                drops.append(("Meetup", e["name"], reason, url))
            else:
                found[url], marks[url] = e["name"], ld_mark(e)
    if not listed:
        raise RuntimeError("listing pages held no structured events; layout may have changed")
    return open_events(web, "Meetup", known("Meetup") | found, drops, marks), drops


def luma(web):
    """Public calendar pages of Egyptian communities on Luma. Each lists its coming events as structured data."""
    calendars = social()["luma"]
    found, drops, marks, failed = {}, [], {}, []
    for calendar, page in read_all(web, calendars):
        if isinstance(page, Exception):
            failed.append(page)
            drops.append(("Luma", calendar, "calendar " + why(page), calendar))
            continue
        for e in ld_events(soup_of(page[1])):
            url = clean.canonical(str(e.get("url")))
            reason = clean.reject(from_ld(e, url, "Luma"))
            if reason:
                drops.append(("Luma", e["name"], reason, url))
            else:
                found[url], marks[url] = e["name"], ld_mark(e)
    if calendars and len(failed) == len(calendars):
        raise failed[0]
    return open_events(web, "Luma", known("Luma") | found, drops, marks), drops


def devevents(web):
    """Developer conferences in Egypt, one list. It knows the days only and writes them as midnight UTC."""
    found, drops, marks = {}, [], {}
    listed = ld_events(soup_of(web.get("https://dev.events/AF/EG")[1]))
    for e in listed:
        url = clean.canonical(str(e.get("url")))
        reason = clean.reject(from_ld(e, url, "dev.events"))
        if reason:
            drops.append(("dev.events", e["name"], reason, url))
        else:
            found[url], marks[url] = e["name"], ld_mark(e)
    if not listed:
        raise RuntimeError("list page held no structured events; layout may have changed")
    events = open_events(web, "dev.events", known("dev.events") | found, drops, marks)
    for e in events:
        e["start"], e["end"] = e["start"][:10], e["end"] and e["end"][:10]
    return events, drops


STAYHAPPENING_PAGES = ("cairo", "cairo--education", "cairo--conferences", "alexandria-eg")
STUDENT_TYPES = {"Career fair", "University conference", "Hackathon or youth summit", "Student activity", "Education or career summit"}
COURSE = re.compile(r"(?<!\w)(courses?|certificates?|certification|diploma|program(me)?|كورس|دوره|دورات|برنامج|دبلومه)(?!\w)")


def stayhappening(web):
    """City lists that mix student events with tours, trade shows and paid courses. Only student events are opened."""
    found, drops, marks, listed = {}, [], {}, 0
    for _, page in read_all(web, [f"https://stayhappening.com/{p}" for p in STAYHAPPENING_PAGES]):
        if isinstance(page, Exception):
            raise page
        for e in ld_events(soup_of(page[1])):
            listed += 1
            url = clean.canonical(str(e.get("url")))
            raw = from_ld(e, url, "StayHappening")
            reason = clean.reject(raw)
            if not reason and (score.event_type(clean.row(raw)) not in STUDENT_TYPES or COURSE.search(clean.fold(raw["title"]))):
                reason = "not a student event, or a paid course"
            if reason:
                drops.append(("StayHappening", e["name"], reason, url))
            else:
                found[url], marks[url] = e["name"], ld_mark(e)
    if not listed:
        raise RuntimeError("listing pages held no structured events; layout may have changed")
    once = {}  # anyone can list an event there, so the same one appears under two links
    for raw in open_events(web, "StayHappening", known("StayHappening") | found, drops, marks):
        if once.setdefault((clean.squash(raw["title"]), str(raw["start"])[:10]), raw) is not raw:
            drops.append(("StayHappening", raw["title"], "listed twice", raw["url"]))
    return list(once.values()), drops


def ticketsmarche(web):
    base, kinds, marks, drops, events = "https://www.ticketsmarche.com", {}, {}, [], []
    _, home = web.get(base + "/")
    home = soup_of(home)
    pages = [(None, home)]
    paths = sorted({a["href"] for a in home.select('a[href^="/category/"]')})
    for _, html in spread(web.get, [base + path for path in paths]):
        page = soup_of(html)
        pages.append((page.title.get_text().split("|")[0].strip(), page))
    for kind, page in pages:
        for a in page.select('a[href^="/event/"]'):
            url = base + a["href"].split("#")[0]
            kinds[url] = kinds.get(url) or kind
            name, when = a.select_one(".event-name"), a.select_one(".event-date")
            if name and when:
                when = when.get_text(" ", strip=True)
                days = clean.find_dates(when, yearless=True)
                marks[url] = mark(days[0]["days"][0] if days else None, " ".join(a.get_text(" ").split()))
    if not kinds:
        raise RuntimeError("no event links found; layout may have changed")
    for url, got in read_all(web, kinds, marks):
        if isinstance(got, Exception):
            drops.append(("TicketsMarche", url, why(got), url))
            continue
        raw = ticketsmarche_event(got[1], got[0], kinds[url])
        if raw:
            events.append({**raw, "checked_at": web.checked_at(url)})
        else:
            drops.append(("TicketsMarche", url, "no title or readable date", url))
    if not events:
        raise RuntimeError("no event page could be read; layout may have changed")
    return events, drops


def ticketsmarche_event(html, url, kind):
    page = soup_of(html)
    title, when, area = page.select_one("h1"), page.select_one("p.date"), page.select_one("p.area")
    if not (title and when):
        return None
    text, when = page_text(page), when.get_text(" ", strip=True)
    about = re.search(r"About Event \| (.*?) \| (?:Tickets|Upcoming Events|Venue) \|", text, re.S)
    about = about.group(1).replace(" | ", "\n") if about else None
    # The site prints no year: take the next time that day comes round. If the description
    # names a weekday for the same date, clean.find_dates rejects a year that disagrees.
    dates = clean.find_dates(when, yearless=True, check=about or "")
    if not dates:
        return None
    days = sorted({d for part in dates for d in part["days"]})  # "31 Dec & 7 Jan"
    end = dates[0]["end"] if len(dates) == 1 else None
    days = [d for d in days if d >= clean.window()[0].isoformat()] or days[-1:] if not end else days
    clock = clean.find_time(when)
    address = re.search(r"\| Venue \| [^|]+ \| ([^|]+) \| Open in Maps", text)
    prices = [float(p.replace(",", "")) for p in re.findall(r"EGP ([\d,]+(?:\.\d+)?)", text)]
    return {
        "source": "TicketsMarche", "url": url, "title": title.get_text(" ", strip=True), "description": about,
        "start": days[0] + (f"T{clock}" if clock else ""), "end": end, "more_days": days[1:],
        "venue": area.get_text(" ", strip=True) if area else None,
        # The shop also sells for Jordan. A price in Egyptian pounds is what marks an Egyptian show.
        "country": "Egypt" if prices else None,
        "address": [address.group(1) if address else None], "is_online": False, "canceled": False,
        # The organizer is only a logo; its label is an internal file name ("f stop-multiday"), so not used.
        "organizer": None, "organizer_url": None,
        "registration_url": url, "is_free": None, "kind": kind or "Ticketed show",
        "price_text": None if not prices else f"EGP {min(prices):,.0f}"
                      + (f" - {max(prices):,.0f}" if max(prices) > min(prices) else ""),
    }


def tedx(web):
    """TED's worldwide TEDx list has no country filter, but it is in date order. It changes slowly and is
    about 40 pages long, so each page is read once a day."""
    found, drops, marks, events, events_read, last = {}, [], {}, [], 0, clean.window()[1].isoformat()
    for n in range(1, 60, 2):
        done = False
        for _, page in read_all(web, [f"https://www.ted.com/tedx/events?page={i}" for i in (n, n + 1)], hours=DAILY):
            if done:
                break  # the second page of a pair may lie beyond our six months
            if isinstance(page, Exception):
                raise page
            data = soup_of(page[1]).find("script", id="__NEXT_DATA__")
            rows = json.loads(data.string)["props"]["pageProps"]["directory"]["events"] if data else []
            if not rows and n == 1 and not events_read:
                raise RuntimeError("list page held no events; layout may have changed")
            events_read += len(rows)
            for e in rows:
                if (e["venue"] or {}).get("countryName") == "Egypt":
                    url = f"https://www.ted.com/tedx/events/{e['id']}"
                    found[url], marks[url] = e["title"], mark(e["beginAt"], e)
            done = not rows or rows[0]["beginAt"][:10] > last
        if done:
            break
    for url, got in read_all(web, found, marks):
        title = found[url]
        if isinstance(got, Exception):
            drops.append(("TEDx", title, why(got), url))
            continue
        raw = tedx_event(got[1], url)
        if raw and clean.similar(raw["title"], title):
            events.append({**raw, "checked_at": web.checked_at(url)})
        else:
            drops.append(("TEDx", title, "event page title does not match", url))
    return events, drops


def tedx_event(html, url):
    data = soup_of(html).find("script", id="__NEXT_DATA__")
    e = ((json.loads(data.string)["props"]["pageProps"].get("detail") or {}).get("event")) if data else None
    if not e:
        return None
    venue = e.get("venue") or {}
    links = [x.get("url") for x in e.get("links") or []] + ["mailto:" + (e.get("rsvpEmail") or "")]
    contacts = [{"type": c[0], "value": c[1], "found_at": url} for c in dict.fromkeys(map(contact, links)) if c]
    # TED names who holds the license. The dataset keeps the link to that TED profile, not the person's name.
    lead = next((o for o in e.get("organizers") or [] if o.get("roleName") == "Organizer"), None)
    path = ((lead or {}).get("user") or {}).get("profilePath") or ""
    if re.fullmatch(r"/profiles/\d+", path):
        contacts.append({"type": "TED profile of the organizer", "value": "https://www.ted.com" + path, "found_at": url})
    return {
        "source": "TEDx", "url": url, "title": e["title"], "description": e.get("description"),
        # TED stores midnight when no hour was given; clean.when() treats local midnight as "no time".
        "start": e["beginAt"], "end": e.get("endAt") if clean.when(e.get("endAt"))[1] else None, "venue": venue.get("name"),
        "country": venue.get("countryName"),
        "address": [venue.get("city"), venue.get("countrySubdivisionName"), venue.get("address")],
        "is_online": False, "canceled": bool(e.get("isPrivate")),
        "organizer": e.get("groupName"), "organizer_url": None, "registration_url": None,
        "price_text": None, "is_free": None, "contacts": contacts, "kind": f"TEDx {e.get('licenseLabel') or ''}".strip(),
    }


def gdg(web):
    _, html = web.get("https://gdg.community.dev/chapters/", hours=DAILY)
    chapters = sorted(set(re.findall(
        r'"url": "(https://gdg\.community\.dev/[^"]+)", "city": "[^"]*", "city_name": "[^"]*", "country": "Egypt"',
        html)))
    if not chapters:
        raise RuntimeError("no Egyptian chapters found; layout may have changed")
    drops, marks = [], {}
    try:
        found, marks = gdg_sitemap(web, chapters)
    except (httpx.HTTPError, Blocked, LookupError) as e:
        note("https://gdg.community.dev/sitemap.xml", "sitemap", f"not usable ({type(e).__name__}); chapter pages read instead")
        found = gdg_chapters(web, chapters, drops)
    # Our dataset stores links without the last slash; the site redirects those.
    events = open_events(web, "GDG", {url + "/": title for url, title in known("GDG").items()} | found, drops, marks)
    for e in events:  # the page credits Google as organizer; the chapter is in the page heading
        e["organizer"] = gdg_chapter(web.get(e["url"])[1]) or e["organizer"]
        host = re.search(r"/events/details/google-(.+?)-presents-", e["url"])
        e["organizer_url"] = next((c for c in chapters if host and c.rstrip("/").endswith("/" + host[1])), e["organizer_url"])
    return events, drops


def gdg_sitemap(web, chapters):
    """({event link: None}, marks) from the site's own monthly event lists, for the months we cover.

    An event's link names the chapter that hosts it, so 8 small files replace 80 chapter pages.
    """
    _, index = web.get("https://gdg.community.dev/sitemap.xml")
    first, last = (d.isoformat()[:7] for d in clean.window())
    months = [u for u in re.findall(r"<loc>([^<]+)</loc>", index)
              if (m := re.search(r"/sitemap-events-(\d{4}-\d\d)\.xml$", u)) and first <= m[1] <= last]
    if not months:
        raise LookupError("no monthly event lists")
    names = {c.rstrip("/").rsplit("/", 1)[-1] for c in chapters}
    found, marks, total = {}, {}, 0
    for _, xml in spread(web.get, months):
        for url, changed in re.findall(r"<url><loc>([^<]+)</loc>(?:<lastmod>([^<]*)</lastmod>)?", xml):
            total += 1
            m = re.search(r"/events/details/google-(.+?)-presents-", url)
            if m and m[1] in names:
                found[url.rstrip("/") + "/"] = None
                if changed:  # no start date in this list, so keep_for alone decides when the page is opened again
                    marks[url.rstrip("/") + "/"] = changed
    if not total:
        raise LookupError("monthly event lists are empty")
    return found, marks


def gdg_chapters(web, chapters, drops):
    found, failed = {}, 0
    for url in chapters:
        try:
            _, html = web.get(url)
        except (httpx.HTTPError, Blocked) as e:
            failed += 1
            drops.append(("GDG", url, "chapter " + why(e), url))
            continue
        found.update(gdg_upcoming(html))
    if failed == len(chapters):
        raise RuntimeError("no chapter page could be opened")
    return found


def gdg_upcoming(html):
    """{event link: chapter page text} for links under the 'Upcoming events' heading.

    The links only say "View details", so the event's title is checked against the whole chapter page.
    The sentence "There are currently no upcoming events" is in every page's template: it proves nothing.
    """
    soup, links, past = soup_of(html), [], False
    for node in soup.find_all(["a", "strong", "h1", "h2", "h3", "span"]):
        if node.name != "a":
            # Both headings also appear in the page menu, so the latest one decides.
            past = {"past events": True, "upcoming events": False}.get(node.get_text(" ", strip=True).lower(), past)
        elif not past and "/events/details/" in node.get("href", ""):
            links.append(urljoin("https://gdg.community.dev/", node["href"]))
    return dict.fromkeys(links, page_text(soup)) if links else {}


def gdg_chapter(html):
    m = re.search(r"<title[^>]*>.*? at Google Developer Groups (.*?)</title>", html, re.S)
    return clean.text(m.group(1)) if m else None


class Unreachable(Exception):
    """An official site could not be read. `events` are what its announcements state."""

    def __init__(self, reason, events):
        super().__init__(reason)
        self.events = events


def official(web, entry, by_hand=()):
    """One watchlist site: its address, other official addresses, its sitemap or feed, then announcements."""
    errors = []
    for url in [entry["url"], *entry.get("alternates", [])]:
        try:
            return official_page(web, entry, url)
        except (httpx.HTTPError, Blocked) as e:
            errors.append(told(e))
    for url in site_links(web, entry["url"]):
        found = read_announcement(web, url, entry)
        if found:
            return [{**found, "source": "Official: " + entry["name"], "proof": "Page checked"}], []
    events = []  # one is enough: what a person saw on an official page first, then press pages in order
    for row in by_hand:
        if row.get("fallback_for") == entry["name"]:
            note(row["url"], "announcement", f"used; opened by a person on {row.get('seen_on', 'an unrecorded day')}")
            events.append({**from_clip(row), "proof": "Announcement post"})
    for url in [] if events else entry.get("announcements", []):
        events += filter(None, [read_announcement(web, url, entry)])
    events = events[:1]
    for e in events:
        e.update(source="Announcement: " + entry["name"], flagship=entry.get("flagship", False))
    raise Unreachable("; ".join(errors)[:300], events)


def site_links(web, url):
    """Event-like links in the site's sitemap or feed, for when a page has moved."""
    out = []
    for path in ("/sitemap.xml", "/feed/"):
        try:
            _, xml = web.get(urljoin(url, path))
        except (httpx.HTTPError, Blocked):
            continue
        out += [u.strip() for u in re.findall(r"<(?:loc|link)>([^<]+)</", xml)
                if urlsplit(u.strip()).hostname == urlsplit(url).hostname
                and re.search(r"event|fair|summit|expo|conference|career", urlsplit(u).path, re.I)]
    return list(dict.fromkeys(out))[:5]


def read_announcement(web, url, entry):
    try:
        final, html = web.get(url)
    except (httpx.HTTPError, Blocked):
        return None  # already in the attempt log
    found = announced(html, final, entry)
    note(url, "announcement", "used" if found else "read, but no single upcoming date beside the event's name")
    return found


def announced(html, url, entry):
    """The event as an announcement states it, or None.

    The date must carry its year and stand in the same paragraph as the event's name, so a
    publishing date or another event's date is never taken. Two different dates: not used.
    """
    page, found, title = soup_of(html), set(), None
    if "egypt" not in page.get_text(" ").lower() and "مصر" not in page.get_text(" "):
        return None
    for block in page.find_all(["title", "h1", "h2", "h3", "h4", "p", "li", "td"]):
        words = clean.text(block.get_text(" ", strip=True)) or ""
        for name in [entry["name"], *entry.get("aka", [])]:
            m = re.search(re.escape(name) + r"(?:\s+20\d\d)?", words, re.I)
            if m:
                for d in clean.find_dates(words):
                    if (d["end"] or d["days"][-1]) >= clean.window()[0].isoformat():
                        found.add((d["days"][0], d["end"] or (d["days"][-1] if len(d["days"]) > 1 else None)))
                        title = title or m.group()
    if len(found) != 1:
        return None
    (start, end), = found
    place = re.search(r"\b(?:Cairo|Giza|Alexandria), Egypt\b", page.get_text(" "))
    return {"source": None, "url": url, "title": title, "description": None, "start": start, "end": end, "venue": None,
            "country": "Egypt", "address": [place and place.group()], "is_online": False, "canceled": False,
            "organizer": None, "organizer_url": None, "registration_url": None, "price_text": None, "is_free": None,
            "proof": "Announcement post"}


def official_page(web, entry, url):
    """Read one official page. Dates come from the page on every run, never from the watchlist."""
    final, html = web.get(url)
    page = soup_of(html)
    if entry.get("only"):
        return official_list(web, entry, page, final)
    drops, events, source = [], [], "Official: " + entry["name"]
    text, contacts = page_text(page), page_contacts(page, final)
    crowd = clean.footfall(text)
    for ld in ld_events(page):
        url = urljoin(final, plain(ld.get("url")) or final)
        if urlsplit(url).hostname != urlsplit(final).hostname or not urlsplit(url).path.strip("/"):
            url = final
        if url != final:
            try:
                url, sub = web.get(url)
            except (httpx.HTTPError, Blocked) as e:
                drops.append((source, ld["name"], why(e), url))
                continue
            if clean.squash(ld["name"]) not in clean.squash(soup_of(sub).get_text(" ")):
                drops.append((source, ld["name"], "event page title does not match", url))
                continue
        events.append(from_ld(ld, url, source))
    if not events:
        events = official_from_text(page, text, final, source)
    for e in events:
        e.update(contacts=contacts, footfall=crowd and {"number": crowd, "source": final},
                 flagship=entry.get("flagship", False))
    return events, drops


def official_list(web, entry, page, url):
    """An organization's own event list (ITIDA). Only titles with entry["only"] count, and each event's page has to state its Start Date."""
    source, drops, events = "Official: " + entry["name"], [], []
    titles = page.select("h4 a[href]")
    if not titles:
        raise RuntimeError("the event list was not found; layout may have changed")
    for a in titles:
        title, listed = a.get_text(" ", strip=True), clean.find_dates(a.find_parent("div").get_text(" "))
        if entry["only"].lower() not in title.lower() or not listed or listed[-1]["days"][-1] < clean.now().date().isoformat():
            continue
        link = urljoin(url, a["href"])
        try:
            link, html = web.get(link)
        except (httpx.HTTPError, Blocked) as e:
            drops.append((source, title, why(e), link))
            continue
        text = re.sub(r"[\s|]+", " ", page_text(soup_of(html)))

        def moment(label):
            m = re.search(label + r" ?: ?(\d{1,2})/(\d{1,2})/(20\d\d) (\d{1,2}:\d\d [AP]M)", text)
            return m and datetime.strptime(" ".join(m.groups()), "%d %m %Y %I:%M %p").isoformat()

        place = re.search(r"Location ?: ?(.{2,120}?) Category ?:", text)
        if not moment("Start Date"):
            drops.append((source, title, "no start date on its page", link))
            continue
        events.append({
            "source": source, "url": link, "title": title, "description": None, "start": moment("Start Date"), "end": moment("End Date"), "when_text": None,
            "venue": place and place[1], "country": "Egypt", "address": [place and place[1]], "is_online": bool(place and re.search(r"(?i)online|virtual", place[1])),
            "canceled": False, "organizer": entry.get("organizer"), "organizer_url": None, "registration_url": None, "price_text": None, "is_free": None,
            "contacts": page_contacts(page, url), "footfall": None, "flagship": entry.get("flagship", False),
        })
    return events, drops


def official_from_text(page, text, url, source):
    """No structured data: use the page's own title and the first full date it prints."""
    def meta(name):
        tag = page.find("meta", attrs={"property": name}) or page.find("meta", attrs={"name": name})
        return tag.get("content") if tag else None

    title = meta("og:title") or (page.title.get_text() if page.title else None)
    title = re.sub(r"(?i)^\s*(home\s*[-|–]\s*)?(welcome to\s+)?", "", title or "")
    about = meta("og:description") or meta("description")
    if not title or "egypt" not in f"{title} {about} {text}".lower():
        return []
    dates = clean.find_dates(f"{title} | {about or ''} | {text}")
    place = re.search(r"[^|\n]{0,80}\b(?:Cairo|Giza|Alexandria), Egypt\b", text)
    month = None if dates else clean.find_month(f"{title} | {about or ''}")
    if not dates and not month:
        return []
    return [{
        "source": source, "url": url, "title": title, "description": about,
        "start": dates[0]["days"][0] if dates else None, "end": dates[0]["end"] if dates else None,
        "when_text": month, "venue": None, "country": "Egypt", "address": [place and place.group()], "is_online": False,
        "canceled": False, "organizer": None, "organizer_url": None, "registration_url": None,
        "price_text": None, "is_free": None,
    }]


# ---------- contacts ----------

PLATFORMS = re.compile(r"(^|\.)(eventbrite\.[a-z.]+|meetup\.com|luma\.com|lu\.ma|ted\.com|community\.dev|ticketsmarche\.com|facebook\.com|instagram\.com)$")
PERSONAL = re.compile(r"@(gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|aol|proton|protonmail)\.")
ACCOUNT = re.compile(r"https?://(?:www\.|m\.|web\.)?(facebook|instagram)\.com/([\w.-]+)(?:/profilecard)?/?(?:[?#].*)?$")
# Parts of Facebook and Instagram that are not an account, and the accounts in the footer of every platform page.
NOT_ORGANIZERS = {"share", "sharer", "sharer.php", "events", "groups", "pages", "dialog", "login", "profile.php", "plugins", "tr", "watch",
                  "hashtag", "story.php", "photo.php", "p", "reel", "reels", "stories", "explore", "eventbrite", "meetup", "ted", "tedx", "luma"}


def contact(link):
    """A link -> ("facebook", address) and so on, or None when it leads to nobody in particular."""
    link = (link or "").strip()
    if link.startswith("mailto:"):
        mail = link[7:].split("?")[0].strip().lower()
        good = re.fullmatch(r"[\w.+-]+@[\w-]+\.[\w.-]+", mail) and not PERSONAL.search(mail) and not PLATFORMS.search(mail.split("@")[1])
        return ("email", mail) if good else None
    if m := ACCOUNT.match(link):
        return (m[1], f"https://www.{m[1]}.com/{m[2]}/") if m[2].lower() not in NOT_ORGANIZERS else None
    m = re.match(r"https?://(?:wa\.me/|api\.whatsapp\.com/send/?\?phone=)\+?(\d{8,15})\b", link)
    return ("whatsapp", f"https://wa.me/{m[1]}") if m else None


COMMON = {"cairo", "egypt", "alexandria", "giza", "events", "event", "group", "groups", "community", "international", "club", "team", "institute"}


def same_group(account, url):
    """Is this account named after the group whose page this is? Group pages also link team members' private
    accounts and friends' shops, and a wrong contact is worse than none."""
    slug = urlsplit(url).path.strip("/").split("/")[-1].lower()
    squash = lambda s: re.sub(r"[^a-z]", "", s.lower())
    name, group = squash(account.rstrip("/").rsplit("/", 1)[-1]), squash(slug)
    return len(group) > 3 and (group in name or len(name) > 5 and name in group and name not in COMMON) or any(
        len(w) > 3 and w in name for w in set(re.findall(r"[a-z]+", slug)) - COMMON)


def page_contacts(page, url):
    """The first contact of each kind that a page links to. Personal mailboxes are left out, because the dataset
    is public. A page on a platform gives only accounts named after the group."""
    own = not PLATFORMS.search(urlsplit(url).hostname or "")
    links = [a["href"] for a in page.find_all("a", href=True)]
    if own:
        links += ["mailto:" + m for m in re.findall(r"[\w.+-]+@[\w-]+\.[\w.-]*\w", page_text(page))]
    out = {}
    for c in filter(None, map(contact, links)):
        if own or c[0] in ("facebook", "instagram") and same_group(c[1], url):
            out.setdefault(*c)
    return [{"type": t, "value": v, "found_at": url} for t, v in out.items()]


def organizer_contacts(web, url):
    """The first contact of each kind on an organizer's page, their own site and its contact page."""
    first_of = {}
    for c in _organizer_contacts(web, url):
        first_of.setdefault(c["type"], c)
    return list(first_of.values())


def _organizer_contacts(web, url):
    final, html = web.get(url, hours=CONTACT_HOURS)
    page = soup_of(html)
    found = page_contacts(page, final)
    if PLATFORMS.search(urlsplit(final).hostname or ""):
        site = re.search(r'"website"\s*:\s*"(https://(?:[\w-]+\.)+[a-z]{2,}(?:/[^"\\]*)?)"', html)  # a named public site, never an address inside a network
        if not site or PLATFORMS.search(urlsplit(site[1]).hostname or ""):
            return found
        found.append({"type": "organizer page", "value": site[1], "found_at": final})
        try:
            final, html = web.get(site[1], hours=CONTACT_HOURS)
        except (httpx.HTTPError, Blocked, ValueError):
            return found
        page = soup_of(html)
        found += page_contacts(page, final)
    for a in page.find_all("a", href=True):
        link = urljoin(final, a["href"]).split("#")[0]
        if urlsplit(link).hostname == urlsplit(final).hostname and link != final and re.search(
                r"contact|تواصل|اتصل", f"{urlsplit(link).path} {a.get_text(' ')}", re.I):
            try:
                found += page_contacts(soup_of(web.get(link, hours=CONTACT_HOURS)[1]), link)
            except (httpx.HTTPError, Blocked, ValueError):
                pass  # what the first page gave still stands
            break
    return found


CHANNELS = ("email", "whatsapp", "facebook", "instagram")
CONTACT_HOURS = 6 * 24  # contacts change slowly, so these pages are read about once a week


def find_contacts(web, events, previous=()):
    """Adds to each event what its organizer publishes on their own pages, and what a person checked in
    data/contacts.json. Only for events scoring 5 or more: nobody writes to the rest."""
    checked = json.loads((DATA / "contacts.json").read_text(encoding="utf-8"))
    before = {}
    for e in previous:
        for c in e["organizer"]["contacts"]:
            before.setdefault(e["id"], []).append(c)
    events = [e for e in events if e["score"] >= 5]
    pages = {e["id"]: [c["value"] for c in e["organizer"]["contacts"] if c["type"] == "organizer page"] for e in events}

    def read(url):
        try:
            return organizer_contacts(web, url)
        except (httpx.HTTPError, Blocked, ValueError) as e:
            return e

    urls = list(dict.fromkeys(u for group in pages.values() for u in group))
    got = dict(zip(urls, spread(read, urls)))
    for e in events:
        mine = e["organizer"]["contacts"]
        new = list(checked.get(e["organizer"]["name"] or "", []))
        for url in pages[e["id"]]:
            # A page that did not open today does not take away what it gave last time.
            new += before.get(e["id"], []) if isinstance(got[url], Exception) else got[url]
        have = {(c["type"], c["value"].rstrip("/").lower()) for c in mine}
        for c in new:
            key = c["type"], c["value"].rstrip("/").lower()
            if key not in have:
                have.add(key)
                mine.append(c)


def social():
    """data/social.json: public calendars and accounts to follow."""
    return json.loads((DATA / "social.json").read_text(encoding="utf-8"))


def by_hand():
    return json.loads((DATA / "manual.json").read_text(encoding="utf-8"))


def from_clip(r):
    """A row a person added, in the shape site/clipper.js produces, -> raw event."""
    return {
        "source": "Added by team", "url": r["url"], "exact_url": "?" in r["url"], "title": r["title"], "description": r.get("description"),
        "start": r.get("start"), "end": r.get("end"), "when_text": r.get("when_text"), "venue": r.get("place"),
        "country": r.get("country"), "address": [r.get("address")], "is_online": bool(r.get("is_online")),
        "canceled": bool(r.get("is_canceled")), "organizer": ", ".join(r.get("hosts") or []) or None,
        "organizer_url": None, "registration_url": r.get("registration_url"), "price_text": r.get("price_text"),
        "is_free": None, "proof": "Added by team", "checked_at": r.get("seen_on"),
    }


def manual():
    """data/manual.json. Rows with fallback_for are used only while that official site is unreachable."""
    return [from_clip(r) for r in by_hand() if not r.get("fallback_for")], []


# ---------- Instagram captions ----------

REVIEW = "needs a person to read it"
GATHERING = re.compile(r"(?<!\w)(event|summit|conference|forum|fair|expo|hackathon|workshop|webinar|festival|meetup|bootcamp|"
                       r"competition|orientation|ملتقي|مؤتمر|معرض|ورشه|هاكاثون|مهرجان|منتدي|ندوه|فعاليه|مسابقه)s?(?!\w)")
DEADLINE = re.compile(r"(?<!\w)(deadline|apply (by|before)|register (by|before)|until|closes?|closing|اخر موعد|قبل|حتي)(?!\w)")
GREETING = re.compile(r"(?<!\w)(welcom(e|ing)(?! to)|thank(s| you)|شكرا|نرحب)(?!\w)")


def from_post(post, account):
    """(raw event or None, reason it needs a person or None). Both None: not about an event.

    The caption must give one coming date and a city in Egypt: "Egyptian startups" can be invited to Tokyo. Nothing is filled in from elsewhere.
    """
    # NFKC turns the bold and italic letters people paste into captions back into plain ones.
    caption = clean.text(unicodedata.normalize("NFKC", str(post.get("caption") or ""))) or ""
    lines, link = caption.split("\n"), str(post.get("permalink") or "")
    try:
        posted = datetime.strptime(str(post.get("timestamp")), "%Y-%m-%dT%H:%M:%S%z")
    except ValueError:
        return None, None
    # Captions rarely print a year. In a recent post, a day without one means the next time it comes round.
    if clean.now() - posted > timedelta(days=60) or not GATHERING.search(clean.fold(caption)) or not link.startswith("https://www.instagram.com/"):
        return None, None
    found, clocks = set(), set()
    for line in lines:
        if DEADLINE.search(clean.fold(line)):
            continue  # the last day to apply is not the day of the event
        for d in clean.find_dates(line, yearless=True, check=caption):
            if (d["end"] or d["days"][-1]) >= clean.now().date().isoformat():
                found.add((d["days"][0], d["end"] or (d["days"][-1] if len(d["days"]) > 1 else None)))
                clocks.add(clean.find_time(line))
    city = clean.city_of([caption])
    if len(found) != 1:
        return None, f"{len(found)} dates" if found else "no readable date"
    if not city:
        return None, "no place in Egypt stated"
    if len(lines[0]) > 120 or GREETING.search(clean.fold(lines[0])):
        return None, "no clear title"  # "Welcome, Manara School" greets a guest; the event has another name
    (start, end), = found
    clock = clocks.pop() if len(clocks) == 1 else None
    return {
        "source": "Instagram", "url": link, "title": lines[0], "description": caption,
        "start": start + (f"T{clock}" if clock else ""), "end": end, "venue": None, "country": "Egypt", "address": [city],
        "is_online": False, "canceled": False, "organizer": account.get("name") or account["username"],
        "organizer_url": f"https://www.instagram.com/{account['username']}/", "registration_url": None, "price_text": None,
        "is_free": None, "proof": "Instagram API"}, None


def instagram():
    try:
        data = json.loads(POSTS.read_text(encoding="utf-8"))
        fresh = clean.now() - datetime.fromisoformat(data["at"]) < timedelta(hours=2)
    except (OSError, ValueError, KeyError):
        fresh = False
    if not fresh:
        raise Blocked("Not connected: needs the team's API token")
    if data["stopped"]:  # also when stopped halfway: a blocked source keeps its earlier events, a half-read one would lose them
        raise Blocked(data["stopped"])
    events, drops, taken, held = [], [], set(), []
    for name, reason in data["problems"].items():
        drops.append(("Instagram", name, "account not readable: " + reason, f"https://www.instagram.com/{name}/"))
    for account in data["accounts"]:
        turn = 0
        for post in account["posts"]:
            raw, doubt = from_post(post, account)
            title = (clean.text(post.get("caption")) or "").split("\n")[0][:120]
            if doubt:
                held.append((turn, ("Instagram", title, REVIEW, post["permalink"])))
                turn += 1
            elif raw and (account["username"], raw["start"][:10]) in taken:
                drops.append(("Instagram", title, "another post about the same day", raw["url"]))
            elif raw:
                taken.add((account["username"], raw["start"][:10]))
                events.append(raw)
    # The site shows the first 30 of these, so the accounts take turns: one busy account must not fill the list.
    return events, drops + [d for _, d in sorted(held, key=lambda h: h[0])]


def all_sources(web):
    """{source name: function returning (events, drops)}"""
    watch = json.loads((DATA / "watchlist.json").read_text(encoding="utf-8"))
    jobs = {"Eventbrite": lambda: eventbrite(web), "Meetup": lambda: meetup(web),
            "TicketsMarche": lambda: ticketsmarche(web), "TEDx": lambda: tedx(web), "GDG": lambda: gdg(web),
            "Luma": lambda: luma(web), "StayHappening": lambda: stayhappening(web),
            "dev.events": lambda: devevents(web), "Instagram": instagram, "Added by team": manual}
    for entry in watch:
        jobs["Official: " + entry["name"]] = lambda entry=entry: official(web, entry, by_hand())
    return jobs
