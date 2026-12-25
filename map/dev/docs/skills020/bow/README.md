# 弓動作
只用 e112e3bf 的弓架勢，未接遊戲。每招一份 c/bo_*.json，骨架同 skill020。motion.shots 是放箭秒數，nock 每列為一支箭扣弦的起訖秒。箭尾與弦中點共用 weapon_bow 的 HOOK，沿箭台方向伸出 0.58 m。多箭以同一點搭弦，微分向。視圖依序右前、左、後、上，標號為 60 Hz 格號，放箭後不畫飛行特效。

每招同名 txt 依序為片段、性別、Hz、含放箭時刻的樣本數、穿身筆數、[腕角最大度數、兩腳最低網格頂點離地最小／最大 mm、著地單步滑移 mm、搭箭時箭台相對箭尾最小前向分量 m、最大拉距 m、上臂貼胸 mm]、穿身明細。上臂按範本另列。弓身、弦、箭各自套用 skill_body 的武器尺，使用握拳蒙皮。交件跑原三射線同算法的本機 C++ 加速版。腳底以角色原點 y=0 為地面，沒有扣掉站姿高度。

以快射為例，先用 capture.py 取弓及角色，在 dev/weapons/pose 執行下列指令。

```sh
python bo_prepare.py "$SRC" "$ACT"
python bo_skills.py "$ACT" BO_QUICK ../../../c/bo_quick.json
node bo_natural.mjs ../../../c/bo_quick.json
for s in m f; do python bo_check.py "$ACT" ../../../c/bo_quick.json "$s"; done
python bo_sheet.py "$ACT" quick ../../docs/skills020/bow 0 9 17 21 25 33 35 39 48
```

快射、三重箭、縛影箭男角骨盆下調 4.4 mm。相對原架勢左右靴底蒙皮的最大高度誤差（60、120、144 Hz 合計，mm）如下。原架勢後腳本身比前腳高，表內分腳使用同側的原始高度。txt 的最低點仍是實際世界高度。

| 招式 | 男左 | 男右 | 女左 | 女右 |
|---|---:|---:|---:|---:|
| 快射 |4.431|4.406|0.038|0.042|
| 三重箭 |4.603|4.406|1.487|0.797|
| 縛影箭 |4.481|4.406|2.385|0.488|
