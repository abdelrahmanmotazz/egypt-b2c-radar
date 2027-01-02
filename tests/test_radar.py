"""Run: python -m pytest. Fixtures are trimmed copies of real pages saved on 1 Jan 2027."""
import base64
import csv
import hashlib
import json
import re
from datetime import datetime, timedelta
from pathlib import Path

import openpyxl
import pytest

from radar import clean, digest, instagram, run, score, sources

FIX = Path(__file__).parent / "fixtures"


@pytest.fixture(autouse=True)
def fixed_clock(monkeypatch):
    monkeypatch.setattr(clean, "now", lambda: datetime(2027, 1, 1, 19, 0, tzinfo=clean.CAIRO))


def page(name):
    return (FIX / f"{name}.html").read_text(encoding="utf-8")


def raw(**changes):
    return {"source": "Eventbrite", "url": "https://x.test/e/1", "title": "Some Event", "description": None,
            "start": "2027-02-01T10:00:00+02:00", "end": None, "venue": None, "country": "EG", "address": ["Cairo"],
            "is_online": False, "canceled": False, "organizer": "Org", "organizer_url": None,
            "registration_url": None, "price_text": None, "is_free": None, **changes}


def scored(**changes):
    return score.score(clean.row(raw(**changes)))


class FakeWeb:
    """Serves given pages instead of the internet."""
    def __init__(self, pages):
        self.pages = pages

    def get(self, url, mark=None, hours=0):
        if url not in self.pages:
            raise sources.httpx.ConnectTimeout("no such page")
        return url, self.pages[url]

    def checked_at(self, url):
        return None


# ---------- one test per bug of the old build ----------

def test_omar_is_not_march():
    assert clean.find_dates("Omar 5 2027, Summary 7 2027") == []


def test_time_is_not_a_day():
    assert clean.find_dates("07:00 March 2027") == []
    assert clean.find_dates("14 March 2027 07:00")[0]["days"] == ["2027-03-14"]


def test_alexandria_virginia_is_not_egypt():
    assert clean.reject(raw(country="US", address=["Alexandria", "VA"])) == "not in Egypt or not stated"
    assert clean.reject(raw(country=None, address=["Alexandria"])) == "not in Egypt or not stated"
    assert clean.reject(raw(country="eg", address=["Alexandria"])) is None


@pytest.mark.parametrize("bad", ["RSVP", "12 going", "45 attendees", "TBD", "Register now", "", None, "  "])
def test_page_furniture_is_not_a_title(bad):
    assert clean.reject(raw(title=bad)) == "title missing or placeholder"


def test_arabic_titles_stay_exact_and_apart():
    a, b = "ملتقى التوظيف بجامعة القاهرة", "مؤتمر الشباب والتطوع"
    rows = [clean.row(raw(title=t, url=f"https://x.test/{i}", source=f"s{i}")) for i, t in enumerate((a, b))]
    assert [r["title"] for r in clean.merge(rows)[0]] == [a, b]


@pytest.mark.parametrize("title", ["hexa beauty summit", "Egyptian Motility Summit", "Denimsandjeans Egypt 2027"])
def test_the_word_summit_does_not_score_high(title):
    assert scored(title=title)["score"] <= 4.0


# ---------- dates ----------

@pytest.mark.parametrize("text, days, end", [
    ("30 MARCH – 1 APRIL 2027", ["2027-03-30"], "2027-04-01"),
    ("25 - 26 Sep 2027", ["2027-09-25"], "2027-09-26"),
    ("February 1-3, 2027", ["2027-02-01"], "2027-02-03"),
    ("Saturday, January 30, 2027", ["2027-01-30"], None),
    ("١٥ فبراير ٢٠٢٧", ["2027-02-15"], None),
    ("من 10 - 12 أبريل 2027", ["2027-04-10"], "2027-04-12"),
])
def test_dates_with_a_year(text, days, end):
    assert clean.find_dates(text) == [{"days": days, "end": end}]


def test_a_date_without_a_year_is_not_guessed_on_normal_pages():
    assert clean.find_dates("Jan 29") == [] and clean.find_dates("31 February 2027") == []


def test_yearless_shop_dates():
    day = lambda s, check="": [d["days"] for d in clean.find_dates(s, yearless=True, check=check)]
    assert day("Jan 21,22 and 23") == [["2027-01-21", "2027-01-22", "2027-01-23"]]
    assert day("31 Dec & 7 Jan") == [["2026-12-31"], ["2027-01-07"]]
    assert day("Jan 29", "Friday, January 29") == [["2027-01-29"]]
    assert day("Jan 29", "Thursday, January 29") == []  # that was 2026


def test_window_edges():
    assert clean.window()[1].isoformat() == "2027-07-01"
    reason = lambda **k: clean.reject(raw(**k))
    assert reason(start="2027-07-01") is None
    assert reason(start="2027-07-02") == "beyond 6 months"
    assert reason(start="2026-12-31") == "already over"
    assert reason(start="2026-12-30", end="2027-01-02") is None  # still running
    assert reason(start="2027-01-01T10:00", end="2027-01-01T12:00") == "already over"
    assert reason(start="2016-07-01", end="2030-01-01") == "runs over 90 days, not an event"  # a membership sale
    assert reason(start=None) == "no exact date" and reason(start="soon") == "date not readable"


# ---------- real pages ----------

def test_eventbrite_page():
    e = clean.row(sources.from_ld(sources.ld_events(sources.soup_of(page("eventbrite_event")))[0], "https://e.test/1", "Eventbrite"))
    assert e["title"] == "EDUGATE Cairo 20th Edition – International Universities Fair"
    assert (e["start"], e["end"], e["city"]) == ("2027-02-01T10:00+02:00", "2027-02-03T20:00+02:00", "Cairo")
    assert e["is_free"] and e["price_text"] == "Free" and e["footfall"] is None


def test_eventbrite_page_typed_social_interaction():
    assert [e["name"] for e in sources.ld_events(sources.soup_of(page("eventbrite_social")))] == [
        "THIS IS YOUR SIGN. EGYPT IS CALLING."]


def test_listing_link_must_lead_to_the_same_title():
    web, drops = FakeWeb({"https://m.test/1": page("meetup_event")}), []
    assert sources.open_events(web, "Meetup", {"https://m.test/1": "Inspire Toastmasters Club Meeting"}, drops)
    assert not sources.open_events(web, "Meetup", {"https://m.test/1": "Hackathon Cairo"}, drops)
    assert drops[0][2] == "event page title does not match"


@pytest.mark.parametrize("name, title, start, more", [
    ("tm_one_date", "Disco Misr X Greek Campus", "2027-01-29T20:00", []),
    ("tm_many_dates", "Mohamed Fawzi's Play", "2027-01-02T21:00",
     ["2027-01-07", "2027-01-08", "2027-01-09", "2027-01-14", "2027-01-16"]),
    ("tm_two_months", "Box El 3eela", "2027-01-07T20:00", []),
])
def test_ticketsmarche_pages(name, title, start, more):
    e = sources.ticketsmarche_event(page(name), "https://t.test/1", "Concerts")
    assert (e["title"], e["start"], e["more_days"], e["country"]) == (title, start, more, "Egypt")


def test_tedx_page():
    e = clean.row(sources.tedx_event(page("tedx_event"), "https://www.ted.com/tedx/events/70167"))
    assert (e["title"], e["start"], e["has_time"], e["city"]) == ("TEDxECU", "2027-06-28", False, "Cairo")


def test_gdg_chapter_pages():
    assert sources.gdg_upcoming(page("gdg_chapter")) == {}  # only past events
    found, drops = sources.gdg_upcoming(page("gdg_upcoming")), []
    link = "https://gdg.community.dev/events/details/google-gdg-alexandria-presents-alexandria-devfest-2026/"
    assert len(found) == 3 and link in found  # the links only say "View details"
    event = sources.open_events(FakeWeb({link: page("gdg_event")}), "GDG", {link: found[link]}, drops)[0]
    assert event["title"] == "Alexandria DevFest 2026" and event["start"].startswith("2027-01-23") and drops == []
    assert sources.gdg_chapter(page("gdg_event")) == "GDG Alexandria"


