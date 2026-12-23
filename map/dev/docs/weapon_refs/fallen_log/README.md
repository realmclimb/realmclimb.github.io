# LOG1 巨倒木｜第五版斷口

[斜看與定稿](v5-angle.jpg) · [洞口與定稿](v5-bore.jpg) · [25 m 平視整根](LOG1_tip-whole.jpg)

左欄使用同一張定稿局部，右欄為 Three.js 實際載入近模。定稿只有一個斷口角度，第二張刻意接近軸向，檢查內壁和洞底。其餘對照圖是過去版本。

只替換 +X 端。fracture.py 從 X 19.5 起建立實心幹芯，在 5 cm 格點上挖不規則盲孔，再融合十根外圈楔形木刺、五根內刺和三處小分叉。沿著每根木刺加入深 2～5 cm、長短不一的溝槽。減面後裁去藏在舊幹身內的背面，分階烘焙高模法線和環境遮蔽。斷木取自 surface.jpg 左下，沿木刺縱軸展開。六條走道斷邊保留原長度，改為斜切。樹皮參差回折到木質內。外圈比定稿圓，遠模會簡化細叉和溝槽。

## 驗證

|模型|三角形|洞深中位數|斷口最大輪廓差|其餘最大輪廓差|
|---|---:|---:|---:|---:|
|LOG1|59,989|1.917 m|基準|基準|
|LOG1m|13,993|1.965 m|17.00 cm|14.77 cm|
|LOG1f|1,961|1.950 m|39.22 cm|26.48 cm|

[量測原表](check.json) 從 BIN 解碼。每階斷口幹芯與木刺共一個連通分量。以中心附近 420 條平行 X 軸射線量 X＝22 至第一個交點。輪廓以每像素 1 cm 正投影，方位每 30° 從 0° 到 150°，仰角 −30°、0°、30° 加頂視，共 19 向。含透明裁切及輪廓內洞，取雙向邊界最近距離的最大值。boundaryCm 依次為中、遠，每階先記其他部位，再記斷口。只有被末段三角面覆蓋的輪廓像素採用 20／40 cm 上限，其餘維持 15／30 cm。未測任意透視或遊戲內切換。

[碰撞資料](collision.json) 只更新 X＝22 截面的左右界和底部。走面仍為 X ±22、Z ±1.30 m，原點在走面中央，Y 朝上，木刺不延長可走區。沿用第四版根盤粗篩盒。三階根系及附著物頂點與 d7a0caa3e 相同。斷口只使用圖集右下預留區，JPEG 色度插值會影響緊鄰的 1 px 邊界。

## 資產與重建

三階共用兩張 2048² JPG 和一張 512² 透明 PNG，合計 2,407,564 bytes。LOG1_0.jpg 為 sRGB 顏色，LOG1_n.jpg 為線性切線空間法線，LOG1_1.png 為苔絲與蕨的透明圖。載入請依 JSON 的 images 與 textures 索引，保留雙面 MASK 和 KHR_mesh_quantization 節點縮放。主材質上半部為幹身與附屬物，下半部為三階根系及斷木明暗區。paint.py 會從 Git 提交 c4042ee08 讀取已定稿的走道、蕨和層菇圖區，重建時需保留該提交。

在 map/dev/tools/fallen_log 依序執行。Python 3.12、NumPy 2.3.5、SciPy 1.17、Pillow 13、PyMCubes 0.1.6、fast-simplification 0.2.0、xatlas 0.0.11、cc、Blender 4.3.2、Node.js、three@0.128.0、Playwright、/usr/bin/chromium 與 DejaVu Sans。高模及中間圖預設放在 /tmp/log-crown，可用 LOGCACHE 指向其他暫存目錄。根系減面依版本而異，若更換工具版本請重驗根隙。

```sh
python crown.py
python bake.py
python fracture.py
python paint.py
blender -b -t 4 --python-exit-code 1 -P build.py
python check.py
node views.cjs LOG1_tip
python pair_five.py
```
