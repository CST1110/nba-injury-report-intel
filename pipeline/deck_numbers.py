"""Step 6: gather every number the deck and the speaker script quote into results/deck_numbers.json,
so each figure on a slide traces back to one file.

Usage: python pipeline/deck_numbers.py
"""
import json
import math

import pandas as pd

R, P = "results", "data/processed"


def main():
    s = json.load(open(f"{R}/summary.json", encoding="utf-8"))
    sel = pd.read_csv("data/interim/report_selection.csv", dtype=str)
    rows = pd.read_csv("data/interim/injury_rows.csv", dtype=str).fillna("")
    rec = pd.read_csv(f"{R}/parse_reconciliation.csv")
    mon = pd.read_csv(f"{R}/monthly_sample.csv")
    inj = pd.read_csv(f"{P}/injury_status.csv", dtype=str).fillna("")
    um = pd.read_csv(f"{P}/unmatched_players.csv")
    feats = pd.read_csv(f"{P}/games_features.csv", dtype=str)
    comp = pd.read_csv(f"{R}/model_comparison.csv")
    coef = pd.read_csv(f"{R}/m2_coefficients.csv")
    qcat = pd.read_csv(f"{R}/questionable_by_category.csv")

    n = {
        "games": len(sel), "games_with_report": int((sel.report_file.fillna("") != "").sum()),
        "pdfs": int(rec.shape[0]), "parsed_rows": len(rows),
        "parsed_player_rows": int((rows.status != "").sum()),
        "nys_rows": int(rows.reason.str.contains("NOT YET SUBMITTED").sum()),
        "recon_match": int(rec.match.sum()), "recon_total": int(len(rec)),
        "recon_mismatch_files": rec.loc[~rec.match, "report_file"].tolist()[:10],
        "months": int(len(mon)), "sample_rows": int(mon.checked.sum()), "sample_errors": int(mon.errors.sum()),
        "status_rows": len(inj), "matched_rows": int((inj.player_id != "").sum()),
        "match_how": inj.match_how.value_counts().to_dict(),
        "unmatched_rows": int(um.n.sum()), "unmatched_names": int(um.player_name_raw.nunique()),
        "unmatched_top": um.head(12).to_dict("records"),
        "split_games": feats.split.value_counts().to_dict(),
        "in_report_share": float(feats.in_report.astype(int).mean()),
        "nys_games": int(((feats.nys_home.astype(int) == 1) | (feats.nys_away.astype(int) == 1)).sum()),
        "games_not_in_report": int((feats.in_report.astype(int) == 0).sum()),
        "models": comp.astype(object).where(comp.notna(), None).to_dict("records"), "coef": coef.to_dict("records"),
        "q_by_category": qcat.to_dict("records"),
    }
    # pre-game check: how long before tip-off was the chosen report published?
    lead = (pd.to_datetime(sel.tip_utc) - pd.to_datetime(sel.report_last_modified_utc)).dt.total_seconds() / 60
    n["lead_minutes"] = {"median": float(lead.median()), "min": float(lead.min()), "p90": float(lead.quantile(0.9)),
                         "share_le_120": float((lead <= 120).mean())}
    # parse reconciliation by season (season from the report date: Aug-Dec belongs to the season starting that year)
    d = pd.to_datetime(rec.report_file.str[14:24])
    y = d.dt.year.where(d.dt.month >= 8, d.dt.year - 1)
    rec["season"] = y.astype(str) + "-" + ((y + 1) % 100).astype(str).str.zfill(2)
    n["recon_by_season"] = (rec.groupby("season").agg(pdfs=("match", "size"), matched=("match", "sum"), rows=("rows", "sum"))
                            .reset_index().astype({"matched": int, "rows": int}).to_dict("records"))
    smp = pd.read_csv("data/verification/monthly_sample.csv")
    n["field_checks"] = {c: {"ok": int(smp[c].sum()), "total": int(len(smp))} for c in ("ok_name", "ok_status", "ok_reason", "ok_matchup")}
    # B0/M1/M2 on the validation and the test season (same formulas as site/metrics.js)
    pr = pd.read_csv(f"{P}/predictions.csv")
    n["scores_by_split"] = []
    for split in ("valid", "test"):
        g = pr[pr.split == split]
        for m in ("B0", "M1", "M2"):
            p = g[f"p_{m}"].clip(1e-15, 1 - 1e-15)
            n["scores_by_split"].append({"split": split, "model": m, "acc": float(((p >= 0.5).astype(int) == g.home_win).mean()),
                                         "ll": float(-(g.home_win * p.map(math.log) + (1 - g.home_win) * (1 - p).map(math.log)).mean()),
                                         "brier": float(((p - g.home_win) ** 2).mean()), "games": int(len(g))})
    n.update({k: s[k] for k in ("test_games", "train_games", "valid_games", "home_win_rate_test", "ci", "chosen_C",
                                "conclusions", "play_rates", "questionable_by_season")})
    json.dump(n, open(f"{R}/deck_numbers.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=str)
    print(json.dumps({k: v for k, v in n.items() if not isinstance(v, (list, dict))}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
