# VN1 鐵礦脈第三版

單位公尺，+Y 朝上、+Z 朝正面。原點在地面中央，寬 3.2、深 1.9，Y 從 −0.8 到 1.55。VN1 和 VN1o 共用變換，採空只隱藏 VN1o。中、遠景分別加 m、f。VN1p 為 25 公分掉落物。各網格 extras.parts 的數值為起始三角形及數量。

12 顆獨立外岩和一顆封閉心岩。心岩正面有五個淺凹，部分藏在岩縫下。五顆主礦塊各有 40 面，N2、N4 正面寬高放大 20%，16 顆中礦塊與鏽土連接四段。遠景用四段連續稜柱保留礦脈。

外岩及礦塊使用局部正交展開，複用 300 px/m 的定稿裁片。心岩凹面用正面投影，坡度會降低局部密度。三張共用 1024 貼圖，_0 為 sRGB，_n 為切線法線，_mr 綠通道為粗糙度、藍通道為金屬度。讀取器須保留正規化的 COLOR_0，承載切面銀灰亮度、接觸暗部、倒角與鏽染。磨邊以 19 mm 以下的窄倒角面上色，鏽染使用離接觸面 52～55 mm 的頂點遮罩，兩者會隨三角面變化。

collision.json 的 VN1 是 12 個固定軸對齊盒。H3 的盒子延伸到心岩 I，其他外岩各一盒。檢查三階岩體頂點覆蓋，不含可採的礦瘤。斜面和轉角有保守外擴，未保證每一點都在 8 公分內。

verify.py 讀回量化網格，驗證閉合、三角形、三角面交線連通性、三階正面每毫米取樣遮擋與前緣。前突是 N1～N5 最大 Z 分別減 D、B、A、A、E 最大 Z，並非逐點間距。shoulder 是 E 與 A、B 交集的最大內切球直徑（公尺）。buriedLowerBound 以每條正面射線上最厚的一段土石重疊估算埋入體積，不累加重疊的石塊。hidden 包括連接礦塊及土石遮擋。詳見 metrics.json。

## 重建

在 map/dev/tools/iron_vein 執行。使用 NumPy、SciPy、Pillow、Blender 4.3、Three.js r128、Playwright 和系統 Chromium。中間檔放在 /tmp/vn1。

```sh
OPENBLAS_NUM_THREADS=1 python bake_vein.py
blender -b -t 3 --python-exit-code 1 -P export.py
python verify.py
node views.cjs
python plates.py
```

預覽使用 Three.js 獨立場景。定稿無背面及左斜視圖，兩張並排都以正面供比對。six-metres.jpg 的相機設於 (0,1.6,6)，看向 (0,0.73,0)，垂直視角 24°。

close.jpg 相機位於 (0,1.03,1.5)，距離從模型原點所在垂直面量起。
