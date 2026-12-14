// Pure analysis + conclusion logic, shared by index.html and metrics.test.js (no DOM here).
(function (root) {
  const EPS = 1e-15;
  const clip = (p) => Math.min(1 - EPS, Math.max(EPS, p));
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const ll1 = (p, y) => -(y * Math.log(clip(p)) + (1 - y) * Math.log(1 - clip(p)));
  const pct = (x) => (x * 100).toFixed(1) + "%";

  const accuracy = (p, y) => mean(p.map((q, i) => ((q >= 0.5 ? 1 : 0) === y[i] ? 1 : 0)));
  const logLoss = (p, y) => mean(p.map((q, i) => ll1(q, y[i])));
  const brier = (p, y) => mean(p.map((q, i) => (q - y[i]) ** 2));

  function calibration(p, y, k = 10) {
    const bins = Array.from({ length: k }, () => ({ n: 0, sp: 0, sy: 0 }));
    p.forEach((q, i) => {
      const b = bins[Math.min(k - 1, Math.floor(q * k))];
      b.n++; b.sp += q; b.sy += y[i];
    });
    return bins.filter((b) => b.n).map((b) => ({ n: b.n, pred: b.sp / b.n, obs: b.sy / b.n }));
  }

  function rng(seed) { // mulberry32: fixed seed so the same file always gives the same CI
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Paired bootstrap of mean log-loss improvement of A over B (positive = A better).
  function bootstrapImprovement(pA, pB, y, iters = 1000, seed = 42) {
    const r = rng(seed), n = y.length;
    const d = y.map((yi, i) => ll1(pB[i], yi) - ll1(pA[i], yi));
    const stats = [];
    for (let it = 0; it < iters; it++) {
      let s = 0;
      for (let j = 0; j < n; j++) s += d[Math.floor(r() * n)];
      stats.push(s / n);
    }
    stats.sort((a, b) => a - b);
    return { est: mean(d), lo: stats[Math.floor(0.025 * iters)], hi: stats[Math.ceil(0.975 * iters) - 1] };
  }

  // Wilson score interval for k successes out of n (stays inside 0-1, works for small n)
  function wilson(k, n, z = 1.96) {
    if (!n) return { lo: 0, hi: 0 };
    const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
    return { lo: (c - m) / d, hi: (c + m) / d };
  }

  // "Injury/Illness - Left Ankle; Sprain" -> "Injury/Illness"; "Not With Team" stays as is
  const category = (reason) => String(reason || "").split(" - ")[0].trim() || "（未填）";

  // Play rate of one status grouped by key(row): season, team, reason category...
  function rateBy(rows, key, status = "Questionable") {
    const g = new Map();
    for (const r of rows) {
      if (r.played === null || r.status !== status) continue;
      const k = key(r), e = g.get(k) || { key: k, n: 0, played: 0 };
      e.n++; e.played += r.played;
      g.set(k, e);
    }
    return [...g.values()].map((e) => ({ ...e, rate: e.played / e.n, ...wilson(e.played, e.n) }));
  }

  // Which model pairs to compare: M2 vs M1 vs B0 when present, else each model against the first column.
  function comparePairs(scores, y) {
    const by = Object.fromEntries(scores.map((s) => [s.name, s]));
    const pairs = by.M1 && by.M2 ? [["M2", "M1"], ...(by.B0 ? [["M1", "B0"], ["M2", "B0"]] : [])]
      : scores.slice(1).map((s) => [s.name, scores[0].name]);
    return pairs.map(([a, b]) => ({ a, b, ...bootstrapImprovement(by[a].p, by[b].p, y) }));
  }

  const STATUS_ORDER = ["Out", "Doubtful", "Questionable", "Probable", "Available"];
  function playRates(rows) {
    const g = new Map();
    for (const r of rows) {
      if (r.played === null) continue; // unmatched player: outcome unknown, shown only in data quality
      const e = g.get(r.status) || { status: r.status, n: 0, played: 0 };
      e.n++; e.played += r.played;
      g.set(r.status, e);
    }
    const rank = (s) => (STATUS_ORDER.includes(s) ? STATUS_ORDER.indexOf(s) : 99);
    return [...g.values()]
      .map((e) => ({ ...e, rate: e.played / e.n, ...wilson(e.played, e.n) }))
      .sort((a, b) => rank(a.status) - rank(b.status) || a.status.localeCompare(b.status));
  }

  function parse01(v) {
    const s = String(v ?? "").trim().toLowerCase();
    if (["1", "true", "yes", "y"].includes(s)) return 1;
    if (["0", "false", "no", "n"].includes(s)) return 0;
    return null;
  }

  // Trust boundary: uploaded CSVs. Missing columns reject the file; bad rows are dropped and counted.
  function validateInjury(data, fields) {
    const need = ["season", "team", "player_name", "status", "played"];
    const missing = need.filter((c) => !fields.includes(c));
    if (missing.length) return { errors: [`缺少必要欄位：${missing.join("、")}`], rows: [], dropped: 0 };
    const rows = [];
    for (const d of data) {
      const played = parse01(d.played), status = String(d.status ?? "").trim();
      const player_id = String(d.player_id ?? "").trim();
      // a blank `played` is allowed only for unmatched players (no player_id): we cannot know their outcome
      const blank = String(d.played ?? "").trim() === "";
      if (!status || (played === null && (player_id || !blank))) continue;
      rows.push({ season: String(d.season).trim(), team: String(d.team).trim(), player_name: String(d.player_name).trim(),
        player_id, status, played, reason: String(d.reason ?? "").trim() });
    }
    return { errors: [], rows, dropped: data.length - rows.length, hasPlayerId: fields.includes("player_id"), hasReason: fields.includes("reason") };
  }

  function validatePredictions(data, fields) {
    const models = fields.filter((c) => c.startsWith("p_") && c.length > 2);
    const errors = ["season", "home_win"].filter((c) => !fields.includes(c)).map((c) => `缺少必要欄位：${c}`);
    if (!models.length) errors.push("至少要有一個 p_<模型名> 欄位");
    if (errors.length) return { errors, rows: [], dropped: 0, models: [] };
    const rows = [];
    for (const d of data) {
      const y = parse01(d.home_win);
      const p = models.map((m) => Number(d[m]));
      if (y === null || p.some((q) => String(d[models[0]]).trim() === "" || !Number.isFinite(q) || q < 0 || q > 1)) continue;
      rows.push({ season: String(d.season).trim(), split: String(d.split ?? "").trim(), home_win: y, p });
    }
    return { errors: [], rows, dropped: data.length - rows.length, models: models.map((m) => m.slice(2)), hasSplit: fields.includes("split") };
  }

  function concludePlayRates(rates) {
    const total = rates.reduce((s, r) => s + r.n, 0);
    const out = [];
    if (!total) return ["篩選後沒有資料。"];
    if (total < 30) out.push(`⚠️ 只有 ${total} 筆資料，比例很不穩定。`);
    const q = rates.find((r) => r.status === "Questionable");
    if (q) {
      out.push(`Questionable 球員實際出賽率是 ${pct(q.rate)}（${q.played}／${q.n} 人次）：` +
        (q.rate >= 0.5 ? "多數最後會上場，把 Questionable 當成缺陣會高估傷兵影響。" : "多數最後沒有上場，可以接近當成缺陣處理。"));
    } else {
      out.push("資料裡沒有 Questionable 狀態，無法回答子問題。");
    }
    for (const s of ["Out", "Doubtful"]) {
      const r = rates.find((x) => x.status === s);
      if (r && r.rate > 0.05)
        out.push(`⚠️ ${s} 狀態仍有 ${pct(r.rate)} 出賽，偏高：檢查是否用到太早的報告版本，或球員名稱對錯人。`);
    }
    return out;
  }

  function scoreModels(models, rowsP, y) {
    return models.map((name, i) => {
      const p = rowsP.map((ps) => ps[i]);
      return { name, p, acc: accuracy(p, y), ll: logLoss(p, y), brier: brier(p, y) };
    });
  }

  function concludeModels(scores, y) {
    const out = [];
    if (!y.length) return ["篩選後沒有比賽資料。"];
    if (y.length < 30) out.push(`⚠️ 只有 ${y.length} 場比賽，結論不穩定。`);
    out.push(`共 ${y.length} 場，主隊實際勝率 ${pct(mean(y))}。`);
    const sorted = [...scores].sort((a, b) => a.ll - b.ll);
    out.push(`以對數損失（越低越好）來看，表現最好的是 ${sorted[0].name}（${sorted[0].ll.toFixed(4)}），準確率 ${pct(sorted[0].acc)}。`);
    let a = scores.find((s) => s.name === "M2"), b = scores.find((s) => s.name === "M1");
    if (!(a && b)) { if (scores.length < 2) return out; [a, b] = sorted; }
    const ci = bootstrapImprovement(a.p, b.p, y);
    const range = `改善 ${ci.est.toFixed(4)}，95% 信賴區間 [${ci.lo.toFixed(4)}, ${ci.hi.toFixed(4)}]`;
    if (ci.lo > 0) out.push(`${a.name} 比 ${b.name} 好：${range}，區間不含 0，進步不太可能只是隨機波動。`);
    else if (ci.hi < 0) out.push(`${a.name} 反而比 ${b.name} 差：${range}，區間不含 0。`);
    else out.push(`${a.name} 和 ${b.name} 的差距不明確：${range}，區間包含 0，差異可能只是隨機波動，不能說有進步。`);
    return out;
  }

  function concludeCalibration(scores, y, minN = 20) {
    return scores.map((s) => {
      const bins = calibration(s.p, y).filter((b) => b.n >= minN);
      if (!bins.length) return `${s.name}：每個區間都少於 ${minN} 場，無法判斷校準。`;
      const worst = bins.reduce((w, b) => (Math.abs(b.pred - b.obs) > Math.abs(w.pred - w.obs) ? b : w));
      const gap = worst.obs - worst.pred;
      return Math.abs(gap) <= 0.05
        ? `${s.name}：校準良好，各區間的預測和實際勝率差距都在 5 個百分點以內。`
        : `${s.name}：預測 ${pct(worst.pred)} 附近的比賽，實際勝率是 ${pct(worst.obs)}，模型${gap < 0 ? "高估" : "低估"}了 ${Math.abs(gap * 100).toFixed(1)} 個百分點（${worst.n} 場）。`;
    });
  }

  const api = { accuracy, logLoss, brier, calibration, bootstrapImprovement, playRates, parse01, wilson, category, rateBy, comparePairs,
    validateInjury, validatePredictions, concludePlayRates, scoreModels, concludeModels, concludeCalibration, pct };
  root.Metrics = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
