// Builds presentation/口頭發表講稿.docx: one section per slide, same order and wording as the deck's notes.
// Usage: node presentation/build_script.js   (needs the docx package; see presentation/README.md)
const fs = require("fs");
const path = require("path");
const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Footer, PageNumber, BorderStyle } = require("docx");
const { slidesText } = require("./content.js");

const ROOT = path.resolve(__dirname, "..");
const N = JSON.parse(fs.readFileSync(path.join(ROOT, "results/deck_numbers.json"), "utf8"));
const OUT = path.join(__dirname, "口頭發表講稿.docx");
const FONT = "Microsoft JhengHei";
const CHARS_PER_MIN = 250; // rough speaking pace for Mandarin

const T = slidesText(N);
const minutes = (s) => s.replace(/\s/g, "").length / CHARS_PER_MIN;
const total = T.reduce((a, t) => a + minutes(t.notes), 0);

const body = [
  new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(`${T[0].title}｜口頭發表講稿`)] }),
  new Paragraph({ children: [new TextRun(T[0].people.map((p) => `${p.role}：${p.names}`).join("　　"))] }),
  new Paragraph({ children: [new TextRun({ text: `共 ${T.length} 頁，講稿約 ${Math.round(total)} 分鐘（以每分鐘 ${CHARS_PER_MIN} 字估算）。頁碼與簡報一致；講稿也放在每頁投影片的備忘稿裡。`, color: "555555" })] }),
  new Paragraph({ children: [new TextRun({ text: "資料來源：NBA.com。講稿中的數字全部取自 results/deck_numbers.json。", color: "555555" })] }),
];

T.forEach((t, i) => {
  body.push(new Paragraph({
    heading: HeadingLevel.HEADING_1,
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "E8702A", space: 4 } },
    children: [new TextRun(`第 ${i + 1} 頁｜${t.title}`)],
  }));
  body.push(new Paragraph({ children: [new TextRun({ text: `約 ${Math.max(0.5, Math.round(minutes(t.notes) * 2) / 2)} 分鐘`, italics: true, color: "6B7A90" })] }));
  t.notes.split("\n").filter(Boolean).forEach((p) => body.push(new Paragraph({ children: [new TextRun(p)] })));
});

const doc = new Document({
  creator: "傷兵報告的情報價值",
  title: "口頭發表講稿",
  styles: {
    default: { document: { run: { font: FONT, size: 24 }, paragraph: { spacing: { after: 160, line: 360 } } } },
    paragraphStyles: [
      { id: "Title", name: "Title", basedOn: "Normal", run: { font: FONT, size: 40, bold: true, color: "14213D" }, paragraph: { spacing: { before: 0, after: 240 }, keepNext: true } },
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 30, bold: true, color: "14213D" }, paragraph: { spacing: { before: 360, after: 120 }, keepNext: true, outlineLevel: 0 } },
    ],
  },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], color: "6B7A90", size: 20 })] })] }) },
    children: body,
  }],
});

Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(OUT, buf); console.log("wrote", OUT, `(${T.length} slides, ~${Math.round(total)} min)`); });
