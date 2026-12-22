# 首領動作第三版

[夜鉤猞對照圖](lynx.jpg) · [夜鉤猞 304 格影片](lynx.mp4) · [沼背獸對照圖](marsh.jpg) · [沼背獸 311 格影片](marsh.mp4)

兩段都是 60 Hz 同機位的蒙皮網格重繪。左側分別是正式站 `229604cf`、有真模型的候選 `10413e0e`，右側是本次結果。一般動作沿用 `claude/tonight@d88b9658` 的模型、地形及固定劇本。另有一段刻意重疊的壓測，使用本分支舞台，左右載入各自的戰鬥程式，黃圈為玩家。此段的邏輯座標會隨分離規則改變。片中沒有模擬玩家受傷，也沒有把鏡頭重繪當成實機錄影。

## 首領讓位與雙端驗證

第 25 格把角色放進夜鉤猞身前，第 31 格重新量到較大的身體膠囊。測第 25–47 格的水平位移除以格長，舊版峰值 51.00 m/s 包括追擊與前後兩次推離。第三版改在戰鬥結算後依身體半徑平方分攤，交疊時不再另找追擊方向。首領每格的退距上限是自己的步速乘格長，測得峰值 1.72 m/s。玩家前四格 0.42、1.25、2.08、2.92 m/s，上限 3 m/s，第 52 格殘餘重疊小於 1 mm。此為刻意重疊的測試，不能當成一般追擊速度。

玩家沿既有碰撞流程試走，避開陡降、深水、牆和遠端玩家。無路時寧可暫時重疊，不穿越障礙。未改傷害、命中時間或範圍，互推改變的位置仍會影響後續交手。兩隻劇情首領本來就各端獨立。測試使用兩個房間實例、迴路中繼及遊戲的送出函式，確認對端收到讓位後的位置、首領不寫入共享帳、灰狼仍能共用。沒有新增首領同步協定。

## 動作驗收

Blender 逐格還原蒙皮，補入轉爪軀幹與低潮撐地姿勢做權重約束，低潮換掌再平滑局部旋轉。足掌只計連續接地的格對。拉伸是肩背區域變形邊長與綁定姿勢的比值，角速突跳是相鄰兩格局部角速度的變化。高度用蒙皮頂點平均值近似。

| 60 Hz | 指定修前版本 | 第二版 c946926f | 第三版 |
|---|---:|---:|---:|
| 夜鉤猞轉爪出手最長邊倍數 | 3.19 | 2.03 | 1.96 |
| 同區邊長倍數 P99 | 1.634 | 1.358 | 1.343 |
| 沼背獸低水位角速突跳峰值（°/s） | 152.1 | 293.1 | 105.5 |
| 同段最長邊倍數 | 2.78 | 3.26 | 2.34 |
| 足掌樣本 | 61 | 81 | 81 |
| 滑移中位 / P95（mm） | 14.12 / 36.73 | 2.96 / 16.64 | 3.41 / 21.31 |
| 單格高度變化峰值（mm） | 31.2 | 40.5 | 43.7 |
| 高度二階差分峰值（mm） | 26.0 | 31.8 | 28.0 |

已看五向關鍵格與兩段影片的連續取樣。急退不再飛離黃圈，低潮換掌較柔和，但第 97 格重心起伏仍大，滑移較第二版增加。轉爪出手的改善集中在第 1238 格附近，收招最大邊長從 1.74 到 1.75 倍，局部拉伸仍可見。下方舊報表只反映第二版，不能拿來替代本輪數字。

## 合版提醒

保留有鏡頭的 `a2Rise`，模型載入後用 `const clone=()=>A2B.riseActor?.()`、`const actor=motion?motion.wildlife.prepareShore(m,tide,clone):clone()`。換掌權重只供複製登場演員，回傳後即復原戰鬥模型。整合分支尚未修改。

## 歷史報告 · 第二版 c946926f（下列影片及圖檔已更新為第三版）

影片、圖片左側使用指定版本的原動作模組，右側使用本分支。夜鉤猞用正式站 `229604cf`，沼背獸用已上真模型的 v0.19 候選 `10413e0e`。每隻各有兩份報表，版本對照與上一輪工程對照分開計算。滑移是每格的水平距離，分母為足掌接觸筆數。重心高度以所有蒙皮頂點的平均高度近似。

