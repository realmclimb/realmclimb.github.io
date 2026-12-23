# 水道石牆段 · Astra

[四角度檢查圖](wall.jpg) 由 Blender Cycles 回讀 CWA 的量化頂點、索引、UV 和兩張 JPEG 渲染。上排看正面與背面，下排看負 X 端、正 X 端和縴道。兩個距離級別可以直接共用座標與貼圖。

| 檔案 | 三角形 | 材質 | 縴道高差 |
|---|---:|---:|---:|
| [CWA.json](../../../m/CWA.json) | 14,894 | 1 | 17.84 mm |
| [CWAf.json](../../../m/CWAf.json) | 2,304 | 1 | 17.98 mm |

以公尺為單位，Y 向上，正面 +Z。原點在底面中心。牆身標稱 9.40 × 2.62 m，石面有敲角、浮雕與苔塊。含每邊 0.13 m 出挑的蓋石，量化後外框寬 9.660、高 4.8499、厚 2.880 m。相連排放時注意蓋石的長度。遊戲端請保留原比例。

四個立面分層砌石，斜裂分塊，捲紋依中線和寬度放樣。綠苔依原畫色域取點生成凸塊。三列蓋石的頂面用原畫灰石局部重組。兩級皆為 glTF 2.0、KHR_mesh_quantization、內嵌幾何，共用 [2048 色圖](../../../m/CWA_c.jpg) 和 [1024 切線法線圖](../../../m/CWA_n.jpg)。法線補細紋，主要稜線由網格形成。投影保留原畫明暗，逆光時仍能看到筆繪高光。

## 重跑

從專案根目錄執行。Blender 4.3.2 的 Python 需有 NumPy、SciPy 和 Pillow。獨立檢查用 Python 3.10 以上、NumPy 和 Pillow。原圖取自 claude/canal-wall 的 ca746242，只讀指定 PNG。

```sh
d=map/dev/docs/canal_wall_astra
git show ca746242:map/dev/docs/canal_wall/art.png > /tmp/cwa-art.png
blender -b --python-exit-code 1 -P "$d/build.py" -- /tmp/cwa-art.png
python3 "$d/verify.py"
blender -b --python-exit-code 1 -P "$d/inspect_wall.py" -- CWA 1280 /tmp/cwa-wall.jpg
```

驗證從最終檔案解碼，每 1 cm 向下取最上層朝上三角形，覆蓋牆身上方 9.40 × 2.62 m，共 247,483 個點。檢查範圍不含外挑滴水邊。本分支只交付資產，未接入地圖或改碰撞。
