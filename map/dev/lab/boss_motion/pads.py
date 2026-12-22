"""找出能構成下包絡的支撐頂點，減少執行期間的蒙皮取樣。"""

from geometry import *
import re

m = Motion(sys.argv[1])
parts = [
    np.flatnonzero(
        [
            bool(re.match("^" + end + "(Toe|Foot|Horselink).*" + side + "$", b))
            for b in m.bones
        ]
    )
    for end in ["front", "rear"]
    for side in "LR"
]
parts.append(np.setdiff1d(np.arange(len(m.pos)), np.concatenate(parts)))
out = [set() for _ in parts]
# 核對第二條定速路線及修正後的漏測趾尖。
for path in sys.argv[1:]:
    m = Motion(path)
    for f in range(len(m.world)):
        p = m.points(f)
        if path != sys.argv[1] and p[:, 1].min() > 0:
            continue
        for j, ids in enumerate(parts):
            k = ids[p[ids, 1].argmin()]
            if p[k, 1] < (0.35 if path == sys.argv[1] else 0):
                out[j].add(int(k))
# 第二輪回放量出的趾尖及前腕。第一次烘焙原片時，這幾點還沒有成為最低點。
if "rearLegL_01" in m.names:
    out[4].add(9946)
elif "pelvis_b" in m.names:
    out[2].add(11378)
    out[3].add(11)
print([len(a) for a in out])
json.dump([sorted(a) for a in out], open(sys.argv[1] + ".pads", "w"))
