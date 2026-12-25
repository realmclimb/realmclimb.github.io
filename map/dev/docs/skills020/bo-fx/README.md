# 弓技演出

正式 index.html、極致畫質、艾柏城 (558,250)，跟拍相對角色 (+0.69,−3.41,+2.68)、52°，正側 (+3.76,+1.35,+1.1)、48°。四列從上往下為遊玩日、夜及正側日、夜。對照 ui/skills020.jpg 和 astra/v020 的 gs_lunge/arrow.jpg 檢查，舊技能沒有獨立新圖示時按動作特效接點取色。

從根目錄跑 `python map/dev/tools/bo-fx/sheet.py charge`。隔離本機存檔，mp=0，不載音樂、其他生物及 NPC 模型。鏡頭固定時快取一次正式場景顏色、深度與陰影，角色、技能、泛光和後製每格重畫。影子不是逐格重算。用正式骨架和 clipsOf 取樣，攝影工具在客戶端送入規則事件和靶點，不畫靶。未開 READY，未改傷害或網路，遠端只測演出層重播。

在 map/ 跑 `node --test dev/render/fx_bow.test.mjs`。createBowFX 每角色一份，start(id,serial,base) 用正整數遞增序號，shot(serial,q,pose) 接原飛箭物件與放箭掛點快照。stepShot 後呼叫 update(dt,pose)，確認命中才呼叫 hit(serial,[x,高,z])。打斷、換武器、死亡用 interrupt，離線用 dispose。remoteBow 消費已驗過的起手、命中與中斷事件。座標需和演出群組一致，平面 +Z 對應規則 +Y。

## 逐招對照修正

- [蓄力射](charge.jpg) 0.93、1.208、1.324、1.392 秒。日間細線消失，改白芯、橙金邊與半透明光暈。拉弓與拉滿難分，改旋入光粒和滿弦瞬閃。命中像尖刺，改爆芯、細碎火星、擴張環及貼地短光。
