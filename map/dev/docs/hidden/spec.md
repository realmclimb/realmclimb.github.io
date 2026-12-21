# 隱藏任務實作規格（12-21，claude-hidden 分支）

設計依據：claude-wx 的 map/dev/docs/hidden/design.md（0d9f5cd，依 Astra 審查改版）。三條任務：〈最後一班渡船〉（稀有 5 人）、〈第八盞燈〉（稀有 5 人）、〈舊郵筒裡的第二封信〉（全服唯一 1 人）。只上預覽站，製作人看過影片點頭才上正式站。

## 1. 模組

| 檔案 | 內容 |
| --- | --- |
| `map/dev/game/hidden_quests.json` | 三條任務的資料：地點、線索台詞、失敗回應、任務步驟與台詞、獎勵、名額滿了之後的痕跡 |
| `map/dev/game/hidden_quests.mjs` | 引擎（不碰畫面，可 node 測試）：行為條件（魚簍、三下燈號、雨夜投信）、步驟、待發獎勵、伺服器結果處理 |
| `map/dev/game/hidden_server.mjs` | 伺服器接口：hidden_try、hidden_letter_post、hidden_finish、hidden_reward_ack、hidden_progress、hidden_status、hidden_clock、痕跡讀取；v6 加 hidden_bind_char（not_bound 時先登記再重送一次）、hidden_titles 與限定稱號核對 createTitleVerifier；示範模式不連伺服器 |
| `map/dev/game/hidden_game.mjs` | 接進地圖：互動點、暫代人物（複製城裡 NPC 模型）、只在自己畫面的夜色／雨／燈光／繩梯／紙鶴、獎勵發放（稱號、外觀、天賦球）、示範工具 |
| `map/dev/game/bounty_act2.json` | 第二幕兩張相關委託〈克雷渡的空魚簍〉〈潮燈的燈油〉（固定出現在委託板，不靠抽卡；不碰第二幕主線檔） |
| `map/dev/docs/hidden/hidden_quota.sql` | 資料庫指令檔（v6：五張表、十三個函式；製作人晚上執行一次，可重複執行、可從 v5 直接升級） |
| `map/dev/test/hidden_sql/` | v6 本機 PostgreSQL 實跑：auth 替身 stub.sql、全新安裝檢查、v5 資料與升級檢查、預期結果 expected.txt；`run.sh` 一次跑完並比對 |
| `map/dev/game/hidden_quota_model.mjs` | 資料庫流程的 JS 模型（只給測試用），含天氣排程移植的鏡像 |

掛鉤：side_game 在委託板建好後掛上隱藏任務（共用委託板交件事件與主線進度）；index.html 只多給幾個遊戲端函式（潮汐、傳送、燈光、暫代人物、Supabase、角色名）。不改 combat.js、titles.mjs。

## 2. 存檔

- 正式：`rc_hidden_<角色編號>`（雲端存檔按角色分開，mp/progress.mjs 已加 hidden）。存行為進度（魚簍放食物的時間、投信時間）、本機已知的今天結果、進行中步驟、已完成、名額滿了的名字、待發獎勵、伺服器已確認完成的任務。
- 示範模式：`rcdemo_hidden_<角色編號>`（不是 rc_ 開頭，不會同步到雲端）；限定稱號、外觀、天賦球一律不寫進正式存檔（只記在示範紀錄、畫面提示「示範模式：不寫入正式存檔」）。
- 真正的判定（每天一次、名額、48 小時保留、發獎）都在伺服器；本機紀錄只是畫面用，被改了也拿不到名額。

## 3. 時間、天氣、潮汐

- 一律用伺服器的台灣時間：開遊戲時與每 10 分鐘呼叫 hidden_clock 對時，改電腦時間沒有用。
- 夜晚：台灣時間 19:00～隔天 05:00；一天以台灣時間 05:00 換日。
- 雨夜（郵筒）：夜晚且天氣排程這一刻是小雨。前端用 weather.mjs 的排程（以伺服器時間計算）判斷；伺服器 hidden_letter_post 用移植到 SQL 的同一個公式再核對一次（JS 鏡像測試 6000 個時間點與遊戲排程完全一致）。
- 回訪：投信後 23～25 小時內（時間差，不受跨午夜影響）。
- 潮汐：沿用遊戲的 tideNow()（全服同一時間同一潮位）。

