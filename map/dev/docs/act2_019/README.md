# 第二幕模型與動作互審

[09 實戰接線、連續交戰影片、觸地滑移與關節複驗](combat/README.md)

[前一輪 09 沼背獸八段逐格掃描與接線](marsh.md)

[07 三潮連續收線、09 出水與狂暴命中複驗](dynamics.md)


[第二輪 06 箱蓋與惠斯崖，含中畫質和極致同鏡位](r2/README.md)

以下為第一輪紀錄。
本機桌面以 rel-018 的 82d5f743 為底，直接在地圖叫用新模組，比較相同鏡位。這批是模型試放，還沒接上正式地圖的互動與鏡頭。07 在測試頁指定借竿步驟和收線比例，09 逐格取樣。沒有以完整任務通關代替驗收的紀錄。

[水門兩案與淨空](../watergate019/README.md) · [動作量測](motion.txt)

|場景|中|極致|
|---|---|---|
|06 未開箱|[![06 未開箱 mid](mid-06-closed.jpg)](mid-06-closed.jpg)|[![06 未開箱 extreme](extreme-06-closed.jpg)](extreme-06-closed.jpg)|
|06 掀蓋 0.86 秒後|[![06 掀蓋 0.86 秒後 mid](mid-06-open.jpg)](mid-06-open.jpg)|[![06 掀蓋 0.86 秒後 extreme](extreme-06-open.jpg)](extreme-06-open.jpg)|
|07 竿尖至拋鉤|[![07 竿尖至拋鉤 mid](mid-07-rod.jpg)](mid-07-rod.jpg)|[![07 竿尖至拋鉤 extreme](extreme-07-rod.jpg)](extreme-07-rod.jpg)|
|07 第三拉途中近拍|[![07 第三拉途中近拍 mid](mid-07-knot.jpg)](mid-07-knot.jpg)|[![07 第三拉途中近拍 extreme](extreme-07-knot.jpg)](extreme-07-knot.jpg)|
|07 鉤線已收|[![07 鉤線已收 mid](mid-07-land.jpg)](mid-07-land.jpg)|[![07 鉤線已收 extreme](extreme-07-land.jpg)](extreme-07-land.jpg)|
|惠斯崖近看|[![惠斯崖近看 mid](mid-cliff-401.jpg)](mid-cliff-401.jpg)|[![惠斯崖近看 extreme](extreme-cliff-401.jpg)](extreme-cliff-401.jpg)|
|惠斯崖攀繩側|[![惠斯崖攀繩側 mid](mid-cliff-384.jpg)](mid-cliff-384.jpg)|[![惠斯崖攀繩側 extreme](extreme-cliff-384.jpg)](extreme-cliff-384.jpg)|
|09 待機|[![09 待機 mid](mid-09-idle.jpg)](mid-09-idle.jpg)|[![09 待機 extreme](extreme-09-idle.jpg)](extreme-09-idle.jpg)|
|09 衝撞前壓低|[![09 衝撞前壓低 mid](mid-09-warn.jpg)](mid-09-warn.jpg)|[![09 衝撞前壓低 extreme](extreme-09-warn.jpg)](extreme-09-warn.jpg)|
|09 甩尾蓄力側面|[![09 甩尾蓄力側面 mid](mid-09-tailwind.jpg)](mid-09-tailwind.jpg)|[![09 甩尾蓄力側面 extreme](extreme-09-tailwind.jpg)](extreme-09-tailwind.jpg)|
|09 甩尾側面|[![09 甩尾側面 mid](mid-09-tail.jpg)](mid-09-tail.jpg)|[![09 甩尾側面 extreme](extreme-09-tail.jpg)](extreme-09-tail.jpg)|
|09 甩尾蓄力俯拍|[![09 甩尾蓄力俯拍 mid](mid-09-coil.jpg)](mid-09-coil.jpg)|[![09 甩尾蓄力俯拍 extreme](extreme-09-coil.jpg)](extreme-09-coil.jpg)|
|09 命中時刻俯拍|[![09 命中時刻俯拍 mid](mid-09-contact.jpg)](mid-09-contact.jpg)|[![09 命中時刻俯拍 extreme](extreme-09-contact.jpg)](extreme-09-contact.jpg)|
|09 掃尾末端俯拍|[![09 掃尾末端俯拍 mid](mid-09-sweep.jpg)](mid-09-sweep.jpg)|[![09 掃尾末端俯拍 extreme](extreme-09-sweep.jpg)](extreme-09-sweep.jpg)|
|09 出水 0.65 秒|[![09 出水 0.65 秒 mid](mid-09-rise-0.65.jpg)](mid-09-rise-0.65.jpg)|[![09 出水 0.65 秒 extreme](extreme-09-rise-0.65.jpg)](extreme-09-rise-0.65.jpg)|
|09 出水 1.36 秒|[![09 出水 1.36 秒 mid](mid-09-rise-1.36.jpg)](mid-09-rise-1.36.jpg)|[![09 出水 1.36 秒 extreme](extreme-09-rise-1.36.jpg)](extreme-09-rise-1.36.jpg)|
|09 出水 1.92 秒|[![09 出水 1.92 秒 mid](mid-09-rise-1.92.jpg)](mid-09-rise-1.92.jpg)|[![09 出水 1.92 秒 extreme](extreme-09-rise-1.92.jpg)](extreme-09-rise-1.92.jpg)|

