# LOG1 巨倒木

[並排檢查](comparison.jpg) · [正面](LOG1-front.jpg) · [背面](LOG1-back.jpg) · [根盤](LOG1-roots.jpg) · [斷口](LOG1-break.jpg) · [走道](LOG1-path.jpg) · [底面](LOG1-below.jpg)

由 claude/weapon-refs 的 abdcc6b3d 起，未接進遊戲。模型用公尺、Y 向上，走道中心為原點。樹幹從 X −22 到 +22，根端外伸 4.94 m，連根尖高 9.80 m、寬 9.53 m，斷口外伸 3.00 m。走道 Z ±1.30 m。兩根枝樁最小 |Z| 為 1.181 m，兩端各 2 m 內無枝樁與蕨。根腔有內壁與暗底，未貫通樹幹。

|檔名|三角形，含蕨|走道峰谷差|相對近模的最大輪廓差|
|---|---:|---:|---:|
|LOG1|33,688|2.48 cm|基準|
|LOG1m|7,396|2.15 cm|8.94 cm|
|LOG1f|1,198|0 cm|6.00 cm|

[量測原表](check.json) 來自重新解碼的 BIN。以走道矩形裁切三角形查突出物，走面取完整頂部網格。輪廓用 1 cm 正投影像素，方位每 30° 從 0° 到 150°，仰角 −30°、0°、30° 加頂視，含蕨透明裁切及根間孔洞。boundaryCm 每列依序為近中、近遠兩組邊界像素中心雙向最近距離的最大值。這 19 向為抽樣，未涵蓋任意透視與遊戲動態換級。

[碰撞截面](collision.json) 取近模主幹，沿 X 每 2 m 切片，left / right 為 Z 最小與最大值，top / bottom 為 Y 極值。主幹界線含樹皮，不含裝飾。行走用 lane 配合 Y=0，不能把整個樹幹半徑當成路寬。rootAABB 為九組粗根的局部軸對齊包圍盒，min / max 順序為 XYZ，未加角色半徑。盒內含根間空隙，只宜做粗篩，若要讓人穿過根隙還要測實際三角形。

## 第一版並排後的三項修改

1. 等距根鉤太規則，根腔沒有深度。打散轉折與長短，補三條分叉、根背苔與暗色內壁，固定三階的根盤輪廓。
2. 斷口像等長的齒列。錯開髓心和木刺起點，增加側裂、長短刺與內側陰影。
3. 走道發白，缺乏縱向木理。壓低亮度，加入彎曲長裂、磨痕與邊緣暗色，增補兩側剝皮。

近看根彎仍較定稿硬，垂苔尖端較規整，貼近走面時受共用圖集解析度限制。六張圖用 Three.js r128 載入交付模型，固定中性背景和燈光，未驗遊戲內碰撞、陰影或潮濕效果。

## 載入與重建

三階共用兩張 1024² 圖。LOG1_0.jpg 為 sRGB 顏色。為保留透明度，第二張 LOG1_1.png 用 RGBA，木材讀線性法線，蕨用獨立材質讀保留區的 sRGB 色彩與 alpha。兩個 texture 索引共用同一 image，取樣器不同。載入須依 JSON 的 images、textures 與材質索引，保留 MASK 雙面裁切和 KHR_mesh_quantization 的節點縮放。只讀兩個同名 JPG 或只取第一個 mesh 會漏掉蕨。

在 map/dev/tools/fallen_log 執行以下命令。環境使用 Blender 4.3.2、Python 3、Pillow、NumPy、SciPy、cc、Node.js、three@0.128.0、Playwright 和 /usr/bin/chromium。並排圖含初版留影，重建只輸出定稿及其六視圖。

```sh
python paint.py
blender -b -t 4 --python-exit-code 1 -P build.py
python check.py
node views.cjs
```
