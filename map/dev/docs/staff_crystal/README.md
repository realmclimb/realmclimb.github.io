# ST3 高階法杖・水晶矛尖

起點為 claude/realm-gate 的 b2915cfa1，參考 claude/weapon-refs 的 f45e17503 右款。尚未接入遊戲。
[原圖與成品等高對照](compare.jpg) · [近模五視圖](ST3.jpg) · [遠模五視圖](ST3f.jpg)

| 檔名 | 杖身 | 布條 | 羽毛 | 三角面合計 | 顏色、法線各一張 |
|---|---:|---:|---:|---:|---|
| ST3 | 8,104 | 1,152 | 1,714 | 10,970 | 1024 × 1024 |
| ST3f | 1,214 | 140 | 196 | 1,550 | 512 × 512 |

## 掛接與飄動

模型中心為原點，正面 +Z，Y 軸範圍 ±0.95。握把中心 Y 約 −0.10057。下表是兩版共用的模型空間頂端掛點，已寫入各節點的 translation；各自的局部原點為 (0, 0, 0)。

| 節點 | X | Y | Z |
|---|---:|---:|---:|
| Staff | 0 | 0 | 0 |
| Pennant | −0.021480 | 0.407143 | 0.038117 |
| Feather | 0.027338 | 0.403237 | 0.050771 |

以整個 glTF scene 為單位掛接和縮放，遊戲目標全長 1.2 公尺，倍率 1.2/1.9。三個 mesh 共用材質，各節點保留各自的 KHR_mesh_quantization 解碼縮放。用 getObjectByName 取得 Pennant 和 Feather 後可直接改局部旋轉；繩結固定在 Staff 上。已測兩版各旋轉 0.1 弧度時的頂端座標，未製作飄動動畫。

三根水晶各有獨立實體、平直切面及尖頂，顏色取自定稿。黃銅和木身沿用 ST2 第二版做法。藍布雙面封邊，依原圖取浪紋，褶皺與破邊由網格形成。羽片有彎曲、厚度、缺口及獨立造型的羽軸，合在同一個 Feather mesh。遠模省略下圈小鉚釘，羽緣和布尾簡化。與原圖相比，銅件磨痕較少，羽尖較圓。

## 重建

從儲存庫根目錄執行。需要 Blender 4.3.2（含 NumPy、Pillow），Python 3 環境需 NumPy、SciPy、Pillow。材質、驗證與實際交付緩衝區的渲染腳本均放在本目錄。

```sh
d=map/dev/docs/staff_crystal
git show f45e17503f8deaf86c27cf6430ea37b35fd33f78:map/dev/docs/weapon_refs/staffs.png > /tmp/staffs_crystal.png
python3 "$d/atlas.py" /tmp/staffs_crystal.png
blender -b --python-exit-code 1 -P "$d/build.py"
python3 "$d/verify.py"
blender -b --python-exit-code 1 -P "$d/inspect_staff.py" -- ST3 1420 /tmp/ST3.jpg
blender -b --python-exit-code 1 -P "$d/inspect_staff.py" -- ST3f 940 /tmp/ST3f.jpg
```
