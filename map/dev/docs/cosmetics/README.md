# 試玩外觀、稱號與角色面板

[稱號與技能示範審查、流光量測及重現步驟](REVIEW.md)

按 C 後選「外觀」。三件試用品預設卸下，穿脫不消耗配點。交戰中、倒下或唯讀時不能換裝。沒有模型時，只有檢視端帶 `?cosmetic=demo` 能看到自己和遠端玩家的示意物。正常網址仍可穿脫並套用數值。

|部位|試用品|加成|presence 位元|骨架|
|---|---|---|---|---|
|頭|舊渡工斗笠|耐力 +3|1|Head|
|背|褪色郵差包|幸運 +5|2|Spine|
|腰|潮燈提燈|命中 +3|4|Hips|

## 共用入口

沿用 `#chPanel`。在角色面板初始化後註冊稱號，切頁、關閉或重繪時會執行回傳的清理函式。沒有註冊時顯示「稱號尚未開放」。切換分頁保留暫存配點。

```js
window.__ui.registerCharTab('title', container => {
  // 在 container 內建立稱號頁。
  return () => { /* 取消監聽 */ }
})
window.__ui.charOpen('title') // 也可指定 stats 或 cosmetic
```

`rc_inv_<cid>.cosmetics` 沿用分角色背包和雲端存檔。舊檔預設空格。只接受欄位對應的物品 ID，遠端僅傳 0–7 的外觀碼。基礎配點仍由 `rc_grow.st` 保存。`__grow.get()` 的 `st` 保持原值，`cosmeticBonus` 為外觀加成，`effective` 和 `derived` 已套用加成。

## 稱號

角色面板的「稱號」是唯一入口。`__titles.open()` 會委派給同一面板。正式稱號用 `__titles.grant(id)` 發放，`rc_title_<cid>` 儲存取得清單和選用值。以 `?title=demo` 預覽時只改本機顯示，遠端仍看到存檔中已選用的稱號。這個前端沒有名額裁定能力，上線限定稱號前需由伺服器驗證。

![頭上稱號](name.png)

|一般網址，測試角色已取得末班同行者|390 像素示範頁|
|---|---|
|![稱號面板](live-title.png)|![手機稱號](mobile-title.png)|

## 瀏覽器截圖

|穿戴前|穿戴後|
|---|---|
|![未穿戴](empty.png)|![已穿戴](equipped.png)|

![配點未變，能力與衍生值已加成](stats.png)

<img src="mobile.png" width="340" alt="390 像素手機版外觀頁">

以下將遊戲中實際玩家骨架移至固定檢視鏡頭，左半為正面、右半為背面。使用同一鏡位及燈光，比較示意物穿脫。簡單形體保留髮型和披肩間距，正式建模時需重新確認物件厚度、樞軸與背帶。

### 本機男角

![男角穿戴前](before.webp)
![男角穿戴後](local.webp)

### 假中繼遠端女角，長髮與狼皮披肩

![女角穿戴前](female-before.webp)
![女角穿戴後](female.webp)

## 驗證

在 map 目錄執行 `node --test dev/game/*.test.mjs mp/*.test.mjs`。以試玩初始值穿齊三件，耐力及命中各從 5 升為 8，幸運從 5 升為 10。卸下後三項回到 5。

帶 `?cosmetic=demo` 進入遊戲，角色與披肩模組就緒後，在開發者主控台執行下列檢查。回傳空陣列代表男女各 12 款髮型搭配披肩穿脫時，靜止姿勢未測到髮型、身體或披肩頂點落入示意物。這項檢查無法涵蓋所有三角形交叉、動作和 GPU 髮絲擺動。實際模型交付後仍須驗收。

```js
await (await import('./dev/test/mp/cosmetic_fit.mjs')).checkFit()
```
