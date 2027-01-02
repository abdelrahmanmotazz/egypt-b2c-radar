"""Turn raw events into dataset rows: Egypt only, real dates, exact titles, one row per event."""
import hashlib
import html
import re
import unicodedata
from datetime import date, datetime, timedelta
from difflib import SequenceMatcher
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

CAIRO = ZoneInfo("Africa/Cairo")


def now():
    return datetime.now(CAIRO)


def window():
    """(today, last accepted start day): six calendar months ahead, Cairo time."""
    today = now().date()
    month = today.month + 6
    year, month = today.year + (month - 1) // 12, (month - 1) % 12 + 1
    day = today.day
    while True:
        try:
            return today, date(year, month, day)
        except ValueError:
            day -= 1  # 31 Aug + 6 months


# ---------- text ----------

def text(s, limit=None):
    """Plain text: entities decoded, tags and control characters removed. Arabic untouched."""
    if not s:
        return None
    s = re.sub(r"</?[a-zA-Z][^>]*>", " ", html.unescape(str(s)))
    s = "".join(c for c in s if c in "\n\t" or unicodedata.category(c) not in ("Cc", "Cs"))
    s = re.sub(r"[ \t\xa0]+", " ", re.sub(r"\s*\n\s*", "\n", s)).strip()
    return (s[:limit].rstrip() if limit else s) or None


def fold(s):
    """For comparing only: lower case, one form per Arabic letter, no marks or punctuation."""
    s = unicodedata.normalize("NFKD", html.unescape(str(s or "")).lower())
    s = "".join(c for c in s if not unicodedata.combining(c) and c != "ـ")
    s = s.translate(str.maketrans("أإآٱىة٠١٢٣٤٥٦٧٨٩", "اااايه0123456789"))
    return " ".join(re.findall(r"\w+", s))


def squash(s):
    return fold(s).replace(" ", "")


def similar(a, b):
    if fold(a) and sorted(fold(a).split()) == sorted(fold(b).split()):  # "DevFest Alexandria" / "Alexandria DevFest"
        return True
    a, b = squash(a), squash(b)
    if not a or not b:
        return False
    # Different numbers mean different editions ("Day 1" / "Day 2", "9th" / "20th"); years do not count.
    na, nb = ({n for n in re.findall(r"\d+", t) if not re.fullmatch(r"20\d\d", n)} for t in (a, b))
    if na and nb and not na & nb:
        return False
    short, long = sorted((a, b), key=len)
    return (len(short) >= 10 and short in long) or SequenceMatcher(None, a, b).ratio() >= 0.85


BAD_TITLE = re.compile(r"(?i)^(rsvp|register( now)?|book now|untitled.*|tbd|tba|test|event|\d+ (going|attendees?|"
                       r"interested).*|.*\bgoing\b.*\binterested\b.*|sign up|details|join us)$")


def title_ok(s):
    return bool(s) and len(squash(s)) >= 3 and not BAD_TITLE.match(s.strip())


def canonical(url):
    p = urlsplit(url)
    return f"https://{p.netloc.lower()}{p.path.rstrip('/')}"


# ---------- dates ----------

MONTHS = {}
for _n, _names in enumerate(("january jan يناير", "february feb فبراير", "march mar مارس", "april apr ابريل أبريل إبريل",
                             "may مايو", "june jun يونيو يونيه", "july jul يوليو يوليه", "august aug اغسطس أغسطس",
                             "september sept sep سبتمبر", "october oct اكتوبر أكتوبر", "november nov نوفمبر",
                             "december dec ديسمبر"), 1):
    for _name in _names.split():
        MONTHS[_name] = _n
WEEKDAYS = {n: i for i, n in enumerate(("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"))}

