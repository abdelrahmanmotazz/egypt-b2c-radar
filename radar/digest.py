"""python -m radar.digest : email the events scoring 8.5 or more that are new, or moved, in this dataset.

The scheduled run on Sunday morning adds the pitches whose last day is within a week. Nothing to say: no email.
"""
import json
import os
import smtplib
import sys
import time
from datetime import date, datetime, timedelta
from email.message import EmailMessage
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site"

LEAST = 8.5
WORTH, LEAD = 6, 14  # the same two limits as PICKS.pitch and LEAD in site/app.js
REACH = ("email", "whatsapp", "facebook", "instagram")


def due_this_week(data):
    """(last day to pitch, event) for the events worth a pitch whose last day is today or in the next seven days."""
    today = date.fromisoformat(data["generated_at"][:10])
    rows = [(date.fromisoformat(e["start"][:10]) - timedelta(days=LEAD), e) for e in data["events"] if e["score"] >= WORTH and not e["is_online"]]
    return sorted([r for r in rows if today <= r[0] <= today + timedelta(days=7)], key=lambda r: (r[0], -r[1]["score"]))


def is_sunday_morning(data):
    made = datetime.fromisoformat(data["generated_at"])  # Cairo time. The evening run must not send it again.
    return made.weekday() == 6 and made.hour < 12


def compose(data, site_url, weekly=False):
    """The email for this dataset, or None when it has nothing to say."""
    new = set(data["run"]["new_ids"])
    strong = [e for e in data["events"] if e["score"] >= LEAST]
    events = [e for e in strong if e["id"] in new]
    moved = [e for e in strong if e["id"] in data["run"].get("changed_ids", ())]
    due = due_this_week(data) if weekly else []
    if not events and not moved and not due:
        return None
    mail = EmailMessage()
    parts = [f"{len(events)} new event{'s' * (len(events) > 1)}"] * bool(events) + [f"{len(moved)} changed"] * bool(moved)
    said = [f"{' and '.join(parts)} scoring {LEAST}+"] * bool(parts) + [f"{len(due)} pitch{'es' * (len(due) > 1)} due this week"] * bool(due)
    mail["Subject"] = f"Egypt B2C RADAR: {', '.join(said)}"
    lines = ["Last days to pitch this week, two weeks before each event:\n"] * bool(due)
    for last, e in due:
        to = next((c["value"] for kind in REACH for c in e["organizer"]["contacts"] if c["type"] == kind), "")
        lines.append(f"By {last:%A} {last.day} {last:%B}: {e['title']}\nScore {e['score']:.1f}, on {e['start'][:10]}, {e['city'] or 'city not stated'}\n"
                     f"{'Write to: ' + to if to else 'No contact yet. Find one first.'}\nPitch text: {site_url}?e={e['id']}\n")
    if due and (events or moved):
        lines.append("New or changed:\n")
    for e in events:
        when = e["start"][:10] + (f" to {e['end'][:10]}" if e["end"] and e["end"][:10] != e["start"][:10] else "")
        lines.append(f"{e['score']:.1f}  {e['title']}\n{when}, {e['city'] or 'city not stated'}\n{e['action']}\n{e['event_url']}\n")
    for e in moved:
        what = "; ".join(f"{field} was {before}, now {now}" for field, before, now in e["changed"]["what"])
        lines.append(f"Changed: {e['title']}\n{what}\n{e['event_url']}\n")
    mail.set_content("\n".join([*lines, f"All events: {site_url}"]))
    return mail


def send(mail, env, smtp=smtplib.SMTP_SSL, pause=time.sleep):
    people = env["DIGEST_TO"].replace(";", ",").split(",")
    mail["From"] = mail["To"] = env["GMAIL_USER"]
    for wait in (5, 20, None):
        try:
            with smtp("smtp.gmail.com", 465, timeout=30) as server:
                server.login(env["GMAIL_USER"], env["GMAIL_APP_PASSWORD"].replace(" ", ""))
                # Recipients are only in the envelope, so they do not see each other.
                refused = server.send_message(mail, to_addrs=[p.strip() for p in people if p.strip()])
            return len(refused)
        except (smtplib.SMTPException, OSError) as e:
            # Error texts can carry addresses, and this log is public: print the kind only.
            print(f"Email attempt failed: {type(e).__name__}")
            if wait is None or isinstance(e, smtplib.SMTPAuthenticationError):
                return None
            pause(wait)


def main():
    data = json.loads((SITE / "events.json").read_text(encoding="utf-8"))
    mail = compose(data, os.environ["SITE_URL"], os.environ.get("SCHEDULED") == "true" and is_sunday_morning(data))
    if mail is None:
        print(f"No new event scores {LEAST} or more, and no weekly list is due: no email.")
        return 0
    if not all(os.environ.get(k) for k in ("GMAIL_USER", "GMAIL_APP_PASSWORD", "DIGEST_TO")):
        print("::error::There are events to email, but the Gmail secrets are not set.")
        return 1
    refused = send(mail, os.environ)
    if refused is None:
        print("::error::The digest was not sent. Use 'Re-run failed jobs' to send it again.")
        return 1
    print(f"Digest sent. Refused recipients: {refused}")
    return 1 if refused else 0


if __name__ == "__main__":
    sys.exit(main())
