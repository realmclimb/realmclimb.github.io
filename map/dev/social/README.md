# 好友資料介面

基準為 claude/int20 的 d1b47209。只交資料層，沒有畫面、線上資料庫變更或中繼部署。

## 給介面端

多人模組載入後有 `window.RC_FRIEND`。標題畫面或模組尚未載入時可用選擇性串連。沒有工作階段、沒有 RPC 時，`state().enabled` 為 false，方法回傳失敗，不跳提示。沒有獨立的好友本機存檔。

| 方法 | 引數和結果 |
|---|---|
| state() | 同步快照，含 enabled、linked、code、contacts、blocked。linked 代表已綁 Google。訪客 code 為 null，仍可封鎖 |
| subscribe(fn) | 立即回呼快照，後續更新再呼叫，傳回解除訂閱函式 |
| add(code) 或 add({peer}) | 12 碼好友碼或附近玩家的分頁代號。後者只讓中繼解析已驗證連線，取雙方最近一次位置，暫定 40 公尺。前端座標只供距離篩選，不能證明真實移動 |
| accept(contact)、decline(contact)、remove(contact) | 傳當筆聯絡資料，會核對關係 id，避免舊按鈕作用於新申請 |
| block(contact)、block({peer})、unblock(handle) | blocked 是自己封鎖的 handle 陣列。解除封鎖不恢復好友。對方看不到封鎖原因 |
| send(contact, text) | 純文字，最多 120 個 Unicode 碼點。介面請使用 textContent 顯示 |
| history(contact, before?) | 最新 50 則，由舊到新。往前翻傳上一頁最小 seq。messages 每筆含 seq、mine、body、sent、seen |
| read(contact, through?) | 標記到指定 seq 為止的收到訊息，省略表示目前全部。建議傳畫面讀到的最大 seq |
| invite(contact) | 即時確認好友與封鎖，再取目前在線分頁，沿用 RC_PARTY.invite 和原組隊條件 |

除 state、subscribe 以外皆傳回 Promise，用 `result.ok` 判斷。一般失敗 unavailable、限額 limit、私訊空間不足 capacity。組隊沿用既有 ok、msg。contact 也可傳 handle。每個 contact 含隨機 handle、關係 id、status（incoming／outgoing／friend）、changed、unread、online、peer。online 為 null 表示未知，只有好友可查。peer 只供本房當下連線，顯示名稱可由 nearby() 對照，不用名字辨認人。離線者沒有取用 Google 暱稱或電郵。

狀態每 15 秒更新，自己操作後重讀。第一頁登入、最後一頁離線時，中繼另通知同房好友重讀。私訊本體只經 RPC，沒有塞入 presence 或公開聊天。其他分頁的邀請卡可能要等下次快照才消失，送出及接受時均由中繼重新查雙向封鎖。組隊判定仍由本分支底版負責。

## 權限與容量

- 五表開 RLS，沒有直接讀寫政策，另撤銷表權限。玩家唯一入口為 authenticated 的 social(p jsonb)。身分取 auth.uid()，Google 綁定查 auth.identities。好友碼、隨機 handle 都只選目標。申請、接受和私訊在同一交易鎖定兩方，依 UUID 排序。限 50 好友。
- 寫入帶隨機 nonce 和毫秒時間，接受時差 5 分鐘，保存防重送紀錄 24 小時。申請與送訊按滾動 60 秒和 24 小時計次，含無效嘗試，分別為 3／20、12／100。邀請 7 天、拒絕冷卻 24 小時。私訊查詢即排除 7 天前資料。
- 暫採全站 10 萬則預算，95,000 則停收。新增私訊以獨立交易鎖序列化檢查，沒有鎖存檔表。上限按則數，尚未量正式資料庫剩餘空間。這個保護不保證其他表填滿磁碟時仍可存檔。
- install.sql 為首次安裝交易，需 pg_cron，每分鐘執行 social_cleanup()。缺少排程時整筆回滾。本機獨立測試才設 rc.local_test。rollback.sql 僅移除此排程、函式、五表，會刪除所有社交資料。
- 中繼預設不啟用。開啟 SOCIAL_ENABLED=1 時要求 JWT，需 SUPABASE_URL 及僅放 Worker secret 的 SOCIAL_SERVICE_KEY（service_role，絕不可傳瀏覽器）。只有 service_role 可叫 social_route，actor 與 targets 一律來自驗證過的 socket。中繼只在既有房間物件記憶體中判斷在線狀態，不跨正式與預覽房。舊版有有效登入的封包沿用，未帶有效 token 的連線在此模式不放行。啟用時須配套 SQL，否則無法核對時攔下組隊邀請和回覆。
- 兩個分支獨立。組隊分支和本分支均修改 mp.js 與 index.html，整合時保留雙方組隊和好友掛點，再產生模組版本章。

## 本機回歸

Node 24、relay 的 ws、測試專用 embedded-postgres 19.0.0-beta.20 和 playwright-core 1.66.1。測試只新建本機暫存叢集，固定 127.0.0.1:56673，不讀任何應用資料庫位址。RC_PAGES=1 加跑 Chromium。可用 CHROMIUM 指定執行檔。

```sh
cd map
npm install --prefix dev/out/localpg embedded-postgres@19.0.0-beta.20 playwright-core@1.66.1
NODE_PATH="$PWD/dev/out/localpg/node_modules" RC_PAGES=1 node dev/social/postgres.test.mjs
node --test mp/friends.test.mjs
```

本機以測試 JWT、公鑰和 auth schema 取代登入供應端。實際執行中繼 Room、WebSocket、頁面資料模組和 PostgreSQL 函式。Chromium 以三頁驗證同帳號合併、離線通知、重連與私訊。另測第三者偷讀、冒充、並行重送、洗版、舊格式組隊、容量、清理、還原重裝。未連正式服務，未實測 Cloudflare 休眠、真正 Google 登入、pg_cron 定時喚起或整個遊戲介面。
