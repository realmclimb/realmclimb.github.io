# LOG1 巨倒木｜第三輪外形稿

[第二版與本輪同機位對照](geometry.jpg) · [根幹交界](LOG1_detail-shoulder.jpg) · [走道側邊](LOG1_detail-lip.jpg) · [斷面](LOG1_detail-end.jpg)

沿用 a40ebcdfb 的三張貼圖。本次只處理外形。橘棕根色、密集木紋、亮稜與斷木材質留待製作人表面圖到位後一起換，舊法線亦尚未配合新根筋重烘。

* 在三階共用的根系原始座標上，按方向與距離延伸根筋、收窄肩部，再扭向樹皮。從 X = −22 向幹身內量，近、中、遠模的根系網格分別延伸 7.314、7.284、7.184 m，含收進幹身內的末端。
* 保持 2.6 m 寬的磨平走面。近模兩側翻起的樹皮稜線高 5.29～11.99 cm，苔與薄樹皮局部覆上邊緣。原走面峰谷差 2.48 cm，計入邊緣覆蓋物後最高點為 +1.57 cm。碰撞表的 top 是走面，另記 rimTop 為同截面含外緣的主幹最高點。
* 木條基部厚度增加 30%，切口增設撕裂和端面，內側封口採平面投影，避免放射紋。上層木條根部收低，伸進走道範圍的部分最高為 −3.47 cm。

[根盤放大對照](pair-roots.jpg) · [斷口放大對照](pair-break.jpg) · [合圖](comparison.jpg) · [原始設定](ref.jpg)

[正面](LOG1-front.jpg) · [背面](LOG1-back.jpg) · [根盤](LOG1-roots.jpg) · [斷口](LOG1-break.jpg) · [走道](LOG1-path.jpg) · [底面](LOG1-below.jpg)

## 第二版基礎造形與自評

保留第一版主幹、磨平走道與原有木紋。原本的彎管、端部環和錐刺已換成以下做法。

* 根盤用 13 條主根及分叉、側根和跨過空腔的木筋，共 34 條曲線。每條 96 段，沿弧長收細。把根部幹材、根系和腔壁放進同一個 6 cm 體素場，沿曲線加入扭轉木筋與槽紋。根腔往幹內凹進，內壁有縱向木筋。高模 231,292 面，減面後逐階展 UV，從高模取樣法線、凹處遮蔭和木紋。
* 斷口分四層，由上往下 9、10、9、8 片。木片兩側逐漸收窄，末端斜斷。外皮另有交錯的剝離尖片，走道外緣也沿木理裂開。
* 兩側共 36 叢苔，厚度由 6 至 20 cm 的隆起量控制，邊緣收回樹皮並加透明垂絲。三組層菇各三片，有深色菌蓋、淺色邊唇與下緣。兩支枝樁改用不等高裂尖。
* 第一次放大看，仍能一眼認出規律重複的根鉤和木片。後續重排粗根交叉順序，增加跨腔主筋、加深木片底部與側面色差、打散走道斷邊。最後並排看，接頭已不顯眼，根腔和斷層都有前後關係。與定稿相比，根部木紋仍較密、幾片斷木的末端較薄，遠模近看有稜角。對照視角由圖面估計，定稿無相機參數。

## 量測

|模型|三角形，含透明卡|走道峰谷差|對近模最大輪廓差|
|---|---:|---:|---:|
|LOG1|57,229|2.48 cm|基準|
|LOG1m|13,994|2.15 cm|14.04 cm|
|LOG1f|1,999|0 cm|26.48 cm|

[量測原表](check.json) 從交付的 BIN 重新解碼，含節點縮放、UV 與透明圖。走道檢查用 XZ 矩形裁切所有三角形。輪廓用每像素 1 cm 的正投影，方位每 30° 從 0° 到 150°，仰角 −30°、0°、30° 加頂視，共 19 向。含透明裁切和根間小洞。boundaryCm 依次為近對中、近對遠，取邊界像素中心雙向最近距離的最大值。限這 19 個抽樣方向，未涵蓋任意透視或遊戲內動態切換。

[碰撞資料](collision.json) 用公尺，Y 向上，原點為走道中心。幹身 X −22 至 +22。Z ±1.30 m 是走道，兩支樁的最小 |Z| 1.227 m。近模根盤外伸 4.885 m，含尖端高 10.06 m、寬 9.47 m。斷口外伸 3.054 m。barrel 是每 2 m 一筆的主幹截面，left、right 為 Z 極值，top、bottom 為 Y 極值。rootAABB 將上方左右肩部分開，min、max 依 XYZ 排列，未加角色半徑。根盒只供粗篩，空腔及根隙內仍要查三角面。未接遊戲或實測角色通行。

## 資產與重建

三階共用兩張 2048² JPG 和一張 512² 透明 PNG，合計 1,931,381 bytes。LOG1_0.jpg 為 sRGB 顏色，LOG1_n.jpg 為線性切線空間法線，LOG1_1.png 為苔絲與蕨的透明圖。載入請依 JSON 的 images 與 textures 索引，保留雙面 MASK 和 KHR_mesh_quantization 節點縮放。主材質左上象限保留樹幹圖集，其他三區各給一階根系。

在 map/dev/tools/fallen_log 依序執行。Python 3.12、NumPy 2.3.5、SciPy 1.17、Pillow 13、PyMCubes 0.1.6、fast-simplification 0.2.0、xatlas 0.0.11、cc、Blender 4.3.2、Node.js、three@0.128.0、Playwright、/usr/bin/chromium 與 DejaVu Sans。高模及中間圖預設放在 /tmp/log-crown，可用 LOGCACHE 指向其他暫存目錄。根系減面依版本而異，若更換工具版本請重驗根隙。

```sh
python crown.py
python bake.py
python paint.py
blender -b -t 4 --python-exit-code 1 -P build.py
python check.py
node views.cjs LOG1 LOG1m LOG1f LOG1_detail
python pair.py
```

要重建外形對照，可將 a40ebcdfb 的 LOG1.json、LOG1.bin 及三張圖集另放於暫存目錄，以 LOGASSET 指向該處執行 `node views.cjs LOG1_detail`。然後在目前版本執行 `python compare_geometry.py 舊版暫存目錄`。此對照的三組視角固定，未調整兩版燈光。
