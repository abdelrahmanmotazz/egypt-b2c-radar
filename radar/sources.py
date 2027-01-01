"""Collect raw events. Each collector returns (events, drops); it raises if the source is unusable.

A raw event is a dict of what the page states. Anything the page does not state is None.
"""
import json
import re
import threading
import time
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import httpx
from bs4 import BeautifulSoup

from . import clean

DATA = Path(__file__).resolve().parent.parent / "data"
SITE = DATA.parent / "site"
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


LOG = threading.local()  # each source runs in its own thread and gets its own list of attempts


def note(url, how, outcome):
    if hasattr(LOG, "rows"):
        LOG.rows.append({"time": clean.now().isoformat(timespec="seconds"), "url": url, "how": how, "outcome": outcome[:160]})


class Web:
    """One polite client: checks robots.txt, waits between requests to a host, caches pages, retries."""

    def __init__(self, pause=time.sleep):
        self.client = httpx.Client(headers={"Accept-Language": "en"}, timeout=httpx.Timeout(20, connect=10))
        self.hosts, self.cache, self.guard, self.pause = {}, {}, threading.Lock(), pause

    def get(self, url):
        """Return (final_url, html)."""
        url = url.split("#")[0]
        if url in self.cache:
            return self.cache[url]
        asked = url
        for _ in range(6):
            r = self._one(url)
            if not r.is_redirect:
                break
            url = urljoin(url, r.headers["location"])
        if r.status_code in (401, 403, 405, 429):  # 405 is how Eventbrite turns servers away
            raise Blocked(f"HTTP {r.status_code} from {urlsplit(url).hostname}")
        r.raise_for_status()
        self.cache[asked] = (url, r.text)
        return self.cache[asked]

    def _one(self, url):
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https"):
            raise ValueError("not a web link")
        with self.guard:
            host = self.hosts.setdefault(parts.netloc, {"lock": threading.Lock(), "next": 0.0, "agent": AGENTS[0]})
        with host["lock"]:
            if "dead" in host:
                raise host["dead"]
            if "rules" not in host:
                r = self._try(f"{parts.scheme}://{parts.netloc}/robots.txt", host, follow_redirects=True)
                if r.status_code >= 500:
                    r.raise_for_status()
                host["rules"], host["delay"] = parse_robots(r.text if r.status_code == 200 else "")
            if not robots_allow(host["rules"], url):
                note(url, "robots.txt", "not allowed, not opened")
                raise Blocked(f"robots.txt disallows {parts.path}")
            self.pause(max(0, host["next"] - time.monotonic()))
            try:
                return self._try(url, host)
            finally:
                host["next"] = time.monotonic() + host["delay"]

    def _try(self, url, host, **options):
        """Three tries with growing waits, the last under our other name.

        Only dropped connections and server errors are retried. A refusal (robots.txt, 401, 403, 405, 429)
        is an answer: it is never argued with under another name.
        """
        for wait, agent in ((0, host["agent"]), (3, host["agent"]), (8, next(a for a in AGENTS if a != host["agent"]))):
            self.pause(wait)
            how = f"as {agent}" + (f", after {wait}s" if wait else "")
            try:
                r = self.client.get(url, headers={"User-Agent": agent}, **options)
            except httpx.TransportError as e:
                error = e
                note(url, how, f"{type(e).__name__}: {e}")
                continue
            error = None
            note(url, how, "OK" if r.status_code < 400 else f"HTTP {r.status_code}")
            if r.status_code < 500:
                host["agent"] = agent
                return r
        if error is None:
            return r
        if isinstance(error, (httpx.ConnectError, httpx.ConnectTimeout)):
            host["dead"] = error  # do not wait again for every other page of this host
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


def open_events(web, source, found, drops):
    """Open each event page; keep it only if the page's own event has a matching title.

    found: {url: listing title, or listing text that must contain the title}.
    """
    events, errors = [], 0
    for url, listed in found.items():
        try:
            final, html = web.get(url)
        except (httpx.HTTPError, Blocked) as e:
            errors += 1
            drops.append((source, listed[:80], why(e), url))
            continue
        on_page = [e for e in ld_events(soup_of(html)) if clean.similar(e["name"], listed)]
        if on_page:
            events.append(from_ld(on_page[0], final, source))
        else:
            drops.append((source, listed[:80], "event page title does not match", url))
    if found and errors == len(found):
        raise RuntimeError("no event page could be opened")
    return events


# ---------- sources ----------

def known(source):
    """{link: title} of this source's events in the last dataset. Search pages show a changing selection,
    so an event missing from them is opened again before it is let go."""
    saved = SITE / "events.json"
    rows = json.loads(saved.read_text(encoding="utf-8"))["events"] if saved.exists() else []
    return {s["url"]: e["title"] for e in rows for s in e["sources"] if s["name"] == source}


EVENTBRITE_WORDS = ["events", "student", "university", "career-fair", "hackathon", "conference", "workshop",
                    "festival", "networking", "education", "technology", "startup", "volunteer", "music", "youth"]


def eventbrite(web):
    found, drops, seen = {}, [], set()
    for word in EVENTBRITE_WORDS:
        _, html = web.get(f"https://www.eventbrite.com/d/egypt/{word}/")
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
                found[url] = e["name"]
    if not seen:
        raise RuntimeError("listing pages held no structured events; layout may have changed")
    return open_events(web, "Eventbrite", known("Eventbrite") | found, drops), drops


