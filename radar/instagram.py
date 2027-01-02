"""python -m radar.instagram : save recent public posts of the accounts in data/social.json, for radar.run to read.

Meta's official Business Discovery API. It runs as its own step, so the code that reads outside pages never has the token.
Works for business and creator accounts only.
"""
import json
import os
import sys

import httpx

from . import clean, sources

API = "https://graph.facebook.com"
POSTS = "username,name,media.limit(15){caption,permalink,timestamp}"


class Refused(Exception):
    """Meta turned the token down or asked us to slow down: no new account is tried after this."""


def ask(client, path, **params):
    r = client.get(f"{API}/{path}", params=params)
    try:
        body = r.json()
    except ValueError:
        body = {}
    error = body.get("error") if isinstance(body, dict) else None
    if r.status_code == 200 and not error:
        return body
    code = (error or {}).get("code")  # the code only: this log is public and Meta's message can repeat private details
    if code in (10, 102, 190, 200):
        raise Refused("Instagram disconnected: the token expired or lost a permission")
    if code in (4, 17, 32, 613) or r.status_code == 429:
        raise Refused("Instagram asked us to slow down")
    raise LookupError(f"HTTP {r.status_code}, code {code}")


def collect(client, accounts):
    """-> {"at", "accounts": [{"username", "name", "posts"}], "problems": {username: reason}, "stopped": reason or None}"""
    out = {"at": clean.now().isoformat(timespec="seconds"), "accounts": [], "problems": {}, "stopped": None}
    try:
        pages = ask(client, "me/accounts", fields="instagram_business_account")["data"]
        me = next((p["instagram_business_account"]["id"] for p in pages if p.get("instagram_business_account")), None)
        if not me:
            raise Refused("Instagram disconnected: no professional account is linked to the token's Page")

        def one(name):
            if out["stopped"]:
                return None
            try:
                return ask(client, me, fields=f"business_discovery.username({name}){{{POSTS}}}")["business_discovery"]
            except Refused as e:
                out["stopped"] = str(e)
            except (LookupError, httpx.TransportError) as e:
                return e

        for name, found in zip(accounts, sources.spread(one, accounts)):
            if isinstance(found, Exception):
                out["problems"][name] = str(found) if isinstance(found, LookupError) else type(found).__name__
            elif found:
                out["accounts"].append({"username": found["username"], "name": found.get("name"),
                                        "posts": (found.get("media") or {}).get("data") or []})
    except Refused as e:
        out["stopped"] = str(e)
    except (LookupError, httpx.TransportError) as e:
        out["stopped"] = f"Instagram did not answer properly ({type(e).__name__})"
    return out


def main():
    sources.POSTS.unlink(missing_ok=True)
    token = os.environ.get("INSTAGRAM_TOKEN")
    if not token:
        print("No Instagram token set: skipped.")
        return 0
    # The token travels in a header, never in an address, so no log or error text can carry it.
    with httpx.Client(headers={"Authorization": f"Bearer {token}"}, timeout=20) as client:
        data = collect(client, [a["username"] for a in sources.social()["instagram"]])
    sources.POSTS.parent.mkdir(exist_ok=True)
    sources.POSTS.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    print(f"{len(data['accounts'])} accounts read, {len(data['problems'])} not readable ({', '.join(data['problems'])}). {data['stopped'] or ''}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
