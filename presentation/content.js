// Slide copy and speaker notes, shared by build_deck.js (PPT) and build_script.js (Word).
// Every number comes from results/deck_numbers.json; the wording of each verdict is chosen from the
// confidence interval, so a rerun with new data can never print "improved" when it did not.
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const num = (x) => Number(x).toLocaleString("en-US");
const f4 = (x) => Number(x).toFixed(4);
const f2 = (x) => Number(x).toFixed(2);

// ci = {est, lo, hi} of a log-loss improvement (positive = better)
function verdict(ci) {
  const range = `95% 信賴區間 [${f4(ci.lo)}, ${f4(ci.hi)}]`;
  if (ci.lo > 0) return { word: "顯著進步", line: `改善 ${f4(ci.est)}，${range}，整個區間大於 0，進步不是隨機波動。` };
  if (ci.hi < 0) return { word: "顯著變差", line: `變差 ${f4(-ci.est)}，${range}，整個區間小於 0。` };
  return { word: "差異不明確", line: `改善 ${f4(ci.est)}，${range}，區間包含 0，不能說有進步。` };
}

const FEATURE = {
  pm10_diff: "近 10 場淨勝分差", rest_home: "主隊休息天數", rest_away: "客隊休息天數",
  b2b_home: "主隊背靠背", b2b_away: "客隊背靠背", missing_home: "主隊預期缺陣重要性",
  missing_away: "客隊預期缺陣重要性", out_home: "主隊 Out/Doubtful 人數", out_away: "客隊 Out/Doubtful 人數",
  nys_home: "主隊報告未交", nys_away: "客隊報告未交",
};
const INJURY_FEATURES = ["missing_home", "missing_away", "out_home", "out_away", "nys_home", "nys_away"];
const MATCH = { full: "全名相同", "season logs": "逐場紀錄裡同名", bare: "去掉 Jr. 等後綴", "team+last": "同隊同姓且唯一", ambiguous: "同名多人", "not found": "找不到" };
const MODEL = { B0: "B0 一律押主隊", M1: "M1 不含傷兵", M2: "M2 含傷兵" };
const ORDER = ["Out", "Doubtful", "Questionable", "Probable", "Available"];
const firstLast = (raw) => (raw.includes(",") ? raw.split(",").slice(1).join(",").trim() + " " + raw.split(",")[0].trim() : raw);

