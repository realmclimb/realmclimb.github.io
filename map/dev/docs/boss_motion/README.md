# 首領動作複驗

以 `fa3079cc` 納入 `2977bbb` 後的 `01ed308be` 為修前。修後保留原招式播放器，依蓄力、出手、收招的實際時間取樣 Blender 相對骨架。支撐點由真實蒙皮的最低點集合取得。下一幀先撤回顯示層，碰撞和戰鬥系統繼續讀原骨架。沒有改 AI、傷害、位移或命中時鐘。

影片用 Three.js 戰鬥舞台逐格輸出的骨架、原網格、UV、貼圖與變形權重，以離線正交鏡頭重繪。兩側共用鏡位、速度和地面參考線，沒有各自縮放。非地圖實景，也沒有用影片插幀。只有片段之間剪接。實機仍需用正式地形、陰影及完整戰鬥特效複驗。戰鬥舞台記錄命中回呼，不執行玩家扣血，沒有以此代替傷害測試。

## 夜鉤猞

[並排影片](lynx.mp4) · [同機位對照](lynx.jpg) · [逐段與近身擠壓數字](lynx.md)

- 重新分配 3,699 個頂點的權重。肩胛與胸廓交界在原四根影響骨內修，沒有改外形比例。登場右掌先接重，左掌跟進，轉身爪擊先扭胸再帶出爪。前突與飛撲分開調整收腿和腕部。行走、煞停、轉身、對峙、受擊、失衡和死亡分別烘焙。
- 逐格表有明顯取捨。一般回放走路與轉向的滑移尾端下降，但全段中位數升高。一般回放飛撲收招的滑移 P95 從 0.40 升到 10.73 mm。轉爪出手的肩背邊長峰值由 2.78 升到 2.84 倍，仍需修。登場最低點由地下 122 mm 改到地上 2 mm，接地瞬間高度二階差分略增。近身擠壓的 P95 在第一輪由 114.28 增至 139.11 mm，第二輪加大急退足掌追蹤角度後降到 93.90 mm。但測試中碰撞能以 15.74 m/s 連續推退首領，停步段個別腳掌仍明顯跟不上。這一項不算過。
- 建議補素材的優先段落是負重後撤接急轉、飛撲落掌後的連續煞停。另有局部肩背短邊拉長，若要再降低峰值需檢查 Meshy 的肩胛綁定與拓撲，僅換動作不保證解決。

## 重現方法

在具有遊戲資產與測試依賴的工作樹根執行。Blender 4.3.2、Python 3 及 NumPy、SciPy、Pillow，另需 g++、ffmpeg 與 Noto Sans CJK。記錄檔留在暫存區。

```bash
export OPENBLAS_NUM_THREADS=1
root=$PWD
work=$(mktemp -d)
lab=$root/map/dev/lab/boss_motion
mkdir "$work/base"
git archive 01ed308be map/dev/animation | tar x -C "$work/base"
BOSS_BASE=$work/base node "$lab/capture.mjs" "$work/L0" lynx
BOSS_BASE=$work/base PACE=1 node "$lab/capture.mjs" "$work/C0" lynx
node "$lab/capture.mjs" "$work/La" lynx
PACE=1 node "$lab/capture.mjs" "$work/Ca" lynx
cd "$work"
python3 "$lab/pads.py" L0
blender -b --factory-startup -t 2 --python-exit-code 1 -P "$lab/bake.py" -- L0 lynx_sculpt.mjs
for n in L0 La C0 Ca; do python3 "$lab/geometry.py" "$n" "${n:0:1}0"; done
python3 "$lab/report.py" lynx Ca La .
g++ -O3 -shared -fPIC "$lab/draw.cpp" -o draw.so
blender -b --factory-startup -t 2 --python-exit-code 1 -P "$lab/check_blender.py" -- Ca Ca-blender.npz 35 624 1131 1236 1352
python3 "$lab/five.py" Ca
python3 "$lab/film.py" C0 Ca .
```

## 沼背獸

[並排影片](marsh.mp4) · [同機位對照](marsh.jpg) · [戰鬥、近身擠壓、三潮位逐段表](marsh.md)

**整合注意**　指定的兩個基底只有野豬替身。這個分支不含正式沼背獸模型和任務程式。沼背獸對照採用 `claude/tonight` 的 `767eade7` 測試舞台、真實 `g/marsh.json`、`g/marsh_moves.json`、`dev/game/marsh_*.mjs`，兩側只切換本分支的動作模組。整合進含真模型的分支時，請保留有運鏡版的 `a2Rise`，在建立 `A2B.riseActor()` 之前保留本次的 `motion?.wildlife.prepareShore(m,tide)`。保留傳入 `wildlife.show` 的第六個參數 `bossStage`。實際攝影機與水面著色未納入本次複驗。

- 以 Blender 重建 67 骨的蒙皮，修 1,652 個頂點的影響權重。衝撞收腿時以兩節 IK 保持掌面角度，實際前進停止就卸力。甩尾先轉尾根，尾梢延後，頸部反向平衡。後蹬時兩後腿錯開出力。上岸左右前掌輪流抓坡，再依低、中、高水位的真實三角坡面，解出四掌接地的最後姿勢。上岸表只計同一次上岸的相鄰格，不計不同潮位之間的重設。
- 三潮位末格最大足底誤差由 159.24 降至 0.81 mm。低水位滑移 P95、上岸皮膚局部伸長仍升高。衝撞出手滑移 P95 由 328.55 降至 15.06 mm，部分原因是跨步時足掌已離地，支撐樣本從 91 降至 31。收腿的局部角速突跳提高，後蹬的單格高度變化也較大。要再改善可試 Meshy 的「低伏短衝接雙前掌煞停」「前爪抓陡坡，後足輪流蹬岸」與「雙前肢承重後蹬」，需保留現有出手拍與根位移。

從上述工作樹根，將含正式模型和測試舞台的 map 絕對路徑指定為 `M`，沿用上方的 `work`、`lab`。

```bash
cd "$root"
cp "$M/dev/test/perf/marsh_ground.json" "$work/"
BOSS_BASE=$work/base node "$lab/capture.mjs" "$work/M0" marsh "$M"
BOSS_BASE=$work/base PACE=1 node "$lab/capture.mjs" "$work/D0" marsh "$M"
BOSS_BASE=$work/base BANK=1 node "$lab/capture.mjs" "$work/B0" marsh "$M"
node "$lab/capture.mjs" "$work/M6" marsh "$M"
PACE=1 node "$lab/capture.mjs" "$work/D6" marsh "$M"
BANK=1 node "$lab/capture.mjs" "$work/B8" marsh "$M"
cd "$work"
python3 "$lab/pads.py" M0
blender -b --factory-startup -t 2 --python-exit-code 1 -P "$lab/bake.py" -- M0 marsh_sculpt.mjs
for n in M0 M6 D0 D6 B0 B8; do python3 "$lab/geometry.py" "$n" "${n:0:1}0"; done
python3 "$lab/report.py" marsh D6 M6 . B8
python3 "$lab/film.py" D0 D6 . B8
```
