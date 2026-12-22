# 第二輪試擺 · 06 與惠斯崖

本機桌面，使用 #355 的地圖，晴天 12:00。沿用首輪鏡位，另補木箱斜側面。左欄可回看首輪原圖。這批是試擺，尚未接正式地圖入口。

|場景和首輪連結|中畫質|極致|
|---|---|---|
|06 關箱<br>修前 [中](../mid-06-closed.jpg) · [極致](../extreme-06-closed.jpg)|![06 關箱 mid](mid-06-closed.webp)|![06 關箱 extreme](extreme-06-closed.webp)|
|06 掀到一半|![06 掀到一半 mid](mid-06-half.webp)|![06 掀到一半 extreme](extreme-06-half.webp)|
|06 開箱後<br>修前 [中](../mid-06-open.jpg) · [極致](../extreme-06-open.jpg)|![06 開箱後 mid](mid-06-open.webp)|![06 開箱後 extreme](extreme-06-open.webp)|
|06 斜側關箱|![06 斜側關箱 mid](mid-06-side-0.webp)|![06 斜側關箱 extreme](extreme-06-side-0.webp)|
|06 斜側開箱|![06 斜側開箱 mid](mid-06-side-1.webp)|![06 斜側開箱 extreme](extreme-06-side-1.webp)|
|惠斯崖攀繩側<br>修前 [中](../mid-cliff-384.jpg) · [極致](../extreme-cliff-384.jpg)|![惠斯崖攀繩側 mid](mid-cliff-384.webp)|![惠斯崖攀繩側 extreme](extreme-cliff-384.webp)|
|惠斯崖近看<br>修前 [中](../mid-cliff-401.jpg) · [極致](../extreme-cliff-401.jpg)|![惠斯崖近看 mid](mid-cliff-401.webp)|![惠斯崖近看 extreme](extreme-cliff-401.webp)|

## 自評與限制

- **箱蓋**　原片的蓋內側和箱身都是木紋，不易分清。舊版還將轉軸埋入箱身 32 mm。現在沿後方金屬包角開啟到 109°，0、0.43、0.86 秒三張連拍中沒有隱藏蓋子。閉合時箱身仍縮深至 78%，蓋子前後各留 2 mm，最高點保留 0.5 mm。讀實際模型頂點，121 個姿勢都能找到分開兩個凸包的平面。
- **惠斯崖**　主崖寬按 12 m 間距與 15% 名義重疊計算，依崖線轉向。主面依序使用原向、鏡像轉 180°、鏡像、轉 180°。高度變化在 ±15% 內，實際相鄰縱深差 1.31～1.69 m。加斜肩和側放的崖頂佔位，避免連排等高。原圖的水平層理和頂線已打散，但近看仍認得同一款岩紋，頂塊和岩柱等正式模型替換。
- **避讓**　位置、重疊與傾角確定後再驗投影。實際試擺 30 塊主面，共 89 件，兩個實例繪製批次。6 次試放因既有障礙略過，最終通道投影侵入 0 件。僅供開發預覽，未改正式碰撞或任務。
- **重拍**　在儲存庫根目錄執行 `AUDIT_MESA=1 flock /tmp/rc_browser.lock python3 map/dev/test/perf/capture_act2.py /tmp/act2-r2 --review`。只重拍這兩項。PR 僅存縮圖，原尺寸另包。