## 4. 伺服器結果怎麼處理

| 結果 | 畫面 |
| --- | --- |
| win | 開始任務（第八盞燈的委託路：擲中後 48 小時內任一夜晚到鐘樓下打三下燈號就開始） |
| lose | 失敗也有回應：「魚簍又空了……」「燈閃了三下……」「第二格是空的……」，明天再來 |
| lose（again） | 同一天再試：「今天這裡已經沒有動靜了。明天再來吧。」 |
| held | 擲中後保留中：接著做（從伺服器記的步驟） |
| owned | 已經完成過 |
| full | 名額滿了：念出完成者的名字，現場出現痕跡（刻名的木板、第八道刻痕、鎖孔上的小牌子） |
| need_google | 「要先綁定 Google 帳號，才能參加隱藏任務的限量名額。訪客還是可以到處探索、看線索。」 |
| not_ready | 郵筒還不到回訪時間 |
| other_char | （v5）同帳號的名額屬於另一個角色：「這個帳號的另一個角色已經拿到這個隱藏任務的名額了；一個帳號只能有一個角色參加。」 |
| not_bound | （v6）角色還沒登記在這個帳號：前端自動呼叫 hidden_bind_char 再重送一次；重送後還是 not_bound（伺服器不一致）就當連不上 |
| char_taken | （v6，前端結果）角色已經登記在別的帳號：「這個角色登記在別的帳號下，不能參加隱藏任務的限量名額。」不開始任務、不記今天擲過；進度發送器收到也停止 |

完成：最後一步看完 → 進度一步一步送到最終步驟 → hidden_finish（保留中且未過期、角色相同才算）→ 回 done 才發稱號、外觀、天賦球；回 expired 就撤回（「名額的保留已經超過 48 小時」）。

（12-21 Astra 審 eb4c1fc 後的修正，SQL v5）
- **核對領獎角色**（P1-1）：hidden_status 回整個帳號的名額，前端 `H.sync(status, cid)` 只認 cid 是自己的；名額屬於同帳號另一個角色時，這個角色不能接著做、不能算完成、不能領獎、不送記號。伺服器端 hidden_try 回 other_char、hidden_progress／hidden_finish／hidden_reward_ack 都核對 p_cid。
- **只信伺服器的已確認紀錄**（P1-2）：hidden_status 多回「權威持有清單」rewards（hidden_rewards 依帳號＋角色）。前端恢復完成只照自己 cid 的那筆；本機說已完成、伺服器沒有這個角色的完成紀錄 → 撤回完成與還沒發的獎勵。
- **領獎記號**（P1-3）：發到身上才 settle，同時記進「已發清單」granted 與「待確認記號」acks；`sendAcks` 每輪送，伺服器回 ok 才拿掉（回 none＝伺服器沒有這筆，不再送）；重連時已發過、伺服器還沒記號的不重發，只補送記號。
- **伺服器沒有隱藏任務時安靜停用**（P1-4）：hidden_status 回 PGRST202／PGRST205／42P01／42883（找不到函式或表）→ 停用：不登記互動點、不顯示老船工、伊蓮不賣空白信紙、博特不給線索、魚簍不扣獸肉、不擲骰不投信、不跳「連不上伺服器」、不重試。還沒問到伺服器前也先當停用（每 60 秒再問）。第二幕委託〈克雷渡的空魚簍〉（b16）的魚簍交件照樣可以做。示範模式不受影響。
- **進度發送器**（P2-1、P2-2）：伺服器回 expired／done／bad／need_google 就記在這個任務的發送器上，不再送、不再排程，expired 時取消本機進度；保留編號換了，舊發送器那一輪回來就停（核對發送器實例）。

