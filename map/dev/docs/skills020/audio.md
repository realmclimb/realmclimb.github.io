# v0.20 技能音效接點

60 格、攻速 1、從 0 起算。依 skills020.mjs、skill_motion.mjs 的時間向上取整。實際以事件為準，蓄力提早放開、攻速、飛行距離會改變格數。中斷撤掉尚未出手的聲音，離手後跟著投射物。命中音只在確認命中時播，同一擊打到多隻只播一次。

以下是可沿用的事件建議，含已接與尚未接的項目。名稱取自 assets/audio/audio-index.json 和 dev/game/cues.mjs。缺口指需要獨立音色的部分。未變更音效或接線。

|招式|基準格與事件|可沿用（依事件順序）|專用音色缺口|
|---|---|---|---|
|迴身橫掃|22 橫掃|swing/sword2h/strong|環形風尾|
|崩山斬|0 抬劍、32 砸地|swing、heroSlam|碎岩尾音|
|貫虹突|起衝、21 突刺|dashWhoosh、swing/sword2h/thrust|無|
|鐵壁迎擊|0 架劍、前 48 格內每次格擋成功、57 反砍|heroBlock、block/metal、counter|蓄勢漸強的金屬共鳴|
|斷岳斬|26 橫斬、命中|swing/sword2h/strong、hit/strong|石縫橫向裂開|
|破空巨刃|0 聚力、60 滿、66 放波、接觸|charge/staff、charged、swing/strong、hit/strong|飛行低鳴|
|裂天劍|0 召劍、42 墜地|cast、cast/quake|巨劍落下風嘯|
|交叉斬|11、20|swing/knife、swing/knife/strong|無|
|流影步|滑出、17 斬|dodge/roll、swing/knife|無|
|旋刃|16、26、36、47|前三次 swing/knife、末次 swing/knife/strong|無|
|裂甲|15 砍、確認破甲|swing/knife/strong、break|甲片散落|
|亂舞|9、18、28、38、47、57|五次 swing/knife、末次 swing/knife/strong 加命中 hit/strong|金刃收尾|
|背襲|繞背、17 刺|dashWhoosh、swing/knife/thrust|無|
|快射|17、35|bow/shot ×2|無|
|蓄力射|0 拉弓、72 滿、滿蓄 76 離弦|bow/draw、charged、bow/shot|無|
|穿甲箭|27 離弦、穿透|cast/pierce、arrow/hit/flesh|無|
|後躍射擊|起跳、18 離弦|heroJump、cast/backshot|無|
|箭雨|27 仰射、54、84、114、144、174、204 落箭|bow/shot、每波 arrow/hit/dirt|密集箭雨|
|三重箭|17、23、28|bow/shot 三次或首格單播 cast/triple|無|
|縛影箭|23 離弦、命中|bow/shot、hit/magic|束縛纏緊|
|穿雲鷹擊|0 蓄勢、54 離弦、命中|charge/bow、arrow/fly、hit/strong|鷹嘯|
|冰槍|20 放出、接觸|swing/staff/thrust、hit/magic|冰晶裂響|
|雷擊|29 落雷|thunder/near|短促放電|
|震退波|18 擴散|boom/magic|無|
|霜華綻放|35 綻放|boom/light|冰花碎裂|
|連鎖閃電|26 首擊、視覺每跳約 +3 格，最多三跳|hit/magic，後跳漸弱|短電弧|
|隕火|54 放出、84 落地|cast/fire、boom/strong/magic|火石下墜|
|千羽迴信|15 開信、有目標時第 n 隻於 15+36n 飛出，+18 命中，n=1…12，爆裂看實際累計|talent、arrow/fly、hit/magic、heroSlam|紙翼振動|
