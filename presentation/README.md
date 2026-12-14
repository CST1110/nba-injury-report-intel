# 簡報與講稿

| 檔案 | 說明 |
|---|---|
| `傷兵報告的情報價值.pptx` | 17 頁簡報，可在 PowerPoint 直接修改；每頁的備忘稿就是講稿 |
| `口頭發表講稿.docx` | 對應簡報頁碼的口頭講稿 |
| `content.js` | 每一頁的文字與講稿。所有數字都從 `results/deck_numbers.json` 讀取 |
| `build_deck.js`、`build_script.js` | 產生上面兩個檔案的程式 |

重新產生（先跑完 `pipeline/`）：

```bash
npm install pptxgenjs@3.12.0 docx@9.5.1
node presentation/build_deck.js
node presentation/build_script.js
```

`build_deck.js` 套用主題配色時需要 pptx Skill 的 `apply_theme.js`，路徑由環境變數 `PPTX_SKILL` 指定。

注意：直接在 PowerPoint 改過的內容，重跑程式會被覆蓋。想保留手動修改，就不要再重跑。