（12-21 Astra 第二輪複驗 b97984c 後的修正）
- **伺服器確認前不發獎**（第二輪 P1-1）：正常模式拿掉初始化時無條件的發獎；引擎只發「這次開遊戲以來伺服器確認過目前角色有領獎資格」的任務（hidden_status 權威清單有自己 cid 的那筆，或 hidden_finish 回 done）。舊存檔留下的待發紀錄、缺表停用、訪客（need_google）時都不發。「訪客可看線索」（功能啟用）和「允許領獎」（伺服器確認）分開判斷。markDone 時把伺服器已確認領取的舊待發項目一併清掉。
- **委託〈克雷渡的空魚簍〉的魚簍**（第二輪 P1-2）：委託板接件、放棄、可交件、交件事件都會觸發隱藏任務重算互動點；隱藏任務停用時，b16 進行中才登記魚簍（交件後移除），啟用時由隱藏任務自己的互動點負責。
- **重新偵測**（第二輪 P2）：暫時連不上用 5、15、30、60 秒退避（之後每 60 秒）；確定缺表每 5 分鐘再問一次，建表後不用重整就恢復；確認可用後停止輪詢。

（12-21 預覽整合 claude-int ecc03ac 交叉測試後的修正）
- **已持有的稱號／外觀**（P1-A）：發獎前先查 #316 的 `window.__titles.has(id)`、`window.__cosmetics.has(id)`（只看目前角色正式持有）；已持有＝已發，直接排領獎記號；grant() 回 false 但 has() 回 true 也算已發；介面不存在或丟錯＝當作未持有，保持待發、不報錯。
- **b16 魚簍獨立於隱藏任務**（P1-B）：b16 進行中、而隱藏任務自己沒登記魚簍（任務完成、停用都算）就登記；主線完成事件會觸發重新登記，另外每 5 秒比對場景互動點指紋，補上沒收到事件的情況。

（12-21 Astra 第三輪複驗 9645342 後的修正）
- **存檔成功才算確認**（第三輪 P1）：同步時清舊待發（markDone）、交件確認（finished）都要寫進存檔成功才加入「已確認可發」；寫入失敗＝狀態已還原、不發，排下一次同步（輪詢器 5 秒後再問）。
- **訪客不同步獎勵**（第三輪 P2）：「可以看線索」（功能啟用）和「可以同步獎勵」（伺服器回 ok 的帳號）分開。訪客（need_google）可以看線索，但不發獎、不送領獎記號（記號保留），每 5 分鐘再問一次，綁定 Google 登入後補送。

（12-21 Astra 第四輪：換角時序與輪詢，P2 防禦性修正）
- **實例有效性**：有效＝還沒 destroy()、初始化時的角色編號＝目前 rc_cid、分頁可寫入（RCMP.writable !== false；它不核對角色，所以角色檢查獨立保留）。狀態同步、完成確認、擲骰、投信、實際發獎、每筆 ACK 之前，以及每個伺服器請求回來之後都重新檢查；失效就停止這次處理，待發與待送記號留給有效的實例。destroy() 一開始就讓實例失效，已銷毀的場景不再登記互動點。
- **恢復資格後的退避**：輪詢器收到暫時性錯誤就離開 off，回到 5／15／30／60 秒退避（例如訪客綁定 Google 後同步時存檔失敗，5 秒後重試，不用等 5 分鐘）。

（12-21 Astra 掃描 d71c073，正式開放限量獎勵前必做）
- 實例有效判斷（未銷毀＋初始化角色＝目前 rc_cid＋分頁可寫入）往下傳到每一層：伺服器接口（createRoller 的 valid：送出前、等 Supabase client 回來後都檢查，所有共用 rpc 的請求一起擋）、進度發送器（createStepSender 的 valid：每次送出、伺服器回來、等待重送之後都檢查，失效回 stale、不記終止）、引擎（createHidden 的 alive：失效時任何寫入安靜拒絕、不跳提示）。
- rc_cid 被移除或讀取失敗＝無效（不再回退成初始化時的角色）。
- 互動入口（魚簍、b16 交件、潮燈、郵筒、線索）、人物閒聊、延遲的對話與按鈕回呼（任務確認、買信紙、爬鐘樓）、轉場後的傳送、石台檢查、定時器（發獎、記號、確認、校時）、場景刷新都先檢查；分頁被接管後每 10 分鐘的校時也停。
- 示範工具：實例失效後全部不做事（保留舊引用也一樣），trace 等伺服器回來後再檢查一次。
- 測試：hidden_game.test.mjs 用假的 DOM／ctx 在 node 裡掛上真正的 hidden_game.mjs（換角與 rc_cid 遺失時的魚簍與 b16、對話開著時換角或被接管、銷毀後的對話回呼、等 client 途中換角、步驟重送期間銷毀、分頁被接管後的校時、示範工具舊引用）；hidden_fix.test.mjs 另有模組層測試。每項確認拿掉修正會失敗（多層防護的項目，拿掉全部該層才會失敗）。

