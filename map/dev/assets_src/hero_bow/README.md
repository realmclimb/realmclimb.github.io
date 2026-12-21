# 主角弓箭動作（12-21 接入準備）

製作人在建模網站替主角（12/9 Blank Slate，66 骨，跟創角男身同一副骨架與網格）加的弓箭動作，轉成遊戲用的 `c/hero_bow.json`。
這裡只做機械性的接入準備（轉檔、轉向、剪段、抬髖）；穿頭、蓄力呼吸、穿甲後仰、箭雨仰角、拖步、快射進場混接這些要判斷手感的修正交給 Astra。
遊戲本體目前**沒有**載入這些動作，只有 `?bowlab` 檢視工具會用。

## 檔案

| 檔案 | 用途 |
|---|---|
| `g2c.py` | GLB → three.js 動作片段 JSON（取代找不到的舊 g2c.py；輸出跟 `hero_meshy/raw/*.json` 逐位元相同，已用 `Draw_and_Shoot_from_Back` 核對） |
| `bake.py` | 原片 JSON → `c/hero_bow.json`：剪段、髖部繞 Y 轉向、抬髖，其餘照 `hero_meshy/seg.py` 的規則 |
| `bow_cuts.json` | 唯一的數值來源：來源檔、各段起訖格、轉向角、抬髖量（`segments`），以及招式組合（`moves`：哪幾段、各段格數、倍速、放箭格、待修項目） |
| `measure.py` | 量測：射向、拉距、錨點距、鞋底、根位移、腳滑、手進頭（粗估）、首尾差。可量原片或烘焙後的段 |
| `glb.mjs`、`ref.mjs` | Node 版 GLB 讀取器（跟 Python 獨立的寫法）；`ref.mjs` 從原檔取參考樣本存成 `ref_samples.json`，讓測試在沒有原檔的電腦也能核對轉檔 |
| `../../animation/hero_bow.mjs` | 載入（男身直接套、女身經 `hero_retarget.mjs`）、剪段 `cutClip`、招式展開 `moveSteps` |
| `../../animation/bow_lab.mjs` | `?bowlab` 檢視工具 |
| `../../game/hero_bow.test.mjs`、`../../test/perf/bowlab_gate.test.mjs` | 測試 |

## 重做一次（在 `map/` 底下）

```sh
G4=…/Meshy_AI_Blank_Slate_Figure_20261209_animate_4.glb
G6=…/Meshy_AI_Blank_Slate_Figure_20261209_animate_6.glb
python3 -I dev/assets_src/hero_bow/g2c.py $G4 /tmp/raw4.json Archery_Shot_1 Archery_Shot_2 Archery_Shot_3 Archery_Aim_with_Lateral_Scan Walk_Forward_with_Bow_Aimed Walk_Backward_with_Bow_Aimed
python3 -I dev/assets_src/hero_bow/g2c.py $G6 /tmp/raw6.json Female_Bow_Charge_Left_Hand_inplace Walk_Backward_with_Bow
python3 -I dev/assets_src/hero_bow/bake.py /tmp/raw4.json /tmp/raw6.json c/hero_bow.json
node dev/assets_src/hero_meshy/check.mjs c/hero_bow.json        # 格式檢查（跟劍術片段同一支）
node dev/assets_src/hero_bow/ref.mjs $G4 $G6                       # 只有改了剪段區間才需要重取參考樣本
HERO_BOW_GLB=$G4:$G6 node --test dev/game/hero_bow.test.mjs        # 有原檔時連原檔一起比
python3 -I dev/assets_src/hero_bow/measure.py $G4 --baked c/hero_bow.json   # 量烘焙後的男身
```

改了 `bow_lab.mjs`、`hero_bow.mjs` 之後要跑 `python3 dev/build/stamp.py`（importmap 的版本章）。

## 檢視工具 `?bowlab`

- 本機：在儲存庫根目錄開 `python3 -m http.server 8000 --bind 127.0.0.1`，瀏覽器開 <http://127.0.0.1:8000/map/index.html?bowlab>。預覽站：網址後面加 `?bowlab`。
- 正式網域（realmclimb.pages.dev）一進頁面就被 `rcParamGate` 清掉參數，開不了。開了 `?bowlab` 就不進遊戲（不載地圖、不連線、不讀寫存檔）。
- 左側：切男女、招式組合／單一片段、播放暫停、逐格（左右鍵）、整組循環、整體倍速、循環段重複次數、時間軸、鏡頭（拖曳旋轉、滾輪遠近）。
- 右下：目前步驟、段內格、對應的原片格、射向（0＝正前方）、仰角、拉距、錨點距、鞋底最低。
- 棕色的弓、黃色的箭、橘色虛線是**暫代**（簡單幾何，畫面上方有標示），只用來看握持與射向，不是遊戲素材。掛點用評估 §2.4 的固定值（男女各一組）。
- 主控台 `__bowlab.set({sex:'f', mode:'move', item:'charge', g:70, view:'俯視'})` 跳到指定畫面；`__bowlab.scan({sex:'m', mode:'seg', item:'MB_HOLD'})` 逐格回傳量測值。

## 數值約定

- 格數 30 fps、從 0 起算、含頭含尾。`yaw` 單位度，負＝往角色右手邊轉；`lift` 單位遊戲公尺（男身），女身另加 `liftF`。
- 射向有兩種量法：評估用「搭箭點→握把」（男身轉正後 0°），箭實際貼著的「搭箭點→箭台」男身約 −4～−6°、女身約 0～+2°。轉向值照評估。
