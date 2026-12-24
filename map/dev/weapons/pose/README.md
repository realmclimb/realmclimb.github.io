# 五套武器的姿勢：在 Blender 重擺

以前的做法是把演練台錄到的手臂角度硬套到遊戲身體上，再用程式追握點，結果手腕折到 90～130 度、手肘往前彎。
現在的做法：身體和手臂都以**遊戲自己的動作**為底，只改該改的關節，擺完每格檢查。

## 流程
1. 錄影（需瀏覽器，要排隊；先把 `map/m` 接上）
   `flock /tmp/rc_browser.lock python3 capture.py 錄影目錄 gs sh tw bo st --sex=m`（女生 `--sex=f`，各約 5 分鐘）
   `flock /tmp/rc_browser.lock python3 capture.py 錄影目錄 --clips --sex=m`（實際打出每一招，再把每個片段單獨錄一次）
2. 擺姿勢：改 `plan_<武器>.py`。一套武器一個檔，彼此不相干，可以分給不同人。
3. 出圖自己看：`look.sh 錄影目錄 圖.jpg gsm up:MH_A1:0,0.376,0.8 dn:MH_WALK:0.25`
   武器體型＝武器代號＋m／f；`up:`＝拿在手上、`dn:`＝收起、`draw`＝拔收；冒號後面是 0～1 的時間。
   `V=前,左前,右前,後 S=330,410` 換視角與大小；`CLOAK=1` 穿披肩。會同時列出超出人體範圍的關節與三角面相交數。
4. 匯出：`bake.py 錄影目錄 gs --check` → `../<武器><體型>.bin` 與 `../../animation/weapon_tracks.mjs`（只動自己那一格）。
   `--check` 逐格查關節角度與穿插，寫到 `錄影目錄/check_<武器體型>.csv`；`--only=up:MH_A1` 只重算一段。
   設定檔要有 `GEAR`、`HAND`（握在哪隻手，None＝不握），`HELD` 選填（沒有專門擺的動作時的握法），`STOW` 選填（收起位置微調）。
   沒列在 `STATES` 的動作，遊戲會照原動作播手臂、武器用預設握法跟著手，不必每一招都擺。
   共用機器：`flock /tmp/rc_heavy.lock` 排隊再跑。

Blender 的 Python：`/home/claude/bl/v/bin/python`（bpy 5.3.1）。沒有顯示卡，用 Cycles 小圖，一張約 1 秒，記憶體約 1 GB。

## 檔案
- `capture.mjs／.py` 錄影。`rig.py` 建模型與出圖。`arm.py` 人體關節角度 ↔ 骨頭矩陣。
- `engine.py` 取動作、`solve`／`best` 反向運動學、`Body` 避開身體、`Check` 穿插檢查。
- `plan_*.py` 每套武器怎麼拿。`STATES` 列出要擺的狀態，`pose()` 回傳每格的骨架、武器位置、手指握緊程度。

## 關節角度（arm.py）
φ 前擺、a 外展、r 上臂內旋、b 肘彎、p 旋前（拇指轉向身體）、d 尺偏（刀尖往下）、e 掌屈。
`LIMIT` 是日常姿勢的上限；舉過頭的招式肩膀可放寬，但肘彎 0～145、尺偏 -20～38、掌屈 ±60 不能放寬。

## 規則
- 命中時刻、位移、傷害都不碰：時間軸就是遊戲片段的時間。
- 不要改胸椎與待機小動作（Astra 負責）。
- 相交數裡手掌（handL／handR）是正常握柄；武器碰到 trunk、head、leg、另一隻手臂才要處理。

### 雙刀獨立試作

- 基底是 `47372bff`，用 `capture.py` 錄製舊版雙刀的男女骨架與蒙皮。Blender 內執行 `bake.py 資料夾 tw --check`，再用 `look.py 資料夾 twm up:Idle:0 up:MH_RUN:.145 up:MH_A1:.376 draw:.36` 看前後左右與上方。女生改成 `twf`，加上 `CLOAK=1` 看狼披肩。核對快取時記得同步 `stamp.py`。
- `plan_tw.py` 用大腿與小腿原長求待機腳踝位置，走、跑以實際膝蓋相位反向擺臂。跑步用脊椎前傾和頸部補償。雙刀握把在掌內傾斜 26°，手指包覆的方向也跟著旋轉，腕關節另計。三連擊直接沿用 0.188、0.260、0.336 秒。拔收共用一段，前後在進度 0.36 使用同一個胸骨相對握點。
- `?weapons=1` 進入裝備欄切到雙刀。待機、交戰待機、前進、按 Shift 跑、三連、格擋與收刀分別核對。持刀待機在脫戰、刀還未收回時出現。跑步的正面檢查刀尖與眼睛是否重疊，側面在步相 0.145 起每隔 1/8 週期看一次。
- `weapon_joints.test.mjs` 讀實際二進位檔，含格間四元數內插，檢查兩側尺偏、掌屈、肘角與掌內掛點。匯出器原始的 `--check` 排除握刀手，不能拿來證明手指完全沒有接觸刀柄。兩組結果請分開看。

