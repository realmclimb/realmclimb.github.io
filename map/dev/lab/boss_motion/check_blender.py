"""將遊戲回放逐骨重載進 Blender，匯出檢視用蒙皮點雲。"""

from pathlib import Path
import sys

exec(Path(__file__).with_name("bake.py").read_text().split("# 跨 UV")[0])
rows = json.load(open(base + ".jsn"))
frames = [int(x) for x in args[2:]]
points = []
if j.get("morph"):
    body.shape_key_add(name="rest")
    shape = body.shape_key_add(name="breath")
    shape.data.foreach_set(
        "co", (np.array(j["position"], "f").flatten() + np.array(j["morph"][0], "f"))
    )
for i in frames:
    if j.get("morph"):
        shape.value = rows[i][8][0]
    source(i)
    points.append((verts() - bind[0, :3, 3]) @ W[i, 0, :3, :3].T + W[i, 0, :3, 3])
np.savez(output, frames=frames, p=points)
