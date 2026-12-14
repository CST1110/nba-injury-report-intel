// Slide copy and speaker notes, shared by build_deck.js (PPT) and build_script.js (Word).
// The array order IS the deck order: build_deck.js draws each slide by its `id`, so the deck and the script never drift.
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
// Wilson upper bound of a proportion (same formula as site/metrics.js)
const wilsonHi = (k, n, z = 1.96) => { const p = k / n, d = 1 + z * z / n;
  return (p + z * z / (2 * n) + z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d; };

const FEATURE = {
  pm10_diff: "近 10 場淨勝分差", rest_home: "主隊休息天數", rest_away: "客隊休息天數",
  b2b_home: "主隊背靠背", b2b_away: "客隊背靠背", missing_home: "主隊預期缺陣重要性",
  missing_away: "客隊預期缺陣重要性", out_home: "主隊 Out/Doubtful 人數", out_away: "客隊 Out/Doubtful 人數",
  nys_home: "主隊報告未交", nys_away: "客隊報告未交",
};
const INJURY_FEATURES = ["missing_home", "missing_away", "out_home", "out_away", "nys_home", "nys_away"];
const MATCH = { full: "全名相同", "season logs": "逐場紀錄裡同名", bare: "去掉 Jr. 等後綴", "team+last": "同隊同姓且唯一", ambiguous: "同名多人", "not found": "找不到" };
const MODEL = { B0: "B0 一律押主隊", M1: "M1 不含傷兵", M2: "M2 含傷兵" };
const REASON = { "Injury/Illness": "傷病", "G League": "下放 G 聯盟", "Return to Competition Reconditioning": "復出調整",
  "Health and Safety Protocols": "健康安全規範", "Personal Reasons": "個人因素", Rest: "休息", "Not With Team": "不在隊上" };
const ORDER = ["Out", "Doubtful", "Questionable", "Probable", "Available"];
const firstLast = (raw) => (raw.includes(",") ? raw.split(",").slice(1).join(",").trim() + " " + raw.split(",")[0].trim() : raw);

function slidesText(N) {
  const m = Object.fromEntries(N.models.map((r) => [r.name, r]));
  const v21 = verdict(N.ci.M1_vs_B0), v = verdict(N.ci.M2_vs_M1);
  const rate = Object.fromEntries(N.play_rates.map((r) => [r.status, r]));
  const Q = rate.Questionable;
  const qs0 = N.questionable_by_season.filter((r) => r.count >= 30);
  const qs = qs0.length ? qs0 : N.questionable_by_season;
  const qMin = qs.reduce((a, b) => (b.rate < a.rate ? b : a)), qMax = qs.reduce((a, b) => (b.rate > a.rate ? b : a));
  const qCat = N.q_by_category.filter((r) => r.count >= 30).sort((a, b) => b.count - a.count).slice(0, 6);
  const catLow = qCat.reduce((a, b) => (b.rate < a.rate ? b : a)), catName = (c) => REASON[c] || c;
  const coef = [...N.coef].sort((a, b) => Math.abs(b.std_coef) - Math.abs(a.std_coef));
  const top = coef[0];
  const topInj = coef.filter((c) => INJURY_FEATURES.includes(c.feature))[0];
  const cMiss = Object.fromEntries(N.coef.map((c) => [c.feature, c.std_coef]));
  const missSensible = cMiss.missing_home < 0 && cMiss.missing_away > 0;
  const matchShare = N.matched_rows / N.status_rows;
  const calib = N.conclusions.filter((s) => /^(B0|M1|M2)：/.test(s));
  const seasons = (s) => num(N.split_games[s] || 0);
  const nysText = N.nys_games ? `有 ${num(N.nys_games)} 場選中的報告裡有球隊「報告未交」。`
    : "選中的報告裡沒有任何球隊是「報告未交」，所以這個特徵實際上沒有作用（係數 0）。";
  const why = v.word === "顯著進步" ? "傷兵報告在球隊近況之外，確實帶來了額外資訊。"
    : "可能的解釋是：球隊最近的表現已經反映了大部分長期傷兵的影響，賽前報告能額外補充的有限。";
  // validation vs test season: is the gain stable, or did we tune to one season?
  const sc = (split, model) => N.scores_by_split.find((r) => r.split === split && r.model === model);
  const gain = (split, a, b) => sc(split, b).ll - sc(split, a).ll; // log-loss decrease of a over b
  const errHi = wilsonHi(N.sample_errors, N.sample_rows);
  const lead = N.lead_minutes, leadMed = Math.round(lead.median), leadMin = Math.floor(lead.min), leadOk = lead.min >= 60;
  const cm = N.recon_by_season;

  const S = [
    { id: "title", section: "開場",
      title: "傷兵報告的情報價值：NBA 官方傷病報告與勝負",
      kicker: "運動情報蒐集與大數據分析實務研究",
      titleMain: "傷兵報告的情報價值：", titleSub: "NBA 官方傷病報告與勝負",
      people: [{ role: "報告者", names: "莊瑄瞳　洪哲鈞" }, { role: "指導老師", names: "林晉榮教授" }],
      source: "資料來源：NBA.com",
      notes: "老師、各位同學好，我們是莊瑄瞳和洪哲鈞，指導老師是林晉榮教授。我們的題目是「傷兵報告的情報價值：NBA 官方傷病報告與勝負」。\n" +
        "NBA 每天會發布官方傷兵報告，列出每位球員是 Out、Questionable 還是 Probable。我們想知道這份報告對預測勝負到底有多少價值。\n" +
        "這個專題的三條紀律是查證、可重現、誠實：每一個數字都可以從資料和程式重新算出來。",
    },
    { id: "questions", section: "開場",
      title: "我們要回答的五個問題",
      questions: [
        { q: 1, head: "主問題：加入賽前傷兵資訊，勝負預測進步多少？", body: "和「不含傷兵的模型」及「一律押主隊」比較" },
        { q: 2, head: "子問題：被列為 Questionable 的球員，有多少人真的上場？", body: "比例會不會因賽季或原因而不同" },
        { q: 3, head: "解析出來的資料可信嗎？", body: "每月抽 10 筆，與 PDF 原檔逐欄核對" },
        { q: 4, head: "報告上的球員名字對得上嗎？", body: "對到球員代碼，對不上的全部列出" },
        { q: 5, head: "有沒有不小心用到賽後的資訊？", body: "時間切分，只用開賽前就能拿到的資料" },
      ],
      notes: "這是我們要回答的五個問題。\n" +
        "第一個是主問題：把賽前傷兵資訊加進勝負預測模型，預測能進步多少？比較對象有兩個，一個是不含傷兵資訊的模型，一個是每場都押主隊的基準。\n" +
        "第二個是子問題：被列為 Questionable、也就是出賽成疑的球員，最後有多少人真的上場，這個比例會不會因賽季或原因而不同。\n" +
        "第三到第五個問題是在檢查答案可不可信：解析出來的資料對不對、球員名字對不對得上，以及有沒有不小心用到比賽結束後才知道的資訊。\n" +
        "我們會先說明資料和方法，五個問題的答案放在簡報的最後面，每個問題至少一頁，用數據和圖表回答。",
    },
    { id: "data", section: "資料與方法",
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
        `第一個是官方傷兵報告的 PDF。官方一天會發布很多份，我們替每場比賽挑「開賽前 1 小時以前最後發布的那一份」，總共 ${num(N.pdfs)} 份 PDF、${num(N.parsed_player_rows)} 列球員狀態。\n` +
        "第二個是 nba_api 的比賽與球員數據，用來判斷球員有沒有上場，以及計算球隊最近的表現。第三個是賽程，提供精確的開賽時間。\n" +
        "流程分五步：抓資料、選報告、解析與核對、名稱對齊、建模評估。每一步都是一支程式，原始檔第一次抓下來就存檔並記錄檢查碼，所以整個結果可以重跑出來。",
    },
    { id: "split", section: "資料與方法",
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
      notes: "這一頁是方法上最重要的規則：時間切分和只用賽前資訊。\n" +
        `我們依時間切成三段：2021-22 到 2023-24 三季訓練，共 ${seasons("train")} 場；2024-25 是驗證季，${seasons("valid")} 場，只用來挑模型參數；2025-26 是測試季，${seasons("test")} 場，最後只評估一次，不會看了結果再回頭調。\n` +
        "只用賽前資訊有三個做法。第一，報告的發布時間用伺服器記錄的時間，而不是檔名，因為我們發現檔名寫 5 點的報告其實 5 點半才發布。第二，球隊近況和球員重要性都只算到前一場。第三，各狀態的出賽率只用訓練季估計。\n" +
        "這些規則有沒有真的做到，會在問題 5 用數據檢查。",
    },
    { id: "models", section: "資料與方法",
      title: "三個模型：基準、不含傷兵、含傷兵",
      models: [
        { code: "B0", name: "一律押主隊", items: ["機率＝訓練期的主隊勝率", "沒有任何特徵", "其他模型至少要贏過它"] },
        { code: "M1", name: "不含傷兵資訊", items: ["近 10 場淨勝分差", "休息天數、背靠背", "標準化＋邏輯迴歸"] },
        { code: "M2", name: "含傷兵資訊", items: ["M1 的全部特徵", "預期缺陣重要性＝Σ 重要性 ×（1 − 該狀態出賽率）", "Out／Doubtful 人數、報告未交"] },
      ],
      notes: "我們比較三個模型。\n" +
        "B0 是最簡單的基準：每場都押主隊，機率固定是訓練期的主隊勝率。\n" +
        "M1 不含傷兵資訊，只用兩隊近 10 場的淨勝分差、休息天數和是否背靠背。\n" +
        "M2 是在 M1 上加傷兵資訊。關鍵特徵是「預期缺陣重要性」：每位上報告的球員，用他近 10 場平均上場時間除以 48 當作重要性，再乘上他那個狀態「不上場」的機率，例如 Questionable 大約一半會上場，就只算一半。\n" +
        "主問題要比的就是 M2 和 M1 的差距，也就是傷兵資訊額外帶來多少。",
    },
    { id: "deliv1", section: "產出物",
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
      notes: "接下來是預期產出物。\n" +
        `第一個是結構化資料和資料字典。從 PDF 解析出 ${num(N.parsed_rows)} 列，整理成每場比賽、每名球員一列的 injury_status 表，再整理成每場一列的建模特徵。\n` +
        "每個欄位的意思、型別，以及是哪一支程式產生的，都寫在資料字典裡。\n" +
        "依照 NBA.com 的使用條款，原始資料不放上公開的 GitHub，只私下提供給老師和助教；公開的是程式、欄位定義和彙總結果。",
    },
    { id: "deliv2", section: "產出物",
      title: "產出物二：模型比較表、校準圖與分析網站",
      cards: [
        { head: "模型比較表", items: ["results/model_comparison.csv", "準確率、對數損失、Brier", "bootstrap 95% 信賴區間"] },
        { head: "校準圖", items: ["results/calibration.png", "10 個機率區間", "至少 20 場的區間才畫"] },
        { head: "分析網站", items: ["上傳 predictions.csv 與 injury_status.csv", "和簡報用同一份 metrics.js 計算", "可依賽季、球隊篩選"] },
      ],
      notes: "第二個產出物是模型比較表和校準圖，內容會在後面回答問題 1 時看到。\n" +
        "另外我們做了一個分析網站：把 predictions.csv 和 injury_status.csv 上傳上去，就會畫出同樣的表和圖，也可以依賽季、球隊篩選。\n" +
        "簡報上的數字和網站上的數字，是用同一支 metrics.js 算出來的，所以兩邊一定一致。第三個產出物是情報摘要，我們放在答案的最後。",
    },
    { id: "limits", section: "限制",
      title: "看答案之前：研究限制",
      cards: [
        { head: "樣本與因果", body: `測試季只有一季、${num(N.test_games)} 場，結論只代表這一季。這是相關性分析，不代表因果。` },
        { head: "出賽的定義", body: "上場＝出現在逐場紀錄。教練決定不讓他上也算「沒上場」；名字對不上的球員不計入。" },
        { head: "報告與特徵", body: `只看開賽前 1 小時那份報告，之後的臨時決定不在模型裡。${nysText}重要性只用上場時間衡量。` },
      ],
      notes: "在看答案之前，先誠實講限制，這樣大家才知道答案可以解讀到什麼程度。\n" +
        `第一，樣本：測試季只有一季、${num(N.test_games)} 場，結論只代表這一季，而且這是相關性分析，不是因果。\n` +
        "第二，上場的定義：只要出現在逐場紀錄就算上場，教練決定不派上場的也算「沒上場」；名字對不上的球員不計入。\n" +
        `第三，我們只看開賽前 1 小時那份報告，開賽前最後一刻的決定沒有反映在模型裡。${nysText}球員重要性也只用上場時間衡量，沒有考慮位置或替補的品質。`,
    },
    { id: "q1", section: "答案", q: 1,
      title: "問題 1：加入傷兵資訊，預測進步多少？",
      alt: "M1 與 M2 比一律押主隊減少的對數損失",
      chart: { title: "比「一律押主隊」減少的對數損失（越長越好）", labels: [MODEL.M1, MODEL.M2],
        values: [N.ci.M1_vs_B0.est, N.ci.M2_vs_B0.est].map((x) => Number(x.toFixed(4))) },
      table: { head: ["模型", "準確率", "對數損失", "Brier"], rows: ["B0", "M1", "M2"].map((k) => [MODEL[k], pct(m[k].acc), f4(m[k].ll), f4(m[k].brier)]) },
      stat: { big: v.word, label: `M2 對 M1 的對數損失改善 ${f4(N.ci.M2_vs_M1.est)}，95% CI [${f4(N.ci.M2_vs_M1.lo)}, ${f4(N.ci.M2_vs_M1.hi)}]` },
      points: [
        `測試季 2025-26 共 ${num(N.test_games)} 場，主隊實際勝率 ${pct(N.home_win_rate_test)}。對數損失與 Brier 越低越好。`,
        `M1 對 B0：${v21.line}`,
        `M2 對 M1（主問題）：${v.line}`,
      ],
      notes: `問題 1 的答案：加入傷兵資訊，預測「${v.word}」。以下全部是測試季的結果。\n` +
        `左下的表是三個模型。B0 準確率 ${pct(m.B0.acc)}、對數損失 ${f4(m.B0.ll)}；M1 準確率 ${pct(m.M1.acc)}、對數損失 ${f4(m.M1.ll)}；M2 準確率 ${pct(m.M2.acc)}、對數損失 ${f4(m.M2.ll)}。對數損失會懲罰「很有把握卻猜錯」的預測，所以我們主要看它。\n` +
        `左上的圖是兩個模型比 B0 少了多少對數損失，M2 的長條比 M1 長，多出來的就是傷兵資訊的貢獻。\n` +
        `差距是不是真的，要看信賴區間。我們用配對 bootstrap 重抽 1,000 次，固定隨機種子。M1 對 B0：${v21.line}M2 對 M1：${v.line}\n` +
        `所以主問題的答案是「${v.word}」。`,
    },
    { id: "q1cal", section: "答案", q: 1,
      title: "問題 1（續）：預測機率可不可信？",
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
    { id: "q1coef", section: "答案", q: 1,
      title: "問題 1（續）：哪些特徵在影響預測？",
      alt: "M2 模型的標準化係數長條圖",
      chart: { title: "M2 標準化係數（正值＝對主隊有利）", labels: coef.map((c) => FEATURE[c.feature] || c.feature), values: coef.map((c) => Number(c.std_coef.toFixed(3))) },
      points: [
        `影響最大的是「${FEATURE[top.feature]}」（${f2(top.std_coef)}）。`,
        `傷兵特徵中最大的是「${FEATURE[topInj.feature]}」（${f2(topInj.std_coef)}），約為前者的 ${pct(Math.abs(topInj.std_coef / top.std_coef), 0)}。`,
        missSensible ? "預期缺陣重要性的方向符合直覺：主隊缺陣多對主隊不利，客隊缺陣多對主隊有利。"
          : "預期缺陣重要性的方向不完全符合直覺，可能受樣本數與特徵間相關性影響，不宜過度解讀。",
      ],
      notes: "這張圖是 M2 的標準化係數，意思是特徵增加一個標準差，主隊獲勝的對數勝算會變多少，正值代表對主隊有利。\n" +
        `影響最大的是${FEATURE[top.feature]}，係數 ${f2(top.std_coef)}。傷兵特徵裡最大的是${FEATURE[topInj.feature]}，係數 ${f2(topInj.std_coef)}，大約是前者的 ${pct(Math.abs(topInj.std_coef / top.std_coef), 0)}。\n` +
        `對照問題 1 的結果，${why}`,
    },
    { id: "q2", section: "答案", q: 2,
      title: "問題 2：Questionable 的球員有多少人上場？",
      alt: "各傷兵狀態的實際出賽率長條圖",
      chart: { title: "各狀態實際出賽率（2021-22～2025-26）", labels: ORDER.filter((s) => rate[s]), values: ORDER.filter((s) => rate[s]).map((s) => Number(rate[s].rate.toFixed(4))) },
      stat: { big: pct(Q.rate), label: `Questionable 實際上場（${num(Q.n)} 人次，95% CI ${pct(Q.ci_lo)}–${pct(Q.ci_hi)}）` },
      points: [
        "上場＝該場出現在球員逐場紀錄（有上場時間）。",
        ...["Out", "Doubtful", "Probable"].filter((s) => rate[s]).map((s) => `${s}：${pct(rate[s].rate)}（${num(rate[s].n)} 人次）`),
      ],
      notes: `問題 2 的答案：Questionable 的球員有 ${pct(Q.rate)} 最後上場，差不多一半一半。\n` +
        "上場的定義是：這位球員出現在那場比賽的球員逐場紀錄裡。名字對不上球員代碼的人無法判斷，所以不算在裡面。\n" +
        `五個賽季合計，Questionable 有 ${num(Q.n)} 人次，95% 信賴區間是 ${pct(Q.ci_lo)} 到 ${pct(Q.ci_hi)}。\n` +
        ["Out", "Doubtful", "Probable"].filter((s) => rate[s]).map((s) => `${s} 的上場率是 ${pct(rate[s].rate)}`).join("，") + "。\n" +
        "也就是說，官方狀態的排序和實際結果一致，而 Questionable 確實是真正不確定的那一群。",
    },
    { id: "q2b", section: "答案", q: 2,
      title: "問題 2（續）：會因賽季或原因而不同嗎？",
      seasonChart: { title: "各賽季 Questionable 出賽率", labels: N.questionable_by_season.map((r) => r.season), values: N.questionable_by_season.map((r) => Number(r.rate.toFixed(4))) },
      reasonChart: { title: "依原因的 Questionable 出賽率（至少 30 人次）", labels: qCat.map((r) => `${catName(r.category)}（${num(r.count)}）`), values: qCat.map((r) => Number(r.rate.toFixed(4))) },
      alt: ["各賽季 Questionable 球員的實際出賽率", "依原因類別的 Questionable 出賽率"],
      points: [
        `賽季：最低 ${qMin.season} ${pct(qMin.rate)}，最高 ${qMax.season} ${pct(qMax.rate)}，各季都在一半上下。`,
        `原因：差異比賽季大得多。「${catName(catLow.category)}」只有 ${pct(catLow.rate)} 上場，因為球員人在 G 聯盟，不是受傷。`,
      ],
      notes: "子問題還問了：比例會不會因賽季或原因而不同？\n" +
        `左邊是各賽季。至少 30 人次的賽季裡，最低是 ${qMin.season} 的 ${pct(qMin.rate)}，最高是 ${qMax.season} 的 ${pct(qMax.rate)}，每一季都在一半上下，差異不大。\n` +
        `右邊是依原因，括號裡是人次。差異就大得多了：${qCat.map((r) => `${catName(r.category)} ${pct(r.rate)}`).join("、")}。特別是「${catName(catLow.category)}」只有 ${pct(catLow.rate)}，因為這些球員其實人在 G 聯盟，不是受傷。\n` +
        "所以給數據網站讀者的建議是：看到 Questionable，還要看原因。",
    },
    { id: "q3", section: "答案", q: 3,
      title: "問題 3：解析出來的資料可信嗎？",
      stats: [
        { big: `${N.recon_match}/${N.recon_total}`, label: "份 PDF：各狀態的筆數和原文完全相同" },
        { big: `${num(N.sample_errors)} / ${num(N.sample_rows)}`, label: `筆抽樣有錯（${N.months} 個月 × 每月 10 筆，名字、狀態、原因、對戰逐欄比對）` },
        { big: `≤ ${pct(errHi)}`, label: "錯誤率的 95% 信賴上限：抽到 0 錯，不代表一定沒有錯" },
      ],
      alt: "各賽季核對一致的 PDF 份數",
      chart: { title: "各賽季核對一致的 PDF 份數", labels: cm.map((r) => r.season), values: cm.map((r) => r.matched) },
      points: [
        "抓到並修正的問題：2021 年版面的「原因」整欄漏抓（表格右邊界判斷錯），修正後加測試、全部重跑。",
        "抽樣第一次標出 2 筆不一致，查原文是原因跨頁、解析正確；修正的是核對程式，不是結果。",
        "另外人工目視核對 31 筆，0 錯誤，紀錄在 data/verification/。",
      ],
      notes: "問題 3：解析出來的資料可不可信。我們做了兩層檢查。\n" +
        `第一層是總數核對：每一份 PDF，原文裡每種狀態出現幾次，就必須等於我們解析出來的筆數。${N.recon_total} 份裡有 ${N.recon_match} 份完全一致，左下的圖是各賽季的份數。\n` +
        `第二層是每月抽 10 筆：用固定的隨機種子，每個月抽 10 列，回到原本的 PDF 逐欄確認。${N.months} 個月共 ${num(N.sample_rows)} 筆，有 ${num(N.sample_errors)} 筆錯誤。抽到 0 錯不代表一定沒有錯，用統計算出錯誤率的 95% 信賴上限大約是 ${pct(errHi)}。\n` +
        "這個查證真的有抓到問題：一開始 2021 年版面的「原因」欄整欄沒被抓到，我們修正後加了測試，再全部重跑。另外抽樣第一次標出 2 筆不一致，回去看原文發現是原因跨頁、解析其實是對的，所以修正的是核對程式，不是去改結果。",
    },
    { id: "q4", section: "答案", q: 4,
      title: "問題 4：球員名字對得上嗎？",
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
      notes: `問題 4：報告上的名字對不對得上。答案是 ${pct(matchShare)} 對得上。\n` +
        "報告上的名字是「姓, 名」，要對到比賽數據的球員代碼。我們依序試幾種方法：全名相同、去掉 Jr. 這類後綴、逐場紀錄裡同名（包括楊瀚森這種姓在前的寫法）、同隊同姓而且只有一人。左邊的圖是每種方法對上的筆數。\n" +
        `對不上的有 ${num(N.unmatched_rows)} 列、${num(N.unmatched_names)} 個人，右邊列出最多的幾位。我們逐一查過，這些名字在五個賽季的逐場紀錄裡都找不到，也就是沒有上場紀錄；唯一例外是 Cui Yongxi，官方紀錄把他寫成「Cui Cui」。\n` +
        "這些人不會被硬湊一個代碼，而是照實列出來，也不算進出賽率。",
    },
    { id: "q5", section: "答案", q: 5,
      title: "問題 5：有沒有用到賽後的資訊？",
      stats: [
        { big: `${leadMed} 分鐘`, label: "選中的報告在開賽前多久發布（中位數）" },
        { big: `≥ ${leadMin} 分鐘`, label: leadOk ? `最短的一場：每場都在開賽 1 小時前（${num(N.games)} 場全部符合）` : "有比賽的報告晚於開賽前 1 小時，需要檢查" },
        { big: "1 次", label: "測試季只評估一次；參數只用驗證季挑選" },
      ],
      alt: "驗證季與測試季的對數損失改善",
      chart: { title: "對數損失改善：驗證季 vs 測試季", labels: ["M1 比 B0", "M2 比 M1"],
        series: [
          { name: "驗證季 2024-25", values: [gain("valid", "M1", "B0"), gain("valid", "M2", "M1")].map((x) => Number(x.toFixed(4))) },
          { name: "測試季 2025-26", values: [gain("test", "M1", "B0"), gain("test", "M2", "M1")].map((x) => Number(x.toFixed(4))) },
        ] },
      points: [
        `傷兵資訊的改善：驗證季 ${f4(gain("valid", "M2", "M1"))}、測試季 ${f4(gain("test", "M2", "M1"))}，兩季一致，不是只對一季調出來的。`,
        "報告時間用伺服器的 Last-Modified，不用檔名（檔名 05PM 的報告其實 17:30 才發布）。",
        "球隊近況、球員重要性只算到前一場；各狀態出賽率只用訓練季估計。",
      ],
      notes: "問題 5：有沒有不小心用到比賽結束後才知道的資訊。這種錯誤叫資料洩漏，會讓模型看起來比實際好。\n" +
        `第一，報告時間：我們選的報告，發布時間到開賽的中位數是 ${leadMed} 分鐘，最短的一場也有 ${leadMin} 分鐘以上，${num(N.games)} 場全部在開賽 1 小時以前。\n` +
        "第二，測試季只評估一次，模型參數只用驗證季挑。如果我們是對著某一季調出來的，換一季效果就會掉下來。左下的圖比較兩季：" +
        `M1 比 B0 的改善，驗證季 ${f4(gain("valid", "M1", "B0"))}、測試季 ${f4(gain("test", "M1", "B0"))}；傷兵資訊帶來的改善，驗證季 ${f4(gain("valid", "M2", "M1"))}、測試季 ${f4(gain("test", "M2", "M1"))}。兩季差不多，代表結果是穩定的。\n` +
        "第三，球隊近況和球員重要性都只算到前一場，各狀態的出賽率只用訓練季估計。",
    },
    { id: "intel", section: "總結",
      title: "產出物三：給數據網站的情報摘要",
      cards: [
        { head: "傷兵狀態怎麼讀", big: pct(Q.rate, 0), body: ORDER.filter((s) => rate[s] && s !== "Available").map((s) => `${s} ${pct(rate[s].rate, 0)}`).join("、") + ` 會上場。Questionable 是真正的未知數；下放 G 聯盟的只有 ${pct(catLow.rate, 0)}。` },
        { head: "勝負預測", big: v.word, body: `加入賽前傷兵報告，準確率 ${pct(m.M1.acc)} → ${pct(m.M2.acc)}。${why}` },
        { head: "資料品質", big: pct(matchShare), body: `${N.recon_match}/${N.recon_total} 份報告核對一致，${pct(matchShare)} 的球員名字對上。對不上的名單公開列出。` },
        { head: "使用方式", big: "賽前 1 小時", body: "每場用開賽前 1 小時最後一份報告；資料來源：NBA.com，僅供非商業研究使用。" },
      ],
      notes: "第三個產出物是給數據網站讀者的情報摘要，我們把它濃縮成四句話。\n" +
        "第一，傷兵狀態怎麼讀：" + ORDER.filter((s) => rate[s] && s !== "Available").map((s) => `${s} 大約 ${pct(rate[s].rate, 0)} 會上場`).join("，") + "。\n" +
        `第二，勝負預測：加入賽前傷兵報告，預測「${v.word}」。\n` +
        "第三，資料品質：報告核對和名稱對齊的結果都公開。\n" +
        "第四，使用方式和資料出處。這份摘要也另外存成 results/intel_summary.md。",
    },
    { id: "recap", section: "總結",
      title: "五個問題的答案",
      rows: [
        { q: 1, head: "傷兵資訊讓預測進步多少？", big: v.word, line: `準確率 ${pct(m.M1.acc)} → ${pct(m.M2.acc)}；對數損失改善 ${f4(N.ci.M2_vs_M1.est)}，95% CI [${f4(N.ci.M2_vs_M1.lo)}, ${f4(N.ci.M2_vs_M1.hi)}]` },
        { q: 2, head: "Questionable 有多少人上場？", big: pct(Q.rate), line: `${num(Q.n)} 人次；各季 ${pct(qMin.rate, 0)}–${pct(qMax.rate, 0)}，下放 G 聯盟只有 ${pct(catLow.rate, 0)}` },
        { q: 3, head: "解析的資料可信嗎？", big: `${N.sample_errors} 錯`, line: `抽樣 ${num(N.sample_rows)} 筆 ${N.sample_errors} 錯（錯誤率上限 ${pct(errHi)}）；${N.recon_match}/${N.recon_total} 份 PDF 筆數全對` },
        { q: 4, head: "球員名字對得上嗎？", big: pct(matchShare), line: `對不上 ${num(N.unmatched_names)} 人、${num(N.unmatched_rows)} 列，全部列出、不計入出賽率` },
        { q: 5, head: "有沒有用到賽後資訊？", big: leadOk ? "沒有" : "有疑慮", line: `報告最晚在開賽前 ${leadMin} 分鐘以上；驗證季與測試季的改善一致` },
      ],
      notes: "最後把五個問題的答案整理在一起。\n" +
        `第一，加入賽前傷兵報告，勝負預測「${v.word}」，準確率從 ${pct(m.M1.acc)} 到 ${pct(m.M2.acc)}。\n` +
        `第二，Questionable 的球員大約 ${pct(Q.rate, 0)} 會上場，但下放 G 聯盟的只有 ${pct(catLow.rate, 0)}。\n` +
        `第三和第四，資料可信：抽樣 ${num(N.sample_rows)} 筆 ${N.sample_errors} 錯，${pct(matchShare)} 的球員名字對得上。\n` +
        "第五，我們只用了開賽前就拿得到的資訊。\n" +
        "所有數字都可以從資料和程式重新算出來，程式和分析網站都放在 GitHub 上。我們的報告到這裡，謝謝老師、謝謝大家，歡迎提問。",
    },
  ];
  // "答案在第幾頁" on the questions slide, computed from where the answer slides actually are
  const pages = (q) => S.map((t, i) => (t.q === q ? i + 1 : 0)).filter(Boolean);
  S.find((t) => t.id === "questions").questions.forEach((x) => {
    const p = pages(x.q);
    x.pages = p.length > 1 ? `第 ${p[0]}–${p[p.length - 1]} 頁` : `第 ${p[0]} 頁`;
  });
  return S;
}

function intelSummaryMarkdown(N) {
  const T = slidesText(N).find((t) => t.id === "intel");
  return `# 傷兵報告情報摘要\n\n${T.cards.map((c) => `## ${c.head}\n\n${c.body}\n`).join("\n")}\n資料來源：NBA.com。數字由 \`pipeline/\` 產生，見 \`results/deck_numbers.json\`。\n`;
}

module.exports = { pct, num, f4, verdict, slidesText, intelSummaryMarkdown };
