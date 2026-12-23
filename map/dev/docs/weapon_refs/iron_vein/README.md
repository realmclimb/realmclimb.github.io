# VN1 鐵礦脈第二版

單位公尺，+Y 朝上、+Z 朝正面。原點在地面中央，寬 3.2、深 1.9，Y 從 −0.8 到 1.55。VN1 和 VN1o 共用變換，採空只隱藏 VN1o。中、遠景分別加 m、f。VN1p 為 25 公分掉落物。各網格 extras.parts 的數值為起始三角形及數量。

13 顆岩石各自封閉，近模以 14～18 個支撐面切出岩形，再做兩段倒角。色圖使用 ref.jpg 局部石紋、礦石與鏽土，去掉低頻照明後以方塊投影烘焙。一般岩面以 RGB 118、100、84 為底，再加磨邊、接觸陰影及約 4.5 公分的鏽染。銀灰切面高光已寫入色圖。三張 1024 貼圖共用，_0 為 sRGB，_n 為切線法線，_mr 綠通道為粗糙度、藍通道為金屬度。中景省略細粒，遠景另省略碎鏽土。

collision.json 的 VN1 是 12 個固定軸對齊盒。H3 的盒子延伸到心岩 I，其他外岩各一盒。檢查三階岩體頂點覆蓋，不含可採的礦瘤。斜面和轉角有保守外擴，未保證每一點都在 8 公分內。

verify.py 讀回量化網格，驗證閉合、三角形、各部件凸包相交的連通性、三階正面每毫米取樣遮擋與前緣。前突是 N1～N5 最大 Z 分別減 D、B、A、A、E 最大 Z，並非逐點間距。詳見 metrics.json。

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
