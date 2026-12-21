# 登界 · 武器演練

僅供本機或預覽環境看動作，尚未取得製作人核可。主遊戲沒有載入此頁，沒有新增裝備、存檔欄位、招式判定或多人封包。表內的時間均為演練時間。正式接線仍須由主程式確認節奏、判定與同步。

## 怎麼看

從儲存庫根目錄啟動本機靜態伺服器，例如 `python3 -m http.server 8190 --bind 127.0.0.1`，開啟 [武器演練](http://127.0.0.1:8190/map/dev/weapon19/index.html)。選武器和動作，拖曳時間軸會暫停，按 ‹ 及 › 每次移動 1/30 秒，也可切半速、背面、對側和男女體型。左側正面、右側為持劍或持盾側。背負行走另附[雙手劍背視](movement/gs-rear.mp4)、[劍盾背視](movement/sh-rear.mp4)。使用桌面 Chromium，角色、狼皮披肩與武器均來自專案。鏡頭固定看全身。走跑在原地展示步相，突進和穿刺帶短距離根節點前移。下載原始 MP4 可逐格看。

## 動作總覽

影片連結表示已錄，仍待雙方互審。未錄者標為「待錄」。退件請附動作、體型、時間與角度。待第一輪意見後修正並再審，未經兩輪不標核可。

| 動作 | 雙手劍 | 劍盾 | 做法 | 首審／複審 |
|---|---|---|---|---|
| 待機 | [正側面](movement/gs-idle.mp4) | [正側面](movement/sh-idle.mp4) | MH_IDLE 和 MH_IDLE0 以 6:4 混合，保留呼吸與移重。 | 待審／待審 |
| 走路 | [正側面](movement/gs-walk.mp4) | [正側面](movement/sh-walk.mp4) | MH_WALK 重建步幅、手臂鏡射、腳底補償。持劍時依步相穩住劍首。 | 待審／待審 |
| 跑步 | [正側面](movement/gs-run.mp4) | [正側面](movement/sh-run.mp4) | MH_RUN 保留跑步騰空。前臂縮近以抵消刀尖上下晃動。 | 待審／待審 |
| 衝刺 | [正側面](movement/gs-sprint.mp4) | [正側面](movement/sh-sprint.mp4) | 同一段跑步加快循環，脊柱前傾，劍放低，盾轉向前方。 | 待審／待審 |
| 跳躍 | [正側面](movement/gs-jump.mp4) | [正側面](movement/sh-jump.mp4) | MH_JUMP_START、AIR、LAND 分段交疊，起跳外擺、落地放低護手。 | 待審／待審 |
| 受擊 | [正側面](movement/gs-hit.mp4) | [正側面](movement/sh-hit.mp4) | MH_HITL 隨反作用力偏移刀軸，近身時縮手。 | 待審／待審 |
| 倒下 | [正側面](movement/gs-down.mp4) | [正側面](movement/sh-down.mp4) | MH_DEAD 先放開輔助手，劍向右外側卸力，盾邊避地。 | 待審／待審 |
| 翻滾閃避 | [正側面](movement/gs-roll.mp4) | [正側面](movement/sh-roll.mp4) | MH_ROLL 沿既有翻滾方向校正，輔助手先放開，刀在右側隨翻身收回。 | 待審／待審 |
| 格擋 | [正側面](movement/gs-guard.mp4) | [正側面](movement/sh-guard.mp4) | MH_BLOCK，雙手劍斜架、左盾前收。 | 待審／待審 |
| 格擋成功 | [正側面](movement/gs-parry.mp4) | [正側面](movement/sh-parry.mp4) | MH_BLOCKHIT，先架起，接觸後沉肘退讓再復位。 | 待審／待審 |
| 拔劍 | [正側面](movement/gs-draw.mp4) | [正側面](movement/sh-draw.mp4) | MH_DRAW 右手向背後握住劍柄，從肩外側旋出，左手接握。 | 待審／待審 |
| 收劍 | [正側面](movement/gs-stow.mp4) | [正側面](movement/sh-stow.mp4) | MH_SHEATHE 先鬆左掌再收回背架。左盾留在手上。 | 待審／待審 |
| 背負行走 | [正側面](movement/gs-back.mp4) | [正側面](movement/sh-back.mp4) | MH_WALK 加斜背架，另看背部與披肩間隙。 | 待審／待審 |

## 骨架與模型

- `c/hero_meshy.json` 共有 34 段。原本的單手劍有三組輕攻，這裡以預設 A 組為底。男女角分別使用男性原軌及 `hero_retarget.mjs`，走跑沿用 `hero_arms.mjs` 與腳步補償。每格先取原片的髖、脊椎與腿，再依實際上臂、前臂長解肘與腕，拇指分開處理。翻身、換手或施法鬆手時不強制兩掌鎖在同一把劍上。
- 來源為美術分支的網頁模型 GS1（048f422e）與 SH1（d64dc2da），連同各自色貼圖、法線貼圖原樣存放在演練頁下。GS1 長約 1.70 m，原檔負 Y 是劍尖。右掌中心落在原檔 Y=0.618，左掌向柄尾移 0.131 m。SH1 直徑約 0.75 m，背面握把為支點。右手沿用 `sword_styles` 原劍 SW1 比例，未改武器架編號和傷害表。
- 模擬室使用現有光影與骨架資產，沒有建立額外的戰鬥入口。只讀角色模型，無須登入。

## 重跑

在 `map/`，沿用測試用 Chromium、Playwright、three 0.128 及 FFmpeg。例：

```sh
flock /tmp/rc_browser.lock python3 dev/weapon19/audit.py --sex m --report /tmp/gs.json gs-walk gs-roll
flock /tmp/rc_browser.lock python3 dev/weapon19/audit.py --sex f --film /tmp/sh sh-guard sh-parry
```

每秒 60 次，量握緊時的掌心錨點、武器頂點到平地的最低高度、身體與披肩蒙皮頂點進入劍身／護手／柄與盾面近似包絡的深度。另檢查兩個視角的武器是否超過畫框或上下字幕，以及劍身頂點是否進入盾面。預設逐頂點，`--step` 可抽樣。模型單位公尺，武器深度欄正值為侵入，手指不計入身體頂點。幾何誤差容許 0.5 mm。腳、頭等身體最低點另列。這是平地演練的幾何檢查，無法代替手指、披肩頂點著色器、極端捏臉、地形和跨招過渡的畫面檢討。

## 需要另找動作的候選

優先請看拔收劍時肩肘角度、前滾時持劍手與盾沿、倒下時左臂承重。以上是以現有單手片段改造最受限制的段落。先等互審，若調整後仍不自然，才請製作人決定是否試文字轉動畫。未發出任何生成請求。
