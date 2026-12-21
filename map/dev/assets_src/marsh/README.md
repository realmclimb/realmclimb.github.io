# 沼背獸（第二幕結尾個人首領，Lv.9 菁英）

- 模型：製作人 12-22 Meshy Agent 建模＋Meshy 四足自動綁骨（creature_gou，和現有鱷魚同一類）。美術定稿：沼背獸四面圖。
- marsh.json：地圖用 glTF JSON（npc_web＋npc_lod）：近景 10,000 面、遠景 3,500 面，貼圖 1024。
- **骨頭改名**：Meshy 輸出骨名是 joint_01～67，Claude 依骨架層級與綁定位置逐根對到現有鱷魚骨名（root、hips、spine_02/03、chest、neck1、head、snout_01/02、tail1～6、clavicle/frontUpr/frontLwr/frontHorselink/frontFoot、rearUpr/rearLwr/rearHorselink/rearFoot、腳趾 0～3），所以現有鱷魚動作程式可以直接套。與舊鱷魚的差別：尾巴 6 節（舊 8 節）、每腳 4 趾（舊 3 趾）、多兩節腰椎（pelvis_a／pelvis_b）、沒有 belly／throat。
- 8 段動作（Claude 用動作實驗室的鱷魚步態與招式程式烤出，30 fps）：

| 檔名 | 用途 | 來源 |
|---|---|---|
| marsh_croc_idle | 待機 | 鱷魚 idle 步態 |
| marsh_croc_walk | 走 | 鱷魚 walk 步態（最快到小跑，沒有奔跑：製作人 12-03 決定） |
| marsh_croc_lunge | 衝撞 | 鱷魚衝咬（衝 4 m），遊戲端拉長位移 |
| marsh_croc_tailswipe | 甩尾 | **新做**：蓄力 0.4 秒→0.45～0.75 秒橫掃→收回，共 1.6 秒 |
| marsh_croc_warn | 預警（壓低身子） | **新做**：1.4 秒可循環，身體壓低、頭貼地、尾巴慢擺 |
| marsh_croc_hit | 受擊 | 鱷魚輕受擊（0.2 秒命中） |
| marsh_croc_death | 死亡 | 鱷魚死亡（貼地、不翻身） |
| marsh_croc_emerge | 出水 | **新做**：2.0 秒，抬頭甩水→前腳踏上岸；身體從水下升上來由遊戲移位 |

- crocact_marsh.js：新增三段的程式（附在動作實驗室 crocact.js 尾端）。
- 待互審：甩尾幅度、預警辨識度、出水與 a2Rise 鏡頭的時間對齊。製作人早上看影片；不滿意就改用 Meshy 文字轉動畫測試。
- 接入：取代現在的「野豬放大 1.45 倍＋深灰綠」暫代（act2 主線 09，戰鬥中心約 705,678）。