def test_stayhappening_opens_only_student_events(monkeypatch):
    monkeypatch.setattr(sources, "known", lambda source: {})
    def event(name, slug, country="EG"):
        return {"@type": "Event", "name": name, "url": f"https://stayhappening.com/e/{slug}", "startDate": "2027-02-01T10:00:00+02:00",
                "location": {"@type": "place", "name": "Hall", "address": {"addressLocality": "Cairo", "addressCountry": country}},
                "organizer": [{"name": "Cairo University"}]}
    html = lambda *events: f'<script type="application/ld+json">{json.dumps(events)}</script>'
    fair = event("Cairo Career Fair", "fair")
    pages = {f"https://stayhappening.com/{p}": html() for p in sources.STAYHAPPENING_PAGES}
    with pytest.raises(RuntimeError):
        sources.stayhappening(FakeWeb(pages))
    pages["https://stayhappening.com/cairo"] = html(fair, event("Cairo Career Fair", "fair-again"), event("AI Agents Course", "course"), event("دورات اجازة نصف العام", "ar"),
                                                    event("White Desert Safari", "tour"), event("Career Fair", "abroad", "US"))
    pages["https://stayhappening.com/e/fair"] = pages["https://stayhappening.com/e/fair-again"] = html(fair)
    events, drops = sources.stayhappening(FakeWeb(pages))  # a page it should not open would be a drop that "did not open"
    assert [e["title"] for e in events] == ["Cairo Career Fair"]
    assert [d[2] for d in drops] == ["not a student event, or a paid course"] * 3 + ["not in Egypt or not stated", "listed twice"]


def test_an_olympiad_is_a_youth_event():
    assert scored(title="الأولمبياد المصري للذكاء الاصطناعي 2027")["category"] == "Hackathon or youth summit"


def test_devevents_gives_days_without_an_hour(monkeypatch):
    monkeypatch.setattr(sources, "known", lambda source: {})
    def page_of(*names):
        return '<script type="application/ld+json">' + json.dumps([{"@type": "EducationEvent", "name": n, "url": f"https://dev.events/conferences/{n[:3]}",
            "startDate": "2027-04-16T00:00:00.000+00:00", "endDate": "2027-04-17T00:00:00.000+00:00",
            "location": {"@type": "Place", "name": f"Cairo, {c}", "address": {"addressLocality": "Cairo", "addressRegion": c}}}
            for n, c in names]) + "</script>"
    pages = {"https://dev.events/AF/EG": page_of(("KCD Cairo 2027", "Egypt"), ("Elsewhere Conf", "Illinois"))}
    pages["https://dev.events/conferences/KCD"] = page_of(("KCD Cairo 2027", "Egypt"))
    events, drops = sources.devevents(FakeWeb(pages))
    row = clean.row(events[0])
    assert (row["title"], row["start"], row["end"], row["has_time"], row["city"]) == ("KCD Cairo 2027", "2027-04-16", "2027-04-17", False, "Cairo")
    assert len(events) == 1 and [d[2] for d in drops] == ["not in Egypt or not stated"]


def test_same_words_in_another_order_are_one_event():
    assert clean.similar("DevFest Alexandria 2026", "Alexandria DevFest 2026")
    assert not clean.similar("DevFest Alexandria 2026", "DevFest Cairo 2026") and not clean.similar(None, None)


def test_stayhappening_never_leads_a_merged_event():
    out, merged = clean.merge(rows({"source": "StayHappening", "url": "https://a.test/1"}, {"source": "TicketsMarche"}))
    assert merged == 1 and out[0]["sources"][0]["name"] == "TicketsMarche"


def official(name, url):
    pages = {url: page(name)}
    for n in (94, 120, 122):
        pages[f"https://edugate-eg.com/events/{n}"] = page(name) + "EDU GATE Cairo 20th Edition"
    return sources.official(FakeWeb(pages), {"name": name, "url": url, "flagship": True})[0]


def test_official_pages():
    fairs = official("official_edugate", "https://edugate-eg.com/")
    assert "EDU GATE Cairo 20th Edition" in [e["title"] for e in fairs]
    assert fairs[0]["footfall"] == {"number": 45000, "source": "https://edugate-eg.com/"}
    assert [e["start"][:10] for e in official("official_techne", "https://technesummit.com/2027")] == ["2027-09-25", "2027-10-02"]
    month = official("official_month_only", "https://egyptcareersummit.com/")[0]
    assert month["start"] is None and month["when_text"] == "April 2027"


def test_official_page_without_structured_data():
    e = official("official_dreamin", "https://www.cairodreamin.com/")[0]
    assert (e["title"], e["start"]) == ("CAIRO DREAMIN", "2027-01-30")  # its page title is "Home - Welcome To CAIRO DREAMIN"
    assert e["footfall"] is None  # the page prints "January 30, 2027 | ATTENDEES | 0"
    assert clean.city_of(e["address"]) == "Cairo"


def test_official_list_takes_only_named_events_with_a_stated_day():
    """ITIDA lists its webinars and its job fairs on one page. Dates on both pages are written the way it writes them."""
    box = '<div><h4><a href="../Pages/{0}.aspx">{1}</a></h4><h5>Start Date : {2}</h5><h5>End Date : {2}</h5></div>'
    url, at = "https://itida.gov.eg/Events/Pages/default.aspx", "https://itida.gov.eg/Events/Pages/"
    fair = "<p>Start Date</p><p>: 15/2/2027 09:00 AM</p><p>End Date</p><p>: 15/2/2027 04:00 PM</p><p>Location</p><p>: {}</p><p>Category</p><p>: Employment fair</p>"
    pages = {url: box.format("23", "23rd ITIDA Employment Fair", "15 Feb 2027") + box.format("24", "24th ITIDA Employment Fair", "20 Mar 2027")
             + box.format("22", "22nd ITIDA Employment Fair", "30 Sep 2026") + box.format("w", "Webinar Design", "20 Feb 2027"),
             at + "23.aspx": fair.format("Silicon Waha, Borg El Arab, Alexandria"), at + "24.aspx": "<p>Soon</p>"}
    entry = {"name": "ITIDA Employment Fair", "url": url, "only": "Employment Fair", "organizer": "ITIDA"}
    events, drops = sources.official(FakeWeb(pages), entry)
    assert [(e["title"], e["start"], e["end"], e["is_online"]) for e in events] == [("23rd ITIDA Employment Fair", "2027-02-15T09:00:00", "2027-02-15T16:00:00", False)]
    assert [d[2] for d in drops] == ["no start date on its page"]
    row = score.score(clean.row(events[0]))
    assert (row["category"], row["city"], row["start"][:16], row["has_time"]) == ("Career fair", "Alexandria", "2027-02-15T09:00", True)
    pages[at + "23.aspx"] = fair.format("Online")
    assert sources.official(FakeWeb(pages), entry)[0][0]["is_online"]
    with pytest.raises(RuntimeError):
        sources.official(FakeWeb({url: "<p>moved</p>"}), entry)


def test_yearly_totals_are_not_event_attendance():
    assert clean.footfall("More than 425,000 visitors attend our events annually") is None
    assert clean.footfall("68,000+ | attendees") == 68000


@pytest.mark.parametrize("junk", [{"x": 1}, [], 7, ["a", {"b": 2}], None])
def test_malformed_structured_data_never_crashes(junk):
    good = {"name": "Cairo Hackathon", "startDate": "2027-02-01", "location": {"address": {"addressCountry": "EG"}}}
    for key in ("name", "startDate", "endDate", "location", "organizer", "offers", "description", "eventStatus"):
        e = sources.from_ld({**good, key: junk}, "https://x.test/1", "s")
        if clean.reject(e) is None:
            score.score(clean.row(e))
    for key in ("addressCountry", "addressLocality", "streetAddress"):
        clean.reject(sources.from_ld({**good, "location": {"name": junk, "address": {key: junk}}}, "https://x.test/1", "s"))


def test_hour_in_a_foreign_time_zone_is_not_claimed():
    place = {"name": "N", "location": {"address": {"addressCountry": "EG"}}}
    e = clean.row(sources.from_ld({**place, "startDate": "2027-04-02T20:00:00-07:00", "endDate": "2027-04-11T12:00:00-07:00"}, "https://x.test/1", "s"))
    assert (e["start"], e["end"], e["has_time"]) == ("2027-04-02", "2027-04-11", False) and "-07:00" in e["when_text"]
    e = clean.row(sources.from_ld({**place, "startDate": "2027-09-25T06:00:00+00:00"}, "https://x.test/1", "s"))
    assert e["start"] == "2027-09-25T09:00+03:00"


