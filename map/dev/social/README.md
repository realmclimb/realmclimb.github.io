# 好友資料介面

[製作人安裝與還原](安裝步驟.md) · [流量實測](流量實測.md) · [容量估算](容量估算.md)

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
| history(contact, before?) | 最新 50 則，由舊到新。before 只會從仍保留的訊息取較早紀錄。messages 每筆含 seq、mine、body、sent、seen |
| read(contact, through?) | 標記到指定 seq 為止的收到訊息，省略表示目前全部。建議傳畫面讀到的最大 seq |
| looks([contact…]) | 最多 50 位，回傳 looks[handle]＝外觀碼。只給好友和收到邀請的人。用 contact.face 判斷外觀有沒有換，沒換不要再要 |
| invite(contact) | 即時確認好友與封鎖，再取目前在線分頁，沿用 RC_PARTY.invite 和原組隊條件 |

除 state、subscribe 以外皆傳回 Promise，用 `result.ok` 判斷。一般失敗 unavailable、限額 limit、私訊空間不足 capacity。組隊沿用既有 ok、msg。contact 也可傳 handle。每個 contact 含隨機 handle、關係 id、status（incoming／outgoing／friend）、changed、unread、online、peer。online 為 null 表示未知，只有好友可查。好友和 incoming 另有 name、lv、face（外觀碼 md5 前八碼），對方還沒存過時為 null；outgoing 沒有這三欄，伺服器不透露對方是誰。這三樣是玩家自己報的，和房間狀態一樣只供顯示。peer 只供本房當下連線，顯示名稱可由 nearby() 對照，不用名字辨認人。離線者沒有取用 Google 暱稱或電郵。

登入、重連和連線期間每小時補查名單。好友申請、接受、婉拒、刪除、封鎖及私訊成功後，頁面只傳交易識別碼，中繼按已驗證帳號透過 social_notice 核對並一次取回該對聯絡人的變更。通知未確認時自己補查，接收方若漏收則等重連或整點補查。第一頁登入、最後一頁離線或可用分頁更換時，只向同房好友更新在線狀態與 peer。房間只在記憶體快取好友對照，冷啟動時按需重建。私訊本體只經 RPC，沒有塞入 presence 或公開聊天。中繼以一般組隊更新撤回同帳號各分頁的舊邀請，送出及接受時核對雙向封鎖、邀請和最近一次封鎖變動。組隊判定仍由本分支底版負責。

## 權限與容量

- 五表開 RLS，沒有直接讀寫政策，另撤銷表權限。玩家唯一入口為 authenticated 的 social(p jsonb)。身分取 auth.uid()，Google 綁定查 auth.identities。好友碼、隨機 handle 都只選目標。申請、接受和私訊在同一交易鎖定兩方，依 UUID 排序。限 50 好友。
- 寫入帶隨機 nonce 和毫秒時間，接受時差 5 分鐘，保存防重送紀錄 24 小時。申請與送訊按滾動 60 秒和 24 小時計次，含無效嘗試，分別為 3／20、12／100。申請 7 天逾期、拒絕冷卻 24 小時。每次讀寫檢查時效，並分批清除過期資料，不需要背景排程。
- 名片存在 social_profiles（name 16 字、lv 1～999、look 2000 字元內的 base64），只有綁定 Google 的人會存。頁面在讀名單時順帶送一次，之後內容有變才用 card 補送，一分鐘最多一次。伺服器去掉控制字元與改變文字方向的字元，格式不對就存空值。好友看到的等級在下次讀名單或收到通知時更新，同房時以眼前的為準。
- 本次在五表之外沒有新表，多了 social_contact 函式與 social_profiles 三個欄位。若資料庫已經裝過舊的 install.sql，不能直接重跑，要另寫升級語法。
- 每段好友關係以唯一 id 綁定雙向對話，保留最新 50 則，無天數期限。任一方刪好友或封鎖時，外鍵在同一交易刪除該段對話。重新加好友不復原舊訊息。
- 暫採 19 萬則停增線。未滿 50 則的對話需先取得全站容量鎖，滿 50 則的對話只需兩方帳號鎖。詳見容量估算。
- install.sql 是首次安裝交易，rollback.sql 會移除四個函式與五張表，刪除所有社交資料。
- 中繼預設不啟用。開啟 SOCIAL_ENABLED=1 時要求 JWT，需 SUPABASE_URL 及僅放 Worker secret 的 SOCIAL_SERVICE_KEY（service_role，絕不可傳瀏覽器）。只有 service_role 可叫 social_route 和 social_notice，actor 與 targets 一律來自驗證過的 socket。中繼只在既有房間物件記憶體中判斷在線狀態，不跨正式與預覽房。舊版有有效登入的封包沿用，未帶有效 token 的連線在此模式不放行。啟用時須配套 SQL，否則無法核對時攔下組隊邀請和回覆。
- 兩個分支獨立。組隊分支和本分支均修改 mp.js 與 index.html，整合時保留雙方組隊和好友掛點，再產生模組版本章。

