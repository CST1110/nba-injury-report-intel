# CLAUDE.md

這個專案研究「NBA 賽前傷兵報告能讓勝負預測進步多少」，以及「Questionable 球員實際出賽的比例」。這是課堂個人專題，三條紀律是**查證、可重現、誠實**。

## 目錄

| 路徑 | 內容 |
|---|---|
| `PRD.md` | 分析網站的需求與 CSV 資料格式（第 4 節） |
| `site/` | 分析網站：`index.html`、計算與結論邏輯 `metrics.js`、測試 `metrics.test.js` |
| `.claude/skills/parse-injury-report/` | 解析官方傷兵報告 PDF 的 Skill |
| `tests/fixtures/` | **假資料**，只用來測試網站 |
| `pipeline/` | 抓資料 → 選報告 → 解析 → 核對 → 建資料 → 建模 → 彙整數字，依 README 的順序執行 |
| `results/` | 可以公開的彙總結果與圖（不含逐列資料） |
| `docs/data_dictionary.md` | 資料字典 |
| `presentation/` | 簡報與講稿；文字在 `content.js`，數字一律讀 `results/deck_numbers.json` |
| `data/` | 原始與處理後的資料。**不進版本控制**（見 `.gitignore`） |

## 指令

```bash
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt
.venv/Scripts/python -m pytest .claude/skills/parse-injury-report
node --test site/
python tests/make_fake_data.py
```

網站不需要伺服器，直接用瀏覽器打開 `site/index.html`，再上傳 CSV 即可。

## 鐵律

1. **只用賽前資訊**
   - 每場只用開賽 1 小時前最後發布的傷兵報告。
   - 球員重要性、球隊實力都只算到前一場為止。
   - 開賽時間用 ScheduleLeagueV2 的 `gameDateTimeUTC`。`gameDateTimeEst` 雖然結尾是 `Z`，其實是美東時間。
   - 報告檔名上的時間是美東時間。
2. **測試季只評估一次**：2025-26 季是測試季。調整模型只能用 2024-25 驗證季。
3. **每個數字都要有出處**：報告裡的數字必須能從 `data/` 加程式重新算出來。不可以編造，也不可以從記憶填數字。
4. **原始資料第一次抓下來就存檔**，同時記下 SHA-256 檢查碼。存檔不推到公開的 GitHub，改為私下提供給老師與助教（NBA.com 條款第 1、9 節）。
5. **標註出處**：報告和網站都要寫「資料來源：NBA.com」。
6. **金鑰放 `.env`**，絕對不可以 commit。目前只有備用來源 balldontlie 需要金鑰。
7. **限制要寫出來**：結果沒有進步、樣本太少、有球員名稱對不上，都要照實寫。

## 已知的坑

- **路徑太長**：專案放在很深的資料夾時，`.venv` 裡 numpy 的 `.pyd` 會超過 Windows 260 字元上限而載入失敗。虛擬環境改建在短路徑，例如 `uv venv C:/Users/<你>/.venvs/nba-injury`；uv 遇到防毒軟體攔截 HTTPS 時加 `--system-certs`。
- **SSLError**：Avast 等防毒軟體會攔截 nba.com 的 HTTPS。在程式開頭加上 `import truststore; truststore.inject_into_ssl()`，不要關掉 SSL 驗證。
- **PlayerGameLogs 不收沒上場的球員**：沒出現在紀錄裡就是沒出賽。沒上場的原因要看 box score 的 `comment` 欄位。
- **傷兵報告 PDF 的檔名格式中途改過**：舊格式是 `_05PM`，新格式是 `_05_00PM`。兩種都要試。
- **檔名時間不是發布時間**：`Injury-Report_2019-10-22_05PM.pdf` 的標題和伺服器時間都是 17:30。判斷「開賽前」一律用解析結果的 `report_time_et`（從標題讀出），不要用檔名。
- **PDF 有兩種版面**（9 欄和 7 欄）：解析程式依表頭位置找欄位，細節見 `parse-injury-report` Skill。
- **stats.nba.com 有請求頻率限制**：連續請求之間要間隔 1.5 秒以上。
- **ak-static.cms.nba.com 有防火牆**：8 條平行請求會被封鎖，回傳 `text/html` 的「Access Denied」（狀態碼可能是 200 或 403）。檔案不存在時回的是 XML。一次只發一個請求、間隔 1.2 秒，被擋就等待後重試，不要把封鎖當成「檔案不存在」。
- **2021 年版面的表格線沒畫到頁緣**：表格右邊界要取「最後一欄底下多數表格線的右端點」，否則整個「原因」欄會不見（`table_right`，有測試）。

## 查證

- 每月隨機抽 10 筆解析結果，與 PDF 原檔逐欄核對，結果記在 `data/verification/`。
- 名稱對不上的球員，全部列在處理後資料裡（`player_id` 空白），網站的「資料品質」區塊會顯示。
