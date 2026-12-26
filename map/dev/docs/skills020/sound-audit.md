# 施放音效接點查核 · 45f5c58f

此版技能表 NEW 與施放器列出 27 招，全部納入。千羽另走自己的流程。只查接點，未修改聲音、未用喇叭實聽或量網路音訊延遲。

## 漏接與重播

- **多人旁聽全表 27 招均缺。** mp/mobsync.mjs 收 v20 後走 skill_cast020.mjs 的 receiver。此處只排演出，沒有建立 skillAudio，也沒傳 sound 給特效。mp/mobview.mjs 的 sharedHit 處理命中光、附魔與跳字，沒有派發技能聲或 beastHit。因而旁聽端沒有對應的揮空、命中、取消聲可校時。這是接收路徑查核，未把怪物本身的動作聲算入技能聲。
- **鐵壁迎擊** 第 20 格正面成功擋下，缺 block/metal。guardHit 只送 guardPulse 給特效與遠端。正式頁有 recording，舊 sound 路徑停用。起手 heroBlock 與反擊 counter 都有。
- **連鎖閃電** 無目標時不派發 chain，整招靜音。有目標時首跳同格有 hit/magic 和通用命中兩種聲音，可能過厚，未見同一鍵重送。後續每跳的通用聲依序延後 0.05 秒，沒為每跳再送 hit/magic。
- **其餘** 單目標採樣未見同一擊重播同鍵。旋刃四刀、亂舞六刀、快射兩箭、三重箭三箭、箭雨六波各有自己的接點。專用 contact 依施放號與段次去重並取代通用聲。通用聲按怪物派發，多目標同格可能多次請求，beastHit 有 0.04 秒間隔。事件鍵均能在 audio-index.events 或 cues 找到。這裡未驗高速配裝下音訊引擎的間隔抑制。

## 施放端逐招

使用 skill_cast020.test.mjs 的 world、正式 createCaster 與 skillAudio，60 Hz，攻速 1，單怪正前方 2 公尺或空場，位移採無障礙直線。記錄 recording 事件，依正式 skillHit 的 contact 回傳值模擬通用命中聲與 later 回呼。迴身橫掃用該測試的劍尖角度曲線，命中聲依方位延後。@ 後為格數，第 0 格按下，命中格為傷害接點。蓄力到滿後再等 3 格放手。

早取消在第 3 格清除施放，欄內只有取消前已播的聲音，後續均沒有新聲。中斷欄只列中斷後事件，在表定 at 向上取整後 2 格清除施放，蓄力技此時仍在蓄力。已離弦、已落標或已結算待補播的接點保留。這是強制中斷測試，不代表所有時點都允許翻滾。

|技能|揮空|有目標|命中格|早取消前|中斷後|
|---|---|---|---|---|---|
|迴身橫掃|swing/sword2h/strong@22|swing/sword2h/strong@22、通用@29|22|—|通用@24|
|崩山斬|swing@0、heroSlam@32|swing@0、heroSlam@32、通用@32|32|swing@0|—|
|貫虹突|dashWhoosh@0、swing/sword2h/thrust@21|dashWhoosh@0、swing/sword2h/thrust@21、通用@21|21|dashWhoosh@0|—|
|鐵壁迎擊|heroBlock@0、counter@57|heroBlock@0、counter@57、通用@57|57|heroBlock@0|—|
|斷岳斬|swing/sword2h/strong@26|swing/sword2h/strong@26、hit/strong@26|26|—|—|
|破空巨刃|charge/staff@0、charged@60、swing/strong@66|charge/staff@0、charged@60、swing/strong@66、hit/strong@67|67|charge/staff@0|—|
|裂天劍|cast@0、cast/quake@42|cast@0、cast/quake@42、通用@42|42|cast@0|—|
|交叉斬|swing/knife@11、swing/knife/strong@20|swing/knife@11、通用@11、swing/knife/strong@20、通用@20|11,20|—|—|
|流影步|dodge/roll@0、swing/knife@17|dodge/roll@0、swing/knife@17、通用@17|17|dodge/roll@0|—|
|旋刃|swing/knife@16、swing/knife@26、swing/knife@36、swing/knife/strong@47|swing/knife@16、通用@16、swing/knife@26、通用@26、swing/knife@36、通用@36、swing/knife/strong@47、通用@47|16,26,36,47|—|—|
|裂甲|swing/knife/strong@15|swing/knife/strong@15、break@15|15|—|—|
|亂舞|swing/knife@9、swing/knife@18、swing/knife@28、swing/knife@38、swing/knife@47、swing/knife/strong@57|swing/knife@9、通用@9、swing/knife@18、通用@18、swing/knife@28、通用@28、swing/knife@38、通用@38、swing/knife@47、通用@47、swing/knife/strong@57、通用@57|9,18,28,38,47,57|—|—|
|背襲|swing/knife/thrust@17|dashWhoosh@8、swing/knife/thrust@17、通用@17|17|—|—|
|快射|bow/shot@17、bow/shot@35|bow/shot@17、通用@19、bow/shot@35、通用@37|19,37|—|通用@19|
|蓄力射|bow/draw@0、charged@72、bow/shot@78|bow/draw@0、charged@72、bow/shot@78、通用@79|79|bow/draw@0|—|
|穿甲箭|cast/pierce@27|cast/pierce@27、arrow/hit/flesh@29|29|—|arrow/hit/flesh@29|
|後躍射擊|heroJump@0、cast/backshot@18|heroJump@0、cast/backshot@18、通用@27|27|heroJump@0|通用@27|
|箭雨|bow/shot@27、arrow/hit/dirt@54、arrow/hit/dirt@84、arrow/hit/dirt@114、arrow/hit/dirt@144、arrow/hit/dirt@174、arrow/hit/dirt@204|bow/shot@27、arrow/hit/dirt@54、通用@54、arrow/hit/dirt@84、通用@84、arrow/hit/dirt@114、通用@114、arrow/hit/dirt@144、通用@144、arrow/hit/dirt@174、通用@174、arrow/hit/dirt@204、通用@204|54,84,114,144,174,204|—|arrow/hit/dirt@54、通用@54、arrow/hit/dirt@84、通用@84、arrow/hit/dirt@114、通用@114、arrow/hit/dirt@144、通用@144、arrow/hit/dirt@174、通用@174、arrow/hit/dirt@204、通用@204|
|三重箭|bow/shot@17、bow/shot@23、bow/shot@28|bow/shot@17、通用@19、bow/shot@23、通用@24、bow/shot@28、通用@30|19,24,30|—|通用@19|
|縛影箭|bow/shot@23|bow/shot@23、hit/magic@25|25|—|hit/magic@25|
|穿雲鷹擊|charge/bow@0、arrow/fly@54|charge/bow@0、arrow/fly@54、hit/strong@55|55|charge/bow@0|—|
|冰槍|swing/staff/thrust@20|swing/staff/thrust@20、hit/magic@22|22|—|hit/magic@22|
|雷擊|thunder/near@29|thunder/near@29、通用@29|29|—|—|
|震退波|boom/magic@18|boom/magic@18、通用@18|18|—|—|
|霜華綻放|boom/light@35|boom/light@35、通用@35|35|—|—|
|連鎖閃電|—|hit/magic@26、通用@26|26|—|—|
|隕火|cast/fire@54、boom/strong/magic@84|cast/fire@54、boom/strong/magic@84、通用@84|84|—|boom/strong/magic@84、通用@84|
