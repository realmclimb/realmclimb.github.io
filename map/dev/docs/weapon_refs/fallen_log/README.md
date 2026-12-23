# LOG1 巨倒木｜第六版

[斜視](v6-angle.jpg) · [正視](v6-bore.jpg) · [側視](v6-side.jpg)

左欄為同一張定稿局部，右欄為 Three.js 載入近模。原畫未提供正視或側視相機。其他舊版圖僅供追溯。

斷口由 build.py 直接建立 12 片外殼、6 片錯位內殼及凹入的心材，採用硬邊、縱向折面及向前變薄的偏尖切面。保留 V 形裂縫，灰木下方延後開裂以支撐端面。近模六片端面各取 29 點，垂直投影均與木殼交疊。洞壁保留深咖啡木紋。樹皮另做翻片，根系仍沿用原建模工具。第五版 fracture.py 不參與這次建置。走道尺寸及 collision.json 沿用第五版。

斷口仍比定稿能看清內圈。遠模簡化尖端和殼內折線，灰木下方及外層根部有意交疊。未在遊戲中測試。

## 驗證

|模型|三角形|洞深中位數|斷口最大輪廓差|其餘最大輪廓差|
|---|---:|---:|---:|---:|
|LOG1|56,560|1.550 m|基準|基準|
|LOG1m|13,997|1.550 m|14.04 cm|14.77 cm|
|LOG1f|1,978|1.550 m|20.81 cm|26.48 cm|

[量測原表](check.json) 從 BIN 解碼。斷口保留分離的裂片。以中心附近 420 條平行 X 軸射線量 X＝22 至第一個交點。輪廓以每像素 1 cm 正投影，方位每 30° 從 0° 到 150°，仰角 −30°、0°、30° 加頂視，共 19 向。含透明裁切及輪廓內洞，取雙向邊界最近距離的最大值。boundaryCm 依次為中、遠，每階先記其他部位，再記斷口。只有被末段三角面覆蓋的輪廓像素採用 20／40 cm 上限，其餘維持 15／30 cm。未測任意透視或遊戲內切換。

## 資產與重建

三階共用兩張 2048² JPG 和一張 512² 透明 PNG，合計 2,405,921 bytes。LOG1_0.jpg 為 sRGB 顏色，LOG1_n.jpg 為線性切線空間法線，LOG1_1.png 為苔絲與蕨的透明圖。載入請依 JSON 的 images 與 textures 索引，保留雙面 MASK 和 KHR_mesh_quantization 節點縮放。主材質上半部為幹身與附屬物，下半部為三階根系及斷木明暗區。paint.py 會從 Git 提交 c4042ee08 讀取已定稿的走道、蕨和層菇圖區，重建時需保留該提交。

在 map/dev/tools/fallen_log 依序執行。Python 3.12、NumPy 2.3.5、SciPy 1.17、Pillow 13、PyMCubes 0.1.6、fast-simplification 0.2.0、xatlas 0.0.11、cc、Blender 4.3.2、Node.js、three@0.128.0、Playwright、/usr/bin/chromium 與 DejaVu Sans。高模及中間圖預設放在 /tmp/log-crown，可用 LOGCACHE 指向其他暫存目錄。根系減面依版本而異，若更換工具版本請重驗根隙。

```sh
python crown.py
python bake.py
python paint.py
blender -b -t 4 --python-exit-code 1 -P build.py
python check.py
node views.cjs LOG1_tip
python pair_six.py
```