## 男角雙手握雙手劍（astra/great-sword）

先按步驟 1 擷取男角 gs 與 clips。從本目錄執行下列指令，用這個入口取代一般的 bake.py。需要 Blender 可匯入 NumPy、SciPy，並有 C++17 編譯器。求解器只在匯出時編譯到暫存目錄。

```sh
OPENBLAS_NUM_THREADS=1 blender -b --factory-startup --python-exit-code 1 --python-expr "import sys,os,runpy; sys.path.insert(0,os.getcwd()); sys.argv=sys.argv[sys.argv.index('--')+1:]; runpy.run_path(sys.argv[0],run_name='__main__')" -- bake_pair.py /path/to/capture
python3 ../../build/stamp.py
node --test ../../test/hero/great_sword.test.mjs
```

- gs_pair.py 依遊戲動作的身體姿勢編排雙臂。右手靠護手，左手往柄尾 142 mm。拔劍先由右手抽出，左手接住柄尾，收劍反向。跑步換邊用獨立 25 格，停步或中途反向沿同一段退回。
- gs_contact.py 用 Blender BVH 檢查 276 格擷取姿勢與身體、腿、手臂、頭部附件和披肩。手掌握柄區不列入。這是抽樣檢查，沒有涵蓋每種髮型或每一種片段中斷。
- 播放時依遊戲片段原時間取樣。掌屈與尺偏限制在 20 度內，雙手閉合時再以鎖骨與上臂修正插值造成的握點分離。測試使用男角骨長，涵蓋 30、60、120 fps。其他武器無 pivot 段，不套此修正。
- ../great_sword/ 使用遊戲武器試用模式、原角色材質與場景，固定鏡位和晴天，低畫質關陰影方便看輪廓。六視角依序為正面、斜前、側面、背面、另一側、另一斜前。run-eight.jpg 自第 0 格起每 1/8 圈拍一格。

## 合併後的現況（claude/weapon-poses）
- 雙刀 `plan_tw.py`：站、走是 Claude 版，跑、戰鬥待機、三連、格擋、拔收是 Astra 版。腰腿差值接在 .bin 檔尾，在貼地之前套用。其餘動作（劍技、重擊、踢擊、受擊、翻滾、閃步、側移、跳、施法、倒地）由 `tw_more.py 錄影目錄 m f` 接在後面，bake.py 重跑後要再跑一次。
- 雙手劍只有一套（製作人 12-23 決定）：待機、走路單手扛肩，跑步兩手拖在右後，出招、格擋、戰鬥架勢兩手握在身前。
  重烘順序：`bake_pair.py`（兩手握的基本段）→ `gs_carry.py 錄影目錄 m f`（其餘招式）→ `gs_carry.py 錄影目錄 m f --one`（合成單一版本：扛肩站走、舉劍、扛肩 ↔ 拖劍）。只改幾招用 `--add=MH_JUMP,…`，只補軀幹與兩腿位置用 `--torso`。
- 三段路：`lift`（身前 ↔ 肩上）、`pivot`（身前 ↔ 右後）、`sling`（肩上 ↔ 右後）。sling 是把前兩段在中途併成一條弧，因為右前臂轉不過去，不能從肩後直接往下放；播放器的 `hop` 用同一組數字換算，改了 `sling()` 的參數要一起改。
- 切換動作：`weapon_play.mjs` 的 `survey` 先試走幾條路，挑不碰頭、軀幹、手臂、腿而且轉得少的；`tracks.torso` 是每個動作切入 0.13 秒後軀幹與兩腿在胸口座標的位置。`spare`（雙手劍）、`spread`（雙刀）在最後把武器從頭、腿旁邊挪開一點。

