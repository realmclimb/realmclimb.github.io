# 三件外觀的動作檢查

按每秒約 30 個姿勢取樣，含每段的起點和終點。每組 286 個姿勢，合計 1,716 個。6 組依序為男 0、男 9 加披肩、女 2 加披肩、女 4、女 8 加披肩、女 10。髮型編號見[待機三視圖](VIEWS.md)。

[逐格資料 CSV](motion/contacts.csv) 以三角面數計量。每格分別統計身體、劍與每件示意物相交的三角面數。斜背帶是共用衣服蒙皮的表面色帶，從左肩穿過背劍內側到右腰，另計與劍相交的劍面。每欄都取所有樣本最大值。零代表採樣時沒測到交叉，不代表有額外安全距離。

|動作|樣本|斗笠 身／劍|包 身／劍|燈 身／劍|背帶 劍|
|---|---:|---:|---:|---:|---:|
|拔劍|330|0／0|0／0|0／0|0|
|收劍|330|0／0|0／0|0／0|0|
|三連擊|324|0／0|0／0|0／0|0|
|翻滾|210|0／0|0／0|0／0|0|
|受擊|522|0／0|0／0|0／0|0|

## 最大值畫格

最終數值全部並列 0，優先挑換掛點、刀刃貼近帽緣、屈膝或手臂靠近提燈的時刻。每張由左至右為前、側、後。下表三連擊依序顯示第一、二、三刀，受擊含輕、重兩種。圖名的影格從 0 起算。

|動作|斗笠|郵差包|提燈|
|---|---|---|---|
|拔劍|[男0 DRAW 第 26 格](motion/m00DRAW26.webp) [![男0 DRAW 第 26 格](motion/m00DRAW26.webp)](motion/m00DRAW26.webp)|[女10 DRAW 第 31 格](motion/f100DRAW31.webp) [![女10 DRAW 第 31 格](motion/f100DRAW31.webp)](motion/f100DRAW31.webp)|[女8 披肩 DRAW 第 26 格](motion/f81DRAW26.webp) [![女8 披肩 DRAW 第 26 格](motion/f81DRAW26.webp)](motion/f81DRAW26.webp)|
|收劍|[女10 SHEATHE 第 20 格](motion/f100SHEATHE20.webp) [![女10 SHEATHE 第 20 格](motion/f100SHEATHE20.webp)](motion/f100SHEATHE20.webp)|[男0 SHEATHE 第 28 格](motion/m00SHEATHE28.webp) [![男0 SHEATHE 第 28 格](motion/m00SHEATHE28.webp)](motion/m00SHEATHE28.webp)|[女8 披肩 SHEATHE 第 28 格](motion/f81SHEATHE28.webp) [![女8 披肩 SHEATHE 第 28 格](motion/f81SHEATHE28.webp)](motion/f81SHEATHE28.webp)|
|三連擊|[女8 披肩 A1 第 5 格](motion/f81A15.webp) [![女8 披肩 A1 第 5 格](motion/f81A15.webp)](motion/f81A15.webp)|[男0 A2 第 14 格](motion/m00A214.webp) [![男0 A2 第 14 格](motion/m00A214.webp)](motion/m00A214.webp)|[女4 A3 第 1 格](motion/f40A31.webp) [![女4 A3 第 1 格](motion/f40A31.webp)](motion/f40A31.webp)|
|翻滾|[女4 ROLL 第 17 格](motion/f40ROLL17.webp) [![女4 ROLL 第 17 格](motion/f40ROLL17.webp)](motion/f40ROLL17.webp)|[女10 ROLL 第 17 格](motion/f100ROLL17.webp) [![女10 ROLL 第 17 格](motion/f100ROLL17.webp)](motion/f100ROLL17.webp)|[男0 ROLL 第 17 格](motion/m00ROLL17.webp) [![男0 ROLL 第 17 格](motion/m00ROLL17.webp)](motion/m00ROLL17.webp)|
|受擊|[女4 HITL 第 15 格](motion/f40HITL15.webp) [![女4 HITL 第 15 格](motion/f40HITL15.webp)](motion/f40HITL15.webp)|[女10 HITH 第 17 格](motion/f100HITH17.webp) [![女10 HITH 第 17 格](motion/f100HITH17.webp)](motion/f100HITH17.webp)|[女8 披肩 HITL 第 15 格](motion/f81HITL15.webp) [![女8 披肩 HITL 第 15 格](motion/f81HITL15.webp)](motion/f81HITL15.webp)|

## 範圍與重現

使用多人角色建構器、預設劍、原始 MH 動作和遊戲劍架。拔劍、收劍在同一待機基底掃過完整進度。其餘取每段原始片段，未重播實戰連段間的淡入淡出或網路插值。測試不包含每個連續時間點、所有體型、其他武器或 GPU 髮束擺動。這些簡單形體的掛點和避讓姿勢仍須用正式模型複驗。示意版採離散角度，快速揮臂時帽緣或燈可能跳位。

遊戲以 `?cosmetic=demo` 啟動，主角、披肩及預設劍完成載入後執行。重現工具在 [wear_motion.mjs](../../test/mp/wear_motion.mjs)，可傳入第五個參數 `(root,row)=>{}` 拍指定格。攝影棚用 [wear_views.mjs](../../test/mp/wear_views.mjs) 的 `capture(root,true)` 跟隨角色。

```js
const {motion}=await import('./dev/test/mp/wear_motion.mjs')
for (const args of [['m',0,false],['m',9,true],['f',2,true],['f',4,false],['f',8,true],['f',10,false]]) {
  const rows=await motion(...args,30)
  console.log(args,rows.length,rows.filter(r=>r.body.some(Boolean)||r.blade.some(Boolean)))
}
```
