# 弓技演出

獨立演出層，未開 READY、未改網路與戰鬥。createBowFX 每角色一份。start(id,serial) 用正整數遞增序號，shot(serial,q,pose) 在規則 shot 事件傳入原飛箭物件、放箭當下的世界掛點快照。stepShot 後呼叫 update(dt,pose)，只在確認命中後呼叫 hit(serial,[x,高,z])。打斷、換武器、死亡用 interrupt，離線用 dispose。remoteBow 消費已驗過的起手、命中與中斷事件，時間用插值後的秒數，origin 為地圖 X、Y、朝向弧度。此分支只有本機模擬遠端，未接正式連線。

測試在 map/ 執行 `node --test dev/render/fx_bow.test.mjs`。圖用 `python dev/tools/bo-fx/sheet.py ACT quick`，ACT 同弓動作輸入。獨立 Chromium WebGL 場景用正式男角、弓、石板 tex/cobble.jpg、規則和片段。極致，前三欄依時間往右，四列為遊玩角度日、夜及正側近拍日、夜。測試靶只做命中判定，不畫靶。非正式地圖錄影。

- [快射](quick.jpg) 0.29、0.34、0.43 秒，第一箭彈弦、銀白短流線、碎星。第二箭同演出。
- [三重箭](triple.jpg) .34,.43,.515 秒，青藍三線分開再收攏，命中開叉。
- [穿甲箭](pierce.jpg) .425,.524,.615 秒，冷藍聚光、筆直長氣流、橘色金屬碎火。
- [蓄力射](charge.jpg) 1.22,1.323,1.42 秒，滿弦星光、依蓄力強度變亮的琥珀流光、命中震環。
- [縛影箭](bind.jpg) .445,.56,.82 秒，紫色貼地流光、雙股暗鏈，依一般與菁英定身時長或提前解除收起。
- [箭雨](rain.jpg) .487,.876,1.97 秒，仰射光束、金圈內落箭、第三波落地與前波插箭。
- [穿雲鷹擊](eagle.jpg) .889,.977,1.056 秒，聚光、展翼、命中散羽，全由三維光筆生成。
