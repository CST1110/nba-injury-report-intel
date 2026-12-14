"""Step 5: train B0/M1/M2 on a time split, evaluate on the test season once, draw charts.

Split: train 2021-22..2023-24, valid 2024-25 (picks regularization), test 2025-26 (scored once,
by a model refit on train+valid). Scores and bootstrap CIs come from site/metrics.js so the
deck, the report and the website show identical numbers.

Outputs: data/processed/predictions.csv (PRD 4.2), results/*.csv|json|png
Usage: python pipeline/model.py
"""
import json
import subprocess
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

M1 = ["pm10_diff", "rest_home", "rest_away", "b2b_home", "b2b_away"]
M2 = M1 + ["missing_home", "missing_away", "out_home", "out_away", "nys_home", "nys_away"]
CS = [0.01, 0.1, 1, 10]
RES = Path("results")
INK, INK2, GRID, AXIS = "#191919", "#666666", "#e7e7e7", "#c2c2c2"
SERIES = ["#257de0", "#f47230", "#00b894"]  # dataviz reference palette, slots 1-3 (validated all-pairs)
plt.rcParams.update({"font.family": ["Microsoft JhengHei", "sans-serif"], "font.size": 12,
                     "axes.edgecolor": AXIS, "axes.labelcolor": INK2, "xtick.color": INK2, "ytick.color": INK2,
                     "axes.spines.top": False, "axes.spines.right": False})


def node(task, payload):
    """Run a site/metrics.js function so every published number matches the website."""
    js = ("const M=require('./site/metrics.js');const d=JSON.parse(require('fs').readFileSync(0,'utf8'));"
          f"process.stdout.write(JSON.stringify(({task})(M,d)));")
    return json.loads(subprocess.run(["node", "-e", js], input=json.dumps(payload), capture_output=True,
                                     text=True, encoding="utf-8", check=True).stdout)


def ll(p, y):
    p = np.clip(p, 1e-15, 1 - 1e-15)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def fit(df, cols, C):
    return make_pipeline(StandardScaler(), LogisticRegression(C=C, max_iter=2000)).fit(df[cols], df.home_win)


def run(cols, tr, va, te):
    best = min(CS, key=lambda C: ll(fit(tr, cols, C).predict_proba(va[cols])[:, 1], va.home_win.values))
    m_tr, m_all = fit(tr, cols, best), fit(pd.concat([tr, va]), cols, best)
    return best, m_tr.predict_proba(tr[cols])[:, 1], m_tr.predict_proba(va[cols])[:, 1], m_all.predict_proba(te[cols])[:, 1], m_all


def wilson(k, n, z=1.96):
    if not n:
        return (float("nan"),) * 2
    p = k / n
    c = (p + z * z / (2 * n)) / (1 + z * z / n)
    h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return c - h, c + h