def test_tedx_midnight_end_is_not_an_extra_day():
    html = page("tedx_event").replace('"endAt": "2027-06-27T21:00:00Z"', '"endAt": "2027-06-28T21:00:00Z"')
    assert "2027-06-28T21" in html and clean.row(sources.tedx_event(html, "https://t.test/1"))["end"] is None


# ---------- politeness ----------

def test_robots_wildcards():
    rules, _ = sources.parse_robots((FIX / "meetup_robots.txt").read_text(encoding="utf-8"))
    assert not sources.robots_allow(rules, "https://www.meetup.com/find/?location=eg--Cairo&source=EVENTS")
    assert sources.robots_allow(rules, "https://www.meetup.com/find/eg--cairo/")
    rules, delay = sources.parse_robots("User-agent: A\nUser-agent: *\nDisallow: /x\nAllow: /x/ok\nCrawl-delay: 2\n\nUser-agent: B\nDisallow: /")
    assert delay == 2 and sources.robots_allow(rules, "https://a.test/x/ok") and not sources.robots_allow(rules, "https://a.test/x/no")


# ---------- merging ----------

def rows(*changes):
    return [clean.row(raw(**{"url": f"https://x.test/{i}", "source": f"s{i}", **c})) for i, c in enumerate(changes)]


def test_same_event_on_two_sites_is_one_row():
    out, merged = clean.merge(rows({"title": "EDU GATE Alexandria 9th Edition (Hilton Green Plaza)", "address": ["Alexandria"]},
                                   {"title": "EDUGATE Alexandria 2027 – International Universities Fair", "address": ["Alexandria"]}))
    assert merged == 1 and len(out[0]["sources"]) == 2


def test_different_events_stay_apart():
    assert clean.merge(rows({"title": "Techne Summit 2027"}, {"title": "Techne Summit 2027", "address": ["Alexandria"]}))[1] == 0
    assert clean.merge(rows({"title": "Casting Call Créateurs – Fashion Week", "source": "s"},
                            {"title": "Casting Call Mannequins – Fashion Week", "source": "s"}))[1] == 0
    assert clean.merge(rows({"title": "Python Workshop Day 1"}, {"title": "Python Workshop Day 2", "start": "2027-02-02"}))[1] == 0


def test_repeating_meetup_is_one_row_with_more_dates():
    out, _ = clean.merge(rows(*[{"title": "Toastmasters", "start": d} for d in ("2027-01-20", "2027-01-06", "2027-01-13")]))
    assert len(out) == 1 and out[0]["start"] == "2027-01-06" and out[0]["more_dates"] == ["2027-01-13", "2027-01-20"]


def test_city_comes_from_the_title_when_the_address_names_none():
    e = clean.row(raw(title="EDU GATE Cairo 20th Edition", address=[None, None, "Al Manara Conference Center"]))
    assert e["city"] == "Cairo"
    # The address always wins over the title.
    assert clean.row(raw(title="2 Days from Cairo", address=["Farafra"]))["city"] == "New Valley"


def test_a_road_named_after_alexandria_is_not_alexandria():
    porto = "Km 105 Alexandria–Marsa Matrouh Road, El Alamein, Marsa Matrouh Governorate"
    assert clean.city_of([porto, "Porto Marina - M Hotels"]) == "North Coast"
    assert clean.city_of(["37 Sidi Metwally, Al Attarin, Alexandria Governorate"]) == "Alexandria"


@pytest.mark.parametrize("venue", ["TBD", "tba", "To be announced"])
def test_placeholder_venue_is_not_stated(venue):
    assert clean.row(raw(venue=venue))["venue"] is None


# ---------- scoring ----------

@pytest.mark.parametrize("changes, kind, value", [
    ({"title": "Cairo Career Fair", "description": "For students", "is_free": True}, "Career fair", 8.9),
    ({"title": "ملتقى التوظيف", "organizer": "جامعة القاهرة"}, "Career fair", 8.8),
    ({"title": "Annual Conference", "organizer": "Cairo University"}, "University conference", 8.7),
    ({"title": "Alexandria DevFest 2026", "organizer": "GDG Alexandria"}, "Student activity", 7.6),
    ({"title": "Cairo Hackathon"}, "Hackathon or youth summit", 8.0),
    ({"title": "Inspire Toastmasters Club Meeting"}, "Language and culture", 6.6),
    ({"title": "Dental Conference", "organizer": "Students Union"}, "Student-run medical", 6.8),
    ({"title": "White Desert Camping Tour", "description": "For students", "is_free": True}, "Tour, kids or private", 1.8),
    ({"title": "Sahara Summit"}, "General", 4.2),
    ({"title": "EduTech Egypt Summit 2027", "is_free": True, "description": "International fair and forum for "
      "technological education, vocational training and career paths. Free entry."}, "Education or career summit", 6.8),
    ({"title": "Medical Education Summit"}, "Medical or B2B", 3.0),
    ({"title": "Core Team Launch & Planning Meeting", "organizer": "AWS SBG at The Egyptian Chinese Univ"}, "Tour, kids or private", 1.5),
    ({"title": "Ready to bring AI into your teaching?", "organizer": "MIU Misr International University",
      "description": "Regional Pharmacy Faculty Development Workshop"}, "Medical or B2B", 3.2),
    ({"title": "FRANCESCO CAVESTRI TRIO", "organizer": "Italian Cultural Institute in Cairo", "description": "Italian pianist and composer"}, "Music and festival", 5.8),
    ({"title": "Conversation evening", "organizer": "Italian Cultural Institute in Cairo"}, "Language and culture", 6.6),
])
def test_types(changes, kind, value):
    e = scored(**changes)
    assert (e["category"], e["score"]) == (kind, value)


def test_venue_never_decides_the_type():
    assert scored(title="Board games night", venue="Cairo University Career Fair Hall", address=["Medical Campus, Cairo"])["category"] == "General"


def test_flagship_only_from_watchlist_and_capped():
    assert scored(title="Techne Summit flagship")["category"] == "General"
    e = scored(title="Techne", flagship=True, is_free=True, description="for students", organizer="X University",
               footfall={"number": 68000, "source": "s"})
    assert e["score"] == 9.8 and e["priority"] == "High"


def test_known_event_missing_from_the_listing_is_opened_again(tmp_path, monkeypatch):
    # Eventbrite's search shows a changing selection, so "not listed today" does not mean "gone".
    url = "https://www.eventbrite.com/e/edugate-cairo-20th-edition-international-universities-fair-tickets-2002891200497"
    known = clean.row(raw(title="EDUGATE Cairo 20th Edition – International Universities Fair", url=url))
    (tmp_path / "events.json").write_text(json.dumps({"events": [known]}), encoding="utf-8")
    monkeypatch.setattr(sources, "SITE", tmp_path)
    lists = {f"https://www.eventbrite.com/d/egypt/{w}/": page("eventbrite_social") for w in sources.EVENTBRITE_WORDS}
    titles = lambda pages: [e["title"] for e in sources.eventbrite(FakeWeb({**lists, **pages}))[0]]
    assert known["title"] in titles({url: page("eventbrite_event"), **{u: page("eventbrite_social") for u in SOCIAL}})
    assert known["title"] not in titles({u: page("eventbrite_social") for u in SOCIAL})


SOCIAL = ["https://www.eventbrite.com/e/this-is-your-sign-egypt-is-calling-tickets-2004936787904"]


# ---------- when a source fails ----------

def server(answers, seen=None):
    """A Web whose network is a function: answers(request) -> response, or raises."""
    web = sources.Web(pause=lambda seconds: None)

    def handle(request):
        if seen is not None:
            seen.append((request.url.path, request.headers["user-agent"]))
        return answers(request)
    web.client = sources.httpx.Client(transport=sources.httpx.MockTransport(handle))
    return web


def reply(code=200, text="ok"):
    return sources.httpx.Response(code, text=text)


def test_retry_then_other_name_then_success():
    def answers(request):
        if "Mozilla" not in request.headers["user-agent"]:
            raise sources.httpx.RemoteProtocolError("dropped")
        return reply(text="" if request.url.path == "/robots.txt" else "page")
    sources.LOG.rows = []
    assert server(answers).get("https://x.test/a")[1] == "page"
    assert [r["outcome"] for r in sources.LOG.rows][:2] == ["RemoteProtocolError: dropped"] * 2
    assert sources.LOG.rows[-1]["outcome"] == "OK"


