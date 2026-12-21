# 0.17 單手劍附魔試映

部署到指定預覽站後，在 `https://preview.realmclimb.pages.dev/?enchant=demo` 進場。預設點燃，點「結霜」換冰，點「解除」收掉。拔劍後可以普攻三連、蓄力重擊或用劍技打野獸。試映只改本機特效，不授予技能、不寫存檔、不傳送連線資料。正式站進頁即移除參數，試映入口和模組也分別核對完整主機名。

## 給戰鬥端

在 `map/dev/combat/combat.js` 內，狀態確定改變後呼叫一次即可。

```js
setEnchantFX('fire') // 點燃
setEnchantFX('ice')  // 直接替換，舊拖尾不延續
setEnchantFX(null)   // 手動解除、缺魔、重置都走這裡
```

魔力消耗、提示、互斥和傷害由技能端決定。模組非同步載入時只記最後一次要求。不要把每幀更新或命中再接一次，兩處已由戰鬥區塊處理。命中沿用原接觸點，空揮、踢擊、飛行物不產生命中殘效。火留短暫焦痕，冰借用怪物骨架覆一層霜，最多同時保留三筆。

## 其他武器與多人

`createEnchantFX(THREE,scene,contact)` 的單位是武器掛點。每個掛點用固定 id，雙刀給兩個 id。以 `set(id,element,local)` 切換，每幀在骨架更新後 `sample(id,item,floor,kind,action,read,width)`，所有人取樣完才 `step(dt,camera,low)` 一次。離場時 `remove(id)`，場景卸載時 `dispose()`。

- `read(item,base,tip)` 將兩端的世界座標寫入傳入向量，成功回 true。預設讀單手劍的 baseY、tipY，可換成長劍端點、杖頭或分段弓臂。原劍表面的細紋依賴目前的單手劍網格。
- `floor` 是腳下世界高度，`width` 是刃半寬（公尺）。`kind` 為 0 待機、1 揮刀、2 重擊，`action` 在同一刀中必須保持同一個識別值。
- 一般畫質最多 16 個掛點，13 公尺內最前 3 個保留完整特效，超過 38 公尺隱藏。低畫質最多 6 個且限 20 公尺內。本機優先，低畫質仍保留自己的刀弧。熱浪僅本機火劍在完整品質、直接畫到畫布時擷取 256 × 256 區塊。離屏繪製或畫布太小時略過折射。地面以透明光斑模擬照亮，不加光源或陰影貼圖。附魔最多借用接觸粒子池前三分之一的空位。
- 目前只接本機主角。十人量測共用一個特效管理器，沒有更動遠端同步格式。

## 重跑

在儲存庫根目錄，依賴與 `map/dev/test/smoke/smoke.py` 相同，使用 three@0.128.0、Chromium、Python Playwright。

```sh
node --test map/dev/game/param_gate.test.mjs map/dev/test/enchant/enchant.test.mjs
python3 map/dev/test/enchant/verify.py --crowd > /tmp/enchant.json
```

瀏覽器用預覽站主機名和本機檔案進遊戲，依序點選三個按鈕。十人測試另建隔離場景，複製同一具角色骨架與佩劍十次，分兩排，劍微幅擺動。依關閉、一般、低、低、一般、關閉的順序，每段暖機四幀再取十二幀。時間單位為毫秒，update 是更新，cpu 包含更新與送繪，total 再加讀回一個像素的等待。不能以軟體渲染時間換算實機幀率。

影片以遊戲角色與野豬在測試場地重播相同動作，每秒模擬 60 次、擷取 30 張，前段原速、後段半速，左側關閉、右側附魔。野豬固定在受擊狀態並加厚血量以接完四刀，重擊前清掉測試角色的連段等待。這些設定僅用於拍攝。

[火焰附魔對照影片](fire.mp4) · [冰霜附魔對照影片](ice.mp4)
