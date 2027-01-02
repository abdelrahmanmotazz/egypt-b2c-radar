"""Score an event: min(cap, base + bonuses). Address and venue never take part."""
import re

from .clean import fold

# type: (base, cap, recommended action)
TYPES = {
    "Flagship": (9.2, 9.8, "Contact the organizer early about a booth or partnership."),
    "Career fair": (8.6, 9.1, "Ask for an exhibitor or community-partner booth."),
    "University conference": (8.5, 8.9, "Offer a speaker, a booth or a media partnership."),
    "Hackathon or youth summit": (8.0, 8.7, "Offer a partnership and collect leads on the day."),
    "Student activity": (7.6, 8.2, "Contact the student team about a joint activity."),
    "Education or career summit": (6.7, 7.4, "Ask about a booth or a career-talk slot."),
    "Language and culture": (6.6, 7.4, "Attend, and propose a co-hosted session."),
    "Music and festival": (5.8, 7.0, "Consider only if a booth or ticket giveaway is offered."),
    "General": (4.2, 5.5, "Attend only if the topic fits a current campaign."),
    "Student-run medical": (6.8, 7.2, "Contact the student organizers about a booth."),
    "Medical or B2B": (3.0, 4.0, "Skip. The audience is professional, not students."),
    "Tour, kids or private": (1.5, 2.5, "Skip. Not a B2C student audience."),
}


def has(pattern, s):
    """Whole words only, on folded text, so 'dental' does not match 'accidental'."""
    return re.search(rf"(?<!\w)(?:{pattern})(?!\w)", s) is not None


STUDENT = r"students?|undergraduates?|(?:fresh )?graduates|طلاب|الطلاب|طلبه|خريجين|الخريجين"
CAMPUS = (r"universit(?:y|ies)|college|faculty|on campus|student (?:union|branch|activity|club|builder group)|sbg|ieee|enactus|gdg|"
          r"aiesec|جامعه|الجامعه|كليه|اتحاد طلاب|طلابي")
TOUR = (r"tours?|retreats?|camp(?:ing)?|cruise|safari|hik(?:e|ing)|eclipse|pyramids?|trip|pilgrimage|desert adventure|adventure|"
        r"journey|day use|farm|walk|kids|children|toddlers?|private|graduation party|birthday|wedding|dating|singles|"
        r"رحله|رحلات|اطفال|للاطفال|تخييم")
TOUR_ABOUT = r"(?:for|with) (?:kids|children)|(?:for|fun for) the whole family|nile cruise|itinerary|private event|للاطفال|اطفالكم"
MEDICAL = (r"medical|medicine|clinic(?:al|s)?|surg(?:ery|ical|eons?)|dent(?:al|istry|ists?)|dermatology|beauty|aesthetics?|"
           r"motility|cardio\w*|neuro\w*|oncology|gastro\w*|pediatrics?|paediatrics?|radiology|pharma\w*|nurs(?:e|es|ing)|"
           r"patholog\w*|fertility|diabetes|therapy|reiki|طبي|الطبي|طب|الاسنان|جراحه|صيدله")
TRADE = (r"b2b|trade (?:show|fair)|exhibitors?|denims?\w*|textiles?|apparel|packaging|plastics?|logistics|real estate|"
         r"manufactur\w+|suppliers?|procurement|oil (?:and )?gas|petroleum|energy show|investors?|franchise|wholesale")
CAREER = (r"(?:career|careers|employment|job|jobs|recruitment|internship)s? (?:fair|expo|summit|day|forum)|"
          r"(?:universit(?:y|ies)|education|study abroad|scholarships?) (?:fair|expo)|"
          r"ملتقي (?:ال)?توظيف|معرض (?:ال)?توظيف|يوم (?:ال)?توظيف")
MEETING = r"conference|forum|summit|congress|symposium|مؤتمر|ملتقي|منتدي"
EDUCATION = r"education|edu ?tech|ed ?tech|vocational training|career paths?|careers"
YOUTH = (r"hackathon|ideathon|olympiads?|اولمبياد|الاولمبياد|model united nations|m ?u ?n|youth|ngos?|volunteer\w*|leadership (?:summit|conference|camp)|"
         r"هاكاثون|شباب|الشباب|تطوع")
