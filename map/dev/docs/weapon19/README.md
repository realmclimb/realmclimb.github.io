# 登界 · 武器演練

**本輪請先看 [男女角逐格影片與量測](motion/README.md) 和 [修正後的靜態試裝](static/README.md)。** 下方為先前批次，請以本輪握姿、掛點與尺寸為準。

僅供本機或預覽環境看動作，尚未取得製作人核可。主遊戲沒有載入此頁，沒有新增裝備、存檔欄位、招式判定或多人封包。表內的時間均為演練時間。正式接線仍須由主程式確認節奏、判定與同步。

## 第二輪互審

[雙手劍八段對照](compare/gs.mp4) · [劍盾二十四段對照](compare/sh.mp4) · [逐項查核與時間索引](round2.md)

對照片的上排取自 775a1b74，下排是本輪重錄。相同機位、相同動作時長，左正面、右側面，背面加拍會另標示。兩組各加一段背負跑步，舊版無對應片。

## 怎麼看

解壓縮後，在這個資料夾執行 `python3 -m http.server 8191 --bind 127.0.0.1`，開啟[本機審片頁](http://127.0.0.1:8191/review.html)。只讀本機影片，無須外網。若瀏覽器允許，也可以直接開啟 [review.html](review.html)。本次驗收使用本機 HTTP，測試機禁止直接開啟本地檔案。空白鍵暫停，左右方向鍵逐格，上下換動作，切換武器會保留共有動作。畫面下方的代號和秒數可以直接貼在審查留言。GitHub 檔案預覽不會執行網頁，單看影片可直接點下表。

[握把近照](grip.jpg) · [逐招幾何檢查](checks.md) · [男角原始資料](m.json) · [女角原始資料](f.json)

### 看另一側或手部


從儲存庫根目錄啟動本機靜態伺服器，例如 `python3 -m http.server 8190 --bind 127.0.0.1`，開啟 [武器演練](http://127.0.0.1:8190/map/dev/weapon19/index.html)。選武器和動作，拖曳時間軸會暫停，按 ‹ 及 › 每次移動 1/30 秒，也可切半速、背面、對側和男女體型。「看握把」會跟隨雙掌或左盾，適合看持劍鬆手和接回。左側正面、右側為持劍或持盾側。背負行走另附[雙手劍背視](movement/gs-rear.mp4)、[劍盾背視](movement/sh-rear.mp4)。使用桌面 Chromium，角色、狼皮披肩與武器均來自專案。鏡頭固定看全身。走跑在原地展示步相，突進和穿刺帶短距離根節點前移。下載原始 MP4 可逐格看。

## 動作總覽

影片連結表示已錄，破折號表示此套武器不使用該動作。退件請附動作、體型、時間與角度。依第一輪意見修正，等待複審，未經兩輪不標核可。

| 動作 | 雙手劍 | 劍盾 | 做法 | 首審／複審 |
|---|---|---|---|---|
| 待機 | [正側面](movement/gs-idle.mp4) | [正側面](movement/sh-idle.mp4) | MH_IDLE 和 MH_IDLE0 以 6:4 混合，保留呼吸與移重。 | 待 Claude／第八串複審 |
| 走路 | [正側面](movement/gs-walk.mp4) | [正側面](movement/sh-walk.mp4) | MH_WALK 重建步幅、手臂鏡射、腳底補償。持劍時依步相穩住劍首。 | 待 Claude／第八串複審 |
| 跑步 | [正側面](movement/gs-run.mp4) | [正側面](movement/sh-run.mp4) | MH_RUN 保留跑步騰空。前臂縮近以抵消刀尖上下晃動。 | 待 Claude／第八串複審 |
| 衝刺 | [正側面](movement/gs-sprint.mp4) | [正側面](movement/sh-sprint.mp4) | 同一段跑步加快循環，脊柱前傾，劍放低，盾轉向前方。 | 待 Claude／第八串複審 |
| 跳躍 | [正側面](movement/gs-jump.mp4) | [正側面](movement/sh-jump.mp4) | MH_JUMP_START、AIR、LAND 分段交疊，起跳外擺、落地放低護手。 | 待 Claude／第八串複審 |
| 受擊 | [正側面](movement/gs-hit.mp4) | [正側面](movement/sh-hit.mp4) | MH_HITL 隨反作用力偏移刀軸，近身時縮手。 | 待 Claude／第八串複審 |
| 倒下 | [正側面](movement/gs-down.mp4) | [正側面](movement/sh-down.mp4) | MH_DEAD 先放開輔助手，劍向右外側卸力，盾邊避地。 | 待 Claude／第八串複審 |
| 翻滾閃避 | [正側面](movement/gs-roll.mp4) | [正側面](movement/sh-roll.mp4) | 雙手劍鬆左手、右手收在身側，倒立時劍尖朝後。起身先讓開護手再接握。 | 待 Claude／第八串複審 |
| 格擋 | [正側面](movement/gs-guard.mp4) | [正側面](movement/sh-guard.mp4) | MH_BLOCK，雙手劍斜架、左盾前收。 | 待 Claude／第八串複審 |
| 格擋成功 | [正側面](movement/gs-parry.mp4) | [正側面](movement/sh-parry.mp4) | MH_BLOCKHIT，先架起，接觸後沉肘退讓再復位。 | 待 Claude／第八串複審 |
| 拔劍 | [正側面](movement/gs-draw.mp4) | [正側面](movement/sh-draw.mp4) | MH_DRAW 右手向背後握住劍柄，從肩外側旋出，左手接握。 | 待 Claude／第八串複審 |
| 收劍 | [正側面](movement/gs-stow.mp4) | [正側面](movement/sh-stow.mp4) | MH_SHEATHE 先鬆左掌再收回背架。左盾留在手上。 | 待 Claude／第八串複審 |
| 背負行走 | [正側面](movement/gs-back.mp4) | [正側面](movement/sh-back.mp4) | 斜背架上移，觀察劍尖高度、鞋跟及披肩間隙。 | 待 Claude／第八串複審 |
| 背負跑步 | [正側面](movement/gs-backrun.mp4) | [正側面](movement/sh-backrun.mp4) | MH_RUN，檢查步幅最大及腳跟後勾時的間距。 | 待 Claude／第八串複審 |
| 第一刀 | [正側面](attacks/gs-cut1.mp4) | [正側面](attacks/sh-cut1.mp4) | MH_A1 右上至左下，延遲帶回。 | 待 Claude／第八串複審 |
| 第二刀 | [正側面](attacks/gs-cut2.mp4) | [正側面](attacks/sh-cut2.mp4) | MH_A2 左向右回掃。 | 待 Claude／第八串複審 |
| 第三刀 | [正側面](attacks/gs-cut3.mp4) | [正側面](attacks/sh-cut3.mp4) | MH_A3 由高處下劈，收尾先壓住再抬回。 | 待 Claude／第八串複審 |
| 三連 | [正側面](attacks/gs-chain.mp4) | [正側面](attacks/sh-chain.mp4) | 雙手劍前腳踏進、後腳補位，第三刀降髖壓向前腳，劍尖多帶半弧才收回。 | 待 Claude／第八串複審 |
| 蓄力重擊 | [正側面](attacks/gs-charge.mp4) | [正側面](attacks/sh-charge.mp4) | MH_HV 蓄勢、放開、撞擊、停留和復位。 | 待 Claude／第八串複審 |
| 盾擊 | — | [正側面](attacks/sh-bash.mp4) | MH_BLOCKHIT 轉肩，盾面向前推出，右手劍避到側面。 | 待 Claude／第八串複審 |
| 重斬 | [正側面](skills/gs-cleave.mp4) | [正側面](skills/sh-cleave.mp4) | 雙手劍先屈膝轉髖，踏進落腳再下斬，劍尖繼續向左帶出。 | 待 Claude／第八串複審 |
| 突進斬 | [正側面](skills/gs-dash.mp4) | [正側面](skills/sh-dash.mp4) | 突進時先收劍，前移後再展開。 | 待 Claude／第八串複審 |
| 穿刺 | [正側面](skills/gs-pierce.mp4) | [正側面](skills/sh-pierce.mp4) | MH_THRUST 沿縱軸直送，前腳承重後撤回。 | 待 Claude／第八串複審 |
| 連斬 | [正側面](skills/gs-flurry.mp4) | [正側面](skills/sh-flurry.mp4) | 左右四刀往復。 | 待 Claude／第八串複審 |
| 火球術 | [正側面](skills/gs-fire.mp4) | — | 劍尖落向地面，左掌送火，抬劍後才接握。 | 待 Claude／第八串複審 |

## 互審記錄

以上動作均已由製作端錄製、自看和量測。首審、退件修正及複審仍要分別記錄。未收到審查者結論前，不會把任何項目標為核可。

| 批次 | Claude 首審 | 第八串首審 | 修正意見與提交 | Claude 複審 | 第八串複審 |
|---|---|---|---|---|---|
| 移動、防禦與收拔 | [退件](https://github.com/realmclimb/realmclimb.github.io/pull/351#issuecomment-7922867511) | 待回覆 | [本輪修正](round2.md) | 待審 | 待審 |
| 三連、蓄力與盾擊 | [退件](https://github.com/realmclimb/realmclimb.github.io/pull/351#issuecomment-7922867511) | 待回覆 | [本輪修正](round2.md) | 待審 | 待審 |
| 劍技與施法 | [退件](https://github.com/realmclimb/realmclimb.github.io/pull/351#issuecomment-7922867511) | 待回覆 | [本輪修正](round2.md) | 待審 | 待審 |

## 攻擊節奏

演練頁以既有 A1、A2、A3 和 HV 為基底。保留髖、腿、軀幹帶動和重心位移，將單手片段與持劍姿勢疊合，胸口順著刀向帶動，兩掌依刀軌定位。下表的節拍只為看清楚出刀、帶過和回收。沒有修改正式版 hit、dur、傷害或移動距離。演練頁沒有命中判定，刀路經過正前方的時間供之後對齊判定參考。

| 項目 | 雙手劍 | 劍盾 |
|---|---|---|
| 三連總長 | 3.20 秒 | 2.37 秒 |
| 三刀通過正前方 | 0.70、1.44、2.41 秒 | 0.52、1.07、1.78 秒 |
| 橫掃的預備與帶過偏航合計 | 約 148° | 約 123° |
| 蓄力重擊 | 3.00 秒 | 2.22 秒 |
| 盾擊 | — | 1.65 秒，約 0.73 秒推至最前方 |

雙手劍的三連比劍盾約長 35%，刀弧較大。前兩刀交叉收接，第三刀舉高後以整個上身帶動，停住再起。右劍配盾時左肘向外側讓開刀路。盾擊先架盾、送肩，再收回。

## 技能分鏡

- 重斬借用 HV 蓄勢，刀弧比三連末刀更斜，最後帶往身側。突進斬以 A1 配合前傾突進，穿刺使用 THRUST 的前腳和髖部發力。
- 連斬用 A1、A2、A1、A3 四段交疊，四個接觸節點在動作的 18%、35.2%、53.9%、73.2%。同一刀軌跨過前後片段，左盾預先避開劍弧。
- 火球術右手把劍尖壓至近地，左手張掌離開柄尾，伸出、送出後回握。火球光源只標示演練出手位置，沒有替換正式法術素材。
- 以男角拍片，女角另在同一個演練頁跑骨架測量。尚未做實戰解鎖、跨技能取消、多人同步或手機版。

## 骨架與模型

- `c/hero_meshy.json` 共有 34 段。原本的單手劍有三組輕攻，這裡以預設 A 組為底。男女角分別使用男性原軌及 `hero_retarget.mjs`，走跑沿用 `hero_arms.mjs` 與腳步補償。每格先取原片的髖、脊椎與腿，再依實際上臂、前臂長解肘與腕，拇指分開處理。翻身、換手或施法鬆手時不強制兩掌鎖在同一把劍上。
- 來源為美術分支的網頁模型 GS1（048f422e）與 SH1（d64dc2da），連同各自色貼圖、法線貼圖原樣存放在演練頁下。GS1 長約 1.70 m，原檔負 Y 是劍尖。右掌中心落在原檔 Y=0.618，左掌向柄尾移 0.131 m。SH1 採定案直徑 0.40 m，背面握把為支點。右手沿用 `sword_styles` 原劍 SW1 比例，未改武器架編號和傷害表。
- 演練頁使用固定燈位與現有骨架資產，沒有建立額外的戰鬥入口。只讀角色模型，無須登入。

## 重跑

在 `map/` 下執行。沿用測試用 Chromium、Playwright、three 0.128 及 FFmpeg。可重跑以下指令。

```sh
flock /tmp/rc_browser.lock python3 dev/weapon19/audit.py --sex m --report /tmp/gs.json gs-walk gs-roll
flock /tmp/rc_browser.lock python3 dev/weapon19/audit.py --sex f --film /tmp/sh sh-guard sh-parry
flock /tmp/rc_browser.lock python3 dev/weapon19/audit.py --sex m --report /tmp/all-m.json
flock /tmp/rc_browser.lock python3 dev/weapon19/audit.py --sex f --report /tmp/all-f.json
```

每秒 60 次，量握緊時的掌心錨點、武器頂點到平地的最低高度、身體與披肩蒙皮頂點進入劍身／護手／柄與盾面近似包絡的深度。另檢查兩個視角的武器是否超過畫框或上下字幕，以及劍身頂點是否進入盾面。預設逐頂點，`--step` 可抽樣。模型單位公尺，武器深度欄正值為侵入，手指不計入身體頂點。幾何誤差容許 0.5 mm。腳、頭等身體最低點另列。這是平地演練的幾何檢查，無法代替手指、披肩頂點著色器、極端捏臉、地形和跨招過渡的畫面檢討。

## 需要另找動作的候選

優先請看拔收劍時肩肘角度、前滾時持劍手與盾沿、倒下時左臂承重。以上是以現有單手片段改造最受限制的段落。若兩輪後仍有具體問題，才請製作人決定是否試以下文字轉動畫。未發出任何生成請求。

| 優先看 | 目前限制 | 必要時可試的描述 |
|---|---|---|
| 斜背雙手劍拔收 | 原片為單手，轉背時手臂會外繞。 | 右手越過右肩握住背後巨劍，從右側抽出，左手在護手下方的右手之後接握，雙腳站穩。 |
| 持劍前滾 | 原片沒有為長刃留空，先放開左手，刀沿右側送出。 | 前滾翻越過左肩，右手向身側伸直避開刀刃，起身時左手重新接住長柄。 |
| 盾擊及倒下 | 盾擊由格擋受力反向設計，倒下時左手仍持盾。 | 左臂頂圓盾踏前半步，用肩和髖推擊，右手持劍低垂退讓，撞擊後回到架盾姿勢。 |
