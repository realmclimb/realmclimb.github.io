# LOG1 巨倒木｜第四版

[斷口三欄](compare-break.jpg) · [走道末端三欄](compare-terminus.jpg) · [側面三欄](compare-side.jpg) · [25 m 平視](LOG1-level25.jpg) · [根腔](LOG1_detail-cavity.jpg) · [原始設定](ref.jpg)

由左至右是定稿、第三版 be3d1019f、第四版。定稿無相機參數，末端用斷口局部裁切。第三、四版共用 Three.js 鏡頭、即時陰影與光照。平視圖以走道上方 1.6 m 為眼高，相機距幹軸 25 m，垂直視角 51°，水平朝 −Z 看。整根入鏡用廣角，畫面兩端會有透視變形。

* 斷口重建為三層各五片，根部厚 14.6～19.4 cm，各片由基部往末端收薄，最長一片在最下層。近模每片在斜斷邊上再切兩到三道缺口。層根垂直淨距 28.86～31.51 cm，露出部分往下張開，外端間距較大。深處用遮蔭漸層，光照變動時不會跟著改變。
* 末端由走道原有 UV 延伸六條，斷端長短相差 59 cm，各有側壁和端面。磨平走面仍為 X ±22、Z ±1.3 m，斷口與外伸板沒有延長碰撞走面。量化後斷口起點在 X 略大於 22，與可走區無交集時 splitLaneMax 記為 null。split 欄位由三階 BIN 的實際頂點量出。
* 根系外形沿用第三版。腔壁改用繞內壁的紋理，壓暗凹處，主幹底部收進根後。[根幹交界](LOG1_detail-shoulder.jpg) · [走道邊緣](LOG1_detail-lip.jpg) · [斷面](LOG1_detail-end.jpg)
* [表面圖](surface.jpg) 的樹皮沿幹軸每塊約 3.72～4.39 m。去掉重複的剝皮區，從原圖取七塊不同大小的灰白斑，分散在兩側及底部。苔色在 sRGB 通道乘 1.25，亮部封頂。上緣收薄，側面與下緣沿輪廓起伏。
* 暫未接入遊戲。近模仍可看出部分苔叢的厚邊，遠模保留輪廓、略去尖端小缺口。

[正面](LOG1-front.jpg) · [背面](LOG1-back.jpg) · [根盤](LOG1-roots.jpg) · [斷口](LOG1-break.jpg) · [走道](LOG1-path.jpg) · [底面](LOG1-below.jpg)

## 量測

|模型|三角形，含透明卡|走道峰谷差|對近模最大輪廓差|
|---|---:|---:|---:|
|LOG1|56,761|2.48 cm|基準|
|LOG1m|13,902|2.15 cm|14.77 cm|
|LOG1f|1,987|0 cm|26.48 cm|

[量測原表](check.json) 從交付的 BIN 重新解碼，含節點縮放、UV 與透明圖。走道檢查用 XZ 矩形裁切所有三角形。輪廓用每像素 1 cm 的正投影，方位每 30° 從 0° 到 150°，仰角 −30°、0°、30° 加頂視，共 19 向。含透明裁切和根間小洞。boundaryCm 依次為近對中、近對遠，取邊界像素中心雙向最近距離的最大值。限這 19 個抽樣方向，未涵蓋任意透視或遊戲內動態切換。

[碰撞資料](collision.json) 用公尺，Y 向上，原點為走道中心。幹身 X −22 至 +22。Z ±1.30 m 是走道，兩支樁的最小 |Z| 1.227 m。近模根盤外伸 4.885 m，含尖端高 10.06 m、寬 9.47 m。斷口外伸 3.000 m。barrel 是每 2 m 一筆的主幹截面，left、right 為 Z 極值，top、bottom 為 Y 極值。rootAABB 將上方左右肩部分開，min、max 依 XYZ 排列，未加角色半徑。根盒只供粗篩，空腔及根隙內仍要查三角面。未接遊戲或實測角色通行。

## 資產與重建

三階共用兩張 2048² JPG 和一張 512² 透明 PNG，合計 2,397,118 bytes。LOG1_0.jpg 為 sRGB 顏色，LOG1_n.jpg 為線性切線空間法線，LOG1_1.png 為苔絲與蕨的透明圖。載入請依 JSON 的 images 與 textures 索引，保留雙面 MASK 和 KHR_mesh_quantization 節點縮放。主材質上半部為幹身與附屬物，下半部為三階根系及斷木明暗區。paint.py 會從 Git 提交 c4042ee08 讀取已定稿的走道、蕨和層菇圖區，重建時需保留該提交。

在 map/dev/tools/fallen_log 依序執行。Python 3.12、NumPy 2.3.5、SciPy 1.17、Pillow 13、PyMCubes 0.1.6、fast-simplification 0.2.0、xatlas 0.0.11、cc、Blender 4.3.2、Node.js、three@0.128.0、Playwright、/usr/bin/chromium 與 DejaVu Sans。高模及中間圖預設放在 /tmp/log-crown，可用 LOGCACHE 指向其他暫存目錄。根系減面依版本而異，若更換工具版本請重驗根隙。

```sh
python crown.py
python bake.py
python paint.py
blender -b -t 4 --python-exit-code 1 -P build.py
python check.py
node views.cjs LOG1 LOG1m LOG1f LOG1_detail
python pair.py
python compare_four.py --render
```

要重建歷史外形對照，請使用 c4042ee08 的工具與模型。可將 a40ebcdfb 的 LOG1.json、LOG1.bin 及三張圖集另放於暫存目錄，以 LOGASSET 指向該處執行 `node views.cjs LOG1_detail`。然後在 c4042ee08執行 `python compare_geometry.py 舊版暫存目錄`。此對照的三組視角固定，未調整兩版燈光。
