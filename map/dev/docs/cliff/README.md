# 惠斯崖擺放預覽

在地圖網址加 `?cliffdev`，等景物就緒。一般網址不載入模組。控制台可用 `__dbg.teleport(397,875)`，向北看。以 `__dbg.cliffs.slots` 看模組，`blocked` 查看碰撞位置，`paths` 查看保留通道，`dispose()` 移除預覽。方塊只表示佔地，不寫入走路、戰鬥、地形或尋路資料。

|移除預覽後|開發預覽|
|---|---|
|![原地形](before.webp)|![佔地](after.webp)|

- 直接讀取主頁 cliffY。西側緩坡與東側水道不封牆。每隔 12 m 取切線，沿地表落差調整高度。寬面、轉角、瀑布側壁可以搭配岩柱和崖頂塊，接縫容許互相覆蓋。
- 用整塊外接圓避開攀繩、艾柏河落差及所有 BRSEG 橋梁。既有實體按 1 m 以內間隔取樣 solidAt，跳過命中位置。小於取樣間距的物件仍可能漏掉，尚無模型網格可做精確相交檢查。
- 模型須以盒中心為原點，正面朝 +Z，X 寬、Y 高、Z 厚，預先正規化為單位盒。instances 接受九個鍵，各含近、中兩級的 geometry 和 material。相同款式和級別使用同一批實例。80 m 左右切換為中模，250 m 左右隱藏，兩個門檻各留 4 m 遲滯。預覽用實心和線框表示兩級。
- 從 map/ 執行 `node --test dev/test/perf/cliff.test.mjs` 和 `AUDIT_MESA=1 python dev/test/perf/cliff_preview.py dev/docs/cliff`。測試需專案原用的 Three r128、Chromium、Playwright、Pillow。
