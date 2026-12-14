"""Step 3: parse every selected PDF with the parse-injury-report skill, in parallel.

Usage: python pipeline/parse_all.py   ->  data/interim/injury_rows.csv
"""
import csv
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / ".claude/skills/parse-injury-report"))
from parse_injury_report import OUT_COLS, parse_pdf  # noqa: E402

import pandas as pd  # noqa: E402


def main():
    sel = pd.read_csv("data/interim/report_selection.csv", dtype=str).fillna("")
    files = sorted({f for f in sel.report_file if f})
    paths = [str(Path("data/raw/injury_pdfs") / f) for f in files]
    with ProcessPoolExecutor() as ex:
        parts = list(ex.map(parse_pdf, paths, chunksize=8))
    empty = [f for f, rows in zip(files, parts) if not rows]
    with open("data/interim/injury_rows.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=OUT_COLS, extrasaction="ignore")
        w.writeheader()
        for rows in parts:
            w.writerows(rows)
    print(f"{len(files)} PDFs -> {sum(map(len, parts))} rows; {len(empty)} PDFs gave 0 rows: {empty[:10]}")


if __name__ == "__main__":
    main()
