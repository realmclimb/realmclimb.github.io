"""Blender 4.3。將低潮約束解轉回正式綁定的局部旋轉，從動作曲線逐格匯出。"""

from pathlib import Path
from math import atan2

src = (Path(__file__).resolve().parents[3] / "lab/boss_motion/bake.py").read_text()
exec(src[: src.index("# 跨 UV")])
old = json.loads(Path(args[2]).read_text().split("export default")[1])
candidate = json.load(open(args[3]))


def delta(keys, i):
    v = Vector(keys[3 * i : 3 * i + 3])
    return Quaternion(v.normalized(), v.length) if v.length else Quaternion()


baseline = {}
for i in range(56):
    source(i + 65)
    for name in candidate:
        bone = pb[name]
        reference = bone.rotation_quaternion.copy() @ delta(old[name], i).inverted()
        baseline[name, i] = reference
        bone.rotation_quaternion = reference @ delta(candidate[name], i)
    for bone in pb:
        for prop in ("location", "rotation_quaternion"):
            bone.keyframe_insert(data_path=prop, frame=i + 65)
rig.animation_data.action.name = "沼背獸 低潮換掌"
result = {n: [] for n in candidate}
for i in range(56):
    scene.frame_set(i + 65)
    assert np.isfinite(verts()).all()
    for name, values in result.items():
        q = baseline[name, i].inverted() @ pb[name].rotation_quaternion
        v = Vector(q.xyz) if hasattr(q, "xyz") else Vector((q.x, q.y, q.z))
        values.extend(round(a, 7) for a in v.normalized() * (2 * atan2(v.length, q.w)))
Path(output).write_text(
    "// Blender 60 Hz 低潮換掌，第 65 格開始的局部轉角。\nexport default "
    + json.dumps(result, separators=(",", ":"))
    + "\n"
)
