# v0.20 整合狀態

以 astra/v020 的實際內容為準。未標前綴的分支都在 astra/。核可只涵蓋列出的版本，分支後續修改須重審。每次整合隨提交更新。

|分支或來源|已併|待審與缺項|
|---|---|---|
|v020|以下各項|整合開發線，未發佈|
|claude/realm-gate、claude/v0192、claude/story019、claude/weapon-swap、cliff-foot2|6461b433 前已整合|後續碰撞分支獨立驗收|
|croc、capy、beasts20b|e2a4581c、f5761442、0b1e195e|首領套用分級減速|
|ape、ape-audit、claude/ape|否|舊模停用，新動作待整合指示|
|story09、music20、hidden20、claude/hair-f|是|隱藏功能維持關閉，待製作人部署及驗收|
|proc-audit、flowers20、plaza20、ropes20、near20|8d2cce5e、4f179b0b、d5f70f44、7b263418、74f74843|已整合|
|abut20、trestle20|34300988、41b324f1|已整合|
|v020-twin、claude/weapon-poses-cc1|雙刀 e45b1180、雙手劍 82f35ac5|後續姿勢另審|
|claude/weapon-poses3|否|CC1 修正後重審|
|claude/skills020、sweep-order|e2aec8f3、31dffa2f；夜塵 bc231fec|已整合|
|gs-wave、gs-lunge|34d2ecff、becbeead|已整合|
|gs-sky|3150144c、f35a52a6|已整合|
|gs-cleave|32db533c 動作、162fc160 特效|已整合，保留冰槍霜華接點|
|鐵壁迎擊|1f722768|已接受擊與反砍、特效、同步。暫借橫掃，待正式動作。171 項與雙端兩招通過|
|tw-flurry、flow-motion、flow-fx、claude/skill-flow|fcd042ba、097105d9、a260e0a0|已整合|
|tw-back|0d395f11、d36567ef|已整合|
|claude/tw-sunder、tw-sunder-fx|否|CC1 修動作，0d8ba054 特效二審過，等動作|
|tw-whirl-fx|否|643fc0b1 待動作對位及兩輪審查|
|st-skills、st-fx、st-repeat|六招演出，含 e69e9630、a90e20e1|036f2857 補圖二審過|
|st-cast20|b5210e27、bcf6f90e|已整合，第 73 格晚包與三級減速，200 項及雙端冰槍、霜華通過|
|bo-skills、bo-fx|八招|隨 680253a5 整合|
|bo-cast20|680253a5|已整合，含快射與三重箭打斷修正|
|cast-try|否|89ca4f4b 僅試合併，弓杖修訂後需重驗|
|melee-cast20|7d1053e6，加斷岳斬|十招已整合，另五招待動作與特效|
|技能音效|229953d5|28 招接點，未開放者只登記，缺獨立錄音見 sound-gaps.md|
|v020-window、claude/icon-cranes|8ec62cdb 與圖示已併|五頁預設開啟，舊存檔保留|
|skill-perf20|ff7fb118|遠端按武器預熱，逐次重置裂紋，保留弓與霜花接點。非起手尖峰續查|
|crane-audit20、v020-perf|否|1678e639 假伺服器測試、d8e0248f 效能與舊值比較，僅供審查|
|橫掃圖示|c405e8c5|紫色套用技能窗及快捷列，20 項與雙端施放通過|
|低中檔穿甲箭|b3fa11c5|銅色箭頭，69 項與雙端施放通過|
|背掛|22536f1d|男女貼背，8 項與雙端四招互見通過|
|walk020|11f8e7ed、f4492deb|樓梯重鎖承重點。A13 峰值 1.98 mm，步面單測 4 項通過，已補回頁面 stairPlane 接點並重跑四段|
|中斷與切入測試|11a2d5ab、9c3be850|傳送中止，TW_BACK／TW_FLOW 依位移檢查，113 項與雙端四招通過|
|tw-whirl|8b4602c8|只併動作，男女軌跡重建一致。13 項和既有雙刀三招雙端通過|
|hand35|c4b0b006|只取弓杖副手修正。背襲依核可反扣角驗，武器 74 項及雙端快射、三重箭通過|
|遠端退場|771ec0dd|混合器內重用片段，不拆普通動作的共用綁定。111 項通過|
|遠端第二箭|fedff631|只搭第二箭也能清理。112 項通過|
|法杖暫存|af68c89c|保留三級減速，五檔三招逐格頂點與色彩摘要一致。施放 112 項通過|
|隱藏任務補發|e379d749|只認伺服器收據，防重領。131 項通過，HIDDEN_LIVE 關閉，未部署 SQL|
