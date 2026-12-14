"""Parse NBA official injury report PDFs into one CSV row per listed player.

Columns are located from the header words on each page (the old 9-column and the new
7-column layouts differ), rows from the horizontal rules, so multi-line cells stay whole.

Usage: python parse_injury_report.py <pdf>... --out rows.csv [--debug]
"""
import argparse
import csv
import re
import sys
from pathlib import Path
from collections import Counter

# header label (spaces removed, lowercase) -> our column name
HEADER_MAP = {"gamedate": "game_date", "gametime": "game_time", "matchup": "matchup", "team": "team",
              "playername": "player_name_raw", "category": "category", "reason": "reason",
              "currentstatus": "status", "previousstatus": "previous_status"}
STARTERS = ("Game", "Matchup", "Team", "Player", "Category", "Reason", "Current", "Previous")
FILL_DOWN = ["game_date", "game_time", "matchup", "team"]  # printed only on a group's first row
OUT_COLS = ["report_file", "report_time_et", "file_time_et", "game_date", "game_time", "matchup", "team",
            "player_name", "player_name_raw", "status", "reason"]

FNAME = re.compile(r"Injury-Report_(\d{4}-\d{2}-\d{2})_(\d{2})(?:_(\d{2}))?(AM|PM)\.pdf$")
TITLE = re.compile(r"Injury Report:\s*(\d{2})/(\d{2})/(\d{2})\s+(\d{2}):(\d{2})\s*(AM|PM)")


def title_time_et(text):
    """'Injury Report: 10/22/19 05:30 PM' -> '2019-10-22 17:30'. The file name can say 05PM for this
    report, so the title (matching the server's Last-Modified) is the real publish time."""
    m = TITLE.search(text or "")
    if not m:
        return None
    mo, d, y, hh, mm, ampm = m.groups()
    h = int(hh) % 12 + (12 if ampm == "PM" else 0)
    return f"20{y}-{mo}-{d} {h:02d}:{mm}"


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


def header_columns(words):
    """Words on the header line -> [(column name, left x)]. 'Game'+'Date' and 'GameDate' both -> game_date."""
    cols = []
    for w in sorted(words, key=lambda w: w["x0"]):
        if w["text"].startswith(STARTERS) or not cols:
            cols.append([w["text"], w["x0"]])
        else:
            cols[-1][0] += w["text"]
    return [(HEADER_MAP.get(n.lower().replace(" ", ""), n.lower()), x) for n, x in cols]


def table_right(lines, last_x, page_width):
    """Right edge of the table = where most row rules under the last column end.
    Rules can stop short of the page edge (2021: rows end at 827, one frame line at 835);
    a right edge past where the rules end drops the whole last column."""
    ends = [round(l["x1"]) for l in lines if abs(l["top"] - l["bottom"]) < 1 and l["x0"] <= last_x < l["x1"]]
    return Counter(ends).most_common(1)[0][0] if ends else page_width


def join_reason(category, reason):
    """Old layout splits 'Injury/Illness' | 'Right Knee'; join it like the new layout. '-' means empty."""
    return " - ".join(p for p in (category, reason) if p and p != "-")


def clean_rows(rows):
    """Row dicts -> cleaned dicts: noise dropped, group cells filled down, split reasons joined."""
    out = []
    for raw in rows:
        row = {k: " ".join((raw.get(k) or "").split()) for k in
               ["game_date", "game_time", "matchup", "team", "player_name_raw", "status", "category", "reason"]}
        row["reason"] = join_reason(row.pop("category"), row["reason"])
        text = " ".join(row.values())
        if not text.strip() or text.startswith("Injury Report:") or re.fullmatch(r"Page \d+ of \d+", text.strip()):
            continue
        only_reason = row["reason"] and not any(v for k, v in row.items() if k != "reason")
        if only_reason and out:  # a cell that spilled over a page break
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

    raw, cols = [], None
    with pdfplumber.open(path) as pdf:
        title_t = title_time_et(pdf.pages[0].extract_text(x_tolerance=1)) if pdf.pages else None
        for page in pdf.pages:
            words = page.extract_words(x_tolerance=1)
            hdr = next((w for w in words if w["text"].startswith("Matchup")), None)
            title = next((w for w in words if w["text"] == "Report:"), None)
            top = title["bottom"] + 1 if title else 0  # continuation pages: start below the page title
            if hdr:
                line = [w for w in words if abs(w["top"] - hdr["top"]) < 3]
                cols = header_columns(line)
                top = max(w["bottom"] for w in line) + 1
            if not cols:  # no header seen yet: nothing we can place
                continue
            right = table_right(page.lines, cols[-1][1], page.width)
            settings = {"vertical_strategy": "explicit", "horizontal_strategy": "lines", "text_x_tolerance": 1,
                        "explicit_vertical_lines": [x - 2 for _, x in cols] + [right]}
            for table in page.crop((0, top, page.width, page.height)).extract_tables(settings):
                for cells in table:
                    if debug:
                        print(f"[debug] {Path(path).name} p{page.page_number}: {cells}", file=sys.stderr)
                    raw.append(dict(zip([c for c, _ in cols], cells)))
    file_t = report_time_et(Path(path).name)
    rows = clean_rows(raw)
    for r in rows:
        r.update(report_file=Path(path).name, report_time_et=title_t or file_t, file_time_et=file_t,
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