LANGUAGE = (r"toastmasters?|public speaking|language|conversation|english|german|deutsch|french|spanish|italian|"
            r"cultur(?:e|al)|book (?:club|fair)|poetry|storytelling|debate|لغه|ثقافه|ثقافي|معرض الكتاب")
MUSIC = (r"concert|festival|music|live (?:band|show)|dj|orchestra|opera|party|theat(?:er|re)|comedy|stand ?up|"
         r"حفله|حفل|مهرجان|موسيقي|مسرح|مسرحيه")

INTERNAL = r"core team|(?:planning|board|committee|internal|team) meeting|members only"
STAFF = r"faculty development|in(?:to)? your teaching|teacher training|school owners"
PLAYERS = r"pianist|violin(?:ist)?|cell(?:o|ist)|quartet|jazz|on drums"


def event_type(r):
    """One type per event, from title and organizer; the description only settles who it is for and whether it is a concert."""
    title, kind = fold(r["title"]), fold(r.get("kind"))
    head = f"{title} {fold(r['organizer']['name'])}"
    about = fold(r["description"])
    told = f"{title} {about}"
    by_students = has(CAMPUS, head)
    if r["is_flagship"]:
        return "Flagship"
    if kind.startswith("tedx"):
        return {"tedx university": "University conference", "tedx youth": "Student activity"}.get(
            kind, "Language and culture")
    if has(TOUR + "|" + INTERNAL, title) or has("kids show", kind) or has(TOUR_ABOUT, about):
        return "Tour, kids or private"
    if has(CAREER, title):
        return "Career fair"
    if has(STAFF, told):
        return "Medical or B2B"
    if has(MEDICAL, head):
        return "Student-run medical" if has(STUDENT + "|student union", head) else "Medical or B2B"
    if has(TRADE, head) and not by_students:
        return "Medical or B2B"
    if has(MEETING, title) and (by_students or has(STUDENT, title)):
        return "University conference"
    if has(YOUTH, title):
        return "Hackathon or youth summit"
    if by_students:
        return "Student activity"
    if has(MEETING, title) and has(EDUCATION, told):
        return "Education or career summit"
    if has(PLAYERS, told):  # before LANGUAGE: a concert by the Italian Cultural Institute is not a language event
        return "Music and festival"
    if has(LANGUAGE, head):
        return "Language and culture"
    if kind not in ("", "activities") or has(MUSIC, title):  # kind is the ticket shop's own category
        return "Music and festival"
    return "General"


def score(r):
    """Fill category, score, priority, score_reasons and action on a row."""
    kind = event_type(r)
    base, cap, action = TYPES[kind]
    reasons, total = [f"{kind}: starts at {base}"], base

    def add(points, why):
        nonlocal total
        total += points
        reasons.append(f"{points:+.1f} {why}")

    told = fold(f"{r['title']} {r['description'] or ''}")
    if has(STUDENT, told):
        add(0.2, "students named as audience")
    by = fold(r["kind"] if (r.get("kind") or "").startswith("TEDx") else r["organizer"]["name"])
    if has(r"universit(?:y|ies)|faculty|college|جامعه|كليه", by):
        add(0.2, "university organizer")
    if r["is_free"]:
        add(0.1, "free entry")
    crowd = (r["footfall"] or {}).get("number") or 0
    if crowd >= 1000:
        add(0.3, "1,000+ attendance stated")
    elif crowd >= 300:
        add(0.1, "300+ attendance stated")
    if r["is_online"]:
        add(-0.5, "online only")
    if total > cap:
        reasons.append(f"capped at {cap} for this type")
    value = round(min(cap, total), 1)
    r.update(category=kind, score=value, score_reasons=reasons, action=action,
             priority="High" if value >= 8.5 else "Medium" if value >= 6 else "Low")
    return r