## 5. 獎勵接口

- 稱號：`window.__titles?.grant('ferry'|'eighth'|'letter')`（稱號系統，分支 claude-title）。
- 外觀加成（12-21 製作人決定，同一能力多件**疊加**，不是取最高）：〈舊渡工斗笠〉力量 +2、耐力 +2；〈潮燈提燈〉命中 +2、耐力 +2；〈褪色郵差包〉敏捷 +3、耐力 +2、力量 +1。說明文字在 hidden_quests.json 的 reward.stats；實際加成由外觀系統（astra/cosmetics）套用。
- 外觀：`grantCosmetic(id)` 轉接，依序找 `window.__cosmetics.grant`、背包的 `grantCosmetic`；都還沒有就留在待發清單，每 5 秒重試，接上後自動補發。外觀編號照 astra/cosmetics：ferry_hat、tide_lamp、mail_bag。
- 天賦球：背包物品 `orb_thousand_cranes`（〈千羽迴信〉，技能本體之後做）。說明（hidden_game.mjs 的 `CRANES_DESC`，12-21 製作人選的中間版）：施放後 12 隻紙鶴環繞 8 秒，每隻紙鶴造成 28×（1＋力量或智力較高者×1%）傷害；爆裂造成 80 傷害並讓目標僵直條上漲 40%；環繞期間減傷 20%；魔力 40、冷卻 60 秒。
- 新物品：`blank_letter`（空白信紙，郵管站伊蓮賣 5 金）。
- 扣背包（獸肉、空白信紙）一律走 inventory.trade（一次寫入、失敗回報）。

## 6. 示範模式（拍片用）

- 網址加 `?hiddendemo`，只在本機（localhost、127.0.0.1）與預覽站（preview.realmclimb.pages.dev）生效；正式站與其他網域一律忽略，`?dev` 也不放行（12-21 複驗 e74784f P1-1，有測試）。
- 示範工具（主控台 `__hidden`）只在示範模式公開；正式模式 `__hidden` 是 null，不公開任何發獎工具。示範工具也不含外觀發放（會寫進正式存檔），示範的發獎只記在示範紀錄。
- 一律擲中、名額不寫進資料庫、不看主線進度；畫面上方有「隱藏任務示範模式」標示。
- 工具（主控台 `__hidden`）：clock('HH:MM', 加幾天) 把時鐘撥到台灣時間某一刻、forward(分鐘)、tide('low')、rain(true)、trace(任務) 直接顯示名額滿了之後的痕跡、caption(標題, 說明)。

## 7. 測試

