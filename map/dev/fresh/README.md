# 世代 20 本機驗收

在倉庫根目錄執行。僅使用本機臨時 PostgreSQL 與 Chromium，需已有好友提交 5ad726dd，沒有正式資料庫連線參數。

```sh
npm install --prefix map/dev/out/localpg embedded-postgres@19.0.0-beta.20 playwright-core@1.66.1
export NODE_PATH="$PWD/map/dev/out/localpg/node_modules"
node map/dev/fresh/rehearsal.mjs
node map/dev/fresh/browser.mjs
```

- 通過未裝選用表及同時裝隱藏任務、好友兩種情境。拒絕覆蓋備份、筆數不符、同筆數內容不同、重複清除、重複還原及覆蓋新角色。刪完最後一表後注入錯誤，整筆回滾。還原會暫停 players_touch 以保留原時間，復原後比對資料。
- 本機 auth 替身隨機建立訪客與 Google 身分，兩者重取原名、存進度和位置成功。登界舊 RPC、無世代、內外世代不一致及直接新增均被擋。萬獸原野以 player_set 建角、player_update 存進度、player_get 讀回，驗兩款遊戲先後建角及覆寫時保留對方欄位。未驗實際 Google、正式 Supabase 的管理權限與其他相依表。正式演練需含登入服務及其完整備份，不能用簡化測試替代。
- Chromium 只載入正式 HTML 第一段啟動程式，第四次刪除時模擬失敗再關頁重開，確認設定保留、舊角色和工作階段清除、舊頁晚寫隔離及新版跨頁事件。多人測試 232 項通過。
- 需先有 schema.sql 和 save_version.sql 的結構、RLS 及 players_touch。03 將舊函式移至私有 rc_save20，供新版沿用原有衝突判定，不能刪除該結構或重跑舊存檔安裝檔。rc_before20 為獨立私密備份，兩者均不可開放到資料 API。沿用遞增序號，不重發歷史編號。
- 03 在交易內依次清除遊戲資料、登入識別與使用者，登入工作階段由登入服務外鍵清除，不還原登入憑證。若有其他專案、額外觸發器、非預期連帶刪除或額外登入方式，先在隔離副本核對再決定是否適用。
