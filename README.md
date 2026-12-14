# 傷兵報告的情報價值：NBA 官方傷病報告與勝負預測

這是課堂個人專題，研究兩個問題：

- 加入賽前傷兵報告的資訊後，勝負預測能進步多少？
- 被列為「出賽成疑（Questionable）」的球員，最後實際出賽的比例是多少？

## 內容

| 檔案 | 說明 |
|---|---|
| [PRD.md](PRD.md) | 分析網站的需求與 CSV 資料格式 |
| [CLAUDE.md](CLAUDE.md) | 給 Claude Code 的專案規則：只用賽前資訊、可重現、標註出處 |
| [.claude/skills/parse-injury-report/](.claude/skills/parse-injury-report/) | 解析 NBA 官方傷兵報告 PDF 的 Skill |
| [site/](site/) | 分析網站：上傳 CSV，自動產生圖表與結論 |

## 使用網站

用瀏覽器打開 `site/index.html`，上傳符合 PRD 第 4 節格式的 CSV 就能使用。想先試試看，可以上傳 `tests/fixtures/` 裡的**假資料**；那些數字不是研究結果。

## 測試

```bash
pip install -r requirements.txt
python -m pytest .claude/skills/parse-injury-report
node --test site/
```

## 資料

本 repo 不包含任何 NBA 資料。依 NBA.com 使用條款，原始與處理後的資料只私下提供給授課老師與助教。資料來源：NBA.com。