def test_temporary_server_error_is_retried():
    seen = []
    web = server(lambda r: reply(text="") if r.url.path == "/robots.txt" else reply(503 if len(seen) < 3 else 200, "fine"), seen)
    assert web.get("https://x.test/a")[1] == "fine"


def test_a_waiting_page_is_a_refusal_not_an_empty_site():
    web = server(lambda r: reply(text="") if r.url.path == "/robots.txt" else reply(202, "one moment"))
    with pytest.raises(sources.Blocked):
        web.get("https://x.test/a")


@pytest.mark.parametrize("robots, page_code", [("User-agent: *\nDisallow: /", 200), ("", 403), ("", 405), ("", 429)])
def test_a_site_that_says_no_is_not_asked_again(robots, page_code):
    seen = []
    web = server(lambda r: reply(text=robots) if r.url.path == "/robots.txt" else reply(page_code), seen)
    with pytest.raises(sources.Blocked):
        web.get("https://x.test/a")
    assert len([p for p, _ in seen if p == "/a"]) <= 1 and len({agent for _, agent in seen}) == 1


@pytest.mark.parametrize("code, error, note", [
    (503, None, "x.test: HTTP 503"), (None, "ConnectTimeout", "x.test: did not answer"), (None, "ConnectError", "x.test: could not connect")])
def test_failure_note_is_readable(code, error, note):
    """The site shows this to the team, so no Python error names and no help links."""
    def answers(request):
        if error:
            raise getattr(sources.httpx, error)("timed out")
        return reply(text="") if request.url.path == "/robots.txt" else reply(code)
    _, (status,), _ = run.collect({"Meetup": lambda: server(answers).get("https://x.test/a")})
    assert (status["status"], status["note"]) == ("Failed", note)


def test_dead_host_is_tried_once_per_run():
    def dead(request):
        raise sources.httpx.ConnectTimeout("timed out")
    seen = []
    web = server(dead, seen)
    for path in "ab":
        with pytest.raises(sources.httpx.ConnectTimeout):
            web.get("https://x.test/" + path)
    assert len(seen) == 3


RISEUP = {"name": "RiseUp Summit", "url": "https://r.test/", "flagship": True}
SEEN = {"fallback_for": "RiseUp Summit", "proof": "Announcement post", "url": "https://tickets.r.test/",
        "title": "RiseUp Summit 2027", "start": "2027-04-08T12:00", "end": "2027-04-10", "country": "EG"}


def outcome(pages, entry, by_hand=()):
    raws, statuses, drops = run.collect({"Official: " + entry["name"]: lambda: sources.official(FakeWeb(pages), entry, by_hand)})
    return run.build(raws, {}, statuses, drops)[0]


def test_alternate_official_address_comes_before_announcements():
    data = outcome({"https://technesummit.com/2027": page("official_techne")},
                   {"name": "Techne", "url": "https://dead.test/", "alternates": ["https://technesummit.com/2027"], "flagship": True})
    assert data["sources"][0]["status"] == "OK" and len(data["horizon"]) == 2


def test_unreachable_site_falls_back_to_its_announcement():
    data = outcome({}, RISEUP, [SEEN])
    e, s = data["events"][0], data["sources"][0]
    assert (e["title"], e["start"][:10], e["end"], e["city"]) == ("RiseUp Summit 2027", "2027-04-08", "2027-04-10", None)
    assert e["proof"]["kind"] == "Announcement post" and e["proof"]["url"] == "https://tickets.r.test" and e["is_flagship"]
    assert (s["status"], s["count"]) == ("Announcement", 1) and "did not answer" in s["note"]


def test_only_the_first_announcement_is_used():
    press = "<p>RiseUp Summit in Egypt, 8-10 April 2027</p>"
    data = outcome({"https://p.test/1": press}, {**RISEUP, "announcements": ["https://p.test/1"]}, [SEEN])
    assert [e["event_url"] for e in data["events"]] == ["https://tickets.r.test"]


def test_no_announcement_means_failed_and_nothing_invented():
    data = outcome({}, RISEUP, [{**SEEN, "fallback_for": "Other"}])
    assert data["events"] == [] and data["sources"][0]["status"] == "Failed" and "did not answer" in data["sources"][0]["note"]


def test_announcement_of_a_past_edition_is_not_reused(monkeypatch):
    entry = {"name": "ASU Career Expo", "aka": ["الملتقى التوظيفي"], "url": "https://dead.test/", "announcements": ["https://p.test/1"]}
    data = outcome({"https://p.test/1": page("press_asu_2026")}, entry)
    assert data["events"] == [] and data["sources"][0]["status"] == "Failed"
    # The same article was good proof while that edition was still ahead.
    monkeypatch.setattr(clean, "now", lambda: datetime(2026, 4, 1, tzinfo=clean.CAIRO))
    e = outcome({"https://p.test/1": page("press_asu_2026")}, entry)["events"][0]
    assert (e["start"], e["proof"]["kind"]) == ("2026-04-07", "Announcement post")


def announced(text):
    return sources.announced(f"<p>{text}</p>", "https://p.test/1", RISEUP)


def test_announcement_date_must_stand_beside_the_name():
    e = announced("Published 3 January 2027.</p><p>RiseUp Summit 2027 takes place in Cairo, Egypt on 8-10 April 2027.")
    assert (e["title"], e["start"], e["end"]) == ("RiseUp Summit 2027", "2027-04-08", "2027-04-10")
    assert announced("Published 3 January 2027.</p><p>RiseUp Summit returns to Egypt soon.") is None
    assert announced("RiseUp Summit in Egypt: 8 April 2027.</p><p>RiseUp Summit: 9 May 2027.") is None  # which one?


# ---------- whole run ----------

def status(name, state="OK"):
    return {"name": name, "status": state, "count": 0, "checked_at": None, "note": None}


def test_failed_source_keeps_its_events_for_a_week():
    old = run.build([raw()], {}, [status("Eventbrite")], [])[0]
    again = lambda data, state: run.build([], data, [status("Eventbrite", state)], [])[0]["events"]
    assert len(again(old, "Failed")) == 1
    assert again(old, "OK") == []  # the site answered and no longer lists it
    assert again(old, "Failed")[0]["is_last_seen"] and not old["events"][0].get("is_last_seen")
    old["events"][0]["last_seen"] = (clean.now() - timedelta(days=8)).isoformat()
    assert again(old, "Failed") == []


def test_reason_when_a_page_does_not_open():
    request = sources.httpx.Request("GET", "https://x.test/")
    error = lambda code: sources.httpx.HTTPStatusError("x", request=request, response=sources.httpx.Response(code))
    assert sources.why(sources.httpx.ConnectTimeout("x")) == "page did not open: ConnectTimeout"
    assert sources.why(error(503)) == "page did not open: HTTPStatusError"
    assert sources.why(error(404)) == "page is gone (HTTP 404)"


def test_one_page_that_did_not_open_keeps_its_event_unless_gone():
    old = run.build([raw()], {}, [status("Eventbrite")], [])[0]
    after = lambda why: run.build([], old, [status("Eventbrite")], [("Eventbrite", "t", why, "https://x.test/e/1")])[0]["events"]
    assert after("page did not open: ConnectTimeout")[0]["is_last_seen"]
    assert after("page is gone (HTTP 404)") == []


def test_one_broken_source_does_not_stop_the_others():
    def broken():
        raise RuntimeError("layout changed")
    raws, statuses, _ = run.collect({"A": broken, "B": lambda: ([raw()], [])})
    assert len(raws) == 1 and [s["status"] for s in statuses] == ["Failed", "OK"]


def test_first_seen_survives_and_far_flagship_goes_to_horizon():
    old = run.build([raw()], {}, [status("Eventbrite")], [])[0]
    old["events"][0]["first_seen"] = "2026-12-01T10:00+02:00"
    data, drops, _ = run.build([raw(), raw(url="https://x.test/2", start="2027-09-25", flagship=True),
                                raw(url="https://x.test/3", start="2027-09-25")], old, [status("Eventbrite")], [])
    assert data["events"][0]["first_seen"] == "2026-12-01T10:00+02:00"
    assert len(data["events"]) == len(data["horizon"]) == 1 and drops[0][2] == "beyond 6 months"