- hidden_quests.test.mjs：示範模式網域、台灣時間、魚簍（隔一輪潮汐）、石台（低潮）、委託路（第 3、5 次）、三下燈號（5 秒內、夜晚）、雨夜投信與 23～25 小時、伺服器各種結果、確認完成才發獎與撤回、示範模式、存檔失敗與唯讀、雲端存檔篩選。
- hidden_quota.test.mjs：資料庫流程模型（同天同結果、48 小時保留與釋出、23～25 小時、兩人搶最後一位、十人搶唯一、拿掉鎖仍不重複、發獎一筆、跨天換角色不能佔第二位、釋出後舊領獎請求被拒、訪客擋下、05:00 換日、天氣移植一致；v4 進度只收原步重送或前進一步、送 20 被拒、交件要恰好最終步驟、前端斷線重送與從伺服器步驟接著補送）。
- bounty_board.test.mjs：第二幕兩張委託固定出現在板上。
- hidden_fix.test.mjs（12-21 Astra 審 eb4c1fc）：換角不拿錯獎勵（完成、保留中兩種）、只信伺服器紀錄（撤回／照權威清單恢復）、ACK 失敗補送且不重發、伺服器沒有隱藏任務時全部停用不扣背包、缺表判斷、過期後不再重送、換保留編號後舊發送器停止。每項都確認過「拿掉修正重跑會失敗」。
- hidden_v6.test.mjs（0.17）：模型嚴格模式（沒登記一律 not_bound、taken 不轉移、bad／need_login、20 個上限、公開查詢只算已完成＋綁定相符、最多 50）、前端 not_bound → 登記 → 重送一次（五種請求）、char_taken 不重送、登記失敗回 error、引擎 char_taken 訊息與不記擲過、not_bound 當連不上、進度發送器遇到 char_taken 停止、稱號核對（一般稱號不查、合併查詢、名字核對、快取 10 分／2 分／30 秒、例外、分批 50、總開關關閉不查）、獎勵說明。hidden_game.test.mjs 另有 4 項（開場先登記再查狀態且登記好就不再問、關閉時不登記且限定稱號不顯示、打開時 300 毫秒合併查詢與換角後不顯示、千羽迴信說明）。26 種拿掉修正的改法各自會讓測試失敗。
- SQL v6：見第 8 節「實跑」（`dev/test/hidden_sql/run.sh`）。
- SQL v5 在本機 PostgreSQL 16 實跑過（Supabase 的 auth.uid／auth.jwt／auth.identities 用替身）：A 角色送進度、交件、領獎記號都被拒，擲骰回 other_char；B 角色送 20 回 bad、跳步回 bad_step、第 3 步交件回 not_finished、第 4 步交件回 done；hidden_status 的 rewards 只列 B；anon 沒有執行權。

## 0. 總開關（0.16 正式站：關閉）

`map/dev/game/hidden_game.mjs` 檔頭的 `HIDDEN_LIVE`，目前是 **false**。

- **關閉時**（正式模式）：完全不查伺服器（hidden_clock、hidden_status 等任何 rpc 都不送）、不登記隱藏任務互動點、不顯示老船工、伊蓮不賣空白信紙、博特不給線索、魚簍不扣獸肉——跟「伺服器缺表時安靜停用」一樣，但連問都不問。就算有人先在 Supabase 執行了資料庫指令，正式站也不會開放。
- **不受影響**：委託板（含第二幕 b16 魚簍交件、b17）、每天 5 張上限；示範模式（`?hiddendemo`，只在預覽站與本機）照常可用。
- **（12-21 Astra 複驗 e74784f）**
  - P1-1：示範模式只看網域（本機 localhost／127.0.0.1、預覽站 preview.realmclimb.pages.dev），`?dev` 不再放行；正式網域加 `?dev&hiddendemo` 不會出現隱藏互動點、老船工、伊蓮信紙、博特線索，也不扣背包。index.html 不用改（`RC_DEV` 照舊給其他測試工具用，隱藏任務不再讀它）。
  - P1-2：正式模式（不管開關）`mountHidden` 回傳的 tools 是 null，side_game 掛到 `globalThis.__hidden` 的也就是 null；示範工具拿掉 grantCosmetic。
  - P2：隱藏任務停用（總開關關閉、伺服器缺表）時，refresh 把舊存檔的進行中、名額滿紀錄當作空的：不出現末班渡工、老船工、刻名木板、第八道刻痕、鎖孔小牌子、夜色、繩梯；b16 魚簍照常。
  - 收緊：總開關的覆寫改名 `__testLive`，而且只在沒有 `window` 的環境（node 測試）才接受；瀏覽器頁面一律照 `HIDDEN_LIVE`，舊參數名 `live` 不再有作用。
  - 測試：hidden_game.test.mjs 4 項（正式網域加 ?dev&hiddendemo、tools 與待發外觀、舊存檔場景、覆寫收緊）、hidden_quests.test.mjs 網域清單；8 種拿掉修正的改法各自會讓測試失敗。