## 接入與檢查

- 06 燈房已搬到 (617,603)，木箱在後窗下 (613.37,603)，同一個互動半徑。箱寬 0.9 m，深度按 0.78 縮放。蓋子和鉤子補回交付模型缺少的法線。掀蓋不發獎，對白和任務狀態仍以原任務為準。
- 07 用 RD1 的竿尖和原 13 點線段，最後一點掛 25 cm 三爪鉤。以實際網格測試，船板從 X=615 經 611.6、608.6 到 605，三次收線後鉤和線都隱藏。鉤環與線尾間距小於 0.01 mm。落點 (605,724.4) 高度 3.76 m。一次性讀取場景，切步驟後不會因晚載重現之前的道具。
- 惠斯崖只供 cliffdev。CLIFF_W1 共用幾何和材質，保留攀繩、瀑布及橋梁的避讓。遠近共用同一模型，約 250 m 停畫。只有一款，岩紋仍有重複，轉角、瀑布側面尚無專款，不能當作正式美術核可。
- 09 沿用首領身長 3.6975 m。烘焙時去除衝撞片段約 4.44 m 的根骨偏移，避免和 AI 位移重複。修正吻端穿地。表內計時不含既有的起播偏移 0.2 秒。
- 甩尾蓄力 0.50 秒，命中在 0.64 秒，橫掃結束在 0.80 秒。尾端橫向均值由 +0.511 m 經 −0.597 m 到 −0.884 m，俯視清楚，正側面較難判讀。原後蹬沒有專用片段，先借較短的尾擊，保留原判定。甩尾動作不表示整個 4.3 m 圓形判定的範圍。
- 衝撞預警 0.78 秒，最後 0.14 秒接突進。吻端由 19.7 cm 降到 6.9 cm。高草可能遮住壓頭，單看側面仍偏弱，建議互審優先判斷。衝刺及收招維持 0.60 秒與 1.05 秒。
- 舊出水點 (694,680) 是陸地。演出分身改沿 Y=668 找水線，低、中、高潮測得 X=671.55、672.40、672.40。出水片段長 2 秒，末姿勢保留 0.2 秒，分身三檔都回收。戰鬥本體仍由原 AI 放在乾地。正式 a2Rise 的鏡頭切換、戰鬥生成與演出同時運作待接線後再驗。
- 測試入口為 `node --test map/dev/test/perf/act2_models019.test.mjs`。本機桌面重拍用 `AUDIT_MESA=1 flock /tmp/rc_browser.lock python3 map/dev/test/perf/capture_act2.py`。使用測試環境已有 Chromium、Playwright 與 three r128。模型由 art/act2-props、art/marsh-beast 提供。動作可用 `python3 map/dev/build/marsh_motion.py <原始動作目錄> <輸出檔>` 重建。