function slidesText(N) {
  const m = Object.fromEntries(N.models.map((r) => [r.name, r]));
  const v21 = verdict(N.ci.M1_vs_B0), v2b = verdict(N.ci.M2_vs_B0), v = verdict(N.ci.M2_vs_M1);
  const rate = Object.fromEntries(N.play_rates.map((r) => [r.status, r]));
  const Q = rate.Questionable;
  const qs0 = N.questionable_by_season.filter((r) => r.count >= 30);
  const qs = qs0.length ? qs0 : N.questionable_by_season;
  const qMin = qs.reduce((a, b) => (b.rate < a.rate ? b : a)), qMax = qs.reduce((a, b) => (b.rate > a.rate ? b : a));
  const coef = [...N.coef].sort((a, b) => Math.abs(b.std_coef) - Math.abs(a.std_coef));
  const top = coef[0];
  const inj = coef.filter((c) => INJURY_FEATURES.includes(c.feature));
  const topInj = inj[0];
  const cMiss = Object.fromEntries(N.coef.map((c) => [c.feature, c.std_coef]));
  const missSensible = cMiss.missing_home < 0 && cMiss.missing_away > 0;
  const matchShare = N.matched_rows / N.status_rows;
  const calib = N.conclusions.filter((s) => /^(B0|M1|M2)：/.test(s));
  const seasons = (s) => num(N.split_games[s] || 0);
  const nysText = N.nys_games ? `有 ${num(N.nys_games)} 場選中的報告裡有球隊「報告未交」。`
    : "選中的報告裡沒有任何球隊是「報告未交」，所以這個特徵實際上沒有作用（係數 0）。";
  const why = v.word === "顯著進步" ? "傷兵報告在球隊近況之外，確實帶來了額外資訊。"
    : "可能的解釋是：球隊最近的表現已經反映了大部分長期傷兵的影響，賽前報告能額外補充的有限。";

  return [
    { // 0 title
      title: "傷兵報告的情報價值",
      subtitle: "NBA 官方傷病報告能讓勝負預測進步多少？\n運動情報蒐集與大數據分析實務研究｜個人專題｜資料來源：NBA.com",
      notes: "大家好，我的題目是「傷兵報告的情報價值」。\n" +
        "NBA 每天會發布官方傷兵報告，列出每位球員是 Out、Questionable 還是 Probable。我想回答兩個問題：第一，把這份報告加進勝負預測模型，預測能進步多少；第二，被標成 Questionable、也就是出賽成疑的球員，最後到底有多少人真的上場。\n" +
        "這個專題的三條紀律是查證、可重現、誠實：每一個數字都可以從資料和程式重新算出來。",
    },
    { // 1 answer first
      title: "先講答案",
      stats: [
        { big: `${pct(m.M1.acc)} → ${pct(m.M2.acc)}`, label: `測試季準確率：不含傷兵 → 含傷兵（${num(N.test_games)} 場）` },
        { big: pct(Q.rate), label: `Questionable 球員實際上場的比例（${num(Q.n)} 人次）` },
        { big: `${N.recon_match}/${N.recon_total}`, label: "份 PDF 的解析筆數與原文完全一致" },
      ],
      points: [
        `主問題：加入傷兵資訊後（M2 對 M1），對數損失${v.line}結論：${v.word}。`,
        `子問題：Questionable 球員有 ${pct(Q.rate)} 實際上場，95% 信賴區間 ${pct(Q.ci_lo)}–${pct(Q.ci_hi)}。`,
        `查證：每月抽 10 筆、共 ${num(N.sample_rows)} 筆逐欄比對，${N.sample_errors} 筆不一致；${pct(matchShare)} 的報告列對上球員代碼。`,
      ],
      notes: "先講答案。\n" +
        `主問題：在 2025-26 測試季的 ${num(N.test_games)} 場比賽，不含傷兵資訊的模型準確率是 ${pct(m.M1.acc)}，加入傷兵資訊後是 ${pct(m.M2.acc)}。但準確率只看猜對猜錯，我主要看的是對數損失，它會懲罰「很有把握卻猜錯」的預測。加入傷兵資訊後，對數損失${v.line}所以我的結論是「${v.word}」。\n` +
        `子問題：Questionable 的球員，五個賽季合計 ${num(Q.n)} 人次裡有 ${pct(Q.rate)} 最後上場。\n` +
        `最後是資料可不可信：${N.recon_total} 份報告的解析筆數全部和原文比對過，每個月再抽 10 筆逐欄核對。`,
    },
    { // 2 data
      title: "資料與流程",
      sources: [
        { name: "NBA 官方傷兵報告（PDF）", desc: `ak-static.cms.nba.com。每場比賽選開賽前 1 小時的最後一份，共 ${num(N.pdfs)} 份、${num(N.parsed_player_rows)} 列球員狀態。` },
        { name: "比賽與球員數據（nba_api）", desc: "LeagueGameFinder、PlayerGameLogs、BoxScore。用來判斷球員有沒有上場，以及計算球隊近況。" },
        { name: "賽程（ScheduleLeagueV2）", desc: "提供精確的開賽時間（gameDateTimeUTC），用來判斷哪一份報告算「賽前」。" },
      ],
      steps: [
        { name: "抓資料", desc: "比賽、球員逐場紀錄、賽程，存檔並記錄 SHA-256" },
        { name: "選報告", desc: `${num(N.games)} 場比賽，各選開賽前 1 小時最後一份` },
        { name: "解析與核對", desc: "自製 Skill 解析 PDF，再和原文比對" },
        { name: "名稱對齊與特徵", desc: "報告上的名字對到球員代碼，算缺陣重要性" },
        { name: "建模與評估", desc: "B0／M1／M2，測試季只評估一次" },
      ],
      notes: "資料有三個來源，全部來自 NBA.com。\n" +
        `第一個是官方傷兵報告的 PDF。官方一天會發布很多份，我替每場比賽挑「開賽前 1 小時以前最後發布的那一份」，總共 ${num(N.pdfs)} 份 PDF、${num(N.parsed_player_rows)} 列球員狀態。\n` +
        "第二個是 nba_api 的比賽與球員數據，用來判斷球員有沒有上場，以及計算球隊最近的表現。第三個是賽程，提供精確的開賽時間。\n" +
        "流程分五步：抓資料、選報告、解析與核對、名稱對齊、建模評估。每一步都是一支程式，原始檔第一次抓下來就存檔並記錄檢查碼，所以整個結果可以重跑出來。",
    },
    { // 3 time split + pre-game only (topic 4)
      title: "時間切分，只用賽前資訊",
      timeline: [
        { split: "train", label: "訓練：2021-22～2023-24", detail: `${seasons("train")} 場，用來學模型` },
        { split: "valid", label: "驗證：2024-25", detail: `${seasons("valid")} 場，用來挑參數` },
        { split: "test", label: "測試：2025-26", detail: `${seasons("test")} 場，只評估一次` },
      ],
      rules: [
        { head: "報告：開賽前 1 小時", body: "以伺服器的 Last-Modified 當發布時間，取開賽前 1 小時以前的最後一份。檔名時間不可靠：檔名 05PM 的報告其實 17:30 才發布。" },
        { head: "特徵：只算到前一場", body: "近 10 場淨勝分、球員近 10 場上場時間，都只用比賽日之前的比賽，當天的結果不會漏進來。" },
        { head: "出賽率：只用訓練季", body: "「Questionable 有多少機率上場」這類數字只用訓練季估計，再拿去算驗證季與測試季的特徵。" },
      ],
      notes: "這一頁講進階要求：時間切分和只用賽前資訊。\n" +
        `我依時間切成三段：2021-22 到 2023-24 三季訓練，共 ${seasons("train")} 場；2024-25 是驗證季，${seasons("valid")} 場，只用來挑模型參數；2025-26 是測試季，${seasons("test")} 場，最後只評估一次，不會看了結果再回頭調。\n` +
        "只用賽前資訊有三個做法。第一，報告的發布時間我用伺服器記錄的時間，而不是檔名，因為我發現檔名寫 5 點的報告其實 5 點半才發布，用檔名會不小心用到開賽後才有的資訊。第二，球隊近況和球員重要性都只算到前一場。第三，各狀態的出賽率只用訓練季估計。",
    },
    { // 4 models
      title: "三個模型：基準、不含傷兵、含傷兵",
      models: [
        { code: "B0", name: "一律押主隊", items: ["機率＝訓練期的主隊勝率", "沒有任何特徵", "其他模型至少要贏過它"] },
        { code: "M1", name: "不含傷兵資訊", items: ["近 10 場淨勝分差", "休息天數、背靠背", "標準化＋邏輯迴歸"] },
        { code: "M2", name: "含傷兵資訊", items: ["M1 的全部特徵", "預期缺陣重要性＝Σ 重要性 ×（1 − 該狀態出賽率）", "Out／Doubtful 人數、報告未交"] },
      ],
      notes: "我比較三個模型。\n" +
        "B0 是最簡單的基準：每場都押主隊，機率固定是訓練期的主隊勝率。\n" +
        "M1 不含傷兵資訊，只用兩隊近 10 場的淨勝分差、休息天數和是否背靠背。\n" +
        "M2 是在 M1 上加傷兵資訊。關鍵特徵是「預期缺陣重要性」：每位上報告的球員，用他近 10 場平均上場時間除以 48 當作重要性，再乘上他那個狀態「不上場」的機率，例如 Questionable 大約一半會上場，就只算一半。\n" +
        "主問題要比的就是 M2 和 M1 的差距，也就是傷兵資訊額外帶來多少。",
    },
    { // 5 main result
      title: "主問題：加入傷兵資訊，預測進步多少？",
      table: {
        head: ["模型", "準確率", "對數損失", "Brier"],
        rows: ["B0", "M1", "M2"].map((k) => [MODEL[k], pct(m[k].acc), f4(m[k].ll), f4(m[k].brier)]),
      },
      stat: { big: v.word, label: `M2 對 M1 的對數損失改善 ${f4(N.ci.M2_vs_M1.est)}，95% CI [${f4(N.ci.M2_vs_M1.lo)}, ${f4(N.ci.M2_vs_M1.hi)}]` },
      points: [
        `測試季 2025-26 共 ${num(N.test_games)} 場，主隊實際勝率 ${pct(N.home_win_rate_test)}。對數損失與 Brier 都是越低越好。`,
        `M1 對 B0：${v21.line}`,
        `M2 對 M1（主問題）：${v.line}`,
        `信賴區間用配對 bootstrap 重抽 1,000 次（固定種子），和分析網站用同一份程式計算。`,
      ],
      notes: "這是主問題的答案，全部是測試季的結果。\n" +
        `表格三列分別是三個模型。B0 準確率 ${pct(m.B0.acc)}、對數損失 ${f4(m.B0.ll)}；M1 準確率 ${pct(m.M1.acc)}、對數損失 ${f4(m.M1.ll)}；M2 準確率 ${pct(m.M2.acc)}、對數損失 ${f4(m.M2.ll)}。\n` +
        `差距是不是真的，要看信賴區間。我用配對 bootstrap 重抽 1,000 次。M1 對 B0：${v21.line}M2 對 M1，也就是傷兵資訊的額外價值：${v.line}\n` +
        `所以主問題的答案是「${v.word}」。我把它照實寫出來，不會因為想要有結果就挑對自己有利的指標。`,
    },
    { // 6 calibration
      title: "校準圖：預測機率可不可信",
      alt: "三個模型在測試季的校準曲線，對角虛線代表完美校準",
      points: [
        "把預測機率分成 10 個區間，看每個區間的實際主隊勝率；點越靠近對角虛線，機率越可信。只畫出至少 20 場的區間。",
        ...calib,
      ],
      notes: "準確率只告訴我們猜對幾場，校準圖告訴我們「模型說 60% 的時候，主隊是不是真的大約贏六成」。\n" +
        "做法是把預測機率分成 10 個區間，計算每個區間實際的主隊勝率，點越靠近對角虛線越好。\n" +
        `右邊列出每個模型偏差最大的區間：${calib.join("")}\n` +
        "對一個要給讀者看機率的數據網站來說，校準比準確率更重要。",
    },
    { // 7 coefficients
      title: "哪些特徵在影響預測？",
      alt: "M2 模型的標準化係數長條圖",
      chart: { title: "M2 標準化係數（正值＝對主隊有利）", labels: coef.map((c) => FEATURE[c.feature] || c.feature), values: coef.map((c) => Number(c.std_coef.toFixed(3))) },
      points: [
        `影響最大的是「${FEATURE[top.feature]}」（${f2(top.std_coef)}）。`,
        `傷兵特徵中最大的是「${FEATURE[topInj.feature]}」（${f2(topInj.std_coef)}），約為前者的 ${pct(Math.abs(topInj.std_coef / top.std_coef), 0)}。`,
        missSensible ? "預期缺陣重要性的方向符合直覺：主隊缺陣多對主隊不利，客隊缺陣多對主隊有利。"
          : "預期缺陣重要性的方向不完全符合直覺，可能受樣本數與特徵間相關性影響，不宜過度解讀。",
      ],
      notes: "這張圖是 M2 的標準化係數，意思是特徵增加一個標準差，主隊獲勝的對數勝算會變多少，正值代表對主隊有利。\n" +
        `影響最大的是${FEATURE[top.feature]}，係數 ${f2(top.std_coef)}。傷兵特徵裡最大的是${FEATURE[topInj.feature]}，係數 ${f2(topInj.std_coef)}，大約只有前者的 ${pct(Math.abs(topInj.std_coef / top.std_coef), 0)}。\n` +
        `對照主問題的結果，${why}`,
    },
    { // 8 sub-question
      title: "子問題：Questionable 的球員有多少人上場？",
      alt: "各傷兵狀態的實際出賽率長條圖",
      chart: { title: "各狀態實際出賽率（2021-22～2025-26）", labels: ORDER.filter((s) => rate[s]), values: ORDER.filter((s) => rate[s]).map((s) => Number(rate[s].rate.toFixed(4))) },
      stat: { big: pct(Q.rate), label: `Questionable 實際上場（${num(Q.n)} 人次，95% CI ${pct(Q.ci_lo)}–${pct(Q.ci_hi)}）` },
      points: [
        "上場＝該場出現在球員逐場紀錄（有上場時間）。",
        ...["Out", "Doubtful", "Probable"].filter((s) => rate[s]).map((s) => `${s}：${pct(rate[s].rate)}（${num(rate[s].n)} 人次）`),
      ],
      notes: "接著是子問題。\n" +
        "上場的定義是：這位球員出現在那場比賽的球員逐場紀錄裡。名字對不上球員代碼的人無法判斷，所以不算在裡面。\n" +
        `五個賽季合計，Questionable 有 ${num(Q.n)} 人次，其中 ${pct(Q.rate)} 最後上場，95% 信賴區間是 ${pct(Q.ci_lo)} 到 ${pct(Q.ci_hi)}。\n` +
        ["Out", "Doubtful", "Probable"].filter((s) => rate[s]).map((s) => `${s} 的上場率是 ${pct(rate[s].rate)}`).join("，") + "。\n" +
        "也就是說，官方狀態的排序和實際結果是一致的，而 Questionable 確實是真正不確定的那一群。",
    },
    { // 9 questionable by season / category
      title: "Questionable 出賽率：分賽季與原因",
      alt: "各賽季 Questionable 球員的實際出賽率",
      chart: { title: "各賽季 Questionable 出賽率", labels: N.questionable_by_season.map((r) => r.season), values: N.questionable_by_season.map((r) => Number(r.rate.toFixed(4))) },
      table: {
        head: ["原因類別", "人次", "出賽率"],
        rows: N.q_by_category.slice(0, 6).map((r) => [r.category, num(r.count), pct(r.rate)]),
      },
      points: [
        `至少 30 人次的賽季中，最低 ${qMin.season}（${pct(qMin.rate)}），最高 ${qMax.season}（${pct(qMax.rate)}）。`,
        "原因類別只列出至少 30 人次、人數最多的前 6 類。",
      ],
      notes: "把 Questionable 再拆開來看。\n" +
        `左邊是各賽季，至少 30 人次的賽季裡，最低是 ${qMin.season} 的 ${pct(qMin.rate)}，最高是 ${qMax.season} 的 ${pct(qMax.rate)}。\n` +
        "右邊是依原因類別，例如傷病、G 聯盟指派等。不同原因的上場率不同，這也是給數據網站讀者的實用資訊：看到 Questionable，還要看原因。",
    },
    { // 10 verification: monthly sampling (topic 3)
      title: "查證：每月抽 10 筆，和 PDF 原檔核對",
      stats: [
        { big: num(N.sample_rows), label: `筆抽樣（${N.months} 個月 × 每月 10 筆），逐欄比對` },
        { big: num(N.sample_errors), label: "筆欄位不一致（名字、狀態、原因、對戰組合）" },
        { big: `${N.recon_match}/${N.recon_total}`, label: "份 PDF：各狀態的筆數和原文完全相同" },
      ],
      points: [
        "每月固定種子隨機抽 10 列解析結果，回到該 PDF 的原文，逐一確認球員名字、狀態、原因、對戰組合。",
        "每份 PDF 再做一次總數核對：原文裡每種狀態出現幾次，必須等於解析出來的筆數。",
        "這是程式自動做的第二次讀取；另外已人工目視核對 31 筆（0 錯誤），紀錄在 data/verification/。",
        "抓到的問題：2021 年版面「原因」整欄漏抓，修正後加測試；抽樣初次標出 2 筆，查原文是原因跨頁、解析正確，修正的是核對程式。",
      ],
      notes: "這一頁和下一頁是必做的查證。\n" +
        `第一個查證是每月抽 10 筆。我用固定的隨機種子，每個月抽 10 列解析結果，回到原本的 PDF，逐欄確認名字、狀態、原因和對戰組合。${N.months} 個月共 ${num(N.sample_rows)} 筆，有 ${num(N.sample_errors)} 筆不一致。\n` +
        `第二個是總數核對：每一份 PDF，原文裡每種狀態出現幾次，就必須等於我解析出來的筆數。${N.recon_total} 份裡有 ${N.recon_match} 份完全一致。\n` +
        "這個查證真的有抓到問題：一開始 2021 年版面的「原因」欄整欄沒被抓到，因為表格線的右邊界判斷錯了。我修正後加了測試，再全部重跑一次。\n" +
        "另外，抽樣第一次跑時標出 2 筆原因不一致。我回去看 PDF 原文，發現是原因文字跨到下一頁，解析其實是對的，是核對程式看的範圍太窄。我修正的是核對程式，不是去改結果。",
    },
    { // 11 name alignment (topic 3)
      title: "查證：球員名稱對齊與對不上的名單",
      alt: "球員名稱對齊方式的筆數",
      chart: { title: "名稱怎麼對上的（筆數）", labels: Object.keys(N.match_how).map((k) => MATCH[k] || k), values: Object.values(N.match_how) },
      points: [
        `${pct(matchShare)} 的報告列對上球員代碼（${num(N.matched_rows)} / ${num(N.status_rows)}）。`,
        `對不上 ${num(N.unmatched_rows)} 列、${num(N.unmatched_names)} 人：五個賽季的逐場紀錄裡都找不到這些名字（Cui Yongxi 例外：官方紀錄寫成「Cui Cui」）。`,
        "對不上的列不計入出賽率，完整名單在 unmatched_players.csv，網站「資料品質」區也會顯示。",
      ],
      table: {
        head: ["報告上的名字", "球隊", "賽季", "列數"],
        rows: N.unmatched_top.slice(0, 8).map((r) => [firstLast(r.player_name_raw), r.team_abbr, r.season, num(r.n)]),
      },
      notes: "第二個查證是名稱對齊。報告上的名字是「姓, 名」，要對到比賽數據的球員代碼。\n" +
        "我依序試幾種方法：全名相同、去掉 Jr. 這類後綴、逐場紀錄裡同名（包括楊瀚森這種姓在前的寫法）、同隊同姓而且只有一人。左邊的圖是每種方法對上的筆數。\n" +
        `總共 ${pct(matchShare)} 對上。對不上的有 ${num(N.unmatched_rows)} 列、${num(N.unmatched_names)} 個人，右邊列出最多的幾位。我逐一查過，這些名字在五個賽季的逐場紀錄裡都找不到，也就是沒有上場紀錄；唯一例外是 Cui Yongxi，官方紀錄把他寫成「Cui Cui」。\n` +
        "這些人不會被硬湊一個代碼，而是照實列出來，也不算進出賽率。",
    },
    { // 12 deliverable 1
      title: "產出物一：結構化資料與資料字典",
      table: {
        head: ["檔案", "筆數", "內容"],
        rows: [
          ["report_selection.csv", num(N.games), "每場比賽用哪一份報告、發布時間"],
          ["injury_rows.csv", num(N.parsed_rows), "解析結果：每份報告的每一列"],
          ["injury_status.csv", num(N.status_rows), "每場賽前報告上的每名球員、是否上場、重要性"],
          ["games_features.csv", num(N.games), "每場一列的建模特徵"],
          ["predictions.csv", num(N.games), "三個模型的機率，可直接上傳分析網站"],
          ["unmatched_players.csv", num(N.unmatched_names), "對不上球員代碼的名單"],
          ["docs/data_dictionary.md", "—", "每個欄位的定義、型別與產生它的程式"],
        ],
      },
      notes: "接下來三頁是預期產出物。\n" +
        `第一個是結構化資料和資料字典。從 PDF 解析出 ${num(N.parsed_rows)} 列，整理成每場比賽、每名球員一列的 injury_status 表，再整理成每場一列的建模特徵。\n` +
        "每個欄位的意思、型別，以及是哪一支程式產生的，都寫在資料字典裡。\n" +
        "依照 NBA.com 的使用條款，原始資料不放上公開的 GitHub，只私下提供給老師和助教；公開的是程式、欄位定義和彙總結果。",
    },
    { // 13 deliverable 2
      title: "產出物二：模型比較表與校準圖",
      cards: [
        { head: "模型比較表", items: ["results/model_comparison.csv", "準確率、對數損失、Brier", "bootstrap 95% 信賴區間"] },
        { head: "校準圖", items: ["results/calibration.png", "10 個機率區間", "至少 20 場的區間才畫"] },
        { head: "分析網站", items: ["上傳 predictions.csv 與 injury_status.csv", "和簡報用同一份 metrics.js 計算", "可依賽季、球隊篩選"] },
      ],
      notes: "第二個產出物是模型比較表和校準圖，剛才在主問題已經看過。\n" +
        "另外我做了一個分析網站：把 predictions.csv 和 injury_status.csv 上傳上去，就會畫出同樣的表和圖，也可以依賽季、球隊篩選。\n" +
        "簡報上的數字和網站上的數字，是用同一支 metrics.js 算出來的，所以兩邊一定一致。",
    },
    { // 14 deliverable 3: intel summary
      title: "產出物三：給數據網站的情報摘要",
      cards: [
        { head: "傷兵狀態怎麼讀", body: ORDER.filter((s) => rate[s] && s !== "Available").map((s) => `${s} ${pct(rate[s].rate, 0)}`).join("、") + " 會上場。Questionable 是真正的未知數。" },
        { head: "勝負預測", body: `加入賽前傷兵報告，預測「${v.word}」。${why}` },
        { head: "資料品質", body: `${N.recon_match}/${N.recon_total} 份報告核對一致，${pct(matchShare)} 的球員名字對上。對不上的名單公開列出。` },
        { head: "使用方式", body: "每場用開賽前 1 小時最後一份報告；資料來源：NBA.com，僅供非商業研究使用。" },
      ],
      notes: "第三個產出物是給數據網站讀者的情報摘要，我把它濃縮成四句話。\n" +
        "第一，傷兵狀態怎麼讀：" + ORDER.filter((s) => rate[s] && s !== "Available").map((s) => `${s} 大約 ${pct(rate[s].rate, 0)} 會上場`).join("，") + "。\n" +
        `第二，勝負預測：加入賽前傷兵報告，預測「${v.word}」。\n` +
        "第三，資料品質：報告核對和名稱對齊的結果都公開。\n" +
        "第四，使用方式和資料出處。這份摘要也另外存成 results/intel_summary.md。",
    },
    { // 15 limits
      title: "限制",
      cards: [
        { head: "樣本與因果", body: `測試季只有一季、${num(N.test_games)} 場，結論只代表這一季。這是相關性分析，不代表因果。` },
        { head: "出賽的定義", body: "上場＝出現在逐場紀錄。教練決定不讓他上也算「沒上場」；名字對不上的球員不計入。" },
        { head: "報告與特徵", body: `只看開賽前 1 小時那份報告，之後的臨時決定不在模型裡。${nysText}重要性只用上場時間衡量。` },
      ],
      notes: "最後要誠實講限制。\n" +
        `第一，樣本：測試季只有一季、${num(N.test_games)} 場，結論只代表這一季，而且這是相關性分析，不是因果。\n` +
        "第二，上場的定義：只要出現在逐場紀錄就算上場，教練決定不派上場的也算「沒上場」；名字對不上的球員不計入。\n" +
        `第三，我只看開賽前 1 小時那份報告，開賽前最後一刻的決定沒有反映在模型裡。${nysText}球員重要性也只用上場時間衡量，沒有考慮位置或替補的品質。`,
    },
    { // 16 close
      title: "結論",
      subtitle: `加入賽前傷兵報告，勝負預測「${v.word}」；Questionable 球員有 ${pct(Q.rate)} 實際上場。\n所有數字都可以從資料與程式重新算出。資料來源：NBA.com`,
      notes: `總結一下：把賽前傷兵報告加進模型，勝負預測「${v.word}」；Questionable 的球員大約 ${pct(Q.rate, 0)} 會上場。\n` +
        "所有數字都可以從資料和程式重新算出來，程式和分析網站都放在 GitHub 上。謝謝大家，歡迎提問。",
    },
  ];
}

function intelSummaryMarkdown(N) {
  const T = slidesText(N)[14];
  return `# 傷兵報告情報摘要\n\n${T.cards.map((c) => `## ${c.head}\n\n${c.body}\n`).join("\n")}\n資料來源：NBA.com。數字由 \`pipeline/\` 產生，見 \`results/deck_numbers.json\`。\n`;
}

module.exports = { pct, num, f4, verdict, slidesText, intelSummaryMarkdown };
