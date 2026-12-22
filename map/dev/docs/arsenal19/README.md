# 弓、法杖與雙刀｜第二批桌機演練

**本輪請先看 [男女角逐格影片與量測](motion/README.md) 和 [修正後的靜態試裝](static/README.md)。** 下方為先前批次，請以本輪握姿、掛點與尺寸為準。

[第三輪雙刀亮邊與三時段實景](round3.md)　·　[第二輪修前修後與實景](round2.md)　·　32 個動作，兩種體型。保持草稿，不合併，待雙方複審。

桌機可在解壓目錄執行 `python3 -m http.server 8191 --bind 127.0.0.1`，再開 http://127.0.0.1:8191/review.html 或使用 [逐招審片頁](review.html)。左欄正面、右欄右側，每種武器另拍一支背面。上方換體型，左右鍵逐格、上下鍵換招，空白鍵暫停。影片 1080 × 600，每秒 30 格，無音軌。建議先看取箭到放箭的連拍，再以半速看震退波觸地與雙刀第二刀接合擊。

[驗收數據與限制](checks.md)　·　[箭羽三面近照](arrow.png)

## 本機重看與重測

在倉庫根目錄執行 `python3 -m http.server 8190 --bind 127.0.0.1`，用桌機瀏覽器開 [即時演練](http://127.0.0.1:8190/map/dev/arsenal19/index.html?sex=f&move=bo-charge)。可換側面、轉背面、看手部、換體型或拖時間軸。即時版沿用專案的 Three.js r128 和 GLTFLoader 來源。工具只在獨立頁面執行，不接戰鬥、多人協定、存檔或手機版。

已有專案測試環境、Chromium、Playwright、FFmpeg 時，在 map 目錄執行下列命令。輸出目錄示例均在 /tmp，可另指定。省略招式名會測完該體型全部動作。

```sh
AUDIT_MESA=1 flock /tmp/rc_browser.lock python3 dev/arsenal19/audit.py --sex m --report /tmp/m.json
AUDIT_MESA=1 flock /tmp/rc_browser.lock python3 dev/arsenal19/audit.py --sex f --report /tmp/f.json
AUDIT_MESA=1 flock /tmp/rc_browser.lock python3 dev/arsenal19/audit.py --sex f --film /tmp/bow-f bo-charge
AUDIT_MESA=1 flock /tmp/rc_browser.lock python3 dev/arsenal19/audit.py --sex m --rear --film /tmp/rear bo-take st-back tw-back
```

## 素材與動作處理

- 弓取自 art/bow-b1 的 9ff4a5fa，BOW1 全長 1.15 公尺，QV1 高 60 公分，AR1 長 75 公分。箭羽使用一褐兩米白的新色貼圖。沿用箭袋裡固定的裝飾箭，抽取、搭弦與射出使用同一支獨立 AR1。
- 依 claude-bow 879ac8e5 的交接文件、bow_lab、hero_bow 與剪段表盤點九段原片。上身承接拉弓、短拉、蓄力與放箭，另有前進、後退、跑步、退步和索敵。男女角分別重定向。右手從臉側經過，拉滿時胸口保留呼吸。上下弓梢缺口和弓臂用同一個變形量，弦的折點跟著右手扣弦，箭從實際出手姿勢飛出。
- 長拉可看完整連拍。快射、穿甲和箭雨以預先拿好一支箭為起點。收弓指左手放低斜持。退步、索敵和仰射只演示姿勢，沒有箭雨落點或技能判定。
- ST1 取自 art/staff-st1 7f99fcb4，1.2 公尺，石頭朝上。施法另設手腕和杖頭曲線，震退波屈膝時維持雙腳接地。光效只標明出手位置。
- TW1 取自 art/twin-tw1 70aae9dc，每把 58 公分。左刀模型容器在 X 軸鏡射，法線與正面方向交給 Three.js 依矩陣處理。繞背以固定半圈展示前進、轉身和快攻，沒有選敵或位移判定。
- 道具與九段弓片段的副本都在 dev/arsenal19 內。切到正式資產前須由整合方統一來源。角色、披肩、單手劍基底動作則直接讀本分支既有檔案。

## 動作總覽

Claude 第二輪通過弓、法杖及雙刀連段重量感。雙刀的黃昏亮邊另交第三輪，表中影片保留第二輪材質。互審欄依序為 Claude 和第八串，按武器列出目前結論。每列自測只涵蓋 [量測條件](checks.md)。非循環動作播完會從頭重播，開頭與結尾可用時間軸單獨檢視。

### 蜜木獵弓

| 動作 | 主要來源 | 做法與觀察點 | 男女自測 | 互審 | 逐招影片 |
|---|---|---|---|---|---|
| 持弓待機 | IDLE0 | 低持弓，弓身斜向身側，右掌放鬆。 | 通過 | 通過／待 | [男](bow/bo-idle.mp4) ／ [女](bow-f/bo-idle.mp4) |
| 持弓行走 | WALK | 弓把隨步伐前後擺，右手反向擺臂。 | 通過 | 通過／待 | [男](bow/bo-walk.mp4) ／ [女](bow-f/bo-walk.mp4) |
| 持弓奔跑 | MB_RUN | 持弓跑步與一般跑步按 63% 與 37% 混合，抬弓避腿。 | 通過 | 通過／待 | [男](bow/bo-run.mp4) ／ [女](bow-f/bo-run.mp4) |
| 背後取箭 | MB_DRAW | 右手繞過耳側，沿箭袋軸線抽出整支箭，箭尖出袋才翻轉。 | 通過 | 通過／待 | [男](bow/bo-take.mp4) ／ [女](bow-f/bo-take.mp4) |
| 搭箭拉弦 | MB_DRAW | 承接取箭段末格，右手滑至箭尾，扣住弦再拉滿。 | 通過 | 通過／待 | [男](bow/bo-nock.mp4) ／ [女](bow-f/bo-nock.mp4) |
| 快射 | MB_DRAW_Q | 手中已有箭。從待機用 0.18 秒接入短拉，放箭後右手回帶。 | 通過 | 通過／待 | [男](bow/bo-quick.mp4) ／ [女](bow-f/bo-quick.mp4) |
| 取箭・蓄力・放箭 | MB_DRAW、MB_HOLD、MB_LOOSE | 從背後取箭到離弦連拍。拉滿保留 1.85 秒，呼吸帶動胸口與弦。 | 通過 | 通過／待 | [男](bow/bo-charge.mp4) ／ [女](bow-f/bo-charge.mp4) |
| 放箭 | MB_LOOSE | 從滿弓開始。鬆指後弦推箭 64 毫秒，再衰減回彈。 | 通過 | 通過／待 | [男](bow/bo-loose.mp4) ／ [女](bow-f/bo-loose.mp4) |
| 收弓 | MB_LOOSE | 弓從舉弓位降到左手斜持，右手卸力。 | 通過 | 通過／待 | [男](bow/bo-stow.mp4) ／ [女](bow-f/bo-stow.mp4) |
| 穿甲・重拉 | MB_DRAW_Q | 右手多後拉 6.6 公分，胸廓後仰 14 度，放箭再帶 5 度。 | 通過 | 通過／待 | [男](bow/bo-pierce.mp4) ／ [女](bow-f/bo-pierce.mp4) |
| 箭雨・仰射 | MB_DRAW_Q | 上身負責大部分仰角，雙臂補到約 45 度。僅示範起射。 | 通過 | 通過／待 | [男](bow/bo-rain.mp4) ／ [女](bow-f/bo-rain.mp4) |
| 瞄準前進 | MB_AIM_F | 拉滿前行，右膝在擺動段補抬。 | 通過 | 通過／待 | [男](bow/bo-forward.mp4) ／ [女](bow-f/bo-forward.mp4) |
| 瞄準後退 | MB_AIM_B | 拉滿後退，縮短右腳抬膝區間。 | 通過 | 通過／待 | [男](bow/bo-reverse.mp4) ／ [女](bow-f/bo-reverse.mp4) |
| 持弓退步 | MB_BACK | 低持弓退步，弓讓到左側。 | 通過 | 通過／待 | [男](bow/bo-back.mp4) ／ [女](bow-f/bo-back.mp4) |
| 左右索敵 | MB_SCAN | 頭先朝瞄準方向轉，弓與箭同步左右掃視。 | 通過 | 通過／待 | [男](bow/bo-scan.mp4) ／ [女](bow-f/bo-scan.mp4) |
| 背後取箭・背面 | MB_DRAW | 看箭羽、袋口、肩頭與抽箭路徑。 | 通過 | 通過／待 | [男](bow/bo-take-rear.mp4) ／ [女](bow-f/bo-take-rear.mp4) |

### 柳枝杖

| 動作 | 主要來源 | 做法與觀察點 | 男女自測 | 互審 | 逐招影片 |
|---|---|---|---|---|---|
| 持杖待機 | IDLE0 | 右掌握皮柄，河石朝上，左掌放鬆。 | 通過 | 通過／待 | [男](staff/st-idle.mp4) ／ [女](staff-f/st-idle.mp4) |
| 持杖行走 | WALK | 右手小幅隨步擺動，杖尾避開前腳。 | 通過 | 通過／待 | [男](staff/st-walk.mp4) ／ [女](staff-f/st-walk.mp4) |
| 持杖奔跑 | RUN | 提腕，杖頭朝前傾，左手擺臂平衡。 | 通過 | 通過／待 | [男](staff/st-run.mp4) ／ [女](staff-f/st-run.mp4) |
| 魔力彈 | THRUST | 先縮腕再送杖，動作進行到 52% 時從杖頭釋出藍光。 | 通過 | 通過／待 | [男](staff/st-bolt.mp4) ／ [女](staff-f/st-bolt.mp4) |
| 震退波 | BLOCKHIT | 抬起再壓下杖尾，雙腳附近展開光環。 | 通過 | 通過／待 | [男](staff/st-wave.mp4) ／ [女](staff-f/st-wave.mp4) |
| 火球術 | HV | 先上舉聚火，再以杖頭前送。 | 通過 | 通過／待 | [男](staff/st-fire.mp4) ／ [女](staff-f/st-fire.mp4) |
| 持杖受擊 | HITL | 右手把杖往身外卸，左手張開。 | 通過 | 通過／待 | [男](staff/st-hit.mp4) ／ [女](staff-f/st-hit.mp4) |
| 持杖翻滾 | ROLL | 翻身前右手外移，杖身轉平讓開地面。 | 通過 | 通過／待 | [男](staff/st-roll.mp4) ／ [女](staff-f/st-roll.mp4) |
| 背杖行走 | WALK | 杖斜背在披肩外，兩段皮帶固定，雙手放開。 | 通過 | 通過／待 | [男](staff/st-back.mp4) ／ [女](staff-f/st-back.mp4) |
| 背杖行走・背面 | WALK | 看杖尾、背帶和披肩距離。 | 通過 | 通過／待 | [男](staff/st-back-rear.mp4) ／ [女](staff-f/st-back-rear.mp4) |

### 獵戶雙刀

| 動作 | 主要來源 | 做法與觀察點 | 男女自測 | 互審 | 逐招影片 |
|---|---|---|---|---|---|
| 雙刀待機 | IDLE | 刀尖朝前略抬，左刀由同模型鏡射。 | 通過 | 刃線待審／待 | [男](twin/tw-idle.mp4) ／ [女](twin-f/tw-idle.mp4) |
| 雙刀行走 | WALK | 兩腕反向擺動，刀刃分置腿外。 | 通過 | 刃線待審／待 | [男](twin/tw-walk.mp4) ／ [女](twin-f/tw-walk.mp4) |
| 雙刀奔跑 | RUN | 兩刃外張，縮短後擺時靠近大腿的路徑。 | 通過 | 刃線待審／待 | [男](twin/tw-run.mp4) ／ [女](twin-f/tw-run.mp4) |
| 右斬・左斬・雙刀收尾 | A1、A2、A3 | 左腳先進帶右斬，右腳換重帶左斬，合擊再踏進沉髖。 | 通過 | 刃線待審／待 | [男](twin/tw-chain.mp4) ／ [女](twin-f/tw-chain.mp4) |
| 繞背快攻 | RUN、THRUST | 沿半圈弧線切到背後，轉身右刺後左斬。鏡位固定。 | 通過 | 刃線待審／待 | [男](twin/tw-flank.mp4) ／ [女](twin-f/tw-flank.mp4) |
| 雙刀受擊 | HITL | 雙腕向外卸力，避免刀鋒掠過胸前。 | 通過 | 刃線待審／待 | [男](twin/tw-hit.mp4) ／ [女](twin-f/tw-hit.mp4) |
| 雙刀翻滾 | ROLL | 雙肘屈曲，刀刃分向兩外側避地。 | 通過 | 刃線待審／待 | [男](twin/tw-roll.mp4) ／ [女](twin-f/tw-roll.mp4) |
| 腰側收刀行走 | WALK | 腰後左右各一道皮扣，刀尖向斜下方。 | 通過 | 刃線待審／待 | [男](twin/tw-back.mp4) ／ [女](twin-f/tw-back.mp4) |
| 腰側收刀・背面 | WALK | 看左右兩個刀柄、皮扣和後擺。 | 通過 | 刃線待審／待 | [男](twin/tw-back-rear.mp4) ／ [女](twin-f/tw-back-rear.mp4) |

## 互審時優先看這三處

以下是建議製作人可在 Meshy 試的文字動作，尚未送生成，也未用額度。若兩輪審片認可現有解法，可省去替換。

1. **背後抽長箭**。目前靠沿箭桿換握讓短手臂抽出長箭。若特寫看起來像滑手，可試「右手越過右肩，夾住箭羽前端，抬肘向外抽出，箭尖完全離袋才轉腕，帶到左手弓把上方搭弦」。
2. **長杖翻滾**。目前杖從身側轉平，用肩滾原片避開地板。若覺得杖晃動過輕，可試「右手持一點二公尺長杖，收肘沿右側護住杖身，左肩前滾，蹲穩再把杖立起」。
3. **雙刀繞背**。目前從跑步接突刺，半圓路徑由演練控制。若轉身支撐腳的動勢不自然，可試「低姿側切，外腳蹬地，繞到對手背後，內腳落地樞轉，右手短刺接左手橫切，收回雙刃」。
