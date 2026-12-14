---
name: parse-injury-report
description: Parse NBA official injury report PDFs (ak-static.cms.nba.com) into one CSV row per listed player, then run the sampling check against the original PDFs. Use when the user asks to parse, re-parse, or verify injury report PDFs.
---

# 解析 NBA 官方傷兵報告

把 `data/raw/injury_pdfs/` 裡的官方傷兵報告 PDF 解析成 CSV，每列是一份報告中的一名球員。

## 步驟

1. **確認 PDF 已存檔**：PDF 和檢查碼要先存進 `data/raw/injury_pdfs/`。這個 Skill 只負責解析，不負責下載。
2. **執行解析**：

   ```bash
   python .claude/skills/parse-injury-report/parse_injury_report.py data/raw/injury_pdfs/*.pdf --out data/interim/injury_rows.csv
   ```

3. **看摘要**：程式結束時會印出幾份 PDF、幾列資料，以及哪些 PDF 解析出 0 列。**解析出 0 列的 PDF 一定要打開來看**，通常是表格抓不到。
4. **抽樣核對**：每個月隨機抽 10 列，和 PDF 原檔逐欄比對，結果記在 `data/verification/YYYY-MM.csv`，欄位是 `report_file, row, field, parsed, actual, ok`。
5. **回報**：說明解析了幾份、有幾列、抽樣錯誤率，以及哪些 PDF 有問題。**不可以把沒看過的 PDF 說成「解析正確」**。

## 輸出欄位

| 欄位 | 說明 |
|---|---|
| `report_file` | PDF 檔名 |
| `report_time_et` | 報告時間，從檔名讀出來，是**美東時間** `YYYY-MM-DD HH:MM` |
| `game_date`、`game_time`、`matchup` | 比賽資訊（遇到空白就沿用上一列） |
| `team` | 球隊全名（遇到空白就沿用上一列） |
| `player_name` | 整理成「名 姓」的格式，例如 `Brown Jr., Jaylen` → `Jaylen Brown Jr.` |
| `player_name_raw` | PDF 上的原始寫法 |
| `status` | Current Status 欄位的值，原樣保留 |
| `reason` | 原因；跨行的文字會接回同一列 |

## 格式陷阱（核對時特別注意）

- **欄位只在每組的第一列出現**：比賽日期、時間、對戰組合、隊名都是，所以要往下沿用。
- **原因太長會折成兩行**：第二行只有原因欄有字，要接回上一列。
- **`NOT YET SUBMITTED`**：球隊還沒交報告。這種列沒有球員，`status` 留空，下游要排除。
- **每頁都會重複表頭**，例如 `Game Date`，要跳過。
- **兩種檔名格式**：舊格式是 `_05PM`，新格式是 `_05_00PM`。

## 已知限制

這個 Skill 的解析程式**還沒有用真實的 PDF 測試過**。目前的測試只涵蓋「沿用空白欄位、接回折行、名字格式、檔名時間」這幾個純邏輯函式。第一次用在真實 PDF 時：

- 先挑新、舊格式各 1 份，用 `--debug` 印出原始表格，確認欄位順序。
- 如果 `pdfplumber` 的 `extract_tables` 抓不到表格，就改用 `table_settings={"vertical_strategy": "text", "horizontal_strategy": "text"}`。
