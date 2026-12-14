// Builds presentation/傷兵報告的情報價值.pptx from results/deck_numbers.json.
// Every number on a slide is read from that file (made by pipeline/deck_numbers.py).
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
  pres.title = "傷兵報告的情報價值";
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };
  const C = pres.SchemeColor;

  pres.defineSlideMaster({
    title: "TITLE", background: { color: C.text2 },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.8, y: 2.3, w: 11.7, h: 1.5, fontSize: 44, bold: true, color: C.background1, valign: "bottom" }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: 0.8, y: 4.0, w: 11.7, h: 1.4, fontSize: 20, color: C.background2, valign: "top" }, text: "" } },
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
  pres.defineSlideMaster({
    title: "SECTION", background: { color: C.text2 },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.8, y: 2.8, w: 11.7, h: 1.2, fontSize: 40, bold: true, color: C.background1, valign: "middle" }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: 0.8, y: 4.1, w: 11.7, h: 1.0, fontSize: 20, color: C.background2, valign: "top" }, text: "" } },
    ],
  });

  const T = slidesText(N); // all slide copy + speaker notes, shared with the Word script
  const S = {}; // helpers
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
  const chartBase = (title) => ({
    showTitle: !!title, title, titleFontSize: 14, titleColor: HEX.dk1, titleFontFace: "+mn-lt",
    catAxisLabelColor: "4A5568", valAxisLabelColor: "4A5568", catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt",
    catAxisLabelFontSize: 12, valAxisLabelFontSize: 11, valGridLine: { color: "E2E8F0", size: 0.75 }, catGridLine: { style: "none" },
    showValue: true, dataLabelFontSize: 12, dataLabelColor: HEX.dk1, dataLabelFontFace: "+mn-lt", showLegend: false,
  });

  const add = (layout, section, t) => {
    const s = pres.addSlide({ masterName: layout, sectionTitle: section });
    if (t.title) s.addText(t.title, { placeholder: "title" });
    if (t.subtitle) s.addText(t.subtitle, { placeholder: "body" });
    s.addNotes(t.notes);
    return s;
  };

  // 1 title
  pres.addSection({ title: "開場" });
  add("TITLE", "開場", T[0]);

  // 2 answer first
  let s = add("CONTENT", "開場", T[1]);
  const st = T[1].stats;
  st.forEach((x, i) => S.stat(s, 0.6 + i * 4.1, 1.55, 3.85, x.big, x.label, [C.accent1, C.accent2, C.accent3][i]));
  S.card(s, 0.6, 3.85, 12.1, 2.75, C.background2);
  S.bullets(s, T[1].points, 0.9, 4.05, 11.5, 2.4, 16);

  // 3 data
  pres.addSection({ title: "資料與方法" });
  s = add("CONTENT", "資料與方法", T[2]);
  T[2].sources.forEach((src, i) => {
    S.card(s, 0.6, 1.5 + i * 1.75, 5.6, 1.55);
    s.addText([{ text: src.name, options: { bold: true, fontSize: 17, color: C.text2, breakLine: true } },
      { text: src.desc, options: { fontSize: 13, color: C.text1 } }], { x: 0.85, y: 1.6 + i * 1.75, w: 5.1, h: 1.35, valign: "top", isTextBox: true, margin: 0 });
  });
  T[2].steps.forEach((step, i) => {
    const y = 1.5 + i * 1.04;
    s.addShape(pres.shapes.OVAL, { x: 6.7, y: y + 0.12, w: 0.6, h: 0.6, fill: { color: C.accent1 }, line: { color: C.accent1 } });
    s.addText(String(i + 1), { x: 6.7, y: y + 0.12, w: 0.6, h: 0.6, fontSize: 16, bold: true, color: C.background1, align: "center", valign: "middle", isTextBox: true, margin: 0 });
    s.addText([{ text: step.name, options: { bold: true, fontSize: 15, color: C.text2, breakLine: true } },
      { text: step.desc, options: { fontSize: 12, color: C.text1 } }], { x: 7.5, y, w: 5.2, h: 0.9, valign: "middle", isTextBox: true, margin: 0 });
  });

  // 4 time split + pre-game rules
  s = add("CONTENT", "資料與方法", T[3]);
  let x = 0.6;
  const segW = { train: 7.26, valid: 2.42, test: 2.42 };
  T[3].timeline.forEach((seg) => {
    const fill = { train: C.accent2, valid: C.accent3, test: C.accent1 }[seg.split];
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.55, w: segW[seg.split] - 0.1, h: 1.25, fill: { color: fill }, line: { color: fill }, rectRadius: 0.1 });
    s.addText([{ text: seg.label, options: { bold: true, fontSize: 18, breakLine: true } }, { text: seg.detail, options: { fontSize: 13 } }],
      { x: x + 0.15, y: 1.6, w: segW[seg.split] - 0.4, h: 1.15, color: C.background1, valign: "middle", isTextBox: true, margin: 0 });
    x += segW[seg.split];
  });
  T[3].rules.forEach((r, i) => {
    S.card(s, 0.6 + i * 4.1, 3.2, 3.85, 3.4);
    s.addText([{ text: r.head, options: { bold: true, fontSize: 17, color: C.text2, breakLine: true, paraSpaceAfter: 8 } },
      { text: r.body, options: { fontSize: 14, color: C.text1 } }], { x: 0.85 + i * 4.1, y: 3.4, w: 3.35, h: 3.0, valign: "top", isTextBox: true, margin: 0 });
  });

  // 5 three models
  s = add("CONTENT", "資料與方法", T[4]);
  T[4].models.forEach((m, i) => {
    const color = [C.accent4, C.accent2, C.accent1][i];
    S.card(s, 0.6 + i * 4.1, 1.5, 3.85, 5.1);
    s.addShape(pres.shapes.OVAL, { x: 0.85 + i * 4.1, y: 1.75, w: 0.9, h: 0.9, fill: { color }, line: { color } });
    s.addText(m.code, { x: 0.85 + i * 4.1, y: 1.75, w: 0.9, h: 0.9, fontSize: 18, bold: true, color: C.background1, align: "center", valign: "middle", isTextBox: true, margin: 0 });
    s.addText(m.name, { x: 1.9 + i * 4.1, y: 1.75, w: 2.4, h: 0.9, fontSize: 17, bold: true, color: C.text2, valign: "middle", isTextBox: true, margin: 0 });
    S.bullets(s, m.items, 0.85 + i * 4.1, 2.9, 3.4, 3.5, 14);
  });

  // 6 main result
  pres.addSection({ title: "主問題" });
  s = add("CONTENT", "主問題", T[5]);
  S.table(s, T[5].table.head, T[5].table.rows, 0.6, 1.55, 7.4, [2.6, 1.6, 1.6, 1.6], 15);
  S.stat(s, 8.4, 1.55, 4.3, T[5].stat.big, T[5].stat.label, C.accent1);
  S.bullets(s, T[5].points, 0.6, 4.1, 12.1, 2.6, 15);

  // 7 calibration
  s = add("CONTENT", "主問題", T[6]);
  s.addImage({ path: path.join(ROOT, "results/calibration.png"), x: 0.6, y: 1.4, w: 6.2, h: 5.31, altText: T[6].alt });
  S.card(s, 7.2, 1.5, 5.5, 5.1);
  S.bullets(s, T[6].points, 7.45, 1.7, 5.0, 4.7, 15);

  // 8 which features matter
  s = add("CONTENT", "主問題", T[7]);
  s.addChart(pres.charts.BAR, [{ name: "標準化係數", labels: T[7].chart.labels, values: T[7].chart.values }], {
    ...chartBase(T[7].chart.title), x: 0.6, y: 1.4, w: 7.4, h: 5.3, barDir: "bar", chartColors: [HEX.accent1],
    dataLabelFormatCode: "0.00", valAxisLabelFormatCode: "0.00", catAxisOrientation: "maxMin", altText: T[7].alt,
  });
  S.card(s, 8.4, 1.5, 4.3, 5.1);
  S.bullets(s, T[7].points, 8.6, 1.7, 3.9, 4.7, 15);

  // 9 sub-question: play rate by status
  pres.addSection({ title: "子問題" });
  s = add("CONTENT", "子問題", T[8]);
  s.addChart(pres.charts.BAR, [{ name: "實際出賽率", labels: T[8].chart.labels, values: T[8].chart.values }], {
    ...chartBase(T[8].chart.title), x: 0.6, y: 1.4, w: 7.6, h: 5.3, barDir: "col", chartColors: [HEX.accent2],
    dataLabelFormatCode: "0.0%", valAxisLabelFormatCode: "0%", valAxisMaxVal: 1, valAxisMinVal: 0, dataLabelPosition: "outEnd", altText: T[8].alt,
  });
  S.stat(s, 8.6, 1.5, 4.1, T[8].stat.big, T[8].stat.label, C.accent1);
  S.bullets(s, T[8].points, 8.6, 3.65, 4.1, 3.0, 14);

  // 10 questionable by season + category
  s = add("CONTENT", "子問題", T[9]);
  s.addChart(pres.charts.BAR, [{ name: "Questionable 出賽率", labels: T[9].chart.labels, values: T[9].chart.values }], {
    ...chartBase(T[9].chart.title), x: 0.6, y: 1.4, w: 6.4, h: 5.3, barDir: "col", chartColors: [HEX.accent2],
    dataLabelFormatCode: "0.0%", valAxisLabelFormatCode: "0%", valAxisMaxVal: 1, valAxisMinVal: 0, dataLabelPosition: "outEnd", altText: T[9].alt,
  });
  S.table(s, T[9].table.head, T[9].table.rows, 7.3, 1.55, 5.4, [2.6, 1.3, 1.5], 13);
  S.bullets(s, T[9].points, 7.3, 1.55 + 0.42 * (T[9].table.rows.length + 1) + 0.3, 5.4, 2.2, 14);

  // 11 verification: monthly sampling
  pres.addSection({ title: "查證" });
  s = add("CONTENT", "查證", T[10]);
  T[10].stats.forEach((x2, i) => S.stat(s, 0.6 + i * 4.1, 1.55, 3.85, x2.big, x2.label, [C.accent3, C.accent3, C.accent2][i]));
  S.bullets(s, T[10].points, 0.6, 3.75, 12.1, 2.9, 15);

  // 12 verification: name alignment
  s = add("CONTENT", "查證", T[11]);
  s.addChart(pres.charts.BAR, [{ name: "筆數", labels: T[11].chart.labels, values: T[11].chart.values }], {
    ...chartBase(T[11].chart.title), x: 0.6, y: 1.4, w: 5.6, h: 3.0, barDir: "bar", chartColors: [HEX.accent3],
    dataLabelFormatCode: "#,##0", valAxisLabelFormatCode: "#,##0", catAxisOrientation: "maxMin", altText: T[11].alt,
  });
  S.bullets(s, T[11].points, 0.6, 4.6, 5.6, 2.1, 14);
  S.table(s, T[11].table.head, T[11].table.rows, 6.6, 1.5, 6.1, [2.9, 1.0, 1.1, 1.1], 12);

  // 13-15 deliverables
  pres.addSection({ title: "產出物" });
  s = add("CONTENT", "產出物", T[12]);
  S.table(s, T[12].table.head, T[12].table.rows, 0.6, 1.5, 12.1, [3.4, 1.6, 7.1], 13);

  s = add("CONTENT", "產出物", T[13]);
  T[13].cards.forEach((c, i) => {
    S.card(s, 0.6 + i * 4.1, 1.5, 3.85, 5.1);
    s.addShape(pres.shapes.OVAL, { x: 0.85 + i * 4.1, y: 1.75, w: 0.7, h: 0.7, fill: { color: C.accent1 }, line: { color: C.accent1 } });
    s.addText(String(i + 1), { x: 0.85 + i * 4.1, y: 1.75, w: 0.7, h: 0.7, fontSize: 16, bold: true, color: C.background1, align: "center", valign: "middle", isTextBox: true, margin: 0 });
    s.addText(c.head, { x: 0.85 + i * 4.1, y: 2.6, w: 3.4, h: 0.6, fontSize: 17, bold: true, color: C.text2, isTextBox: true, margin: 0 });
    S.bullets(s, c.items, 0.85 + i * 4.1, 3.25, 3.4, 3.2, 14);
  });

  s = add("CONTENT", "產出物", T[14]);
  T[14].cards.forEach((c, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    S.card(s, 0.6 + col * 6.15, 1.5 + row * 2.6, 5.95, 2.4);
    s.addText([{ text: c.head, options: { bold: true, fontSize: 17, color: C.text2, breakLine: true, paraSpaceAfter: 6 } },
      { text: c.body, options: { fontSize: 14, color: C.text1 } }], { x: 0.85 + col * 6.15, y: 1.65 + row * 2.6, w: 5.45, h: 2.1, valign: "top", isTextBox: true, margin: 0 });
  });

  // 16 limits, 17 close
  pres.addSection({ title: "結語" });
  s = add("CONTENT", "結語", T[15]);
  T[15].cards.forEach((c, i) => {
    S.card(s, 0.6 + i * 4.1, 1.5, 3.85, 5.1);
    s.addText([{ text: c.head, options: { bold: true, fontSize: 17, color: C.text2, breakLine: true, paraSpaceAfter: 8 } },
      { text: c.body, options: { fontSize: 14, color: C.text1 } }], { x: 0.85 + i * 4.1, y: 1.7, w: 3.35, h: 4.7, valign: "top", isTextBox: true, margin: 0 });
  });
  add("SECTION", "結語", T[16]);

  await pres.writeFile({ fileName: OUT });
  if (!process.env.PPTX_SKILL) throw new Error("set PPTX_SKILL to the pptx skill folder (needed for apply_theme.js); see presentation/README.md");
  const { applyTheme } = require(process.env.PPTX_SKILL + "/scripts/apply_theme.js");
  await applyTheme(OUT, THEME);
  fs.writeFileSync(path.join(ROOT, "results/intel_summary.md"), intelSummaryMarkdown(N));
  console.log("wrote", OUT, "and results/intel_summary.md");
}

main().catch((e) => { console.error(e); process.exit(1); });