- 測試：hidden_game.test.mjs「總開關」4 項（常數是 false、關閉時 rpc 0 次／隱藏互動點 0 個／b16 照常交件、打開時跟原本一樣、示範模式照常）。拿掉開關判斷會失敗；關閉時有兩層擋（不排校時與輪詢、伺服器接口一律不送），任一層單獨拿掉另一層仍擋得住。

### 開放前要做的事（全部完成才打開）
1. ~~伺服器端核對角色歸屬~~：v6 完成（claude-hidden-open，見第 8 節）。
2. 別人畫面上的限定稱號以伺服器紀錄為準：v6 的公開查詢與前端核對完成；**還要在 #316 的稱號顯示接上**（見第 10 節，三處）。
3. ~~獎勵說明更新~~：外觀加成與〈千羽迴信〉數值已照 12-21 決定更新（第 5 節）；稱號、外觀的畫面等外觀分支合併後補拍。
4. 〈千羽迴信〉天賦球的技能本體做完。
5. Astra 複驗最新提交通過。
6. 製作人在 Supabase 執行 `dev/docs/hidden/hidden_quota.sql`（目前 v6；已執行過 v5 的直接貼上 v6 再跑一次即可），照檔頭步驟確認（v5 升級時多跑一個「同角色出現在兩個帳號」的查詢），並執行「清測試資料」段。

### 怎麼打開
1. 把 `HIDDEN_LIVE = false` 改成 `true`；同時把 hidden_game.test.mjs 裡「HIDDEN_LIVE 是 false」那一項改成 true。
2. `cd map && python3 dev/build/stamp.py`，跑全部測試，推上去、部署。
3. 要關掉：改回 false 重新部署即可。已拿到的名額與紀錄都留在資料庫，重新打開後照伺服器紀錄恢復。

## 8. 帳號↔角色綁定（v6，12-21 0.17）

**問題**：v5 的 p_cid 只核對「跟保留時的角色相同」。角色編號 cid 是前端自己產生的亂碼（`rc_cid`），雲端存檔 public.players 是一個帳號一列（角色在 data 裡），伺服器沒有「這個角色屬於誰」的紀錄，所以別的帳號拿到某個 cid（例如從多人廣播、截圖、共用電腦）就能冒用。

**做法**：伺服器自己維護 `public.hidden_chars (cid 主鍵, uid, bound_at)`，前端讀不到也寫不到（RLS 開、沒有 policy、撤銷所有權限）。
- `hidden_bind_char(p_cid)`（security definer，只授權 authenticated）：用 `auth.uid()`。cid 第一次登記就綁到這個帳號（回 `ok` + `new`）；已綁在同帳號回 `ok`；綁在別的帳號回 `taken`（**不轉移**）；格式不對 `bad`；沒登入 `need_login`；同帳號最多 20 個角色（`limit`，防止一個帳號大量佔用 cid）。同帳號的登記用 advisory lock 排隊，cid 主鍵＋`on conflict do nothing` 防兩個帳號同時搶。
- `hidden_char_ok(uid, cid)`：內部用（沒有任何人有執行權）。hidden_try、hidden_letter_post、hidden_progress、hidden_finish、hidden_reward_ack 開頭都檢查，沒綁回 `not_bound`（不寫擲骰紀錄、不佔今天的次數）。
- 前端：`createRoller` 的這五個請求收到 `not_bound` → 呼叫 hidden_bind_char → `ok` 就重送一次（只重送一次）；`taken`／`limit` → `char_taken`；登記失敗 → `error`。另外 hidden_game 開場同步時先登記一次（拿到 ok／taken／limit 就不再問；沒登入、連不上、伺服器還是 v5 就下次輪詢再試），讓角色**越早綁越好**。

