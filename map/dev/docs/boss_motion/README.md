# 首領動作複驗

以 `fa3079cc` 納入 `2977bbb` 後的 `01ed308be` 為修前。修後保留原招式播放器，依蓄力、出手、收招的實際時間取樣 Blender 相對骨架。支撐點由真實蒙皮的最低點集合取得。下一幀先撤回顯示層，碰撞和戰鬥系統繼續讀原骨架。沒有改 AI、傷害、位移或命中時鐘。

影片用 Three.js 戰鬥舞台逐格輸出的骨架、原網格、UV、貼圖與變形權重，以離線正交鏡頭重繪。兩側共用鏡位、速度和地面參考線，沒有各自縮放。非地圖實景，也沒有用影片插幀。只有片段之間剪接。實機仍需用正式地形、陰影及完整戰鬥特效複驗。戰鬥舞台記錄命中回呼，不執行玩家扣血，沒有以此代替傷害測試。

## 夜鉤猞

[並排影片](lynx.mp4) · [同機位對照](lynx.jpg) · [逐段與近身擠壓數字](lynx.md)

- 重新分配 3,699 個頂點的權重。肩胛與胸廓交界在原四根影響骨內修，沒有改外形比例。登場右掌先接重，左掌跟進，轉身爪擊先扭胸再帶出爪。前突與飛撲分開調整收腿和腕部。行走、煞停、轉身、對峙、受擊、失衡和死亡分別烘焙。
- 逐格表有明顯取捨。一般回放走路與轉向的滑移尾端下降，但全段中位數升高。飛撲剛落地和快速轉爪時，支撐爪仍有點滑。登場最低點由地下 122 mm 改到地上 2 mm，接地瞬間高度二階差分略增。近身擠壓下，碰撞會把身體以 15.74 m/s 推退，腳仍趕不上，這一項不算過。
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
