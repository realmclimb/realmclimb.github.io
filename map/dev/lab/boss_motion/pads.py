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
for f in range(len(m.world)):
    p = m.points(f)
    for j, ids in enumerate(parts):
        k = ids[p[ids, 1].argmin()]
        if p[k, 1] < 0.35:
            out[j].add(int(k))
print([len(a) for a in out])
json.dump([sorted(a) for a in out], open(sys.argv[1] + ".pads", "w"))
