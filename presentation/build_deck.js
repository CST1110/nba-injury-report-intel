// Builds presentation/傷兵報告的情報價值.pptx from results/deck_numbers.json.
// Every number on a slide is read from that file (made by pipeline/deck_numbers.py).
// Slides are drawn in the order content.js lists them, by `id`, so the deck and the Word script always match.
// Usage: node presentation/build_deck.js   (needs pptxgenjs; see presentation/README.md)
const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");
const { slidesText, intelSummaryMarkdown } = require("./content.js");

const ROOT = path.resolve(__dirname, "..");
const N = JSON.parse(fs.readFileSync(path.join(ROOT, "results/deck_numbers.json"), "utf8"));
const OUT = path.join(__dirname, "傷兵報告的情報價值.pptx");
const FONT = "Microsoft JhengHei";

const THEME = {
  name: "Courtside",
  headFontFace: FONT, bodyFontFace: FONT,
  colors: { dk1: "1B2333", lt1: "FFFFFF", dk2: "14213D", lt2: "EEF2F7", accent1: "E8702A", accent2: "2C6FB7",
    accent3: "2A9D8F", accent4: "6B7A90", accent5: "F2B33D", accent6: "C0392B", hlink: "2C6FB7", folHlink: "6B7A90" },
};
const HEX = THEME.colors;

