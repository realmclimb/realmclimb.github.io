# 舊技能調整核對 · 4a79d880

正式站頁面回 HTTP 403，正式欄取公開 main 的 map/dev/combat/combat.js 與 map/dev/game/stats_v2_table.mjs，無法直接確認部署快取。依「擊殺時間模擬」第 190 行，第四項是通用法術成長。

|項目|正式來源 main|規格|v020 實際|
|---|---:|---:|---:|
|收割揮擊半角（弧度）|2.356|1.92|2.356|
|火球術 Lv8 起耗魔|16|22|16|
|魔法飛彈每發基傷|12|10|12|
|智力第 45 點起每點魔攻|+1.25%|+0.1%|+1.25%|

dev/game/skills020.mjs 198–218 的 RULE.tune 仍為 false。dev/combat/combat.js 4180、4495、4499 及 dev/game/stats_v2.mjs 65 沿用原值，開新版視窗不等於開啟這四項。