**情境**
- **舊角色（v5 已有資料）**：v6 檔案裡的補登記把 hidden_slots、hidden_rewards、hidden_rolls、hidden_letters 出現過的 (cid, uid) 依最早出現時間綁定；同一 cid 出現在兩個帳號時最早的帳號拿到（檔頭有查詢可以先看有沒有這種情況，正常 0 列）。沒有任何隱藏任務紀錄的舊角色，第一次開遊戲（或第一次擲骰）時登記。
- **訪客 → Google**：訪客（匿名登入）也有 auth.uid()，所以訪客期間就會登記；Supabase 的 linkIdentity 綁 Google 時帳號 uid 不變，綁定照舊有效（擲骰仍要求綁 Google，訪客擲骰回 need_google）。實跑第 18 項：訪客登記 guest1 → 加上 Google 身分 → 用 guest1 擲骰不是 not_bound／need_google。
- **換裝置**：同一個帳號登入，uid 相同，綁定照舊。雲端存檔帶回同一個 rc_cid。
- **改登別的帳號**：在同一台電腦改登另一個帳號，如果沿用舊的 rc_cid，這個角色已經綁在原帳號 → `char_taken`，不能參加限量名額（訊息提示）；不提供轉移（要轉移需要人工處理）。
- **搶先登記（squatting）**：別人拿到你的 cid 搶先登記，你的角色就會 `taken`。所以前端開場就登記；cid 是 8 碼亂碼、不在公開資料裡（v6 的公開查詢是「給 cid 查稱號」，不會列出 cid）。之後如果多人廣播要帶 cid（第 10 節），已上線的角色早就登記完了；新角色在開遊戲時登記，比廣播早。殘留風險：角色在 v6 上線前就被別人知道 cid、而且本人一直沒開遊戲——試玩版可接受。

**公開查詢 `hidden_titles(p_cids text[])`**（security definer，授權 anon 與 authenticated）：給最多 50 個 cid，回 `{ result: 'ok', titles: { cid: { name, titles: [任務 id] } } }`。只算「名額已完成（status = done）＋發獎紀錄的保留編號與帳號相同＋cid 確實綁在領獎帳號」；不回帳號、時間、名額序號等其他資料。

**實跑**（本機 PostgreSQL 16，Supabase 的 auth 用替身；`PGHOST=… sh dev/test/hidden_sql/run.sh`，結果與 `expected.txt` 一致）
- 全新安裝：同一個檔跑兩次都成功；13 個函式（11 個 definer）、5 張表 RLS 都開。
- 行為：u1 登記 cidB → ok/new；再登記 → ok；u2 登記 cidB → taken；u2 用 cidB 擲骰、用沒登記的 cidZ 投信 → not_bound；壞格式 → bad；訪客登記 → ok、訪客擲骰 → need_google；沒登記的角色送進度、交件、領獎記號 → not_bound；cidB 進度 0～4、交件、記號 → ok/done/ok；anon 查 [cidB, cidFake, nope] → 只有 cidB 的 ferry（cidFake 的發獎紀錄帳號跟綁定帳號不同、保留中名額的紀錄都不算）；anon 登記 → 沒有執行權；第 21 個角色 → limit；前端讀不到 hidden_chars；訪客綁 Google 後照常擲骰。
- v5 → v6 升級：裝 v5、放 v5 時代的資料、跑 v6 兩次；補登記 dup→u1（最早）、oldB→u1、oldL→u2、oldR→u2；升級後 u1 補送 oldB 領獎記號 ok、dup 保留中送進度 ok；u2 登記 dup → taken、oldL → ok；公開查詢只有 oldB。
- 拿掉修正會失敗（11 種改法，逐一比對 expected.txt 都不一致）：五個函式各拿掉綁定檢查、綁定可被搶走、沒有 20 上限、公開查詢不核對綁定、公開查詢不看完成、anon 可以登記、綁定表開給前端讀。

## 9. 還沒做的

- 限定稱號在**別人畫面上**的顯示：v6 的伺服器查詢與前端核對已完成，等 #316 照第 10 節接上。
- （P1-2 其餘）伺服器撤回完成時，目前只撤回隱藏任務自己的完成與待發獎勵；已經套到稱號系統、外觀系統、背包的東西不會被收回，等兩個系統接上 hidden_rewards 後一起處理。
- 第八盞燈「5 秒內打三下」用現實時間。正常畫面沒問題；無頭瀏覽器高畫質一格要好幾秒，拍片時改成同一段程式裡連打三下。

