"""把 Blender 輸出攤平，固定骨只儲存一次。"""

import json, sys

result = {}
for sp in ("deer", "ibex"):
    data = json.load(open(sp + ".json"))
    keys = ["load", "run", "brake", "kick" if sp == "deer" else "butt"]
    result[sp] = d = {k: data[k] for k in ("length", "pads", "contacts")}

    def rot(row, i):
        return row[7 + 4 * i : 11 + 4 * i]

    static = []
    dynamic = []
    for i in range(len(data["bones"])):
        q = rot(data["load"][0], i)
        fixed = all(q == rot(r, i) for k in keys for r in data[k])
        (static if fixed else dynamic).append(i)
    d["bones"] = [data["bones"][i] for i in dynamic + static]
    d["fixed"] = [rot(data["load"][0], i) for i in static]
    for key in keys:
        d[key] = [
            v
            for row in data[key]
            for v in row[:7] + [x for i in dynamic for x in rot(row, i)]
        ]
with open(sys.argv[1], "w") as f:
    f.write(
        "// Blender 烘焙的根位置、根朝向與局部骨旋轉。重建方式見 docs/hoof_charge。\nexport default "
    )
    json.dump(result, f, separators=(",", ":"))
    f.write("\n")
