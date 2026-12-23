# VN1 鐵礦脈

[正面](compare-front.jpg) · [背面](compare-back.jpg) · [左側](compare-left.jpg) · [右側](compare-right.jpg) · [採空](compare-empty.jpg) · [夜間](night.jpg) · [掉落物](compare-pickup.jpg)

使用 [ref.jpg](ref.jpg) 的滿礦與採空圖描出分支、岩脊和局部取色，參照 [stone.jpg](stone.jpg) 補背面及側面。原畫沒有背面，背面並排圖左欄只作材質參考。左右兩側共用定稿唯一的側視圖。地面為檢查用遮板，沒有草或土坡網格。

* Y 朝上，正面 +Z。原點放在地表中心，岩體包圍盒從 (−1.6, −0.8, −0.95) 到 (1.6, 1.55, 0.95) m，包含埋入地下的 80 cm。
* 同階兩件共用變換。近、中、遠分別載入 VN1／VN1o、VN1m／VN1om、VN1f／VN1of，採空只隱藏後者。VN1p 寬 25 cm，584 三角形。模型用外接 BIN 的 glTF JSON，讀取 KHR_mesh_quantization 及節點縮放。
* 共用 1024² 的 VN1_0.jpg、VN1_n.jpg、VN1_mr.jpg，合計 579,234 bytes。顏色為 sRGB，法線及材質資料為線性。G 為粗糙度，B 為金屬度，沒有自發光。使用 Three.js GLTFLoader 的標準材質算圖，尚未接入遊戲。
* [collision.json](collision.json) 單位 m，欄位為 minX、minY、minZ、maxX、maxY、maxZ。VN1 的 1,355 盒常駐，VN1o 的 198 盒與礦瘤一起停用。不含半徑。建議先以總包圍盒、分區或空間索引篩選。盒數多，尚未實測遊戲內耗時。
* 碰撞依近模逐三角面與格子作分離軸檢查，封閉內部填實，合併後再驗格子聯集。每個邊界格與模型相交，格對角線 7.68 cm。這是近模實心占用的外擴上限，未保證小於格距的凹縫均能通行。中遠模用於顯示。
* [量測](metrics.json) 從輸出 BIN 驗證封閉邊及面數。每階在九個礦瘤中心以 +Z 為正量測，相對未刻槽的斜面，記錄 X、Y、基準 Z、凹深和凸高，單位 m。斜面以原畫高度座標定義於 form.py 的 datum，經 mesh.py 的縮放與平移。三階合計深 18.00～22.14 cm，凸 6.26～11.35 cm。這是中心值，邊緣自然收回。profileDelta 是各主軸正投影每 1 mm 掃描的外緣增量，三階均為 0。斜視會看見礦瘤凸出，未驗所有透視機位。
* 與定稿相比，兩側礦瘤被外側岩塊擋得較多，背面裂隙形狀來自自行補畫的走向。低模會捨去部分細稜。

## 重建

在 map/dev/tools/iron_vein 使用 Python、NumPy、SciPy、Pillow、fast-simplification、Blender 4.3.2、Node.js、three@0.128.0、Playwright、Chromium、DejaVu Sans。暫存資料寫入 /tmp/vn1。

```sh
python mesh.py
python bake_vein.py
blender -b -t 3 --python-exit-code 1 -P export.py
python verify.py
node views.cjs
python plates.py
```
