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
| `report_time_et` | **實際發布時間**，從 PDF 標題「Injury Report: 10/22/19 05:30 PM」讀出，是**美東時間** `YYYY-MM-DD HH:MM`。判斷「開賽前」一律用這一欄 |
| `file_time_et` | 檔名上的時間，只用來對照。**可能比實際發布時間早**，例如 `_05PM.pdf` 實際上是 17:30 發布 |
| `game_date`、`game_time`、`matchup` | 比賽資訊（遇到空白就沿用上一列） |
| `team` | 球隊全名（遇到空白就沿用上一列） |
| `player_name` | 整理成「名 姓」的格式，例如 `Brown Jr., Jaylen` → `Jaylen Brown Jr.` |
| `player_name_raw` | PDF 上的原始寫法 |
| `status` | Current Status 欄位的值，原樣保留 |
| `reason` | 原因，格式統一成「類別 - 原因」，例如 `Injury/Illness - Right Knee`。折行和跨頁的文字都會接回同一列；原文是 `-` 的部分會略去 |

## 兩種版面（2026-12-14 用真實 PDF 確認）

| | 舊版面（例：2019-10-22） | 新版面（例：2026-11-23） |
|---|---|---|
| 欄位 | 9 欄：…Player Name, **Category**, Reason, **Current Status**, **Previous Status** | 7 欄：…PlayerName, CurrentStatus, Reason |
| 表頭寫法 | `Game Date`（有空格） | `GameDate`（沒有空格） |
| 格線 | 整列一條橫線 | 每一欄各一段橫線，最右邊在頁面邊緣之前就結束 |
| 原因 | 類別和原因分在兩欄 | 合在一欄：`Injury/Illness - …` |

解析程式**依每頁表頭文字的 x 座標找欄位**，用橫線分列，所以兩種版面都能用，也不依賴欄位順序。舊版面的 `Previous Status` 目前沒有輸出。

## 格式陷阱（核對時特別注意）

- **欄位只在每組的第一列出現**：比賽日期、時間、對戰組合、隊名都是，所以要往下沿用。
- **原因會折行**：新版面的折行文字會出現在球員那一行的**上面和下面**。整格的文字要一起抓，不能逐行讀。
- **原因會跨頁**：例如前一頁底部是 `Right Meniscus`，下一頁頂端是 `Surgery`。要接回前一頁最後一列。
- **`NOT YET SUBMITTED`**：球隊還沒交報告。這種列沒有球員，`status` 留空，下游要排除。
- **第 2 頁起沒有表頭**，只有頁首標題，要沿用第 1 頁的欄位位置。
- **檔名時間 ≠ 發布時間**：見上面的 `report_time_et`。
- **兩種檔名格式**：舊格式是 `_05PM`，新格式是 `_05_00PM`。

## 驗證紀錄

**2026-12-14**，新、舊版面各 1 份：

- **計數核對**：用 PDF 純文字獨立數各狀態出現幾次，與解析結果完全一致。舊版面 52 列，新版面 119 列，`NOT YET SUBMITTED` 也一致。
- **逐列核對**：把兩份 PDF 的第 1 頁轉成圖片，共 31 列（舊版面 16、新版面 15）逐欄比對，**0 個錯誤**，包括折行和跨頁的原因。
- ~~還沒驗證：其他年份的 PDF~~ → 見下一筆。

**2026-12-14（全量）**，2021-10 到 2026-04 共 3,019 份（`pipeline/verify_parse.py`）：

- **發現並修正**：2021 年版面的表格線停在 x=827，但有一條外框線到 835。原本取最長的線當右邊界，導致整個「原因」欄消失。改為取「最後一欄底下多數表格線的右端點」（`table_right`，有測試）。
- **計數核對**：3,019 份全部一致，沒有任何一份解析出 0 列。
- **每月抽 10 筆**：35 個月、350 筆，逐欄（名字、狀態、原因、對戰組合）與 PDF 文字比對，0 錯誤。第一次跑標出 2 筆，查原文是原因跨頁（Morant 2024-02-01、Poeltl 2024-03-09），解析正確，是核對程式的範圍太窄，已修正核對程式。
