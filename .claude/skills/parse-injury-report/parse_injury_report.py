"""Parse NBA official injury report PDFs into one CSV row per listed player.

Usage: python parse_injury_report.py <pdf>... --out rows.csv [--debug]
"""
import argparse
import csv
import re
import sys
from pathlib import Path

COLS = ["game_date", "game_time", "matchup", "team", "player_name_raw", "status", "reason"]
FILL_DOWN = ["game_date", "game_time", "matchup", "team"]  # printed only on a group's first row
OUT_COLS = ["report_file", "report_time_et", "game_date", "game_time", "matchup", "team",
            "player_name", "player_name_raw", "status", "reason"]

FNAME = re.compile(r"Injury-Report_(\d{4}-\d{2}-\d{2})_(\d{2})(?:_(\d{2}))?(AM|PM)\.pdf$")


def report_time_et(filename):
    """'Injury-Report_2026-11-23_05_00PM.pdf' -> '2026-11-23 17:00' (US Eastern). Both name formats."""
    m = FNAME.search(filename)
    if not m:
        raise ValueError(f"unexpected file name: {filename}")
    date, hh, mm, ampm = m.groups()
    h = int(hh) % 12 + (12 if ampm == "PM" else 0)
    return f"{date} {h:02d}:{mm or '00'}"


def normalize_name(raw):
    """'Brown Jr., Jaylen' -> 'Jaylen Brown Jr.'; names without a comma are kept as-is."""
    raw = " ".join((raw or "").split())
    if "," not in raw:
        return raw
    last, first = (s.strip() for s in raw.split(",", 1))
    return f"{first} {last}"


def clean_rows(table_rows):
    """Raw table rows (lists of cells) -> dicts, with headers dropped, group cells filled down
    and wrapped reason lines joined to the row above."""
    out = []
    for cells in table_rows:
        cells = [" ".join((c or "").split()) for c in cells] + [""] * len(COLS)
        row = dict(zip(COLS, cells[: len(COLS)]))
        if row["game_date"] == "Game Date":  # header repeated on every page
            continue
        if not any(row.values()):
            continue
        only_reason = row["reason"] and not any(row[c] for c in COLS if c != "reason")
        if only_reason and out:  # wrapped continuation of the previous reason
            out[-1]["reason"] = f"{out[-1]['reason']} {row['reason']}".strip()
            continue
        if out:
            new_game = bool(row["matchup"])
            for c in FILL_DOWN:
                # a new matchup starts a new group: don't carry the old team into it
                if not row[c] and not (c == "team" and new_game):
                    row[c] = out[-1][c]
        out.append(row)
    return out


def parse_pdf(path, debug=False):
    import pdfplumber  # imported here so the pure functions above test without it

    raw = []
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                if debug:
                    for r in table[:8]:
                        print(f"[debug] {Path(path).name} p{page.page_number}: {r}", file=sys.stderr)
                raw.extend(table)
    t = report_time_et(Path(path).name)
    rows = clean_rows(raw)
    for r in rows:
        r.update(report_file=Path(path).name, report_time_et=t,
                 player_name=normalize_name(r["player_name_raw"]))
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdfs", nargs="+")
    ap.add_argument("--out", required=True)
    ap.add_argument("--debug", action="store_true")
    a = ap.parse_args()

    all_rows, empty = [], []
    for p in a.pdfs:
        rows = parse_pdf(p, a.debug)
        if not rows:
            empty.append(Path(p).name)
        all_rows.extend(rows)

    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    with open(a.out, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=OUT_COLS, extrasaction="ignore")
        w.writeheader()
        w.writerows(all_rows)
    print(f"{len(a.pdfs)} PDFs -> {len(all_rows)} rows -> {a.out}")
    if empty:
        print(f"WARNING: {len(empty)} PDFs gave 0 rows, open them: {empty[:10]}")


if __name__ == "__main__":
    main()
