# 27 招雙頁音效檢查

以 084d6721 為底。兩個 Chromium 遊戲頁面、本機測試中繼，設定單向 20 ms。主表 81 次施放，揮空、命中合計 162 個技能播放請求，兩端鍵名、順序、次數逐筆相同。旁聽端相對施放端延遲 219～235 ms，中位 228.5 ms。這是兩端進入 RC_AUDIO.play 的時間差，未量喇叭輸出。

複測時三重箭曾漏第二聲。改由房間更新時收音效，不等野獸同步，並逐遊戲格清掉同鍵記錄，避免畫面時鐘停住吃掉下一箭。最終版命中與揮空各測 10 次（各含主表 1 次、另加 9 次），旁聽端共 60 聲離弦，段距 79～160 ms。最長一次施放端本身間隔 156 ms，旁聽端 160 ms。

## 查核方式

- 揭幕後聊天、組隊、移動，手動步進兩頁的同步。施放頁用正式施放器、skillHit、音效引擎。測試頁開放技能、指定武器、略過拔刀與冷卻限制，控制瞄準與位移。每步 1/60 秒，命中用前方 2 公尺的野豬副本，揮空清除目標。格擋在第 5、15、25、35 格送入正面命中。兩端記錄播放請求，另監測 Web Audio 來源啟動總數（含環境音），逐筆比對用技能播放請求。野獸自己的受傷叫聲不計入技能聲。
- 揮空與命中欄列出雙方共同的實測鍵名，括號為每個鍵的次數。取消在第 3 格清掉施放，欄內為施放者已播起手聲數／旁聽端補播數。沒有新出手或未發生的命中。已離弦、落標的攻擊仍依正式戰鬥的實際命中派發。
- 鐵壁同一攻擊編號只認一次，四次格擋各 0.52 倍。連鎖閃電空放用法杖破風，命中首跳只留 hit/magic，後續沿用各跳延後的命中聲。三重箭、箭雨落地與亂舞前五刀各 0.58 倍，三招通用命中 0.55 倍，亂舞末刀保留 0.82 倍。

|招式|揮空|命中（含起手）|取消 本機／旁聽|有目標時的旁聽延遲 ms|
|---|---|---|---:|---:|
|迴身橫掃|swing/sword2h/strong|swing/sword2h/strong、beastHit|0／0|228～234|
|崩山斬|swing、heroSlam|swing、heroSlam、beastHit|1／0|220～232|
|貫虹突|dashWhoosh、swing/sword2h/thrust|dashWhoosh、swing/sword2h/thrust、beastHit|1／0|229～234|
|鐵壁迎擊|heroBlock、counter|heroBlock、block/metal（4）、counter、beastHit|1／0|225～235|
|斷岳斬|swing/sword2h/strong|swing/sword2h/strong、hit/strong|0／0|228～228|
|破空巨刃|charge/staff、charged、swing/strong|charge/staff、charged、swing/strong、hit/strong|1／0|221～234|
|裂天劍|cast、cast/quake|cast、cast/quake、beastHit|1／0|227～228|
|交叉斬|swing/knife、swing/knife/strong|swing/knife、beastHit（2）、swing/knife/strong|0／0|222～230|
|流影步|dodge/roll、swing/knife|dodge/roll、swing/knife、beastHit|1／0|219～235|
|旋刃|swing/knife（3）、swing/knife/strong|swing/knife（3）、beastHit（4）、swing/knife/strong|0／0|220～234|
|裂甲|swing/knife/strong|swing/knife/strong、break|0／0|230～231|
|亂舞|swing/knife（5）、swing/knife/strong|swing/knife（5）、beastHit（6）、swing/knife/strong|0／0|221～233|
|背襲|swing/knife/thrust|dashWhoosh、swing/knife/thrust、beastHit|0／0|227～230|
|快射|bow/shot（2）|bow/shot（2）、beastHit（2）|0／0|229～234|
|蓄力射|bow/draw、charged、bow/shot|bow/draw、charged、bow/shot、beastHit|1／0|225～234|
|穿甲箭|cast/pierce|cast/pierce、arrow/hit/flesh|0／0|220～235|
|後躍射擊|heroJump、cast/backshot|heroJump、cast/backshot、beastHit|1／0|223～231|
|箭雨|bow/shot、arrow/hit/dirt（6）|bow/shot、arrow/hit/dirt（6）、beastHit（6）|0／0|220～235|
|三重箭|bow/shot（3）|bow/shot（3）、beastHit（3）|0／0|221～234|
|縛影箭|bow/shot|bow/shot、hit/magic|0／0|232～232|
|穿雲鷹擊|charge/bow、arrow/fly|charge/bow、arrow/fly、hit/strong|1／0|222～232|
|冰槍|swing/staff/thrust|swing/staff/thrust、hit/magic|0／0|231～231|
|雷擊|thunder/near|thunder/near、beastHit|0／0|229～229|
|震退波|boom/magic|boom/magic、beastHit|0／0|226～226|
|霜華綻放|boom/light|boom/light、beastHit|0／0|220～220|
|連鎖閃電|swing/staff/thrust|hit/magic|0／0|235～235|
|隕火|cast/fire、boom/strong/magic|cast/fire、boom/strong/magic、beastHit|0／0|230～233|

## 距離、相容性與限制

- 舊多人技能接收器只播演出，未找到獨立的攻擊聲衰減公式。採用 audio.mjs 的位置音效曲線 (1 − 距離 / 80)¹·⁶，距離以玩家之間的公尺數計，80 公尺取自 v20 演出門檻。沿用音效引擎全域 12 聲部上限、鍵間隔和限幅器。多人的同鍵在同一畫面格只派發一次。
- sound20 與 soundClock20 是可忽略的 presence 欄位。音效序號不占 e72，最多留 16 筆。按心跳估算兩端時差，預留 220 ms 保持段間距，超過 350 ms 的事件捨棄。入房首包、倒序、重送、取消待播、離線及離開範圍由自動測試覆蓋。雙頁另送兩秒前的事件，並在相隔 101 公尺時施放亂舞，旁聽端均無聲。另將 084d6721 舊同步器與新版對接，舊端收到新欄位仍正常扣血。
- 37 個音效鍵逐一解析到倉庫現有的 20 個檔案，缺檔 0，未新增音檔。未實聽混音、未測外網或多人同屏滿載。低幀率、高延遲、同鍵間隔太短或聲部已滿仍可能略過聲音。
