const test = require("node:test");
const assert = require("node:assert");
const M = require("./metrics.js");

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test("basic scores", () => {
  close(M.accuracy([0.9, 0.2, 0.6], [1, 0, 0]), 2 / 3);
  close(M.logLoss([0.5, 0.5], [1, 0]), Math.log(2));
  close(M.brier([1, 0], [1, 1]), 0.5);
  assert.ok(Number.isFinite(M.logLoss([1], [0]))); // clipped, not Infinity
});

test("calibration bins", () => {
  const bins = M.calibration([0.05, 0.08, 0.95, 1.0], [0, 1, 1, 1]);
  assert.strictEqual(bins.length, 2);
  close(bins[0].obs, 0.5);
  assert.strictEqual(bins[1].n, 2); // p=1.0 lands in the top bin
});

test("bootstrap: identical models give exactly 0, clearly better model excludes 0", () => {
  const y = Array.from({ length: 200 }, (_, i) => i % 2);
  const same = M.bootstrapImprovement(y.map(() => 0.5), y.map(() => 0.5), y);
  assert.deepStrictEqual([same.est, same.lo, same.hi], [0, 0, 0]);
  const good = y.map((v) => (v ? 0.8 : 0.2));
  const ci = M.bootstrapImprovement(good, y.map(() => 0.5), y);
  assert.ok(ci.lo > 0);
  assert.deepStrictEqual(ci, M.bootstrapImprovement(good, y.map(() => 0.5), y)); // seeded = reproducible
});

test("play rates: status order and rates", () => {
  const r = M.playRates([
    { status: "Questionable", played: 1 }, { status: "Questionable", played: 0 },
    { status: "Out", played: 0 }, { status: "Zed", played: 1 },
  ]);
  assert.deepStrictEqual(r.map((x) => x.status), ["Out", "Questionable", "Zed"]);
  close(r[1].rate, 0.5);
});

test("validation rejects missing columns and drops bad rows", () => {
  assert.ok(M.validateInjury([], ["season", "team"]).errors[0].includes("player_name"));
  const v = M.validateInjury(
    [{ season: "2025-26", team: "A", player_name: "x", status: "Out", played: "yes" },
     { season: "2025-26", team: "A", player_name: "y", status: "Out", played: "maybe" }],
    ["season", "team", "player_name", "status", "played"]);
  assert.strictEqual(v.rows.length, 1);
  assert.strictEqual(v.dropped, 1);
  const u = M.validateInjury(
    [{ season: "s", team: "A", player_name: "x", player_id: "", status: "Out", played: "" },
     { season: "s", team: "A", player_name: "y", player_id: "7", status: "Out", played: "" }],
    ["season", "team", "player_name", "player_id", "status", "played"]);
  assert.strictEqual(u.rows.length, 1); // unmatched kept for the quality list, matched-but-blank dropped
  assert.strictEqual(u.rows[0].played, null);
  assert.deepStrictEqual(M.playRates(u.rows), []); // unknown outcome never enters a rate

  assert.strictEqual(M.validatePredictions([], ["season", "home_win"]).errors.length, 1);
  const p = M.validatePredictions(
    [{ season: "s", home_win: "1", p_M1: "0.6" }, { season: "s", home_win: "1", p_M1: "1.4" },
     { season: "s", home_win: "1", p_M1: "" }],
    ["season", "home_win", "p_M1"]);
  assert.deepStrictEqual(p.models, ["M1"]);
  assert.strictEqual(p.rows.length, 1);
});

test("conclusions react to the data", () => {
  const rates = M.playRates([
    ...Array(40).fill({ status: "Questionable", played: 1 }), ...Array(10).fill({ status: "Questionable", played: 0 }),
    ...Array(9).fill({ status: "Out", played: 0 }), { status: "Out", played: 1 },
  ]);
  const text = M.concludePlayRates(rates).join(" ");
  assert.ok(text.includes("80.0%") && text.includes("多數最後會上場"));
  assert.ok(text.includes("Out 狀態仍有 10.0%"));

  const y = Array.from({ length: 400 }, (_, i) => i % 2);
  const rowsP = y.map((v) => [0.5, v ? 0.8 : 0.2]);
  const s = M.scoreModels(["M1", "M2"], rowsP, y);
  assert.ok(M.concludeModels(s, y).join(" ").includes("M2 比 M1 好"));
  const same = M.scoreModels(["M1", "M2"], y.map(() => [0.5, 0.5]), y);
  assert.ok(M.concludeModels(same, y).join(" ").includes("差距不明確"));
  const cal = M.concludeCalibration(s, y);
  assert.ok(cal[0].includes("校準良好")); // M1: always 0.5, observed 0.5
  assert.ok(cal[1].includes("20.0 個百分點")); // M2: 0.8 → wins 100%, 0.2 → wins 0%
});
