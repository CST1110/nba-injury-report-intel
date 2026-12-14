"""Step 2: for every regular-season game, pick the last injury report published at least
1 hour before tip-off and keep its PDF in data/raw/injury_pdfs/.

Publish time = the server's Last-Modified header, not the file name (a file named _05PM was
published at 17:30). Writes data/interim/report_selection.csv and data/raw/injury_pdfs/SHA256SUMS.

Polite by design: one request at a time with a pause between them, every answer cached in
data/interim/report_cache.json so a rerun never asks twice, and a firewall "Access Denied"
page means back off and wait, never "file missing". (8 parallel requests got us blocked.)

Usage: python pipeline/select_reports.py
"""
import truststore

truststore.inject_into_ssl()

import csv
import hashlib
import json
import sys
import time
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

import pandas as pd
import requests

BASE = "https://ak-static.cms.nba.com/referee/injury/"
SEASONS = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
LEAD = timedelta(hours=1)
PAUSE = 1.2  # seconds between requests
PDF_DIR = Path("data/raw/injury_pdfs")
CACHE = Path("data/interim/report_cache.json")
SESSION = requests.Session()
SESSION.headers["User-Agent"] = "Mozilla/5.0"


class Blocked(Exception):
    pass


cache = json.loads(CACHE.read_text()) if CACHE.exists() else {}


def fetch(name):
    """Return Last-Modified (UTC) of report `name`, downloading it; None if it does not exist."""
    if name in cache:
        return datetime.fromisoformat(cache[name]) if cache[name] else None
    for attempt in range(6):
        time.sleep(PAUSE)
        try:
            r = SESSION.get(BASE + name, timeout=60)
        except requests.RequestException:
            time.sleep(30)
            continue
        ctype = r.headers.get("Content-Type", "")
        if r.status_code == 200 and "pdf" in ctype:
            (PDF_DIR / name).write_bytes(r.content)
            lm = parsedate_to_datetime(r.headers["Last-Modified"])
            cache[name] = lm.isoformat()
            return lm
        if r.status_code in (403, 404) and "xml" in ctype:  # S3's answer for a key that does not exist
            cache[name] = None
            return None
        wait = 120 * (attempt + 1)  # firewall page (text/html "Access Denied") or a server error
        print(f"  blocked/err {r.status_code} {ctype!r} on {name}; waiting {wait}s", flush=True)
        CACHE.write_text(json.dumps(cache))
        time.sleep(wait)
    raise Blocked(name)


def candidates(target_et, new_style):
    """File names to try, newest expected publish time first.
    Old style: hourly '_05PM', published about half an hour later. New style: every 15 minutes, on time."""
    d = lambda t: t.strftime("%Y-%m-%d")
    if new_style:
        t = target_et.replace(minute=target_et.minute - target_et.minute % 15, second=0)
        return [f"Injury-Report_{d(t - timedelta(minutes=15 * k))}_{(t - timedelta(minutes=15 * k)).strftime('%I_%M%p')}.pdf"
                for k in range(12)]
    t = (target_et - timedelta(minutes=30)).replace(minute=0, second=0)
    return [f"Injury-Report_{d(t - timedelta(hours=k))}_{(t - timedelta(hours=k)).strftime('%I%p')}.pdf" for k in range(6)]


def switch_date():
    """First day whose 5 PM report uses the new '_05_00PM' name (binary search, a few requests)."""
    lo, hi = datetime(2025, 12, 4), datetime(2025, 12, 31)  # verified old / new names (see verification log)
    while (hi - lo).days > 1:
        mid = lo + (hi - lo) / 2
        mid = mid.replace(hour=0)
        new = fetch(f"Injury-Report_{mid:%Y-%m-%d}_05_00PM.pdf")
        old = None if new else fetch(f"Injury-Report_{mid:%Y-%m-%d}_05PM.pdf")
        if new:
            hi = mid
        elif old:
            lo = mid
        else:  # no 5 PM report that day: step past it
            lo = mid
    return hi.date()


def games():
    rows = []
    for s in SEASONS:
        df = pd.read_csv(f"data/raw/nba/schedule_{s}.csv", dtype={"gameId": str})
        df = df[df.gameId.str.startswith("002")]  # regular season only
        for g in df.itertuples():
            tip_utc = datetime.strptime(g.gameDateTimeUTC, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
            tip_et = datetime.strptime(g.gameDateTimeEst, "%Y-%m-%dT%H:%M:%SZ")  # 'Z' is wrong: this is ET
            rows.append({"game_id": g.gameId, "season": s, "tip_utc": tip_utc, "tip_et": tip_et})
    return rows


def main():
    PDF_DIR.mkdir(parents=True, exist_ok=True)
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    gs = games()
    targets = sorted({(g["tip_et"] - LEAD, g["tip_utc"] - LEAD) for g in gs})
    try:
        new_from = switch_date()
        print(f"new file-name style from {new_from}", flush=True)
        picked = {}
        for i, (t_et, t_utc) in enumerate(targets):
            picked[(t_et, t_utc)] = (None, None)
            for name in candidates(t_et, t_et.date() >= new_from):
                lm = fetch(name)
                if lm and lm <= t_utc:
                    picked[(t_et, t_utc)] = (name, lm)
                    break
            if i % 100 == 0:
                CACHE.write_text(json.dumps(cache))
                print(f"{i}/{len(targets)} targets, {sum(v is not None for v in cache.values())} PDFs", flush=True)
    except Blocked as b:
        CACHE.write_text(json.dumps(cache))
        sys.exit(f"stopped: still blocked at {b}. Progress is cached; rerun later.")
    CACHE.write_text(json.dumps(cache))

    with open("data/interim/report_selection.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["game_id", "season", "tip_utc", "target_utc", "report_file", "report_last_modified_utc"])
        for g in gs:
            name, lm = picked[(g["tip_et"] - LEAD, g["tip_utc"] - LEAD)]
            w.writerow([g["game_id"], g["season"], g["tip_utc"].isoformat(), (g["tip_utc"] - LEAD).isoformat(),
                        name or "", lm.isoformat() if lm else ""])
    pdfs = sorted(PDF_DIR.glob("*.pdf"))
    (PDF_DIR / "SHA256SUMS").write_text("".join(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n" for p in pdfs))
    missing = sum(1 for g in gs if not picked[(g["tip_et"] - LEAD, g["tip_utc"] - LEAD)][0])
    print(f"done: {len(gs)} games, {missing} without a report, {len(pdfs)} PDFs, "
          f"{sum(p.stat().st_size for p in pdfs) / 1e6:.0f} MB", flush=True)


if __name__ == "__main__":
    main()
