# 沼背獸時鐘與試合併

本機 astra/beast-trial 以 astra/v020 的 58f7be9b 試合併。戰鬥衝突採 beasts20b，匯入表採 v020。缺原 2,064 項的逐項紀錄，以下按本次重現分類，無法逐筆對應原報的 40 項。稀疏取出後分批補件驗證，Three.js 0.128.0，外層 JS 與音效索引由 Git 唯讀載入。

## 遊戲修正

同一批 30 Hz 座標在 60 格會重複。舊版依每畫面戰鬥步數平分位移，第 103 筆起分歧。改按兩次座標變動的戰鬥時間與切向位移累計，停走超過一次 30 Hz 採樣間隔只計重新起步當步。144 格第 280 筆另因無戰鬥步時額外互推而偏移，沼背獸互推也改走同一時鐘。

`node --test map/dev/test/mob/marsh_clock.test.mjs` 修前 30／60 格命中 4／2，修後 30／60／144 格命中 4／4／4。450 筆階段、時間、朝向、位置、命中、貼繞累計與開關相等。Lv.5、60 格、種子 1 至 200，玩家混合勝 120 場，貼繞勝 0 場，無未決。

## 已修測試工具

| 檔案 | 項數 | 處理 |
|---|---:|---|
| mp/senba_sync.test.mjs | 27 | 原本只截到 cbMobBody 第一行，改取完整函式。 |
| mp/share.test.mjs | 1 | 只清 leash 仍在回巢。新增 returning 獨立同步及到家清除斷言。 |
| dev/test/mob/beast_motion.test.mjs | 1 | 舞台跳過 bossGap 倒數，夜鉤猞第 187 格失敗。真實選招經正式時鐘，原 60 格門檻通過。 |
| dev/test/anim_v2/motion.test.cjs | 3 | 初始化 hitAge，使用正式狼骨架，依 v2Rank、v2Slot 驗扇區。保留 120 格與原誤差門檻。 |

## 仍可重現

- `node --test --test-name-pattern=地形上界 map/dev/test/anim_v2/motion.test.cjs`。地高正確，套用上界後仍查 3 次，門檻 2 次。mob_surface.mjs 的 skinGap 先取根骨地高，測例高點在套用上界前已被斜率檢查略過。此檔與 v020 相同，保留斷言。
- `node --test --test-name-pattern=每一個十碼版本章 map/dev/test/perf/hosting.test.mjs`。試合併保留 v020 匯入表，boss_motion.mjs 章 c8a09f9e8e，實際 d54c008289。整合後需重蓋章再驗。

## 稀疏取出

- arrival.test.mjs 逐檔容量缺 m/A07_0.jpg 等。cues.test.mjs 缺 sfx/dash_whoosh.mp3 等。hosting.test.mjs 缺 bgm/act2_east_misty_farmland_full.mp3。
- 缺模型目錄時部分碰撞、走線、全圖著地測試跳過。舊接收器 f30742dc 缺件另有一項跳過。未把跳過算通過。其餘如 basis_transcoder.wasm、橋台及花叢等按需補取後通過。