_MON = r"(?<!\w)(" + "|".join(sorted(MONTHS, key=len, reverse=True)) + r")(?!\w)\.?"
_DAY = r"(?<![\d:.])\d{1,2}(?:st|nd|rd|th)?(?![\d:]|,\d{3}|\.\d)"  # 07:00 and 2,500 are not days
_SEP = r"\s*(?:,|&|-|–|—|\bto\b|\band\b|\bو)\s*"
_DAYS = rf"({_DAY}(?:{_SEP}{_DAY})*)"
_YEAR = r"(?:,?\s+(20\d\d)(?!\d))?"
_DATE = re.compile(rf"{_DAYS}(?:\s+of)?\s+{_MON}{_YEAR}|{_MON}\s+{_DAYS}{_YEAR}", re.I)
_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def find_dates(s, yearless=False, check=""):
    """Dates printed in s, as [{'days': [iso, ...], 'end': iso or None}].

    Without yearless=True a date must carry its year. With it, the next time that day comes
    round is used, unless `check` names a different weekday for the same date.
    """
    s = str(s).translate(_ARABIC_DIGITS)
    parts = []
    for m in _DATE.finditer(s):
        if (m[2] or m[4]) == "may":  # the verb, not the month
            continue
        days = m[1] or m[5]
        parts.append({"month": MONTHS[(m[2] or m[4]).lower()], "year": m[3] or m[6], "span": m.span(),
                      "days": [int(d) for d in re.findall(r"\d+", days)],
                      "range": bool(re.search(r"-|–|—|\bto\b", days))})
    out, i = [], 0
    while i < len(parts):
        a = parts[i]
        b = parts[i + 1] if i + 1 < len(parts) else None
        joined = b and re.fullmatch(r"\s*(-|–|—|to)\s*", s[a["span"][1]:b["span"][0]])  # 30 March - 1 April 2027
        i += 2 if joined else 1
        year = a["year"] or (joined and b["year"])
        try:
            if year:
                days = [date(int(year), a["month"], d) for d in a["days"]]
            elif yearless:
                days = [_next(a["month"], d) for d in a["days"]]
                if not _weekday_agrees(days[0], check):
                    continue
            else:
                continue
            end = None
            if joined:
                end = date(int(b["year"]) if b["year"] else days[0].year, b["month"], b["days"][-1])
                days = days[:1]
            elif a["range"]:
                days, end = days[:1], days[-1]
        except ValueError:
            continue  # 31 February
        today = now().date()
        days = sorted(d for d in days if end or d >= today) or days[-1:]
        out.append({"days": [d.isoformat() for d in days], "end": end and end.isoformat()})
    return out


def _next(month, day):
    """Next time this day comes round. One that passed in the last 60 days counts as passed."""
    today = now().date()
    d = date(today.year, month, day)
    if (today - d).days > 60:
        return date(today.year + 1, month, day)
    return date(today.year - 1, month, day) if (d - today).days > 305 else d


def _weekday_agrees(d, s):
    for m in re.finditer(rf"(?i)\b({'|'.join(WEEKDAYS)}),?\s+(?:{_MON}\s+(\d{{1,2}})|(\d{{1,2}})(?:st|nd|rd|th)?\s+{_MON})", s):
        month, day = MONTHS[(m[2] or m[5]).lower()], int(m[3] or m[4])
        if (month, day) == (d.month, d.day) and WEEKDAYS[m[1].lower()] != d.weekday():
            return False
    return True


def find_time(s):
    m = re.search(r"(?i)\b(\d{1,2}):(\d{2})\s*([ap])\.?m", s)
    if not m or not 1 <= int(m[1]) <= 12 or int(m[2]) > 59:
        return None
    return f"{int(m[1]) % 12 + (12 if m[3].lower() == 'p' else 0):02d}:{m[2]}"


def find_month(s):
    """'April 2027' when only the month is announced."""
    m = re.search(_MON + r"\s+(20\d\d)", s, re.I)
    return f"{m[1]} {m[2]}" if m else None


def when(value):
    """ISO string -> (datetime or date in Cairo time, has_time). Naive values are Cairo time."""
    if not value:
        return None, False
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return date.fromisoformat(value), False
    d = datetime.fromisoformat(value)
    d = d.replace(tzinfo=CAIRO) if d.tzinfo is None else d.astimezone(CAIRO)
    return (d.date(), False) if (d.hour, d.minute) == (0, 0) else (d, True)


def day(d):
    return d.date() if isinstance(d, datetime) else d


def timing(raw):
    """(start, end, has_time, reason to reject or None)"""
    try:
        start, has_time = when(raw.get("start"))
        end, _ = when(raw.get("end"))
    except ValueError:
        return None, None, False, "date not readable"
    if start is None:
        return None, None, False, "no exact date"
    if end is not None and day(end) < day(start):
        end = None
    today, last = window()
    if isinstance(end, datetime) and end < now() or day(end or start) < today:
        return start, end, has_time, "already over"
    if day(start) > last:
        return start, end, has_time, "beyond 6 months"
    if end and (day(end) - day(start)).days > 90:
        return start, end, has_time, "runs over 90 days, not an event"
    return start, end, has_time, None


# ---------- place ----------

