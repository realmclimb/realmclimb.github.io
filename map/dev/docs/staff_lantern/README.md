# ST2 進階法杖・鐵燈籠

起點為 claude/realm-gate 的 df0ba4e0。定案圖取自 claude/weapon-refs 的 4ef2a1a2 中間款。
兩版均為單一材質、單一 mesh，使用 KHR_mesh_quantization。尚未掛接遊戲。

| 檔名 | 三角面 | 顏色、切線空間法線 |
|---|---:|---|
| ST2 | 10,440 | 各 1024 × 1024 |
| ST2f | 1,532 | 各 512 × 512 |

Y 朝上，正面 +Z，軸心 X、Z 均為 0，Y 範圍 ±0.95。掛點以模型中心為原點，握把中心 Y 約 −0.1032。縮成 1.2 公尺時乘 1.2/1.9，握把中心在原點下方約 6.52 公分。保留 glTF 節點原有的量化縮放。

六根鐵條由兩段三次貝茲曲線掃出，近模保留各條的四邊倒角。水晶用硬邊六角柱和六面尖頂，亮度來自設定圖與手繪切面，沒有自發光。遠模以四角斷面保留籠身開口，省去下層小鉚釘。各版的顏色和法線由同一組分區生成。第一輪五視圖後分離上下木紋取樣，收暗鐵座並補唇邊明暗，調整琥珀尖頂的色階和切面高光。

## 材質複審

[正面等高對照](compare.jpg) 由左至右為設定圖中間款、第一版 bdd48f01e、本次修訂。渲染以杖尖到杖尾對齊 976 像素。

- 黃銅改用設定圖銅箍和尾球的分區取色，水晶座有獨立貼圖區。鐵條的長亮邊沿倒角配置，鐵座依外形畫明暗，移除金屬的雲狀雜訊。
- 近模新增 960 面於六條彎條、512 面於兩圈鉚釘。彎條沿曲線平滑著色，倒角交線保留硬邊。木身用原有截面做輕微彎曲與節眼起伏，握把與兩端不偏移。
- 相較設定圖，新版金屬磨痕較少，黃銅反光較整齊，木身節眼更明顯。遠模近看仍有折角。

## 重建

在儲存庫根目錄執行。使用 Blender 4.3.2（含 NumPy 與 Pillow）及 Python 3（NumPy、SciPy、Pillow）。原圖須先取得上述參考分支的提交。檢查圖由實際交付的 JSON、BIN 與貼圖還原，依序為正面、45°、側面、背面、燈籠近拍。

```sh
d=map/dev/docs/staff_lantern
git show 4ef2a1a2809e6794293f1ff3f2cd8ae591b751e9:map/dev/docs/weapon_refs/staffs.png > /tmp/staffs_ref.png
python3 "$d/atlas.py" /tmp/staffs_ref.png
blender -b --python-exit-code 1 -P "$d/build.py"
python3 "$d/verify.py"
blender -b --python-exit-code 1 -P "$d/inspect_staff.py" -- ST2 1420 /tmp/ST2.jpg
blender -b --python-exit-code 1 -P "$d/inspect_staff.py" -- ST2f 850 /tmp/ST2f.jpg
```

[近模五視圖](ST2.jpg) · [遠模五視圖](ST2f.jpg)