def meetup(web):
    found, drops = {}, []
    for city in ("cairo", "alexandria"):
        _, html = web.get(f"https://www.meetup.com/find/eg--{city}/")
        for e in ld_events(soup_of(html)):
            found[clean.canonical(str(e.get("url")))] = e["name"]
    if not found:
        raise RuntimeError("listing pages held no structured events; layout may have changed")
    return open_events(web, "Meetup", known("Meetup") | found, drops), drops


def ticketsmarche(web):
    base, kinds, drops, events = "https://www.ticketsmarche.com", {}, [], []
    _, home = web.get(base + "/")
    home = soup_of(home)
    pages = [(None, home)]
    for path in sorted({a["href"] for a in home.select('a[href^="/category/"]')}):
        _, html = web.get(base + path)
        page = soup_of(html)
        pages.append((page.title.get_text().split("|")[0].strip(), page))
    for kind, page in pages:
        for a in page.select('a[href^="/event/"]'):
            url = base + a["href"].split("#")[0]
            kinds[url] = kinds.get(url) or kind
    if not kinds:
        raise RuntimeError("no event links found; layout may have changed")
    for url, kind in kinds.items():
        try:
            final, html = web.get(url)
        except (httpx.HTTPError, Blocked) as e:
            drops.append(("TicketsMarche", url, why(e), url))
            continue
        raw = ticketsmarche_event(html, final, kind)
        if raw:
            events.append(raw)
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
    """TED's worldwide TEDx list has no country filter, but it is in date order."""
    events, drops, last = [], [], clean.window()[1].isoformat()
    for n in range(1, 60):
        _, html = web.get(f"https://www.ted.com/tedx/events?page={n}")
        data = soup_of(html).find("script", id="__NEXT_DATA__")
        rows = json.loads(data.string)["props"]["pageProps"]["directory"]["events"] if data else []
        if not rows:
            if n == 1:
                raise RuntimeError("list page held no events; layout may have changed")
            break
        for e in rows:
            if (e["venue"] or {}).get("countryName") != "Egypt":
                continue
            url = f"https://www.ted.com/tedx/events/{e['id']}"
            try:
                _, html = web.get(url)
            except (httpx.HTTPError, Blocked) as err:
                drops.append(("TEDx", e["title"], why(err), url))
                continue
            raw = tedx_event(html, url)
            if raw and clean.similar(raw["title"], e["title"]):
                events.append(raw)
            else:
                drops.append(("TEDx", e["title"], "event page title does not match", url))
        if rows[0]["beginAt"][:10] > last:
            break
    return events, drops


def tedx_event(html, url):
    data = soup_of(html).find("script", id="__NEXT_DATA__")
    e = ((json.loads(data.string)["props"]["pageProps"].get("detail") or {}).get("event")) if data else None
    if not e:
        return None
    venue = e.get("venue") or {}
    return {
        "source": "TEDx", "url": url, "title": e["title"], "description": e.get("description"),
        # TED stores midnight when no hour was given; clean.when() treats local midnight as "no time".
        "start": e["beginAt"], "end": e.get("endAt") if clean.when(e.get("endAt"))[1] else None, "venue": venue.get("name"),
        "country": venue.get("countryName"),
        "address": [venue.get("city"), venue.get("countrySubdivisionName"), venue.get("address")],
        "is_online": False, "canceled": bool(e.get("isPrivate")),
        "organizer": e.get("groupName"), "organizer_url": None, "registration_url": None,
        "price_text": None, "is_free": None, "kind": f"TEDx {e.get('licenseLabel') or ''}".strip(),
    }


def gdg(web):
    _, html = web.get("https://gdg.community.dev/chapters/")
    chapters = sorted(set(re.findall(
        r'"url": "(https://gdg\.community\.dev/[^"]+)", "city": "[^"]*", "city_name": "[^"]*", "country": "Egypt"',
        html)))
    if not chapters:
        raise RuntimeError("no Egyptian chapters found; layout may have changed")
    found, drops, failed = {}, [], 0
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
    events = open_events(web, "GDG", found, drops)
    for e in events:  # the page credits Google as organizer; the chapter is in the page heading
        e["organizer"] = gdg_chapter(web.get(e["url"])[1]) or e["organizer"]
    return events, drops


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


def page_contacts(page, url):
    """Contacts an official page links to. Personal mailboxes are left out: the dataset is public."""
    out = {}
    for a in page.find_all("a", href=True):
        href = a["href"].strip()
        if href.startswith("mailto:"):
            mail = href[7:].split("?")[0].strip().lower()
            if re.fullmatch(r"[\w.+-]+@[\w-]+\.[\w.-]+", mail) and not re.search(
                    r"@(gmail|yahoo|hotmail|outlook|live|icloud)\.", mail):
                out["email", mail] = 1
        elif re.match(r"https?://(www\.)?(facebook|instagram)\.com/[\w.-]+/?$", href):
            out[re.search(r"(facebook|instagram)\.com", href).group(1), href] = 1
    return [{"type": t, "value": v, "found_at": url} for t, v in out]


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


def all_sources(web):
    """{source name: function returning (events, drops)}"""
    watch = json.loads((DATA / "watchlist.json").read_text(encoding="utf-8"))
    jobs = {"Eventbrite": lambda: eventbrite(web), "Meetup": lambda: meetup(web),
            "TicketsMarche": lambda: ticketsmarche(web), "TEDx": lambda: tedx(web), "GDG": lambda: gdg(web),
            "Added by team": manual}
    for entry in watch:
        jobs["Official: " + entry["name"]] = lambda entry=entry: official(web, entry, by_hand())
    return jobs
