# 首領動作複驗

本輪修前為 `c29280f1`。用 `claude/tonight@d88b9658` 的 index、戰鬥模組、測試舞台與原模型，替換顯示層進行成對回放。額外保留本分支舊舞台的急退壓測，這一組會重現最新舞台不再持續出現的強推。修後保留原招式播放器，依蓄力、出手、收招的實際時間取樣 Blender 相對骨架。支撐點由真實蒙皮的最低點集合取得。下一幀先撤回顯示層，碰撞和戰鬥系統繼續讀原骨架。沒有改 AI、傷害、位移或命中時鐘。

影片用 Three.js 戰鬥舞台逐格輸出的骨架、原網格、UV、貼圖與變形權重，以離線正交鏡頭重繪。兩側共用鏡位、速度和地面參考線，沒有各自縮放。非地圖實景，也沒有用影片插幀。只有片段之間剪接。實機仍需用正式地形、陰影及完整戰鬥特效複驗。戰鬥舞台記錄命中回呼，不執行玩家扣血，沒有以此代替傷害測試。

## 夜鉤猞

[並排影片](lynx.mp4) · [同機位對照](lynx.jpg) · [逐段與近身擠壓數字](lynx.md)

- 在 Blender 用站姿與原骨長重做交錯後跳，支撐窗讓肩肘與膝踝分擔最後的轉向誤差。只在實際後退時進入，沒有改移速。舊場景持續以約 15.7 m/s 擠退時，兩段足掌滑移 P95 從 440.06、567.78 降至 6.29、6.29 mm。有效接觸筆數由 9、7 增至 20、18。第 366–368 格右前左後接重，第 375–377 格換邊。
- 飛撲在落地前交還原片接觸姿勢，被推時才補步。最新舞台收招 P95 在一般與近身分別由 39.98、317.58 降至 0.34、0.59 mm。轉爪用更多出手姿勢重刷 3,429 個頂點的權重，減少肩胛反扭。一般攻擊出手最長邊由 2.83 降至 2.03 倍，P99 由 1.59 降至 1.36 倍。
- 自評：一般落掌不再拖地，急退可見兩組腳掌輪流著地。強推仍像快速倒跳，急退角速度突跳從 2,024、1,900 變成 2,598 °/s。一般飛撲收招的高度二階差分由 33.52 增至 81.43 mm。轉爪仍有局部兩倍伸長，轉爪滑移沒有改善。頭肩交接的極短邊需要再修網格權重。這些風險保留給實機審，沒有把整套列為通過。
- 需要再試素材時，可用 `A heavy lynx absorbs a sudden backwards impact with two rapid alternating diagonal recovery bounds, flexing elbows, paws lifted clear between plants, hips low, then settles into a crouch. In place, no sliding.` 轉爪可試 `A lynx coils through its rib cage, leads with the shoulder blade, swipes across with the right forepaw, then brakes on the opposite foreleg. No twisting through the armpit.`

## 重現方法

在有完整資產與測試依賴的工作樹執行，M 指向 d88b9658 的 map 目錄。Blender 4.3.2、NumPy、SciPy、Pillow、g++、ffmpeg 與 Noto Sans CJK。0 代表原片來源，r 代表上輪，o 代表本輪。遊戲時鐘與骨架均逐格取樣。影片每格只渲染一次，無補幀。

```bash
export OPENBLAS_NUM_THREADS=1
root=$PWD
work=$(mktemp -d)
lab=$root/map/dev/lab/boss_motion
mkdir "$work/base" "$work/prev"
git archive 01ed308be map/dev/animation | tar x -C "$work/base"
git archive c29280f1 map/dev/animation | tar x -C "$work/prev"
BOSS_BASE=$work/base node "$lab/capture.mjs" "$work/L0" lynx "$M"
BOSS_BASE=$work/base PACE=1 node "$lab/capture.mjs" "$work/C0" lynx "$M"
BOSS_BASE=$work/prev node "$lab/capture.mjs" "$work/Lr" lynx "$M"
BOSS_BASE=$work/prev PACE=1 node "$lab/capture.mjs" "$work/Cr" lynx "$M"
BOSS_BASE=$work/prev node "$lab/capture.mjs" "$work/Ld" lynx
node "$lab/capture.mjs" "$work/Lo" lynx "$M"
PACE=1 node "$lab/capture.mjs" "$work/Co" lynx "$M"
node "$lab/capture.mjs" "$work/Xo" lynx
cd "$work"
node --input-type=module -e "import d from '$work/prev/map/dev/animation/lynx_sculpt.mjs'; console.log(JSON.stringify(d.pads))" > L0.pads
blender -b --factory-startup -t 2 --python-exit-code 1 -P "$lab/bake.py" -- L0 lynx_sculpt.mjs
for n in Lr Lo Ld Xo; do python3 "$lab/geometry.py" "$n" L0; done
for n in Cr Co; do python3 "$lab/geometry.py" "$n" C0; done
python3 "$lab/report.py" lynx Co Lo . Xo
g++ -O3 -shared -fPIC "$lab/draw.cpp" -o draw.so
blender -b --factory-startup -t 2 --python-exit-code 1 -P "$lab/check_blender.py" -- Xo Xo-blender.npz 366 367 369 373 376 402
python3 "$lab/five.py" Xo
python3 "$lab/film.py" Cr Co . Lr Lo Ld Xo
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