CITIES = [  # most specific first; Cairo last because "Cairo" also appears in names of other places
    ("Giza", r"giza|6th? of october|6 october|sixth of october|sheikh zayed|dahshur|haram|الجيزه|اكتوبر|الشيخ زايد"),
    ("Alexandria", r"alexandria(?! marsa matrouh)|borg el arab|الاسكندريه"), ("North Coast", r"north coast|alamein|الساحل|العلمين"),
    ("Dakahlia", r"mansoura|dakahlia|gama?sa|المنصوره|الدقهليه"), ("Gharbia", r"tanta|gharbia|طنطا|الغربيه"),
    ("Sharqia", r"zagazig|sharqia|10th of ramadan|الزقازيق|الشرقيه"), ("Kafr El Sheikh", r"kafr el ?sh[ea]i?kh|kafr el shaikh|كفر الشيخ"),
    ("Qalyubia", r"benha|banha|qalyubia|obour|بنها|القليوبيه|العبور"), ("Menoufia", r"men[oua]+fia|monufia|shibin|المنوفيه"),
    ("Beheira", r"damanhour|beheira|buhayrah|kafr el dawwar|دمنهور|البحيره"), ("Damietta", r"damietta|dumyat|ras el ?bar|دمياط"),
    ("Port Said", r"port said|بورسعيد"), ("Ismailia", r"ismail?ia|الاسماعيليه"), ("Suez", r"suez|السويس"),
    ("Fayoum", r"fayoum|faiyum|الفيوم"), ("Beni Suef", r"beni suef|بني سويف"), ("Minya", r"minya|المنيا"),
    ("Assiut", r"ass?iut|assuit|asyut|اسيوط"), ("Sohag", r"sohag|سوهاج"), ("Qena", r"qena|قنا"), ("Luxor", r"luxor|الاقصر"),
    ("Aswan", r"aswan|اسوان"), ("Red Sea", r"hurghada|gouna|red sea|الغردقه|الجونه"),
    ("New Valley", r"new valley|farafra|kharga|dakhla|الوادي الجديد"),
    ("South Sinai", r"sharm el ?sheikh|dahab|sinai|saint catherine|nuweiba|شرم الشيخ|دهب|سيناء"),
    ("Cairo", r"cairo|al qahirah|heliopolis|maadi|nasr city|zamalek|shorouk|new administrative capital|helwan|"
              r"القاهره|المعادي|مدينه نصر|الشروق|حلوان|العاصمه الاداريه"),
]
EGYPT_WORDS = re.compile(r"(?<!\w)(egypt|egyptian|مصر|المصريه)(?!\w)")


def city_of(parts):
    """First part that names a known city decides, so pass locality, region, street, venue in that order."""
    for part in parts:
        for name, pattern in CITIES:
            if re.search(rf"(?<!\w)(?:{pattern})(?!\w)", fold(part)):
                return name
    return None


def in_egypt(raw):
    if raw.get("is_online"):
        return bool(EGYPT_WORDS.search(fold(raw.get("organizer"))) or city_of([raw.get("organizer")]))
    country = fold(raw.get("country"))
    if country:
        return country in ("eg", "egy", "egypt", "مصر")
    # No country field: the address itself must say Egypt. A city name alone is not proof.
    return bool(EGYPT_WORDS.search(fold(" ".join(filter(None, [*raw["address"], raw.get("venue")])))))


def footfall(s):
    """Largest attendance number the page itself states, or None. Yearly totals across events do not count."""
    found = re.findall(r"(?i)(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)\s?(k)?\s?\+?[\s|]{1,3}(?:attendees|visitors|participants)\b"
                       r"(?!.{0,40}(?:annual|our events|(?:every|each|per) year))", s)
    numbers = [int(n.replace(",", "")) * (1000 if k else 1) for n, k in found if not re.fullmatch(r"20\d\d", n)]  # a year is not a crowd
    return max((n for n in numbers if n >= 100), default=None)


# ---------- rows ----------

def reject(raw):
    """Reason this raw event cannot be in the dataset, or None."""
    if not title_ok(text(raw.get("title"))):
        return "title missing or placeholder"
    if raw.get("canceled"):
        return "canceled, postponed or private"
    if not in_egypt(raw):
        return "online, no Egyptian organizer" if raw.get("is_online") else "not in Egypt or not stated"
    return timing(raw)[3]


def web_link(u):
    return u if u and re.match(r"https?://[^\s/]+", str(u)) else None