- 渡船、第八盞燈的行為條件（魚簍、三下燈號、委託次數）還在前端進度裡，伺服器只核對每天一次、名額、一帳號一位、48 小時；下一步搬到伺服器。
- 「鐘樓頂之後永久可以站上去」：完成者在鐘樓下的潮燈互動會問要不要再爬上去（繩梯只在任務中出現）。
- 外觀第二項數值（力量、智力、敏捷）要等 astra/cosmetics 補上。
- SQL v3 由 Astra 用 PostgreSQL 實測複審；v4（進度一步一步前進、交件恰好最終步驟）只改 hidden_progress、hidden_finish 兩個函式，請 Astra 再跑一次。

## 10. 別人畫面上的限定稱號（v6）與 #316 要接的地方

**前端核對**：`hidden_server.mjs` 的 `createTitleVerifier`；hidden_game 掛上時放在 `globalThis.__hiddenTitles`（銷毀時拿掉；只有查詢，沒有任何寫入或發獎）。
- `__hiddenTitles.isLimited(id)`：ferry、eighth、letter 是限定稱號（`LIMITED_TITLES`）。
- `__hiddenTitles.check(cid, 名字, 稱號 id)` → `'yes'`（可以顯示）／`'no'`（不顯示）／`'pending'`（查詢中，先不顯示）。一般稱號（lamp1、lynx…）一律 `'yes'`，不查伺服器。限定稱號要伺服器紀錄有這個角色、這個稱號，而且伺服器記的角色名＝對方廣播的名字（只拿到別人的 cid 也掛不上）。
- 合併查詢：300 毫秒內要查的角色合成一次 hidden_titles（每次最多 50 個，多的分批）；快取：有 10 分鐘、沒有 2 分鐘、查詢失敗 30 秒（期間不顯示）。
- 總開關關閉（或實例失效）：限定稱號一律 `'no'`，不查伺服器。
- `__hiddenTitles.onChange(fn)`：查詢回來時呼叫（回傳取消訂閱的函式），用來重畫。

**#316（astra/cosmetics cf757dc）要改的三處**（這個分支沒有 #316 的程式，照「有就用」寫好介面）：
1. `js/mp.js` 的 idSync 廣播（`{ g, n, k, cosmetics, style, cloak, lv, tt: window.__rcTitleOn || null }`）加上角色編號：`ci: localStorage.getItem('rc_cid') || null`。
2. `js/mp.js` 的 onPeers 更新稱號那一行（`const tt = titleId(pr.tt); if (tt !== r.tt) { … r.title = titleNode(tt) … }`）之前加核對：
   ```js
   let tt = titleId(pr.tt)
   const HT = window.__hiddenTitles
   if (tt && (HT ? HT.isLimited(tt) && HT.check(pr.ci, pr.n, tt) !== 'yes' : ['ferry', 'eighth', 'letter'].includes(tt))) tt = null
   ```
   沒有 `__hiddenTitles`（隱藏任務沒掛上）時限定稱號一律不顯示；一般稱號照舊。
3. 重畫：掛上後訂閱一次 `window.__hiddenTitles?.onChange(() => 重新跑一次 onPeers 的稱號更新)`（或在下一次收到 presence 時自然更新；presence 本來就會定期送，最慢一輪就對了）。

**限制**：presence 是玩家自己送的（relay 不驗證身分），所以這裡核對的是「伺服器紀錄的 (cid, 名字) 有這個稱號」：沒拿到稱號的人無論怎麼改廣播都掛不上；但如果有人同時偽造別人的 cid 與名字，可以「冒充那位持有者」顯示同一個稱號（名字也一樣，看起來就是那個人）。完全防冒充要 relay 驗證 Supabase JWT、把 uid 帶進 presence，再加上 uid 核對（hidden_titles 可以多回 uid 的雜湊來比對），試玩版先不做。
