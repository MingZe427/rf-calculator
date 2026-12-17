# RF 計算機

一個**離線可用、手機也能用**的 RF／微波小計算機，用純 HTML、CSS、JavaScript 寫成，不需要安裝任何東西，也不會把輸入的資料傳到網路上。

🔗 線上版：<https://mingze427.github.io/rf-calculator/>

## 可以算什麼

| 分頁 | 內容 |
| --- | --- |
| 1 g 值 | Butterworth（最大平坦）與 Chebyshev（等漣波）低通原型 g 值 |
| 2 耦合 | 由 g 值與分數頻寬 FBW 算外部品質因數 Qe（源端／負載端）與相鄰諧振器耦合係數 k（也可輸入自訂 g 值） |
| 3 SIW 尺寸 | SIW 等效寬度與截止頻率互換（Cassivi 2002、Yan 2005 公式）、通孔直徑與孔距的漏波規則檢查 |
| 4 TE101 / Qu | SIW 腔 TE10l 共振頻率、導體／介質／漏波 Q 與無載 Qu，以及由 Qu 估算濾波器中頻插入損耗（Cohn） |

每個分頁都附有所用公式，方便對照課本。數值僅供設計初估，最後請用 EM 模擬驗證。

## 怎麼打開

- **線上**：直接開上面的網址，手機、平板、電腦都可以。
- **離線**：下載這個 repo（Code → Download ZIP）並解壓縮，用瀏覽器打開 `web/index.html` 即可，不需要網路。

## 測試

`web/test/` 裡有 98 組測試案例（`cases.json`）與對應的固定參考值（`expected.json`）。在 repo 根目錄執行：

```bash
node web/test/check.mjs
```

會檢查 JS 算出的結果和參考值的相對誤差是否在 1e-6 以內。每次更新都會由 GitHub Actions 自動跑一次。

## 授權

MIT License，詳見 [LICENSE](LICENSE)。