def test_files_agree_and_formulas_are_disarmed(tmp_path):
    data = run.build([raw(title='=HYPERLINK("http://evil.test","x")', description="<img src=x onerror=alert(1)>hi"),
                      raw(url="https://x.test/2", title="مؤتمر الشباب")], {}, [status("Eventbrite")], [])[0]
    assert run.audit(data) == []
    run.write(data, tmp_path)
    with open(tmp_path / "events.csv", encoding="utf-8-sig", newline="") as f:
        table = list(csv.reader(f))
    sheet = openpyxl.load_workbook(tmp_path / "events.xlsx").active
    saved = json.loads((tmp_path / "events.json").read_text(encoding="utf-8"))["events"]
    assert len(saved) == len(table) - 1 == sheet.max_row - 1 == 2
    titles = {r[2] for r in table[1:]}
    assert titles == {"مؤتمر الشباب", "'=HYPERLINK(\"http://evil.test\",\"x\")"}
    assert all(c.data_type != "f" for line in sheet for c in line)
    assert "<img" not in json.dumps(saved)


def test_audit_catches_bad_rows():
    data = run.build([raw()], {}, [status("Eventbrite")], [])[0]
    data["events"].append({**data["events"][0], "title": "RSVP", "start": "2026-01-01", "end": None})
    assert len(run.audit(data)) >= 3


# ---------- automation: changes since the last run, adding by hand, email ----------

SENT = {"title": "Youth Forum", "url": "https://www.facebook.com/events/1434012048649700/?ref=feed", "start": "2027-02-10T18:00",
        "place": "Cairo University", "address": "Giza", "organizer": "Student Union", "in_egypt": True}


def dataset():
    return run.build([raw()], {}, [status("Eventbrite"), status("Added by team", "Empty")], [])[0]


def test_new_and_removed_are_counted_against_the_last_dataset(monkeypatch):
    monkeypatch.setenv("GITHUB_RUN_ID", "77")
    old = dataset()
    data = run.build([raw(url="https://x.test/2", title="Other"), raw(url="https://x.test/3", title="Third one")], old, [status("Eventbrite")], [])[0]
    assert data["run"]["id"] == "77" and (data["run"]["new"], data["run"]["removed"]) == (2, 1)
    assert len(old["events"]) + 2 - 1 == len(data["events"])


def test_event_that_only_changed_its_link_is_not_new():
    old = run.build([raw(source="Announcement: RiseUp Summit", url="https://tickets.x.test/", title="RiseUp Summit 2027", address=[None],
                         flagship=True)], {}, [status("Official: RiseUp Summit", "Announcement")], [])[0]
    old["events"][0]["first_seen"] = "2026-12-01T10:00+02:00"
    data = run.build([raw(source="Official: RiseUp Summit", url="https://x.test/riseup", title="RiseUp Summit 2027", start="2027-02-01",
                          address=[None], flagship=True)], old, [status("Official: RiseUp Summit")], [])[0]
    assert (data["run"]["new_ids"], data["run"]["removed"], len(data["events"])) == ([], 0, 1)
    assert data["events"][0]["first_seen"] == "2026-12-01T10:00+02:00" and digest.compose(data, "") is None


def summits(monkeypatch, today, old, state="OK"):
    """Two summits on one official page, as Techne lists Cairo and Alexandria."""
    monkeypatch.setattr(clean, "now", lambda: datetime.fromisoformat(today + "T09:00:00+02:00"))
    one = lambda city, start: raw(source="Official: Techne Summit", url="https://x.test/2027", title=f"Techne Summit {city} 2027",
                                  start=start, address=[city], organizer=None, flagship=True)
    found = [one("Cairo", "2027-09-25"), one("Alexandria", "2027-10-02")] if state == "OK" else []
    return run.build(found, old, [status("Official: Techne Summit", state)], [])[0]


def test_two_events_on_one_page_stay_two_events(monkeypatch):
    far = summits(monkeypatch, "2027-01-10", {})
    ids = [e["id"] for e in far["horizon"]]
    assert len(set(ids)) == 2
    assert len(summits(monkeypatch, "2027-01-11", far, "Failed")["horizon"]) == 2
    half = summits(monkeypatch, "2027-03-27", far)
    both = summits(monkeypatch, "2027-04-02", half)
    assert run.audit(both) == [] and sorted(e["id"] for e in both["events"]) == sorted(ids)
    assert half["run"]["new_ids"] == ids[:1] and both["run"]["new_ids"] == ids[1:]  # each is announced once, on its own day
    assert summits(monkeypatch, "2027-04-03", both)["run"]["new_ids"] == []


def test_added_event_cannot_reuse_the_page_of_a_listed_one():
    data, _ = run.add({**SENT, "url": "https://x.test/e/1"}, dataset(), [])
    assert any("duplicate id" in p for p in run.audit(data))


def test_forced_failure_shows_as_failed(monkeypatch):
    monkeypatch.setenv("FAIL_SOURCE", "Meetup")
    _, statuses, _ = run.collect({"Meetup": lambda: ([raw()], []), "TEDx": lambda: ([raw()], [])})
    assert [s["status"] for s in statuses] == ["Failed", "OK"] and "on purpose" in statuses[0]["note"]


def test_added_event_joins_the_dataset_and_a_second_send_corrects_it():
    data, rows = run.add(SENT, dataset(), [])
    assert run.audit(data) == [] and data["run"]["new"] == 1 and len(data["events"]) == 2
    mine = next(e for e in data["events"] if e["title"] == "Youth Forum")
    assert mine["event_url"] == "https://www.facebook.com/events/1434012048649700"
    assert mine["proof"]["kind"] == "Added by team" and mine["city"] == "Giza" and mine["start"] == "2027-02-10T18:00+02:00"
    assert next(s for s in data["sources"] if s["name"] == "Added by team")["count"] == 1
    fixed, rows = run.add({**SENT, "start": "2027-02-11T18:00"}, data, rows)
    assert len(rows) == 1 and len(fixed["events"]) == 2 and fixed["run"]["new"] == 0
    with pytest.raises(ValueError, match="already"):
        run.add({**SENT, "start": "2027-02-11T18:00"}, fixed, rows)


@pytest.mark.parametrize("change, why", [
    ({"url": "javascript:alert(1)"}, "https"), ({"url": "http://x.test/e"}, "https"), ({"url": "https://a@evil.test/e"}, "https"),
    ({"url": "https://x.test/"}, "home page"), ({"url": None}, "https"), ({"title": ["x"]}, "not text"), ({"title": "RSVP"}, "title"),
    ({"in_egypt": False}, "not in Egypt"), ({"start": "2026-12-01"}, "over"), ({"start": "2027-12-01"}, "6 months"), ({"start": "soon"}, "date")])
def test_bad_additions_are_refused(change, why):
    with pytest.raises(ValueError, match=why):
        run.add({**SENT, **change}, dataset(), [])


def test_link_keeps_what_the_page_needs_and_loses_tracking():
    data, _ = run.add({**SENT, "url": "https://x.test/page?id=5&utm_source=a&fbclid=b"}, dataset(), [])
    assert "https://x.test/page?id=5" in {e["event_url"] for e in data["events"]}


def test_digest_only_for_new_events_from_8_5():
    data = dataset()
    event = data["events"][0]
    event["score"] = 8.5
    assert "1 new event scoring" in digest.compose(data, "https://s.test/")["Subject"]
    assert digest.compose({**data, "run": {"new_ids": []}}, "") is None
    event["score"] = 8.4
    assert digest.compose(data, "") is None


def test_weekly_digest_lists_the_last_days_to_pitch():
    data = dataset()
    event = data["events"][0]
    data["run"] = {"new_ids": []}
    data["generated_at"] = "2027-01-03T06:20:00+02:00"  # a Sunday
    event.update(score=8.2, is_online=False, start="2027-01-20T10:00:00+02:00", city="Cairo")
    event["organizer"] = {"name": "CWMUN", "contacts": [{"type": "instagram", "value": "https://www.instagram.com/x/"}, {"type": "email", "value": "a@x.test"}]}
    data["events"] = [event]
    assert digest.compose(data, "https://s.test/") is None
    mail = digest.compose(data, "https://s.test/", weekly=True)
    assert mail["Subject"] == "Egypt B2C RADAR: 1 pitch due this week"
    body = mail.get_content()
    assert "By Wednesday 6 January" in body and "Write to: a@x.test" in body and f"https://s.test/?e={event['id']}" in body
    event["organizer"]["contacts"] = []
    assert "No contact yet" in digest.compose(data, "", weekly=True).get_content()
    for change in ({"score": 5.9}, {"is_online": True}, {"start": "2027-01-16T10:00:00+02:00"}, {"start": "2027-01-25T10:00:00+02:00"}):
        assert digest.compose({**data, "events": [{**event, **change}]}, "", weekly=True) is None
    assert digest.is_sunday_morning(data)
    for other in ("2027-01-03T18:20:00+02:00", "2027-01-04T06:20:00+02:00"):
        assert not digest.is_sunday_morning({"generated_at": other})


