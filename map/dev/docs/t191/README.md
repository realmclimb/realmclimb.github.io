# T191　新站快取檢查

Cloudflare 發行時需同時發布網站根目錄的 _headers 與 _redirects。後者只服務版本資產，沒有 /map/ 或跨站規則。main 488925d 的 pages.yml 在 GitHub 站去除開頭 /map/ 並保留查詢及片段，cloudflare-pages.yml 另產生 /map/index.html 處理直接開啟新站的舊書籤。遊戲不另做搬站處理。

## 快取規則

[逐檔清單](assets.tsv) 由 Git 索引與實檔產生，包含未找到靜態引用的檔案，空白不代表可刪除。相同檔案可由不同網址取得，長快取只授予帶章的網址。**不能用整個 m、js 或 CSS 目錄套一年快取**。Cloudflare Pages 靜態標頭依路徑判斷，無法用查詢字串區分版本。

|入口|檔數|新站做法|
|---|---:|---|
|首頁、index.html、CHANGELOG.md|首頁與兩個檔名|no-store，index.html 正規化到 / 也檢查|
|模型清單|1,369|m、g 及指定的 c、cc、tex 檔案，SHA-256 前 16 碼放進 /_rc/雜湊/原路徑，Cache Storage 沿用既有鍵|
|配樂|13|逐首按實檔 SHA-256 加章，標題曲仍由原播放器串流|
|原有查詢版本章|117|包含 importmap 92 項及 25 項其他資產。兩項和模型清單重疊。一般檔名改成 rcv-雜湊~原檔名，保留相對引用所在目錄|
|戰鬥內兩項直接引用|已計入 117|orb_frame.png 與 presets.json 原網址用 no-store 302 到含章檔名，再由同站 200 改寫讀實檔。版本由 stamp 維護，不動戰鬥程式|
|其他已掃到的引用|294|未蓋章的圖、環境音、解碼器、角色資料等採 Pages 預設重新驗證。舊路徑不因檔名相同而變成長快取|

帶章網址是 public, max-age=31536000, immutable。實體內容只有一份，更新任何資產都要跑 stamp。改寫並未保存歷代檔案，發布時應原子更新，跨版久開的舊分頁首次要求舊路徑仍可能取到新內容。模型仍有原有的雜湊核對及嚴格檔案重試。分隔符用 ~ 避免 transport-ws.js 等帶連字號的檔名遭截斷。

## 下載量

PC Chromium 1366×768，高畫質、既有男角，空白瀏覽器目錄啟動後開新頁沿用同一快取。每次從導覽前記到載入遮罩移除、生物就緒後再加 30 秒。各一趟，兩趟皆無頁面例外或 HTTP 4xx／5xx。以十進位 MB 計，CDP Network.loadingFinished 的 encodedDataLength 加總減少 **99.84%**。

|量測|首次|第二次|
|---|---:|---:|
|CDP 傳輸位元組|212,078,808|344,210|
|瀏覽器 Resource Timing 估算位元組|212,007,212|347,495|
|其中模型與地表|170,246,729|0|
|配樂|31,571,688|0|
|版本檔名與兩個轉址資產|845,422|0|
|首頁|339,095|339,095|
|其餘|9,004,278|8,400|

分類取 Resource Timing 的 transferSize，含瀏覽器估算的標頭，和 CDP 不宜相加。素材是否播放受事件順序影響。未重傳不等於沒有 304 或 302，模型也受原有 Cache Storage 影響，不能將全部節省量歸功於標頭。

測試在本機 Wrangler 4.165.0 Pages 靜態伺服器進行，沒有連正式站。使用正式頁面和資料，測試副本只替換本機主機判斷、固定測試資料、外部程式庫改本機，停用外部字型、登入、多人與場景光柵化，不攔截快取請求。正式 CDN 壓縮與玩家的瀏覽器配額會影響實際流量。

## 怎麼重跑

從 map 目錄執行。Python、Node、THREE、WS_PATH、Chromium 依 dev/test/smoke 的環境設定。Wrangler 使用獨立安裝的 CLI，勿套用 relay/wrangler.toml 的 Durable Object 設定。

```sh
python dev/build/stamp.py --check
python dev/combat/inject.py --check
node dev/test/pages.mjs --inventory
node --test dev/test/perf/hosting.test.mjs
python dev/test/run_all.py --quick
D=$(mktemp -d)
python dev/test/t191/transfer.py "$D" prepare
# 用另一個終端機，在不含 relay 設定的目錄啟動以下伺服器，D 代入上面的絕對路徑
wrangler pages dev "$D/site" --port 8934 --compatibility-date 2026-04-01
# 回原終端機
python dev/test/t191/headers.py "$D"
python dev/test/t191/transfer.py "$D" run
```

headers.py 核對首頁及更新紀錄，對 1,474 組（92 模組表項＋1,369 模型＋13 配樂）逐一比較 200 內容 SHA-256、模組 MIME、版本網址與原網址的快取政策，另查兩個 302 結果。