兩側都在同一個 Three.js 測試舞台使用相同的模型、遊戲時鐘與攝影機。主舞台取自 `claude/tonight@d88b9658`，補跑舊場景的持續強推。已核對模型與貼圖雜湊。畫面由每秒 60 格的骨架、網格、UV、材質貼圖和變形權重離線正交重繪，非正式站錄屏。坡面採用遊戲地形與水位，格線固定在地面。所有入鏡幀的邏輯座標、朝向、動作、時間、血量與命中紀錄一致。兩者都沒有執行玩家扣血。候選版與試作版抽到不同側的沼背獸倒下片段，沒有拿來作影片對照。

## 夜鉤猞

[並排影片](lynx.mp4) · [同機位對照](lynx.jpg) · [正式站動作對照](lynx-release.md) · [上一輪工程對照](lynx.md)

**與正式站 229604cf 比較**

一般飛撲收招滑移 P95 為 0.34 → 0.34 mm，近身飛撲為 250.00 → 0.59 mm。轉爪出手肩背最長邊為 3.19 → 2.03 倍。持續急退的兩段正式站足掌均沒有連續兩格合格的接觸點，不能算成零滑移，也不能直接比較 P95。試作版兩段各有 20、18 筆支撐，P95 均為 6.29 mm。

**與上一輪 c29280f1 比較**

- 在 Blender 用站姿與原骨長重做交錯後跳，支撐窗讓肩肘與膝踝分擔最後的轉向誤差。只在實際後退時進入，沒有改移速。舊場景持續以約 15.7 m/s 擠退時，兩段足掌滑移 P95 從 440.06、567.78 降至 6.29、6.29 mm。有效接觸筆數由 9、7 增至 20、18。第 366–368 格右前左後接重，第 375–377 格換邊。
- 飛撲在落地前交還原片接觸姿勢，被推時才補步。最新舞台收招 P95 在一般與近身分別由 39.98、317.58 降至 0.34、0.59 mm。轉爪用更多出手姿勢重刷 3,429 個頂點的權重，減少肩胛反扭。一般攻擊出手最長邊由 2.83 降至 2.03 倍，P99 由 1.59 降至 1.36 倍。
- 自評：一般落掌不再拖地，急退可見兩組腳掌輪流著地。強推仍像快速倒跳，急退角速度突跳從 2,024、1,900 變成 2,598 °/s。一般飛撲收招的高度二階差分由 33.52 增至 81.43 mm。轉爪仍有局部兩倍伸長，轉爪滑移沒有改善。頭肩交接的極短邊需要再修網格權重。這些風險保留給實機審，沒有把整套列為通過。
- 需要再試素材時，可用 `A heavy lynx absorbs a sudden backwards impact with two rapid alternating diagonal recovery bounds, flexing elbows, paws lifted clear between plants, hips low, then settles into a crouch. In place, no sliding.` 轉爪可試 `A lynx coils through its rib cage, leads with the shoulder blade, swipes across with the right forepaw, then brakes on the opposite foreleg. No twisting through the armpit.`

## 沼背獸

[並排影片](marsh.mp4) · [同機位對照](marsh.jpg) · [候選版動作對照](marsh-release.md) · [上一輪工程對照](marsh.md)

在 Blender 將上岸分成抓坡、換掌和後腳推進。從實際掌墊、地表斜率與連續格前移量求局部關節角，前掌離地後才往前換位。只對低潮加這段補步。後蹬改由前肘接重、收腿後 95 ms 內放開，保留後腿蹬出與回收時刻。原模型在上輪壓頭時受鼻端最低點牽動，導致整個軀幹頂高。

| 60 Hz 量測 | 候選 10413e0e | 上一輪 c29280f1 | 本輪 |
|---|---:|---:|---:|
| 低潮滑移中位 / P95（mm） | 14.12 / 36.73 | 10.94 / 42.31 | 2.96 / 16.64 |
| 低潮足掌樣本 | 61 | 95 | 81 |
| 低潮高度二階差分峰值（mm） | 25.95 | 37.80 | 31.84 |
| 低潮局部角速突跳峰值（°/s） | 152 | 152 | 293 |
| 低潮肩背最大邊長倍數 | 2.78 | 3.00 | 3.26 |
| 後蹬出手單格高度變化峰值（mm） | 17.92 | 46.16 | 17.15 |
| 後蹬出手高度二階差分峰值（mm） | 10.12 | 15.40 | 6.85 |
| 後蹬出手滑移 P95（mm） | 4.92 | 1.79 | 1.77 |
| 三水位上岸末格最大離坡誤差（mm） | 159.24 | 0.81 | 0.81 |