def test_digest_hides_recipients_and_never_prints_addresses(capsys):
    data, sent = dataset(), []
    data["events"][0]["score"] = 9
    env = {"GMAIL_USER": "team@x.test", "GMAIL_APP_PASSWORD": "ab cd", "DIGEST_TO": "one@x.test, two@x.test"}

    class Smtp:
        fails = 1

        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): pass

        def login(self, user, password):
            assert password == "abcd"
            if Smtp.fails:
                Smtp.fails -= 1
                raise digest.smtplib.SMTPServerDisconnected("one@x.test")

        def send_message(self, mail, to_addrs):
            sent.append((str(mail), to_addrs))
            return {}

    assert digest.send(digest.compose(data, "https://s.test/"), env, Smtp, lambda s: None) == 0
    assert sent[0][1] == ["one@x.test", "two@x.test"] and "one@x.test" not in sent[0][0]
    assert "x.test" not in capsys.readouterr().out


def test_security_header_allows_exactly_the_inline_script():
    root = Path(__file__).parent.parent
    inline = re.findall(r"<script>(.*?)</script>", (root / "site/index.html").read_text(encoding="utf-8"), re.S)
    hashes = re.findall(r"'sha256-([^']+)'", (root / "vercel.json").read_text(encoding="utf-8"))
    assert hashes == [base64.b64encode(hashlib.sha256(i.encode()).digest()).decode() for i in inline]


def phrases(js):
    """The keys of every T`...` and T('...'), with each ${...} as {}. Templates nest, so this walks instead of matching."""
    for at in re.finditer(r"(?<![\w$])T`", js):
        key, i = "", at.end()
        while js[i] != "`":
            if js[i:i + 2] != "${":
                key, i = key + js[i], i + 1
                continue
            key, depth, i = key + "{}", 1, i + 2
            while depth:
                if js[i] == "`":  # a template inside the value
                    i = js.index("`", i + 1)
                depth, i = depth + (js[i] == "{") - (js[i] == "}"), i + 1
        yield key
    yield from re.findall(r"(?<![\w$])T\('([^']+)'\)", js)


def test_every_interface_phrase_has_arabic():
    site = Path(__file__).parent.parent / "site"
    js = (site / "app.js").read_text(encoding="utf-8")
    table = js[js.index("const AR = {"):js.index("\n};")]
    arabic = {a or b for a, b in re.findall(r"""(?:^|[{,])\s*(?:'((?:[^'\\]|\\.)+)'|([A-Za-z]\w*)): ['"`]""", table, re.M)}
    body = re.sub(r"<(svg|noscript|h1|kbd).*?</\1>", "", (site / "index.html").read_text(encoding="utf-8").split("<body>")[1], flags=re.S)
    html = re.findall(r'(?:aria-label|title|placeholder)="([^"]+)"', body) + [s.strip() for s in re.findall(r">([^<]+)<", body)]
    used = set(phrases(js)) | {s for s in html if re.search("[A-Za-z]{2}", s)}
    used |= set(score.TYPES) | {row[2] for row in score.TYPES.values()} | {city for city, _ in clean.CITIES}
    used |= {"students named as audience", "university organizer", "free entry", "online only"}
    assert len(used) > 400
    same = {"CSV", "ICS"}
    assert sorted(s for s in used - same if re.search("[A-Za-z]{2}", s) and s.replace("'", "\\'") not in arabic and s not in arabic) == []


# ---------- speed: reuse, pacing, lists ----------

def test_unchanged_page_is_confirmed_with_a_304_and_never_sent_again():
    sent = []

    def answers(request):
        if request.url.path == "/robots.txt":
            return reply(text="")
        sent.append(request.headers.get("if-none-match"))
        return reply(304, "") if sent[-1] == '"v1"' else sources.httpx.Response(200, text="page", headers={"etag": '"v1"'})
    saved = sources.Saved()
    for _ in range(2):  # two runs sharing one store
        web = server(answers)
        web.saved = saved
        assert web.get("https://x.test/a") == ("https://x.test/a", "page")
    assert sent == [None, '"v1"']


def test_saved_page_is_reused_only_while_its_row_is_the_same_and_it_is_young(monkeypatch):
    asked, saved = [], sources.Saved()

    def read(mark, hours=30):
        web = server(lambda r: reply(text="") if r.url.path == "/robots.txt" else (asked.append(1), reply(text=f"copy {len(asked)}"))[1])
        web.saved = saved
        return web.get("https://x.test/a", mark, hours)[1], web.checked_at("https://x.test/a")
    first = read("row 1")
    assert first == ("copy 1", "2027-01-01T19:00+02:00")
    monkeypatch.setattr(clean, "now", lambda: datetime(2027, 1, 2, 19, 0, tzinfo=clean.CAIRO))
    assert read("row 1") == first  # the check time shown to the team stays the real one
    assert read("row 2")[0] == "copy 2"
    monkeypatch.setattr(clean, "now", lambda: datetime(2027, 1, 4, 19, 0, tzinfo=clean.CAIRO))
    assert read("row 2")[0] == "copy 3"


def test_event_close_to_its_day_is_always_opened_again():
    assert sources.mark("2027-01-04", "t") is None and sources.mark(None, "t") is None and sources.mark("soon", "t") is None
    assert sources.mark("2027-01-05", "t") != sources.mark("2027-01-05", "t2")


def test_damaged_store_is_ignored_and_a_good_one_survives(tmp_path):
    path = tmp_path / "c" / "pages.json.gz"
    store = sources.Saved(path)
    store.pages["https://x.test/"] = {"at": clean.now().isoformat(), "final": "https://x.test/", "html": "مرحبا", "mark": None, "etag": None, "modified": None}
    store.write()
    assert sources.Saved(path).pages["https://x.test/"]["html"] == "مرحبا"
    path.write_bytes(b"broken")
    assert sources.Saved(path).pages == {}


@pytest.mark.parametrize("robots, least", [("", 1.0), ("User-agent: *\nCrawl-delay: 2", 2.0)])
def test_requests_to_one_host_keep_their_distance(robots, least, monkeypatch):
    clock, starts = [0.0], []
    monkeypatch.setattr(sources.time, "monotonic", lambda: clock[0])

    def answers(request):
        if request.url.path != "/robots.txt":
            starts.append(clock[0])
        return reply(text=robots if request.url.path == "/robots.txt" else "page")
    web = server(answers)
    web.pause = lambda seconds: clock.__setitem__(0, clock[0] + seconds)
    sources.spread(web.get, [f"https://x.test/{i}" for i in range(5)], workers=1)
    assert all(b - a >= least for a, b in zip(starts, starts[1:])) and len(starts) == 5


@pytest.mark.parametrize("code, most", [(405, 3), (429, 3), (403, 4)])
def test_a_refusing_site_is_not_sent_the_rest_of_the_queue(code, most):
    seen = []
    web = server(lambda r: reply(text="") if r.url.path == "/robots.txt" else reply(code), seen)
    got = sources.read_all(web, [f"https://x.test/{i}" for i in range(20)])
    assert all(isinstance(page, sources.Blocked) for _, page in got)
    assert len([p for p, _ in seen if p != "/robots.txt"]) <= most


def test_host_that_was_dead_last_time_gets_one_try():
    def dead(request):
        raise sources.httpx.ConnectTimeout("timed out")
    saved, tries = sources.Saved(), []
    for _ in range(2):
        seen = []
        web = server(dead, seen)
        web.saved = saved
        with pytest.raises(sources.httpx.ConnectTimeout):
            web.get("https://x.test/a")
        tries.append(len(seen))
    assert tries == [3, 1]
    web = server(lambda r: reply(text=""))
    web.saved = saved
    web.get("https://x.test/a")
    assert saved.dead == {}


CHAPTERS = '"url": "https://gdg.community.dev/gdg-alexandria/", "city": "A", "city_name": "A", "country": "Egypt"'
DEVFEST = "https://gdg.community.dev/events/details/google-gdg-alexandria-presents-alexandria-devfest-2026/"


