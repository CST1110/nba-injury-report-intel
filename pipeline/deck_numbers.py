"""Step 6: gather every number the deck and the speaker script quote into results/deck_numbers.json,
so each figure on a slide traces back to one file.

Usage: python pipeline/deck_numbers.py
"""
import json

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
    n.update({k: s[k] for k in ("test_games", "train_games", "valid_games", "home_win_rate_test", "ci", "chosen_C",
                                "conclusions", "play_rates", "questionable_by_season")})
    json.dump(n, open(f"{R}/deck_numbers.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=str)
    print(json.dumps({k: v for k, v in n.items() if not isinstance(v, (list, dict))}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
