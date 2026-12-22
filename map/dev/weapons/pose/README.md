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