def gdg_site(monkeypatch, tmp_path, sitemap):
    monkeypatch.setattr(sources, "SITE", tmp_path)
    return sources.gdg(FakeWeb({"https://gdg.community.dev/chapters/": CHAPTERS, DEVFEST: page("gdg_event"),
                                "https://gdg.community.dev/gdg-alexandria/": page("gdg_upcoming"), **sitemap}))[0]


def test_gdg_events_come_from_the_monthly_lists(monkeypatch, tmp_path):
    month = "https://gdg.community.dev/sitemap-events-2027-01.xml"
    other = "https://gdg.community.dev/events/details/google-gdg-munich-presents-x/"
    lists = {"https://gdg.community.dev/sitemap.xml": f"<loc>{month}</loc><loc>{month.replace('2027-01', '2026-12')}</loc>",
             month: f"<url><loc>{DEVFEST}</loc><lastmod>2026-12-01</lastmod></url><url><loc>{other}</loc></url>"}
    event, = gdg_site(monkeypatch, tmp_path, lists)
    assert (event["title"], event["organizer"]) == ("Alexandria DevFest 2026", "GDG Alexandria")


def test_gdg_falls_back_to_chapter_pages_without_a_sitemap(monkeypatch, tmp_path):
    assert "Alexandria DevFest 2026" in [e["title"] for e in gdg_site(monkeypatch, tmp_path, {})]


# ---------- social ----------

def post(caption, **more):
    return {"caption": caption, "permalink": "https://www.instagram.com/p/abc/", "timestamp": "2026-12-28T10:00:00+0000", **more}


ACCOUNT = {"username": "club", "name": "Student Club"}


def test_instagram_caption_becomes_an_event():
    e, doubt = sources.from_post(post("Career Fair 2027\nJoin us on 15 February at 10:00 AM\nCairo University\nRegister before 10 February"), ACCOUNT)
    row = clean.row(e)
    assert doubt is None and clean.reject(e) is None
    assert (row["title"], row["start"], row["city"]) == ("Career Fair 2027", "2027-02-15T10:00+02:00", "Cairo")
    assert row["proof"]["kind"] == "Instagram API" and row["organizer"]["name"] == "Student Club"
    e, _ = sources.from_post(post("ملتقى التوظيف\n١٥ فبراير\nجامعة القاهرة"), ACCOUNT)
    assert (e["title"], e["start"]) == ("ملتقى التوظيف", "2027-02-15")


@pytest.mark.parametrize("caption, doubt", [
    ("Workshop in Cairo soon", "no readable date"), ("Workshop in Cairo 5 Feb, and again 9 March", "2 dates"),
    ("Workshop 5 February", "no place in Egypt stated"), ("Summit in Istanbul, 5 February", "no place in Egypt stated"),
    ("Summit in Tokyo for Egyptian startups, 5 February", "no place in Egypt stated"),
    ("Workshop in Cairo\nDeadline 5 February", "no readable date")])
def test_unclear_caption_goes_to_review_not_to_the_list(caption, doubt):
    assert sources.from_post(post(caption), ACCOUNT) == (None, doubt)


def test_bold_letters_in_a_caption_are_read():
    e, _ = sources.from_post(post("𝗖𝗮𝗿𝗲𝗲𝗿 𝗙𝗮𝗶𝗿\n𝟭𝟱 𝗙𝗲𝗯𝗿𝘂𝗮𝗿𝘆, 𝗖𝗮𝗶𝗿𝗼"), ACCOUNT)
    assert (e["title"], e["start"]) == ("Career Fair", "2027-02-15")


def test_a_countdown_post_joins_the_event_named_after_its_account():
    show = {"source": "Official: Show", "title": "Egypt Energy Show | Young Professionals 2027", "start": "2027-03-30", "end": "2027-04-01"}
    countdown = {**show, "source": "Instagram", "title": "Just 3 months until we meet in Cairo", "organizer": "Egypt Energy Show"}
    out, merged = clean.merge(rows(countdown, show))
    assert merged == 1 and out[0]["title"] == show["title"]
    assert clean.merge(rows({**countdown, "start": "2027-03-29"}, show))[1] == 0


def test_posts_that_are_not_events_or_are_old_are_ignored():
    assert sources.from_post(post("Happy new year Cairo, 5 February"), ACCOUNT) == (None, None)
    assert sources.from_post(post("Workshop in Cairo 5 February", timestamp="2026-10-01T10:00:00+0000"), ACCOUNT) == (None, None)
    assert sources.from_post(post("Workshop in Cairo 5 February", permalink="javascript:x"), ACCOUNT) == (None, None)


def instagram_run(answers):
    seen = []
    client = sources.httpx.Client(headers={"Authorization": "Bearer SECRET"}, transport=sources.httpx.MockTransport(lambda r: (seen.append(r), answers(r))[1]))
    return instagram.collect(client, ["club", "private"]), seen


def test_instagram_api_to_dataset(monkeypatch, tmp_path):
    def answers(request):
        if request.url.path == "/me/accounts":
            return sources.httpx.Response(200, json={"data": [{"id": "1"}, {"id": "2", "instagram_business_account": {"id": "77"}}]})
        if "username(private)" in request.url.params["fields"]:
            return sources.httpx.Response(400, json={"error": {"code": 110, "message": "SECRET detail"}})
        return sources.httpx.Response(200, json={"business_discovery": {**ACCOUNT, "media": {"data": [
            post("Hackathon Cairo\n5 February"), post("Last call! Hackathon\n5 February, Cairo"), post("Workshop in Cairo soon")]}}})
    data, seen = instagram_run(answers)
    assert "SECRET" not in json.dumps(data) and all("SECRET" not in str(r.url) for r in seen)
    monkeypatch.setattr(sources, "POSTS", tmp_path / "i.json")
    (tmp_path / "i.json").write_text(json.dumps(data), encoding="utf-8")
    got, _, _ = run.build(*(lambda raws, statuses, drops: (raws, {}, statuses, drops))(*run.collect({"Instagram": sources.instagram})))
    assert [e["title"] for e in got["events"]] == ["Hackathon Cairo"] and [r["title"] for r in got["review"]] == ["Workshop in Cairo soon"]


@pytest.mark.parametrize("title, held", [("From El Gouna to the conference floor: welcome, Manara School.", True), ("Welcome to Career Fair 2027", False)])
def test_a_post_greeting_a_guest_is_held(title, held):
    e, doubt = sources.from_post(post(f"{title}\nStudent conference, Cairo\n20 January"), ACCOUNT)
    assert (e is None and doubt == "no clear title") if held else e["title"] == title


def test_accounts_take_turns_in_the_review_list(monkeypatch, tmp_path):
    monkeypatch.setattr(sources, "POSTS", tmp_path / "i.json")
    accounts = [{"username": u, "name": u, "posts": [post(f"{u} workshop {n} soon") for n in range(2)]} for u in ("busy", "small")]
    (tmp_path / "i.json").write_text(json.dumps({"at": clean.now().isoformat(), "accounts": accounts, "problems": {}, "stopped": None}), encoding="utf-8")
    assert [d[1] for d in sources.instagram()[1]] == ["busy workshop 0 soon", "small workshop 0 soon", "busy workshop 1 soon", "small workshop 1 soon"]


def test_expired_instagram_token_says_so_and_stops(monkeypatch, tmp_path):
    data, seen = instagram_run(lambda r: sources.httpx.Response(400, json={"error": {"code": 190}}))
    assert len(seen) == 1 and "token expired" in data["stopped"]
    monkeypatch.setattr(sources, "POSTS", tmp_path / "i.json")
    with pytest.raises(sources.Blocked, match="Not connected"):
        sources.instagram()
    (tmp_path / "i.json").write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(sources.Blocked, match="token expired"):
        sources.instagram()


def test_instagram_stopped_halfway_keeps_earlier_events(monkeypatch, tmp_path):
    asked = []
    def answers(request):
        if request.url.path == "/me/accounts":
            return sources.httpx.Response(200, json={"data": [{"id": "2", "instagram_business_account": {"id": "77"}}]})
        asked.append(1)
        if len(asked) > 3:
            return sources.httpx.Response(400, json={"error": {"code": 4}})
        return sources.httpx.Response(200, json={"business_discovery": {**ACCOUNT, "media": {"data": []}}})
    client = sources.httpx.Client(transport=sources.httpx.MockTransport(answers))
    data = instagram.collect(client, [f"club{n}" for n in range(40)])
    assert len(asked) <= 7 and len(data["accounts"]) == 3 and "slow down" in data["stopped"]  # the one refused, and at most three already under way
    monkeypatch.setattr(sources, "POSTS", tmp_path / "i.json")
    (tmp_path / "i.json").write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(sources.Blocked, match="slow down"):
        sources.instagram()


