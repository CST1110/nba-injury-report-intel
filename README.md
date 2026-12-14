# 傷兵報告的情報價值：NBA 官方傷病報告與勝負預測

這是課堂個人專題，研究兩個問題：

- 加入賽前傷兵報告的資訊後，勝負預測能進步多少？
- 被列為「出賽成疑（Questionable）」的球員，最後實際出賽的比例是多少？

**分析網站：<https://cst1110.github.io/nba-injury-report-intel/>**（按「看示範（假資料）」，或上傳自己的 CSV；資料只在瀏覽器裡計算，不會上傳）

## 內容

| 檔案 | 說明 |
|---|---|
| [PRD.md](PRD.md) | 分析網站的需求與 CSV 資料格式 |
| [CLAUDE.md](CLAUDE.md) | 給 Claude Code 的專案規則：只用賽前資訊、可重現、標註出處 |
| [.claude/skills/parse-injury-report/](.claude/skills/parse-injury-report/) | 解析 NBA 官方傷兵報告 PDF 的 Skill |
| [site/](site/) | 分析網站：上傳 CSV，自動產生圖表與結論 |
| [pipeline/](pipeline/) | 從抓資料到建模的完整流程（見下方「重跑分析」） |
| [docs/data_dictionary.md](docs/data_dictionary.md) | 資料字典：每個表格與欄位的定義 |
| [results/](results/) | 彙總結果：模型比較表、校準圖、出賽率、查證紀錄、情報摘要 |
| [presentation/](presentation/) | 簡報（.pptx）與口頭發表講稿（.docx），以及產生它們的程式 |

## 使用網站

用瀏覽器打開 `site/index.html`，上傳符合 PRD 第 4 節格式的 CSV 就能使用。想先試試看，可以上傳 `tests/fixtures/` 裡的**假資料**；那些數字不是研究結果。

## 測試

```bash
pip install -r requirements.txt
python -m pytest .claude/skills/parse-injury-report
node --test site/
```

## 重跑分析

```bash
python pipeline/fetch_nba.py        # 1. 比賽、球員、賽程
python pipeline/select_reports.py   # 2. 每場選開賽前 1 小時最後一份報告並下載（約 1.5 小時，刻意放慢）
python pipeline/parse_all.py        # 3. 解析所有 PDF
python pipeline/verify_parse.py     # 3b. 與 PDF 原文核對、每月抽 10 筆
python pipeline/build_dataset.py    # 4. 名稱對齊、建特徵
python pipeline/model.py            # 5. 訓練與評估 B0／M1／M2
python pipeline/deck_numbers.py     # 6. 彙整簡報用的數字
node presentation/build_deck.js     # 7. 產生簡報（需要 pptxgenjs，見 presentation/README.md）
node presentation/build_script.js   # 8. 產生講稿（需要 docx）
```

## 資料

本 repo 不包含任何 NBA 資料。依 NBA.com 使用條款，原始與處理後的資料只私下提供給授課老師與助教。資料來源：NBA.com。
