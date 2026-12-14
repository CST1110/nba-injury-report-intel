# 資料字典

本專題所有表格都由 `pipeline/` 裡的程式產生。原始資料與處理後的資料**不公開**，依 NBA.com 條款只私下提供給老師與助教；本 repo 只公開程式、欄位定義和彙總結果。資料來源：NBA.com。

## 產生流程

| 步驟 | 程式 | 輸出 |
|---|---|---|
| 1 | `pipeline/fetch_nba.py` | `data/raw/nba/`：比賽、球員逐場紀錄、賽程、全部球員清單 |
| 2 | `pipeline/select_reports.py` | `data/interim/report_selection.csv`；`data/raw/injury_pdfs/`（含 `SHA256SUMS`） |
| 3 | `.claude/skills/parse-injury-report/parse_injury_report.py` | `data/interim/injury_rows.csv` |
| 3b | `pipeline/verify_parse.py` | `results/parse_reconciliation.csv`、`results/monthly_sample.csv` |
| 4 | `pipeline/build_dataset.py` | `data/processed/injury_status.csv`、`games_features.csv`、`unmatched_players.csv` |
| 5 | `pipeline/model.py` | `data/processed/predictions.csv`、`results/` 的表格與圖 |

## report_selection.csv（每場比賽用哪一份報告）

| 欄位 | 型別 | 說明 |
|---|---|---|
| `game_id` | 字串 | NBA 比賽代碼，例如 `0022500001` |
| `season` | 字串 | `2021-22` 到 `2025-26` |
| `tip_utc` | 時間（UTC） | 開賽時間，取自 ScheduleLeagueV2 的 `gameDateTimeUTC` |
| `target_utc` | 時間（UTC） | 開賽前 1 小時；報告必須在這之前發布 |
| `report_file` | 字串 | 選中的 PDF 檔名；空白代表找不到符合的報告 |
| `report_last_modified_utc` | 時間（UTC） | 伺服器的 Last-Modified，當作實際發布時間 |

## injury_rows.csv（解析結果：每份報告中的每一列）

欄位見 Skill 說明 `.claude/skills/parse-injury-report/SKILL.md` 的「輸出欄位」。重點：`report_time_et` 是從 PDF 標題讀出的實際發布時間（美東），`status` 原樣保留官方的狀態文字。

## injury_status.csv（分析用：每場比賽中被列在賽前報告上的每名球員）

| 欄位 | 型別 | 說明 |
|---|---|---|
| `season`、`game_id` | 字串 | 同上 |
| `team` | 字串 | 球隊三碼，例如 `BOS` |
| `player_name` | 字串 | 「名 姓」 |
| `player_id` | 整數或空白 | nba_api 的球員代碼；**空白代表名稱對不上** |
| `status` | 字串 | Out／Doubtful／Questionable／Probable／Available |
| `reason` | 字串 | 「類別 - 原因」 |
| `played` | 0／1／空白 | 這場有沒有上場：出現在球員逐場紀錄裡就是 1。名稱對不上的球員無法判斷，留空 |
| `importance` | 0–1 | 該球員在**比賽日之前**最近 10 場的平均上場時間 ÷ 48 分鐘 |
| `match_how` | 字串 | 名稱怎麼對上的：`full`（全名）、`bare`（去掉 Jr. 等後綴）、`season logs`（球員逐場紀錄裡同名且唯一，含「姓在前」寫法；官方球員清單缺少的新秀靠這一步）、`team+last`（同隊同姓且唯一）、`ambiguous`、`not found` |
| `report_file` | 字串 | 來源 PDF |

## games_features.csv（建模用：每場一列）

| 欄位 | 說明 |
|---|---|
| `game_id`、`season`、`split` | `split`：2021-22–2023-24 為 `train`、2024-25 為 `valid`、2025-26 為 `test` |
| `home`、`away`、`home_win` | 主客隊三碼；主隊是否獲勝（1／0） |
| `pm10_home`、`pm10_away`、`pm10_diff` | 賽前最近 10 場的平均淨勝分，以及主減客的差 |
| `rest_home`、`rest_away` | 距離上一場的天數，上限 4 |
| `b2b_home`、`b2b_away` | 是否為背靠背的第二場 |
| `missing_home`、`missing_away` | **預期缺陣重要性**：Σ 重要性 ×（1 − 該狀態在訓練季的實際出賽率） |
| `out_home`、`out_away` | 狀態為 Out 或 Doubtful 的人數 |
| `nys_home`、`nys_away` | 該隊在選中的報告上是否為「NOT YET SUBMITTED」 |
| `in_report` | 這場比賽是否出現在選中的報告上 |
| `report_file` | 這場使用的報告 |

模型 M1 使用 `pm10_diff`、`rest_*`、`b2b_*`；M2 另外加上 `missing_*`、`out_*`、`nys_*`。

## predictions.csv（PRD 4.2 格式，可以直接上傳到分析網站）

| 欄位 | 說明 |
|---|---|
| `game_id`、`season`、`split`、`home`、`away`、`home_win` | 同上 |
| `p_B0` | 一律押主隊：訓練期的主隊勝率（測試季用訓練加驗證季的勝率） |
| `p_M1` | 不含傷兵資訊的邏輯迴歸 |
| `p_M2` | 含傷兵資訊的邏輯迴歸 |

訓練季與驗證季的機率來自只用訓練季訓練的模型；測試季的機率來自用訓練季加驗證季重新訓練的模型。

## unmatched_players.csv（對不上球員代碼的名單）

| 欄位 | 說明 |
|---|---|
| `player_name_raw` | 報告上的原始寫法 |
| `team_abbr`、`season` | 球隊與賽季 |
| `match_how` | `ambiguous`（同名多人）或 `not found` |
| `n` | 出現次數 |
