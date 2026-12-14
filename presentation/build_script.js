// Builds presentation/口頭發表講稿.docx: just the spoken script, one heading per slide page,
// same order and wording as the deck's speaker notes (both come from content.js).
// Usage: node presentation/build_script.js   (needs the docx package; see presentation/README.md)
const fs = require("fs");
const path = require("path");
const { Document, Packer, Paragraph, TextRun, HeadingLevel } = require("docx");
const { slidesText } = require("./content.js");

const ROOT = path.resolve(__dirname, "..");
const N = JSON.parse(fs.readFileSync(path.join(ROOT, "results/deck_numbers.json"), "utf8"));
const OUT = path.join(__dirname, "口頭發表講稿.docx");
const FONT = "Microsoft JhengHei";

const T = slidesText(N);
const body = T.flatMap((t, i) => [
  new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(`第 ${i + 1} 頁｜${t.title}`)] }),
  ...t.notes.split("\n").filter(Boolean).map((p) => new Paragraph({ children: [new TextRun(p)] })),
]);

const doc = new Document({
  title: "口頭發表講稿",
  styles: {
    default: { document: { run: { font: FONT, size: 24 }, paragraph: { spacing: { after: 160, line: 360 } } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 28, bold: true, color: "14213D" }, paragraph: { spacing: { before: 360, after: 120 }, keepNext: true, outlineLevel: 0 } },
    ],
  },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
    children: body,
  }],
});

Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(OUT, buf); console.log("wrote", OUT, `(${T.length} pages)`); });