自評：後蹬可見前肘承重，低潮前掌換位清楚，仍有未解的坡面接觸。低潮第 93–97 格前後腿交接最急，局部拉伸與角速較高。後蹬收招滑移 P95 為 6.05 mm，較候選版 5.52 mm 高。若要求更慢、更有分量的爬坡，可試 `Heavy low-slung marsh quadruped climbs a steep muddy bank, left forepaw grips, right forepaw reaches and plants, opposite hind leg pushes uphill, weight rolls through the rib cage, tail trails in the water. Two deliberate steps, no skating, finish square on all four feet.` 後蹬可試 `A stocky quadruped braces on both forelegs, folds its elbows, kicks both hind legs backward, lowers its hindquarters under control and plants the rear feet one after the other. Keep the muzzle off the ground.`

## 重現方法

在本分支根目錄準備完整遊戲資產與測試依賴，M 指向 d88b9658 的 map 絕對路徑。使用 Bash、Node、Blender 4.3.2、Python、NumPy、SciPy、Pillow、g++、ffmpeg 與 Noto Sans CJK。以下只將重建產物寫進暫存區。

```bash
set -e
export OPENBLAS_NUM_THREADS=1
root=$PWD
work=$(mktemp -d)
lab=$root/map/dev/lab/boss_motion
for v in 01ed308be c29280f1 229604cf 10413e0e c946926f; do
  mkdir "$work/$v"
  git archive "$v" map/dev/animation | tar x -C "$work/$v"
done
cp "$M/dev/test/perf/marsh_ground.json" "$work/"
capture(){
  local v=$1 catset=$2 marshset=$3
  export BOSS_BASE=""
  if [[ $v != live ]];then export BOSS_BASE="$work/$v";fi
  if [[ -n $catset ]];then
    read -r c l x <<< "$catset"
    PACE=1 node "$lab/capture.mjs" "$work/$c" lynx "$M"
    node "$lab/capture.mjs" "$work/$l" lynx "$M"
    node "$lab/capture.mjs" "$work/$x" lynx
  fi
  if [[ -n $marshset ]];then
    read -r d m b <<< "$marshset"
    PACE=1 node "$lab/capture.mjs" "$work/$d" marsh "$M"
    node "$lab/capture.mjs" "$work/$m" marsh "$M"
    BANK=1 node "$lab/capture.mjs" "$work/$b" marsh "$M"
  fi
}
capture 01ed308be "C0 L0 X0" "D0 M0 B0"
capture c29280f1 "Cr Lr Ld" "D6 M6 B8"
capture 229604cf "CP LP XP" ""
capture 10413e0e "" "DP MP BP"
capture c946926f "Co Lo Xo" "Du Mu Bz"
capture live "C3f L3f X3f" "D3f M3f B3final"
git show 229604cf:map/dev/combat/combat.js > "$work/pre-fight"
BOSS_BASE="$work/229604cf" FIGHT="$work/pre-fight" PRESSURE=1 node "$lab/capture.mjs" "$work/YP" lynx
PRESSURE=1 node "$lab/capture.mjs" "$work/Y4" lynx
cd "$work"
for pair in "L0 lynx" "M0 marsh"; do
  read -r src name <<< "$pair"
  node --input-type=module -e "import d from '$work/c29280f1/map/dev/animation/${name}_sculpt.mjs'; console.log(JSON.stringify(d.pads))" > "$src.pads"
  blender -b --factory-startup -t 2 --python-exit-code 1 -P "$lab/bake.py" -- "$src" "${name}_sculpt.mjs"
done
for n in Cr Co CP Lr Lo LP Xo XP Ld D6 Du DP M6 Mu MP B8 Bz BP C3f B3final D3f L3f;do
  ref=${n:0:1}0
  if [[ $n == Ld ]];then ref=X0;fi
  python3 "$lab/geometry.py" "$n" "$ref"
done
for mode in "" --release;do
  python3 "$lab/report.py" lynx Co Lo . Xo $mode
  python3 "$lab/report.py" marsh Du Mu . Bz $mode
done
g++ -O3 -shared -fPIC "$lab/draw.cpp" -o draw.so
blender -b --factory-startup -t 2 --python-exit-code 1 -P "$lab/check_blender.py" -- Xo Xo-blender.npz 366 367 369 373 376 402
python3 "$lab/five.py" Xo
python3 "$lab/film.py" CP C3f . LP L3f YP Y4
python3 "$lab/film.py" DP D3f . BP B3final
```