def main():
    RES.mkdir(exist_ok=True)
    f = pd.read_csv("data/processed/games_features.csv", dtype={"game_id": str})
    tr, va, te = (f[f.split == s].reset_index(drop=True) for s in ("train", "valid", "test"))

    preds = {"B0": [np.full(len(tr), tr.home_win.mean()), np.full(len(va), tr.home_win.mean()),
                    np.full(len(te), pd.concat([tr, va]).home_win.mean())]}
    chosen, coefs = {"B0": None}, None
    for name, cols in (("M1", M1), ("M2", M2)):
        C, ptr, pva, pte, model = run(cols, tr, va, te)
        preds[name], chosen[name] = [ptr, pva, pte], C
        if name == "M2":
            coefs = pd.DataFrame({"feature": cols, "std_coef": model[-1].coef_[0]}).sort_values("std_coef", key=abs, ascending=False)

    out = pd.concat([d.assign(**{f"p_{k}": preds[k][i] for k in preds}) for i, d in enumerate((tr, va, te))])
    out[["game_id", "season", "split", "home", "away", "home_win", "p_B0", "p_M1", "p_M2"]] \
        .to_csv("data/processed/predictions.csv", index=False)
    coefs.to_csv(RES / "m2_coefficients.csv", index=False)

    y = te.home_win.tolist()
    names = list(preds)
    res = node("(M,d)=>{const s=M.scoreModels(d.names,d.rows,d.y);"
               "return {scores:s.map(x=>({name:x.name,acc:x.acc,ll:x.ll,brier:x.brier})),"
               "cal:s.map(x=>({name:x.name,bins:M.calibration(x.p,d.y)})),"
               "ci:{M2_vs_M1:M.bootstrapImprovement(s[2].p,s[1].p,d.y),M1_vs_B0:M.bootstrapImprovement(s[1].p,s[0].p,d.y),"
               "M2_vs_B0:M.bootstrapImprovement(s[2].p,s[0].p,d.y)},"
               "concl:[...M.concludeModels(s,d.y),...M.concludeCalibration(s,d.y)]}}",
               {"names": names, "rows": [[float(preds[k][2][i]) for k in names] for i in range(len(te))], "y": y})
    comp = pd.DataFrame(res["scores"]).assign(C=[chosen[n] for n in names],
                                               features=[0, len(M1), len(M2)], test_games=len(te))
    comp.to_csv(RES / "model_comparison.csv", index=False)

    # --- sub-question: P(play | status), all study seasons, rows whose player was matched
    inj = pd.read_csv("data/processed/injury_status.csv", dtype={"game_id": str})
    known = inj[inj.played.notna()].copy()
    known["played"] = known.played.astype(int)
    rates = node("(M,d)=>M.playRates(d)", known[["status", "played"]].to_dict("records"))
    for r in rates:
        r["ci_lo"], r["ci_hi"] = wilson(r["played"], r["n"])
    pd.DataFrame(rates).to_csv(RES / "play_rates.csv", index=False)
    q = known[known.status == "Questionable"]
    by_season = q.groupby("season").played.agg(["sum", "count"]).reset_index()
    by_season["rate"] = by_season["sum"] / by_season["count"]
    by_season.to_csv(RES / "questionable_by_season.csv", index=False)
    cat = q.assign(category=q.reason.fillna("").str.split(" - ").str[0].replace("", "(none)"))
    by_cat = cat.groupby("category").played.agg(["sum", "count"]).reset_index().query("count >= 30")
    by_cat["rate"] = by_cat["sum"] / by_cat["count"]
    by_cat.sort_values("count", ascending=False).to_csv(RES / "questionable_by_category.csv", index=False)

    summary = {"test_games": len(te), "train_games": len(tr), "valid_games": len(va),
               "home_win_rate_test": float(np.mean(y)), "scores": res["scores"], "ci": res["ci"],
               "chosen_C": chosen, "conclusions": res["concl"],
               "play_rates": rates, "questionable_by_season": by_season.to_dict("records"),
               "injury_rows": int(len(inj)), "injury_rows_matched": int(len(known))}
    (RES / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    charts(res["cal"], rates, by_season)
    print(json.dumps({k: summary[k] for k in ("scores", "ci", "chosen_C")}, indent=1))
    print("\n".join(res["concl"]))


def charts(cal, rates, by_season):
    # calibration: one hue per model in fixed order, diagonal reference, direct labels + legend
    fig, ax = plt.subplots(figsize=(7, 6), dpi=200)
    ax.plot([0, 1], [0, 1], ls="--", color=AXIS, lw=1.2, label="完美校準")
    for i, m in enumerate(cal):
        b = [x for x in m["bins"] if x["n"] >= 20]
        ax.plot([x["pred"] for x in b], [x["obs"] for x in b], color=SERIES[i], lw=2, marker="o", ms=6,
                mec="white", mew=1.5, label=m["name"])
    ax.set(xlim=(0, 1), ylim=(0, 1), xlabel="模型預測的主隊勝率", ylabel="實際主隊勝率")
    ax.grid(color=GRID, lw=0.8)
    ax.xaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1))
    ax.yaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1))
    ax.legend(frameon=False, loc="upper left")
    fig.tight_layout()
    fig.savefig(RES / "calibration.png")
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(8, 4.5), dpi=200)
    labels = [r["status"] for r in rates]
    vals = [r["rate"] for r in rates]
    bars = ax.bar(labels, vals, color=SERIES[0], width=0.6)
    for b, r in zip(bars, rates):
        ax.text(b.get_x() + b.get_width() / 2, b.get_height() + 0.02, f"{r['rate']:.1%}\n(n={r['n']:,})",
                ha="center", va="bottom", color=INK, fontsize=11)
    ax.set_ylim(0, 1.18)
    ax.yaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1))
    ax.set_ylabel("實際出賽率")
    ax.grid(axis="y", color=GRID, lw=0.8)
    ax.set_axisbelow(True)
    fig.tight_layout()
    fig.savefig(RES / "play_rates.png")
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(8, 4), dpi=200)
    bars = ax.bar(by_season.season, by_season.rate, color=SERIES[0], width=0.55)
    for b, (_, r) in zip(bars, by_season.iterrows()):
        ax.text(b.get_x() + b.get_width() / 2, b.get_height() + 0.02, f"{r.rate:.1%}\n(n={int(r['count']):,})",
                ha="center", va="bottom", color=INK, fontsize=11)
    ax.set_ylim(0, 1.1)
    ax.yaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1))
    ax.set_ylabel("Questionable 實際出賽率")
    ax.grid(axis="y", color=GRID, lw=0.8)
    ax.set_axisbelow(True)
    fig.tight_layout()
    fig.savefig(RES / "questionable_by_season.png")
    plt.close(fig)


if __name__ == "__main__":
    main()