def test_luma_calendar_keeps_only_egypt(monkeypatch):
    item = lambda n, country: {"@type": "Event", "url": f"https://luma.com/{n}", "name": f"Founders night {n}", "startDate": "2027-02-01T18:00:00+02:00",
                               "location": {"@type": "Place", "address": {"addressCountry": country, "addressLocality": "Cairo"}}}
    html = lambda *items: f'<script type="application/ld+json">{json.dumps(list(items))}</script>'
    monkeypatch.setattr(sources, "social", lambda: {"luma": ["https://luma.com/cal"]})
    monkeypatch.setattr(sources, "known", lambda name: {})
    events, drops = sources.luma(FakeWeb({"https://luma.com/cal": html(item("a", "EG"), item("b", "SG")), "https://luma.com/a": html(item("a", "EG"))}))
    assert [e["title"] for e in events] == ["Founders night a"] and len(drops) == 1


# ---------- changes and source health ----------

def test_a_merged_event_stays_one_row_when_one_of_its_sites_is_down():
    fair = {"title": "Worldview Education Fair 2027 [Cairo - Egypt]"}
    copy_ = {"source": "StayHappening", "url": "https://s.test/1", "title": "Worldview Education Fair - [Cairo - Egypt]"}
    before = run.build([raw(**fair), raw(**copy_)], {}, [status("Eventbrite"), status("StayHappening")], [])[0]
    assert len(before["events"]) == 1
    after = run.build([raw(**copy_)], before, [{**status("Eventbrite"), "status": "Blocked"}, status("StayHappening")], [])[0]
    assert [e["title"] for e in after["events"]] == [fair["title"]]


def test_moved_date_is_reported_for_a_week_and_repeats_are_not():
    old = run.build([raw(venue="Hall A")], {}, [status("Eventbrite")], [])[0]
    assert old["events"][0]["changed"] is None
    new = run.build([raw(start="2027-02-08T10:00:00+02:00", venue="Hall B")], old, [status("Eventbrite")], [])[0]
    assert new["run"]["changed_ids"] == [new["events"][0]["id"]]
    new["events"][0]["score"] = 9
    mail = digest.compose(new, "")
    assert "1 changed" in mail["Subject"] and "date was 2027-02-01, now 2027-02-08" in mail.get_content()
    assert new["events"][0]["changed"]["what"] == [["date", "2027-02-01", "2027-02-08"], ["venue", "Hall A", "Hall B"]]
    same = run.build([raw(start="2027-02-08T10:00:00+02:00", venue="Hall B")], new, [status("Eventbrite")], [])[0]
    assert same["events"][0]["changed"] == new["events"][0]["changed"] and same["run"]["changed_ids"] == []
    repeat = lambda start, more: run.clean.row(raw(start=start, more_days=more))
    assert run.moved(repeat("2027-02-08", ["2027-02-15"]), repeat("2027-02-01", ["2027-02-08"])) is None


def test_failing_source_shows_when_it_last_worked():
    good = run.build([raw()], {}, [{**status("Eventbrite"), "checked_at": "2027-01-01T10:00+02:00"}], [])[0]
    bad = run.build([], good, [{**status("Eventbrite", "Blocked"), "checked_at": "2027-01-01T19:00+02:00"}], [])[0]["sources"][0]
    assert (bad["last_ok"], bad["before"]) == ("2027-01-01T10:00+02:00", 1)


# ---------- organizer contacts ----------

def test_only_real_accounts_count_as_contacts():
    assert sources.contact("https://m.facebook.com/CairoTMClub?ref=x") == ("facebook", "https://www.facebook.com/CairoTMClub/")
    assert sources.contact("https://www.instagram.com/tedx.mnu/profilecard/?igsh=abc") == ("instagram", "https://www.instagram.com/tedx.mnu/")
    assert sources.contact("https://wa.me/201000000000") == ("whatsapp", "https://wa.me/201000000000")
    assert sources.contact("mailto:Info@Fair.org?subject=x") == ("email", "info@fair.org")
    for link in ("https://www.facebook.com/Eventbrite", "https://www.facebook.com/sharer/sharer.php?u=x", "https://www.facebook.com/share/1A/",
                 "https://www.instagram.com/p/abc/", "mailto:someone@gmail.com", "mailto:help@eventbrite.com", "mailto:",
                 "https://chat.whatsapp.com/abc", "https://facebook.com.evil.test/x", "javascript:alert(1)", None):
        assert sources.contact(link) is None, link


def organizer_event(**more):
    return {"id": "a", "score": 7, "organizer": {"name": "Org", "contacts": [
        {"type": "organizer page", "value": "https://www.eventbrite.com/o/orgfair-1", "found_at": "https://x.test"}]}, **more}


def test_contacts_come_from_the_organizers_own_pages():
    web = FakeWeb({
        "https://www.eventbrite.com/o/orgfair-1": '<a href="https://www.facebook.com/Eventbrite">f</a><a href="https://www.facebook.com/a.friends.shop">f</a><a href="https://www.facebook.com/orgfair">f</a>'
                                              '<a href="https://wa.me/201000000000">w</a><script>{"website":"https://org.test/"}</script>',
        "https://org.test/": '<a href="/contact-us">Contact</a><a href="https://wa.me/201111111111">w</a>',
        "https://org.test/contact-us": "<p>Write to partners@org.test or someone@gmail.com</p>"})
    e = organizer_event()
    sources.find_contacts(web, [e])
    assert [(c["type"], c["value"]) for c in e["organizer"]["contacts"][1:]] == [
        ("facebook", "https://www.facebook.com/orgfair/"), ("organizer page", "https://org.test/"),
        ("whatsapp", "https://wa.me/201111111111"), ("email", "partners@org.test")]
    assert e["organizer"]["contacts"][-1]["found_at"] == "https://org.test/contact-us"


def test_private_links_on_a_group_page_are_not_the_groups_contact():
    hurghada = "https://gdg.community.dev/gdg-hurghada/"
    assert not sources.same_group("https://www.instagram.com/creation.weddings/", hurghada)
    assert not sources.same_group("https://www.facebook.com/bishababiha/", hurghada)
    assert not sources.same_group("https://www.facebook.com/cairoweddings/", "https://www.meetup.com/cairo-board-games/")
    for account, group in (("GDG.Alexandria", "gdg.community.dev/gdg-alexandria/"), ("CairoTMClub", "www.meetup.com/cairotmclub/"),
                           ("worldviewedufairs", "www.eventbrite.co.uk/o/worldview-international-45635627793"),
                           ("startupgateeg", "luma.com/startup-gate")):
        assert sources.same_group(f"https://www.facebook.com/{account}/", "https://" + group), account


def test_contacts_survive_a_page_that_did_not_open_and_skip_low_scores():
    had = organizer_event()
    had["organizer"]["contacts"].append({"type": "email", "value": "a@org.test", "found_at": "https://org.test/"})
    e, low = organizer_event(), organizer_event(id="b", score=2)
    sources.find_contacts(FakeWeb({}), [e, low], [had])
    assert [c["type"] for c in e["organizer"]["contacts"]] == ["organizer page", "email"] and len(low["organizer"]["contacts"]) == 1


def test_an_organizer_cannot_send_the_reader_into_a_private_network():
    for site in ("http://localhost/", "https://192.168.1.1/", "https://router/"):
        web = FakeWeb({"https://luma.com/org": '{"website":"%s"}' % site})
        assert sources.organizer_contacts(web, "https://luma.com/org") == []


def test_tedx_organizer_is_a_link_without_a_name():
    raw = sources.tedx_event(page("tedx_event"), "https://www.ted.com/tedx/events/70167")
    assert all(re.match("https://(www.ted.com/profiles/[0-9]+|www.facebook.com/|www.instagram.com/)", c["value"]) for c in raw["contacts"])


def test_checked_contacts_are_complete():
    rows = json.loads((sources.DATA / "contacts.json").read_text(encoding="utf-8"))
    for c in (c for group in rows.values() for c in group):
        assert c["found_at"].startswith("https://") and sources.contact(c["value"]) == (c["type"], c["value"])