## 本機回歸

Node 24、relay 的 ws、測試專用 embedded-postgres 19.0.0-beta.20 和 playwright-core 1.66.1。測試只新建本機暫存叢集，固定 127.0.0.1:56673，不讀任何應用資料庫位址。RC_PAGES=1 加跑 Chromium。可用 CHROMIUM 指定執行檔。

```sh
cd map
npm install --prefix dev/out/localpg embedded-postgres@19.0.0-beta.20 playwright-core@1.66.1
NODE_PATH="$PWD/dev/out/localpg/node_modules" RC_PAGES=1 node dev/social/postgres.test.mjs
node --test mp/friends.test.mjs
```

本機以測試 JWT、公鑰和 auth schema 取代登入供應端。實際執行中繼 Room、WebSocket、頁面資料模組和 PostgreSQL 函式。Chromium 以三頁驗證同帳號合併、離線通知、重連與私訊。另測第三者偷讀、冒充、並行重送、洗版、舊格式組隊、容量、清理、還原重裝。未連正式服務，未實測 Cloudflare 休眠或真正 Google 登入。

從倉庫根目錄另跑完整遊戲頁面與容量測試。需本機已有兩個舊版提交。舊版只解出 map，js/sb 使用共用版本。遊戲頁面載入後關閉 3D 繪製，保留實際組隊和連線流程。

```sh
for ref in 4db8c329 6ca97338; do
  mkdir -p map/dev/out/localpg/$ref
  git archive "$ref" map | tar -xf - -C map/dev/out/localpg/$ref
done
export NODE_PATH="$PWD/map/dev/out/localpg/node_modules"
RC_GAMES=1 node map/dev/social/postgres.test.mjs
RC_SIZE=1 node map/dev/social/postgres.test.mjs
```

### 本機驗收紀錄

| 範圍 | 結果 |
|---|---|
| 完整遊戲 A、B、C 三頁 | A 收到好友 B 在線，C 的 WebSocket 未收到任何 @social 訊息 |
| A 邀請 B 後由 B 封鎖 | 解除前、解除後均無法接受，強制重送原邀請時接收頁的 pinv 為空，重新邀請後雙方能入隊與離隊 |
| v0.19.1 4db8c329 邀 v0.19.2 6ca97338 | 由 B 同帳號的新版分頁封鎖、解除，兩個舊版頁面通過相同驗收，路人 C 仍未收到好友封包 |
| PostgreSQL 19 | 八天前訊息仍可讀，第 51 則替換第 1 則，雙向 12 條連線同時寫入後只剩最新 50 則，另一對的對話未被動到 |
| 全站容量與刪除 | 測試下修停增線讓兩對搶最後一格，僅一對新增成功，仍可讀取、標記已讀，移除或封鎖只刪該段對話 |
| 維護 | 本機還原、重裝、再還原成功，211 項多人測試通過 |

完整遊戲以本機測試憑證與記憶體中的中繼執行，沒有切換線上 Worker，不能由此確認實際發布時的斷線時長。

舊版本組隊打怪中切換中繼的斷線時長、存檔驗證與重跑命令見[切換演練](切換演練.md)。