def row(raw):
    start, end, has_time, _ = timing(raw)
    # A link a person added may need the part after '?', for example page?id=5.
    url, stamp = raw["url"] if raw.get("exact_url") else canonical(raw["url"]), now().isoformat(timespec="minutes")
    iso = lambda d: d.isoformat(timespec="minutes") if isinstance(d, datetime) else d and d.isoformat()
    contacts = list(raw.get("contacts") or [])
    if web_link(raw.get("organizer_url")):
        contacts.append({"type": "organizer page", "value": raw["organizer_url"], "found_at": url})
    about = text(raw.get("description"), 1500)
    crowd = raw.get("footfall")
    if not crowd and footfall(about or ""):
        crowd = {"number": footfall(about), "source": url}
    return {
        "id": hashlib.sha256(url.encode()).hexdigest()[:12], "title": text(raw["title"]), "description": about,
        "category": None, "is_flagship": bool(raw.get("flagship")),
        "start": iso(start), "end": iso(end), "has_time": has_time, "when_text": raw.get("when_text"),
        "more_dates": [d for d in raw.get("more_days") or [] if d > day(start).isoformat()] if start else [],
        "city": city_of([*raw["address"], raw.get("venue"), raw["title"]]),
        "venue": None if squash(raw.get("venue")) in ("tbd", "tba", "tobeannounced") else text(raw.get("venue")),
        "is_online": bool(raw.get("is_online")),
        "event_url": url, "registration_url": web_link(raw.get("registration_url")),
        "sources": [{"name": raw["source"], "url": url}],
        "proof": {"url": url, "kind": raw.get("proof", "Page checked"), "checked_at": raw.get("checked_at") or stamp},
        "organizer": {"name": text(raw.get("organizer")), "contacts": contacts},
        "price_text": raw.get("price_text"), "is_free": raw.get("is_free"), "footfall": crowd,
        "kind": raw.get("kind"), "first_seen": stamp, "last_seen": stamp, "is_last_seen": False,
    }


RANK = {"Official": 0, "TEDx": 1, "GDG": 1, "Announcement": 1, "StayHappening": 3, "dev.events": 3, "Instagram": 3}  # whose link and title lead when sources are merged


def rank(r):
    return RANK.get(r["sources"][0]["name"].split(":")[0], 2), r["event_url"]


def span(r):
    return date.fromisoformat(r["start"][:10]), date.fromisoformat((r["end"] or r["start"])[:10])


def same_event(a, b):
    if a["city"] and b["city"] and a["city"] != b["city"]:
        return False
    (a1, a2), (b1, b2) = span(a), span(b)
    if a1 > b2 + timedelta(1) or b1 > a2 + timedelta(1):
        return False
    # A row kept from the last run because one of its sites is down, and today's copy from its other site.
    if (a["is_last_seen"] or b["is_last_seen"]) and span(a) == span(b) and {s["url"] for s in a["sources"]} & {s["url"] for s in b["sources"]}:
        return True
    one, two = squash(a["title"]), squash(b["title"])
    if {s["name"] for s in a["sources"]} & {s["name"] for s in b["sources"]}:
        return one == two  # one site listing two titles means two events
    for post, other in ((a, b), (b, a)):  # an account's countdown post about the event that carries its name
        name = squash(post["organizer"]["name"])
        if post["sources"][0]["name"] == "Instagram" and len(name) >= 8 and name in squash(other["title"]) and span(a) == span(b):
            return True
    # Two sites, same hour, same city, same opening words: one event worded differently.
    return similar(a["title"], b["title"]) or (a["has_time"] and a["start"] == b["start"] and one[:12] == two[:12])


def same_series(a, b):
    """The same title repeated by one organizer, or at one venue, on other dates."""
    who, where = a["organizer"]["name"], a["venue"]
    return squash(a["title"]) == squash(b["title"]) and a["city"] == b["city"] and a["start"][:10] != b["start"][:10] and (
        (who and who == b["organizer"]["name"]) or (where and where == b["venue"]))


def merge(rows):
    """One row per real event. Returns (rows, number merged away)."""
    out = []
    for r in sorted(rows, key=lambda r: (r["start"][:10], *rank(r))):
        for i, kept in enumerate(out):
            if kept["event_url"] == r["event_url"] and kept["title"] == r["title"]:
                break
            if same_series(kept, r):
                # Sorted by date, so `kept` is the next one.
                dates = {*kept["more_dates"], r["start"][:10], *r["more_dates"]} - {kept["start"][:10]}
                kept["more_dates"] = sorted(dates)
                break
            if same_event(kept, r):
                lead, other = sorted((kept, r), key=rank)
                lead["sources"] += [s for s in other["sources"] if s not in lead["sources"]]
                lead["description"] = max(lead["description"] or "", other["description"] or "", key=len) or None
                lead["is_flagship"] |= other["is_flagship"]
                lead["organizer"]["name"] = lead["organizer"]["name"] or other["organizer"]["name"]
                lead["organizer"]["contacts"] += [c for c in other["organizer"]["contacts"]
                                                  if c not in lead["organizer"]["contacts"]]
                for k in ("city", "venue", "end", "registration_url", "price_text", "is_free", "footfall", "kind"):
                    lead[k] = other[k] if lead[k] is None else lead[k]
                out[i] = lead
                break
        else:
            out.append(r)
    return out, len(rows) - len(out)
