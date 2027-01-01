"""python -m radar.digest : email the events scoring 8.5 or more that are new, or moved, in this dataset. None: no email."""
import json
import os
import smtplib
import sys
import time
from email.message import EmailMessage
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site"

LEAST = 8.5


def compose(data, site_url):
    """The email for this dataset, or None when it has nothing new and strong."""
    new = set(data["run"]["new_ids"])
    strong = [e for e in data["events"] if e["score"] >= LEAST]
    events = [e for e in strong if e["id"] in new]
    moved = [e for e in strong if e["id"] in data["run"].get("changed_ids", ())]
    if not events and not moved:
        return None
    mail = EmailMessage()
    parts = [f"{len(events)} new event{'s' * (len(events) > 1)}"] * bool(events) + [f"{len(moved)} changed"] * bool(moved)
    mail["Subject"] = f"Egypt B2C RADAR: {' and '.join(parts)} scoring {LEAST}+"
    lines = []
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
    mail = compose(json.loads((SITE / "events.json").read_text(encoding="utf-8")), os.environ["SITE_URL"])
    if mail is None:
        print(f"No new event scores {LEAST} or more: no email.")
        return 0
    if not all(os.environ.get(k) for k in ("GMAIL_USER", "GMAIL_APP_PASSWORD", "DIGEST_TO")):
        print("::error::There are new events to email, but the Gmail secrets are not set.")
        return 1
    refused = send(mail, os.environ)
    if refused is None:
        print("::error::The digest was not sent. Use 'Re-run failed jobs' to send it again.")
        return 1
    print(f"Digest sent. Refused recipients: {refused}")
    return 1 if refused else 0


if __name__ == "__main__":
    sys.exit(main())