async function main() {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
  pres.title = "傷兵報告的情報價值：NBA 官方傷病報告與勝負";
  pres.author = "莊瑄瞳、洪哲鈞";
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };
  const C = pres.SchemeColor;

  pres.defineSlideMaster({
    title: "TITLE", background: { color: C.text2 },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.8, y: 1.75, w: 7.4, h: 2.3, fontSize: 46, bold: true, color: C.background1, valign: "bottom" }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: 0.8, y: 4.75, w: 7.0, h: 1.4, fontSize: 20, color: C.background1, valign: "top" }, text: "" } },
    ],
  });
  pres.defineSlideMaster({
    title: "CONTENT", background: { color: C.background1 }, margin: [0.5, 0.6, 0.6, 0.6],
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.35, w: 12.1, h: 0.9, fontSize: 30, bold: true, color: C.text2, valign: "middle" }, text: "" } },
      { text: { text: "傷兵報告的情報價值｜資料來源：NBA.com", options: { x: 0.6, y: 7.0, w: 8, h: 0.3, fontSize: 10, color: C.accent4, margin: 0 } } },
    ],
    slideNumber: { x: 12.2, y: 7.0, w: 0.5, h: 0.3, fontSize: 10, color: C.accent4, align: "right" },
  });

  const S = {}; // drawing helpers
  S.card = (slide, x, y, w, h, fill = C.background2) =>
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, fill: { color: fill }, line: { color: fill }, rectRadius: 0.12 });
  S.stat = (slide, x, y, w, big, label, color = C.accent1) => {
    S.card(slide, x, y, w, 1.9);
    slide.addText(big, { x: x + 0.25, y: y + 0.2, w: w - 0.5, h: 0.9, fontSize: big.length > 8 ? 30 : 40, bold: true, color, margin: 0, isTextBox: true, valign: "middle" });
    slide.addText(label, { x: x + 0.25, y: y + 1.1, w: w - 0.5, h: 0.65, fontSize: 14, color: C.text1, margin: 0, isTextBox: true, valign: "top" });
  };
  S.bullets = (slide, items, x, y, w, h, size = 16) =>
    slide.addText(items.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < items.length - 1, paraSpaceAfter: 8 } })),
      { x, y, w, h, fontSize: size, color: C.text1, valign: "top", isTextBox: true, margin: 0.05 });
  S.table = (slide, head, rows, x, y, w, colW, size = 14) => {
    const hdr = head.map((h) => ({ text: h, options: { bold: true, color: HEX.lt1, fill: { color: HEX.dk2 } } }));
    const body = rows.map((r, i) => r.map((c) => ({ text: String(c), options: { fill: { color: i % 2 ? HEX.lt2 : HEX.lt1 } } })));
    slide.addTable([hdr, ...body], { x, y, w, colW, fontSize: size, color: HEX.dk1, border: { type: "solid", pt: 0.5, color: "D5DCE6" }, valign: "middle", margin: 0.06 });
  };
  S.badge = (slide, x, y, d, text, color = C.accent1, size = 16) => {
    slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color }, line: { color } });
    slide.addText(text, { x, y, w: d, h: d, fontSize: size, bold: true, color: C.background1, align: "center", valign: "middle", isTextBox: true, margin: 0 });
  };
  const chartBase = (title) => ({
    showTitle: !!title, title, titleFontSize: 14, titleColor: HEX.dk1, titleFontFace: "+mn-lt",
    catAxisLabelColor: "4A5568", valAxisLabelColor: "4A5568", catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt",
    catAxisLabelFontSize: 12, valAxisLabelFontSize: 11, valGridLine: { color: "E2E8F0", size: 0.75 }, catGridLine: { style: "none" },
    showValue: true, dataLabelFontSize: 12, dataLabelColor: HEX.dk1, dataLabelFontFace: "+mn-lt", showLegend: false,
  });
  const pctChart = { dataLabelFormatCode: "0.0%", valAxisLabelFormatCode: "0%", valAxisMaxVal: 1, valAxisMinVal: 0 };
  const statsRow = (s, stats, colors) => stats.forEach((x, i) => S.stat(s, 0.6 + i * 4.1, 1.5, 3.85, x.big, x.label, colors[i]));

  // one renderer per slide id; each gets a slide that already has its title and notes
  const R = {
    title(s, t) {
      // court motif on the right: half-court line, center circle, and a ball
      s.addShape(pres.shapes.LINE, { x: 10.6, y: 0, w: 0, h: 7.5, line: { color: HEX.lt1, width: 1.5, transparency: 82 } });
      s.addShape(pres.shapes.OVAL, { x: 7.6, y: 0.75, w: 6.0, h: 6.0, fill: { type: "none" }, line: { color: HEX.lt1, width: 1.5, transparency: 78 } });
      s.addShape(pres.shapes.OVAL, { x: 6.1, y: -0.75, w: 9.0, h: 9.0, fill: { type: "none" }, line: { color: HEX.lt1, width: 1, transparency: 88 } });
      s.addShape(pres.shapes.OVAL, { x: 8.5, y: 1.65, w: 4.2, h: 4.2, fill: { color: C.accent1 }, line: { color: C.accent1 } });
      const seam = { color: HEX.dk2, width: 3 };
      s.addShape(pres.shapes.LINE, { x: 8.5, y: 3.75, w: 4.2, h: 0, line: { ...seam } });
      s.addShape(pres.shapes.LINE, { x: 10.6, y: 1.65, w: 0, h: 4.2, line: { ...seam } });
      s.addShape(pres.shapes.OVAL, { x: 9.45, y: 1.65, w: 2.3, h: 4.2, fill: { type: "none" }, line: { ...seam } });
      // left: kicker, two-level title, presenters
      s.addText(t.kicker, { x: 0.8, y: 1.25, w: 7.0, h: 0.45, fontSize: 15, bold: true, color: C.accent1, charSpacing: 2, isTextBox: true, margin: 0 });
      s.addText([{ text: t.titleMain, options: { breakLine: true } },
        { text: t.titleSub, options: { fontSize: 30, bold: false, color: C.background2 } }], { placeholder: "title" });
      s.addShape(pres.shapes.LINE, { x: 0.8, y: 4.4, w: 1.2, h: 0, line: { color: HEX.accent1, width: 3 } });
      s.addText(t.people.flatMap((p, i) => [
        { text: p.role + "　", options: { fontSize: 15, color: "AEB9CC" } },
        { text: p.names, options: { fontSize: 22, bold: true, breakLine: i < t.people.length - 1 } }]), { placeholder: "body" });
      s.addText(t.source, { x: 0.8, y: 6.75, w: 5, h: 0.35, fontSize: 11, color: "AEB9CC", isTextBox: true, margin: 0 });
    },
    questions(s, t) {
      t.questions.forEach((x, i) => {
        const y = 1.45 + i * 1.04;
        S.card(s, 0.6, y, 12.1, 0.92);
        S.badge(s, 0.8, y + 0.16, 0.6, String(x.q));
        s.addText([{ text: x.head, options: { bold: true, fontSize: 18, color: C.text2, breakLine: true } },
          { text: x.body, options: { fontSize: 13, color: C.text1 } }], { x: 1.65, y: y + 0.04, w: 8.6, h: 0.84, valign: "middle", isTextBox: true, margin: 0 });
        s.addText(`答案：${x.pages}`, { x: 10.3, y: y + 0.04, w: 2.2, h: 0.84, fontSize: 14, bold: true, color: C.accent1, align: "right", valign: "middle", isTextBox: true, margin: 0 });
      });
    },
    data(s, t) {
      t.sources.forEach((src, i) => {
        S.card(s, 0.6, 1.5 + i * 1.75, 5.6, 1.55);
        s.addText([{ text: src.name, options: { bold: true, fontSize: 17, color: C.text2, breakLine: true } },
          { text: src.desc, options: { fontSize: 13, color: C.text1 } }], { x: 0.85, y: 1.6 + i * 1.75, w: 5.1, h: 1.35, valign: "top", isTextBox: true, margin: 0 });
      });
      t.steps.forEach((step, i) => {
        const y = 1.5 + i * 1.04;
        S.badge(s, 6.7, y + 0.12, 0.6, String(i + 1));
        s.addText([{ text: step.name, options: { bold: true, fontSize: 15, color: C.text2, breakLine: true } },
          { text: step.desc, options: { fontSize: 12, color: C.text1 } }], { x: 7.5, y, w: 5.2, h: 0.9, valign: "middle", isTextBox: true, margin: 0 });
      });
    },
    split(s, t) {
      let x = 0.6;
      const segW = { train: 7.26, valid: 2.42, test: 2.42 };
      t.timeline.forEach((seg) => {
        const fill = { train: C.accent2, valid: C.accent3, test: C.accent1 }[seg.split];
        s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.55, w: segW[seg.split] - 0.1, h: 1.25, fill: { color: fill }, line: { color: fill }, rectRadius: 0.1 });
        s.addText([{ text: seg.label, options: { bold: true, fontSize: 18, breakLine: true } }, { text: seg.detail, options: { fontSize: 13 } }],
          { x: x + 0.15, y: 1.6, w: segW[seg.split] - 0.4, h: 1.15, color: C.background1, valign: "middle", isTextBox: true, margin: 0 });
        x += segW[seg.split];
      });
      t.rules.forEach((r, i) => {
        S.card(s, 0.6 + i * 4.1, 3.2, 3.85, 3.4);
        s.addText([{ text: r.head, options: { bold: true, fontSize: 17, color: C.text2, breakLine: true, paraSpaceAfter: 8 } },
          { text: r.body, options: { fontSize: 14, color: C.text1 } }], { x: 0.85 + i * 4.1, y: 3.4, w: 3.35, h: 3.0, valign: "top", isTextBox: true, margin: 0 });
      });
    },
    models(s, t) {
      t.models.forEach((m, i) => {
        const color = [C.accent4, C.accent2, C.accent1][i];
        S.card(s, 0.6 + i * 4.1, 1.5, 3.85, 5.1);
        S.badge(s, 0.85 + i * 4.1, 1.75, 0.9, m.code, color, 18);
        s.addText(m.name, { x: 1.9 + i * 4.1, y: 1.75, w: 2.4, h: 0.9, fontSize: 17, bold: true, color: C.text2, valign: "middle", isTextBox: true, margin: 0 });
        S.bullets(s, m.items, 0.85 + i * 4.1, 2.9, 3.4, 3.5, 14);
      });
    },
    deliv1(s, t) { S.table(s, t.table.head, t.table.rows, 0.6, 1.5, 12.1, [3.4, 1.6, 7.1], 13); },
    deliv2(s, t) {
      t.cards.forEach((c, i) => {
        S.card(s, 0.6 + i * 4.1, 1.5, 3.85, 5.1);
        S.badge(s, 0.85 + i * 4.1, 1.75, 0.7, String(i + 1));
        s.addText(c.head, { x: 0.85 + i * 4.1, y: 2.6, w: 3.4, h: 0.6, fontSize: 17, bold: true, color: C.text2, isTextBox: true, margin: 0 });
        S.bullets(s, c.items, 0.85 + i * 4.1, 3.25, 3.4, 3.2, 14);
      });
    },
    limits(s, t) {
      t.cards.forEach((c, i) => {
        S.card(s, 0.6 + i * 4.1, 1.5, 3.85, 5.1);
        s.addText([{ text: c.head, options: { bold: true, fontSize: 17, color: C.text2, breakLine: true, paraSpaceAfter: 8 } },
          { text: c.body, options: { fontSize: 14, color: C.text1 } }], { x: 0.85 + i * 4.1, y: 1.7, w: 3.35, h: 4.7, valign: "top", isTextBox: true, margin: 0 });
      });
    },
    q1(s, t) {
      s.addChart(pres.charts.BAR, [{ name: "減少的對數損失", labels: t.chart.labels, values: t.chart.values }], {
        ...chartBase(t.chart.title), x: 0.6, y: 1.4, w: 6.2, h: 2.7, barDir: "bar", chartColors: [HEX.accent1], valAxisMinVal: 0,
        dataLabelFormatCode: "0.0000", valAxisLabelFormatCode: "0.00", catAxisOrientation: "maxMin", altText: t.alt,
      });
      S.table(s, t.table.head, t.table.rows, 0.6, 4.3, 6.2, [2.3, 1.3, 1.3, 1.3], 13);
      S.stat(s, 7.2, 1.5, 5.5, t.stat.big, t.stat.label, C.accent1);
      S.card(s, 7.2, 3.6, 5.5, 3.0);
      S.bullets(s, t.points, 7.4, 3.75, 5.1, 2.75, 14);
    },
    q1cal(s, t) {
      s.addImage({ path: path.join(ROOT, "results/calibration.png"), x: 0.6, y: 1.4, w: 6.2, h: 5.31, altText: t.alt });
      S.card(s, 7.2, 1.5, 5.5, 5.1);
      S.bullets(s, t.points, 7.45, 1.7, 5.0, 4.7, 15);
    },
    q1coef(s, t) {
      s.addChart(pres.charts.BAR, [{ name: "標準化係數", labels: t.chart.labels, values: t.chart.values }], {
        ...chartBase(t.chart.title), x: 0.6, y: 1.4, w: 7.4, h: 5.3, barDir: "bar", chartColors: [HEX.accent1],
        dataLabelFormatCode: "0.00", valAxisLabelFormatCode: "0.00", catAxisOrientation: "maxMin", altText: t.alt,
      });
      S.card(s, 8.4, 1.5, 4.3, 5.1);
      S.bullets(s, t.points, 8.6, 1.7, 3.9, 4.7, 15);
    },
    q2(s, t) {
      s.addChart(pres.charts.BAR, [{ name: "實際出賽率", labels: t.chart.labels, values: t.chart.values }], {
        ...chartBase(t.chart.title), ...pctChart, x: 0.6, y: 1.4, w: 7.6, h: 5.3, barDir: "col", chartColors: [HEX.accent2],
        dataLabelPosition: "outEnd", altText: t.alt,
      });
      S.stat(s, 8.6, 1.5, 4.1, t.stat.big, t.stat.label, C.accent1);
      S.bullets(s, t.points, 8.6, 3.65, 4.1, 3.0, 14);
    },
    q2b(s, t) {
      s.addChart(pres.charts.BAR, [{ name: "Questionable 出賽率", labels: t.seasonChart.labels, values: t.seasonChart.values }], {
        ...chartBase(t.seasonChart.title), ...pctChart, x: 0.6, y: 1.4, w: 5.8, h: 4.2, barDir: "col", chartColors: [HEX.accent2],
        dataLabelPosition: "outEnd", altText: t.alt[0],
      });
      s.addChart(pres.charts.BAR, [{ name: "Questionable 出賽率", labels: t.reasonChart.labels, values: t.reasonChart.values }], {
        ...chartBase(t.reasonChart.title), ...pctChart, x: 6.7, y: 1.4, w: 6.0, h: 4.2, barDir: "bar", chartColors: [HEX.accent1],
        catAxisOrientation: "maxMin", dataLabelPosition: "outEnd", altText: t.alt[1],
      });
      S.card(s, 0.6, 5.75, 12.1, 1.05);
      S.bullets(s, t.points, 0.8, 5.82, 11.7, 0.95, 14);
    },
    q3(s, t) {
      statsRow(s, t.stats, [C.accent3, C.accent3, C.accent2]);
      s.addChart(pres.charts.BAR, [{ name: "一致的 PDF 份數", labels: t.chart.labels, values: t.chart.values }], {
        ...chartBase(t.chart.title), x: 0.6, y: 3.6, w: 6.4, h: 3.15, barDir: "col", chartColors: [HEX.accent3], valAxisMinVal: 0,
        dataLabelFormatCode: "#,##0", valAxisLabelFormatCode: "#,##0", dataLabelPosition: "outEnd", altText: t.alt,
      });
      S.card(s, 7.3, 3.6, 5.4, 3.05);
      S.bullets(s, t.points, 7.5, 3.75, 5.0, 2.8, 14);
    },
    q4(s, t) {
      s.addChart(pres.charts.BAR, [{ name: "筆數", labels: t.chart.labels, values: t.chart.values }], {
        ...chartBase(t.chart.title), x: 0.6, y: 1.4, w: 5.6, h: 3.0, barDir: "bar", chartColors: [HEX.accent3],
        dataLabelFormatCode: "#,##0", valAxisLabelFormatCode: "#,##0", catAxisOrientation: "maxMin", altText: t.alt,
      });
      S.bullets(s, t.points, 0.6, 4.6, 5.6, 2.1, 14);
      S.table(s, t.table.head, t.table.rows, 6.6, 1.5, 6.1, [2.9, 1.0, 1.1, 1.1], 12);
    },
    q5(s, t) {
      statsRow(s, t.stats, [C.accent2, C.accent2, C.accent1]);
      s.addChart(pres.charts.BAR, t.chart.series.map((x) => ({ name: x.name, labels: t.chart.labels, values: x.values })), {
        ...chartBase(t.chart.title), x: 0.6, y: 3.6, w: 6.4, h: 3.15, barDir: "col", barGrouping: "clustered", valAxisMinVal: 0,
        chartColors: [HEX.accent3, HEX.accent1], showLegend: true, legendPos: "b", legendFontSize: 12, legendFontFace: "+mn-lt",
        dataLabelFormatCode: "0.0000", valAxisLabelFormatCode: "0.00", dataLabelPosition: "outEnd", altText: t.alt,
      });
      S.card(s, 7.3, 3.6, 5.4, 3.05);
      S.bullets(s, t.points, 7.5, 3.75, 5.0, 2.8, 14);
    },
    intel(s, t) {
      t.cards.forEach((c, i) => {
        const col = i % 2, row = Math.floor(i / 2), x = 0.6 + col * 6.15, y = 1.5 + row * 2.6;
        S.card(s, x, y, 5.95, 2.4);
        s.addText(c.head, { x: x + 0.25, y: y + 0.15, w: 2.9, h: 0.45, fontSize: 16, bold: true, color: C.text2, isTextBox: true, margin: 0 });
        s.addText(c.big, { x: x + 3.0, y: y + 0.1, w: 2.7, h: 0.6, fontSize: 26, bold: true, color: C.accent1, align: "right", isTextBox: true, margin: 0 });
        s.addText(c.body, { x: x + 0.25, y: y + 0.8, w: 5.45, h: 1.45, fontSize: 14, color: C.text1, valign: "top", isTextBox: true, margin: 0 });
      });
    },
    recap(s, t) {
      t.rows.forEach((x, i) => {
        const y = 1.45 + i * 1.04;
        S.card(s, 0.6, y, 12.1, 0.92);
        S.badge(s, 0.8, y + 0.16, 0.6, String(x.q));
        s.addText(x.head, { x: 1.65, y: y + 0.04, w: 3.9, h: 0.84, fontSize: 16, bold: true, color: C.text2, valign: "middle", isTextBox: true, margin: 0 });
        s.addText(x.big, { x: 5.6, y: y + 0.04, w: 2.4, h: 0.84, fontSize: 26, bold: true, color: C.accent1, valign: "middle", isTextBox: true, margin: 0 });
        s.addText(x.line, { x: 8.1, y: y + 0.04, w: 4.45, h: 0.84, fontSize: 12, color: C.text1, valign: "middle", isTextBox: true, margin: 0 });
      });
    },
  };

  let section = null;
  for (const t of slidesText(N)) {
    if (!R[t.id]) throw new Error("no renderer for slide " + t.id);
    if (t.section !== section) pres.addSection({ title: (section = t.section) });
    const s = pres.addSlide({ masterName: t.id === "title" ? "TITLE" : "CONTENT", sectionTitle: section });
    if (t.id !== "title") s.addText(t.title, { placeholder: "title" });
    s.addNotes(t.notes);
    R[t.id](s, t);
  }

  await pres.writeFile({ fileName: OUT });
  if (!process.env.PPTX_SKILL) throw new Error("set PPTX_SKILL to the pptx skill folder (needed for apply_theme.js); see presentation/README.md");
  const { applyTheme } = require(process.env.PPTX_SKILL + "/scripts/apply_theme.js");
  await applyTheme(OUT, THEME);
  fs.writeFileSync(path.join(ROOT, "results/intel_summary.md"), intelSummaryMarkdown(N));
  console.log("wrote", OUT, "and results/intel_summary.md");
}

main().catch((e) => { console.error(e); process.exit(1); });
