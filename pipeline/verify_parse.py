"""Step 3b: check the parsed rows against each PDF's own text layer.

1. Every PDF: how often each status appears on a player line ("Last, First ... Out") in the
   text must equal the parsed count; "NOT YET SUBMITTED" likewise.
2. Every month: 10 random parsed rows (seed 42), each field checked against the PDF text:
   player name, status on the same line, every reason word within 2 lines, matchup above.
This is an automated second reading of the same PDF; the visual checks are logged separately.

Outputs: results/parse_reconciliation.csv, results/monthly_sample.csv, data/verification/monthly_sample.csv
Usage: python pipeline/verify_parse.py
"""
import collections
import re
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import pandas as pd
import pdfplumber

STATUS = ("Out", "Questionable", "Probable", "Available", "Doubtful")
PLAYER_LINE = re.compile(r",\s*[^\n]*?\s(" + "|".join(STATUS) + r")\b")
MATCHUP = re.compile(r"\b([A-Z]{2,3}@[A-Z]{2,3})\b")
PDF_DIR = Path("data/raw/injury_pdfs")


def text_of(name):
    with pdfplumber.open(PDF_DIR / name) as pdf:
        return "\n".join(p.extract_text(x_tolerance=1) or "" for p in pdf.pages)


def count(name):
    t = text_of(name)
    c = collections.Counter(m.group(1) for m in PLAYER_LINE.finditer(t))
    c["NOT YET SUBMITTED"] = t.count("NOT YET SUBMITTED")
    return name, dict(c)


def squash(s):
    return " ".join(str(s).split())


def check_row(row, lines):
    name = squash(row.player_name_raw)
    hits = [i for i, l in enumerate(lines) if name in squash(l)]
    if not hits:
        return dict(ok_name=False, ok_status=False, ok_reason=False, ok_matchup=False)
    i = hits[0]
    # +5: a reason can spill past a page break, below "Page x of y" and the repeated title (2024-02-01 Morant)
    near = " ".join(lines[max(0, i - 2): i + 6])
    words = [w for w in re.split(r"\s+", row.reason) if w and w != "-"]
    above = next((MATCHUP.search(lines[k]).group(1) for k in range(i, -1, -1) if MATCHUP.search(lines[k])), None)
    return dict(ok_name=True, ok_status=bool(re.search(rf"\b{re.escape(row.status)}\b", lines[i])),
                ok_reason=all(w in near for w in words), ok_matchup=above == row.matchup)


def sample_month(args):
    month, rows = args
    out = []
    cache = {}
    for r in rows.itertuples():
        if r.report_file not in cache:
            cache[r.report_file] = text_of(r.report_file).splitlines()
        out.append({"month": month, "report_file": r.report_file, "player_name_raw": r.player_name_raw,
                    "status": r.status, "reason": r.reason, "matchup": r.matchup, **check_row(r, cache[r.report_file])})
    return out


def main():
    rows = pd.read_csv("data/interim/injury_rows.csv", dtype=str).fillna("")
    files = sorted(rows.report_file.unique())
    with ProcessPoolExecutor() as ex:
        truth = dict(ex.map(count, files, chunksize=16))
    rec = []
    for f, g in rows.groupby("report_file"):
        parsed = collections.Counter(g.status.where(g.status != "", g.reason))
        t = truth[f]
        keys = set(STATUS) | {"NOT YET SUBMITTED"}
        diff = {k: parsed.get(k, 0) - t.get(k, 0) for k in keys if parsed.get(k, 0) != t.get(k, 0)}
        rec.append({"report_file": f, "rows": len(g), "text_count": sum(t.get(k, 0) for k in keys),
                    "parsed_count": sum(parsed.get(k, 0) for k in keys), "match": not diff, "diff": diff or ""})
    rec = pd.DataFrame(rec)
    Path("results").mkdir(exist_ok=True)
    rec.to_csv("results/parse_reconciliation.csv", index=False)

    players = rows[rows.status != ""].copy()
    players["month"] = players.report_time_et.str[:7]
    groups = [(m, g.sample(min(10, len(g)), random_state=42)) for m, g in players.groupby("month")]
    with ProcessPoolExecutor() as ex:
        sample = pd.DataFrame([r for part in ex.map(sample_month, groups) for r in part])
    sample["ok"] = sample[["ok_name", "ok_status", "ok_reason", "ok_matchup"]].all(axis=1)
    Path("data/verification").mkdir(parents=True, exist_ok=True)
    sample.to_csv("data/verification/monthly_sample.csv", index=False)
    by_month = sample.groupby("month").agg(checked=("ok", "size"), errors=("ok", lambda s: int((~s).sum()))).reset_index()
    by_month.to_csv("results/monthly_sample.csv", index=False)

    print(f"PDFs: {len(rec)} | count matches: {rec.match.sum()} | mismatched: {(~rec.match).sum()}")
    print(f"monthly sample: {len(sample)} rows in {len(by_month)} months | errors: {(~sample.ok).sum()}")
    print("field errors:", {c: int((~sample[c]).sum()) for c in ("ok_name", "ok_status", "ok_reason", "ok_matchup")})


if __name__ == "__main__":
    main()
