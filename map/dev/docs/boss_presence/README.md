# 首領演出複審

基底為 claude/beast-motion 9264e31。合入 #355 時請保留該分支的模型載入、A2B.riseActor 工廠、骨架更新與判定。a2Rise 採這一支的非鎖鏡版本，勿重複呼叫 cine 或再由 CINE.t 推進分身。未裝模型時仍是原替身與水花。

兩張接觸表均為本機 Chromium 的同機位畫面。左欄停用演出，右欄啟用完整演出。地圖採中畫質、關閉動態陰影，固定骨架、時間、地面反應種類，沼背獸兩欄都疊合 935bb82。另跑 stepMobs 與 wildlife.show 的連續時間測試，接觸表不代表實體顯卡幀率。

首領碎屑上限 112 個，每個 8 個三角形，合計一個實例批次，沒有新增陰影圖。Chromium 主執行緒重播 30 組，每組 120 格，每 30 格觸發一次出手，測 restore、show、tick 的組內平均值，未含場景渲染與地形辨識。夜鉤猞中位／P95 為 0.111／0.237 ms，沼背獸 0.073／0.242 ms。1080p 極限的 0.8 ms 預算須另用實體顯示卡複測。

執行 `node --test map/dev/test/mob/boss_presence.test.mjs` 驗證還原、去重與碎屑回收。

## Blender 4.3.2 複驗

`lynx.jpg` 和 `marsh.jpg` 是第一版演出的上色紀錄。最新的前掌與甩水姿勢請對照 `game5.jpg`。這張用遊戲端 r128 逐點蒙皮做正交投影，前後左右上五向，前後共用尺度。夜鉤猞為對峙第 112 格，沼背獸為甩水第 28 格。

以 #355 的 map 為第二個參數，先 `node map/dev/lab/boss/skin.mjs /tmp /path/to/355/map`，再 `blender -b -t 2 --factory-startup --python-exit-code 1 -P map/dev/lab/boss/bake.py -- /tmp`。Meshy 骨軸與肢段方向不同，前掌逆解以肩肘腕三個樞紐計算。輸出只含相對旋轉。兩段都驗 60 Hz 首尾，飛撲另跑 300 格驗證原判定，沼背獸疊合 935bb82 走 101 格，頭骨單格最大位移 5.86 mm。