## 劍盾、弓、法杖（claude/weapon-poses2）
- 擺法：`plan_sh.py`、`plan_bo.py`、`plan_st.py`，共用 `aid.py`；求解用 `fast.c`／`fast.py`（單臂，一次約 0.4 毫秒，整段一起選路，手肘不會中途翻到另一邊）。
- 手腕一律在正負 22 度內（`WRIST`）。原動作有幾招前臂擰超過 150 度，這幾招的掌心路線自己畫（`OWN`、`AIM`、`SHOT`），命中時刻不變（`HIT`）。
- 播放時的接觸在 `../../animation/weapon_hold.mjs`：弓弦中點＝箭尾＝指腹、左手沿杖身滑握。盾背皮件 `weapon_strap.mjs`、弦與箭 `weapon_bow.mjs`。改尺寸時和 plan 檔開頭的數字一起改。
- 切換動作時，`weapon_hold.mjs` 的 `clear()` 每格量武器離腿、腰、胸、頭、另一隻手多遠，把整條手臂連武器繞肩膀轉開。盾板另外算：腿一定要在盾的背面。上一格讓開的那一側會延續，不會忽左忽右。
- 直接過去會掃過頭的幾組，`weapon_play.mjs` 的 `VIA` 指定中途先經過哪個姿勢。
- 拄杖 `plant()`：杖尾著地的時段釘在世界座標同一點（含高度）。
- 跑步跳斬（`MH_JUMP`）身體會自轉，`OWN` 的路線座標跟著胸口轉（`route(..., spin=True)`）。
- 流程（錄影目錄用 `capture.py` 的輸出）：
  1. `node parts.mjs 原錄影 新錄影 sh|bo|st` 把皮件、箭、收細的握柄換進錄影檔。
  2. `solve.py 錄影目錄 暫存 shm [狀態…]` 求解並列出手腕角度、轉速、穿插；`CLOAK=1` 加查披肩。`quick.py` 快速出圖，`paths.py` 查路線急折。
  3. `bake.py 錄影目錄 sh bo st` 匯出。
  4. `node replay.mjs 錄影目錄 shm 前綴 --tour` → `verify.py 蒙皮目錄 前綴 shm`：用遊戲真正載入的檔案逐格重播（含交接、拔收）再總檢查，**不合格結束碼是 1，交件前一定要六套（法杖三款）全過**。門檻只有這一組：穿插不超過 0.5 公分（身體、頭髮、披肩、另一件武器都算，手只豁免真的握著的掌心區）；每秒 60 格時手與武器相對胸口單格不超過 35 度；握緊時掌心離杖軸不超過 3 公分；拉弦時箭尾、手指離弦不超過 0.5 公分。
  5. 交叉切換：`node cross.mjs 錄影目錄 shm 前綴 nil 動作,…`（輸出名不帶 .json）→ 一樣用 `verify.py` 看，門檻相同。
  6. `reel.py 輸出.mp4 sh m --keep` 實機短片，`board.py` 拼對照圖。

- 重烘順序：`bake.py` → `tuck.mjs`（讓開量烘進姿勢）→ `evenly.py`（單列突轉抹平）→ `stamp.py`，之後重跑 `replay.mjs --tour`＋`jerk.py`＋`touch.py`。手腕不可往回推，會超過 23 度。
- 換動作改路 `VIA`：直接過去會碰身體時，中途先經過另一個姿勢。鍵是「武器＋舊段>新段」，男女要一起試，挑兩邊都不碰、武器單格轉得少的。
- 讓開量在換動作時接著延續：`weapon_hold.mjs` 的 `handover()` 先從交接差距扣掉它，不扣會疊兩次。每格最多比上一格多轉 `SPURT`。
- 背著的武器用 `rack()` 傾斜讓頭、讓腳：上端碰頭就繞下端轉，下端碰腳就繞上端轉；不要整組平移，會飄離背後。跑步的掛法寫在 `dn:MH_RUN`。
- `cross.mjs` 的輸出檔名不帶 `.json` 時，改寫成 `touch.py` 讀得懂的格式；`MORE=1` 多十種起點，`PAIRS=一刀收招→MH_SPIN,…` 只跑指定的組。
- 查手與武器之前先跑 `node palms.mjs 錄影目錄/shm.json.gz …`：把遊戲裡張開、握緊兩份手的頂點存進錄影檔，`touch.py` 照每格的握緊程度算出真正的手。沒跑會停下來。（錄影檔的手只有錄下那一刻的形狀、指骨也沒彎，拿來量握柄整套會多出 0.9 公分的假穿插。）
- 拔收要從各種步相都試：實錄每種只有一個相位，玩家按下去的時機是任意的。盾、弓在跑步時手要到「跑步的背法」那裡去握（`weapon_play.mjs` 的 `carry`），兩臂抬開量 `WIDE` 男女一起試算。
- `seat.py`：握住之後柄要穿過掌心，不能斜插在拳頭裡。`soften.py`：手連續幾列轉太快就抹平。兩支都直接改 .bin，改完要重跑 `replay.mjs --tour`＋`verify.py`＋`weapon_joints.test.mjs`（肘腕範圍）。
- 左手握杖走固定的路：手繞著手的外形飛到杖前（`RIM`）→ 杖身從指根進來 → 收拳滑進虎口（`slot`）；搆不到就停在杖身前面等，不留在杖身裡。
- 三款法杖都要查：`parts.mjs … st STA｜ST2｜ST3`。STA 是 meshopt 壓縮檔，沒解開會讀成空模型，查出來永遠零穿插。

## 切換測試
`cross.py 錄影目錄 gsm`：從站、走、跑四個步相、急停、收招、格擋等 14 種狀態，切進每一種動作，逐格查武器與身體的三角面相交、武器單格轉角、左掌離柄。
`--to=動作,…` 指定目標；`--legs` 列出碰腿的格；`FRAMES=60` 看久一點；`TAPS=1` 改測走跑反覆切換（短按 Shift）。
身體用錄到的片段，沒有遊戲的瞄準扭腰；相交數是三角面對數，不是深度。

## 拍片
`flock /tmp/rc_browser.lock python3 film.py 展示 暫存目錄 gs,tw m 輸出目錄`：一支 17 秒長片，含走跑切換、三連擊、回待機、跑攻、跑接格擋、跑接刺擊。
