# 弓動作
只用 e112e3bf 的弓架勢，未接遊戲。每招一份 c/bo_*.json，骨架同 skill020。motion.shots 是放箭秒數，nock 每列為一支箭扣弦的起訖秒。箭尾與弦中點共用 weapon_bow 的 HOOK，沿箭台方向伸出 0.58 m。多箭以同一點搭弦，微分向。視圖依序右前、左、後、上，標號為 60 Hz 格號，放箭後不畫飛行特效。

每招同名 txt 依序為片段、性別、Hz、含放箭時刻的樣本數、穿身筆數、[腕角最大度數、兩腳最低網格頂點離地最小／最大 mm、著地單步滑移 mm、搭箭時箭台相對箭尾最小前向分量 m、最大拉距 m、上臂貼胸 mm]、穿身明細。上臂按範本另列。弓身、弦、箭各自套用 skill_body 的武器尺，使用握拳蒙皮。交件跑原三射線同算法的本機 C++ 加速版。腳底以角色原點 y=0 為地面，沒有扣掉站姿高度。

以三重箭為例，先用 capture.py 取弓及角色，在 dev/weapons/pose 執行下列指令。

```sh
python bo_prepare.py "$SRC" "$ACT"
python bo_skills.py "$ACT" BO_TRIPLE ../../../c/bo_triple.json
node bo_natural.mjs ../../../c/bo_triple.json
for s in m f; do python bo_check.py "$ACT" ../../../c/bo_triple.json "$s"; done
python bo_sheet.py "$ACT" triple ../../docs/skills020/bow 0 9 17 22 27 33 42
```
