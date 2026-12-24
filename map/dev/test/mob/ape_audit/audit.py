"""60 Hz。平地讀匯出片段，坡地用庫內求解器重建。所有解碼、射線中間檔都留在臨時目錄。"""
# python3 map/dev/test/mob/ape_audit/audit.py [run death] [--slope -15]
# 需要 Node、NumPy、SciPy、Blender。輸出每種動作與坡度一行 JSON，格號從零開始。

import os, sys, json, subprocess, tempfile, argparse, contextlib
from pathlib import Path

os.environ["OPENBLAS_NUM_THREADS"] = "1"
import numpy as np

HERE = Path(__file__).resolve().parent
MAP = HERE.parents[3]
SRC = MAP / "dev/animation/ape"
D = str(SRC) + os.sep
NAMES_IN = "idle_look idle_scratch walk run threat monkey_bite monkey_tug monkey_steal hit death".split()


def load_model():
    global NAMES, ID, NJ, UP, HEAD, ORD, V0, N0, UV, JI, JW, TRI, LID
    subprocess.run(["node", HERE / "decode.cjs"], check=True)

    g = json.load(open(MAP / "g/ape.json"))
    nodes = g["nodes"]
    bones = g["skins"][0]["joints"]
    NAMES = [nodes[k]["name"][5:] for k in bones]
    ID = {n: i for i, n in enumerate(NAMES)}
    NJ = len(NAMES)
    UP = [next((i for i, n in enumerate(bones) if k in nodes[n].get("children", [])), -1) for k in bones]
    HEAD = -np.fromfile("buf6", "f").reshape(-1, 4, 4)[:, 3, :3].astype(float)

    def depth(i):
        return 0 if UP[i] < 0 else 1 + depth(UP[i])

    ORD = sorted(range(NJ), key=depth)
    V0, N0, UV, JI, JW, TRI = [
        np.fromfile("buf" + str(i), t).reshape(-1, n).astype(dtype)
        for i, (t, n, dtype) in enumerate(
            [("f", 3, float), ("f", 3, float), ("f", 2, float), ("B", 4, int), ("B", 4, float), ("H", 3, int)]
        )
    ]
    JW /= 255
    LID = None

    # 原始 rig.py 預設讀美術工作站私有 GLB/NPZ。以同版匯出網格、反綁定矩陣取代初始化。
    # 坡面不重建獨立眼皮位移；四肢、頭與軀幹均使用原求解器。
    for filename in ("rig.py", "mo.py", "clips.py", "look.py"):
        path = SRC / filename
        source = path.read_text(encoding="utf8")
        if filename == "rig.py":
            source = source[source.index("def rx(") :]
        for dep in ("rig", "mo", "clips"):
            source = source.replace("from " + dep + " import *", "")
        source = source.replace("open('/dev/shm/ape/acts.py')", "open(SRC/'acts.py',encoding='utf8')")
        source = source.split("if __name__")[0]
        exec(compile(source, str(path), "exec"), globals())


def sk(m):
    # 與逐點線性混合蒙皮相同，依四個權重依序累加。
    y = np.zeros_like(V0)
    for j in range(4):
        a = m[JI[:, j], :3]
        y += (np.einsum("nij,nj->ni", a[:, :, :3], V0) + a[:, :, 3]) * JW[:, j, None]
    return y


def flat(n):
    c = json.load(open(MAP / "c/ape.json"))["ape_" + n.replace("monkey_", "")]
    t = np.linspace(0, c["duration"], round(c["duration"] * 60) + 1)
    R = [{} for _ in t]
    T = [{} for _ in t]
    for a in c["tracks"]:
        b, k = a["name"][5:].split(".")
        ts = a["times"]
        v = np.array(a["values"]).reshape(len(ts), -1)
        if k == "quaternion":
            for o, x in zip(R, Slerp(ts, Rot.from_quat(v))(t.clip(ts[0], ts[-1])).as_matrix()):
                o[b] = x
        else:
            i = ID[b]
            q = HEAD[i] - (HEAD[UP[i]] if UP[i] >= 0 else 0)
            for o, x in zip(T, np.stack([np.interp(t, ts, u) for u in v.T], 1) - q):
                o[b] = x
    fn = globals()[n] if n in ["walk", "run"] else FN.get(n, lambda t: pose_of(ACT[n], t))
    return (
        [dict(M=fk(a, b), limb=fn(i / 60).limb) for i, (a, b) in enumerate(zip(R, T))],
        WALK["v"] if n == "walk" else RUN["v"] if n == "run" else 0,
        n in ("walk", "run", "idle_scratch", "idle_look"),
    )


def audit_clip(name, slope):
    # 片段首格為 0。斜坡的 get() 另跑掌位、尾巴、身體高度及落地求解。
    if slope:
        fr, v, loop = get(name, (0, slope))
        if loop:
            fr = fr + [fr[0]]
    else:
        fr, v, loop = flat(name)
    M = np.stack([o["M"] for o in fr])
    st = np.array([[o["limb"][k][5] for k in PAD] for o in fr]) > 0.98
    return audit(M, st, v, loop, np.tan(np.deg2rad(slope)))


def angle(d):
    return np.rad2deg(np.arccos(d.clip(-1, 1)))


def audit(M, st, v, loop, s):
    n = len(M)
    J = (M @ np.c_[HEAD, np.ones(NJ)][None, :, :, None])[:, :, :3, 0]
    flex = []
    for k, (b, c, d, _) in LIMB.items():
        x, y, z = [J[:, ID[h]] for h in (b, c, d)]
        unit = lambda p: p / np.linalg.norm(p, axis=1)[:, None]
        flex.append(angle((unit(y - x) * unit(z - y)).sum(1)))
    R = M[:, :, :3, :3]
    turn = angle(((R[1:] * R[:-1]).sum((2, 3)) - 1) * 0.5)
    loc = R.copy()
    for i in ORD:
        if UP[i] >= 0:
            loc[:, i] = R[:, UP[i]].transpose(0, 2, 1) @ R[:, i]
    lt = angle(((loc[1:] * loc[:-1]).sum((2, 3)) - 1) * 0.5)
    f, b = np.unravel_index(turn.argmax(), turn.shape)
    lo = 10
    fl = -10
    slip = 0
    padlo = 10
    cum = np.zeros(4)
    first = None

    run = {}
    mx = each = 0.0
    best = 0.0
    record = None
    for t, m in enumerate(M):
        p = sk(m)
        h = p[:, 1] - s * p[:, 2]
        # 逐格以四個近鄰的法線篩出最嚴重候選，再於 Blender 以五條射線複核該格的整個掌。
        for k, ix in HANDV.items():
            palm = p[ix]
            z = OTH[k]
            area = (p[z] >= palm.min(0) - 0.1) & (p[z] <= palm.max(0) + 0.1)
            z = z[area.all(1)]
            if len(z) < 4:
                continue
            dis, ids = cKDTree(p[z]).query(palm, k=4, distance_upper_bound=0.09)
            ok = np.isfinite(dis[:, 3])
            if not ok.any():
                continue
            nearest = z[ids[ok]]
            ii = np.unique(nearest)
            norm = np.zeros_like(p)
            for i in range(4):
                norm[ii] += np.einsum("kij,kj->ki", m[JI[ii, i], :3, :3], N0[ii]) * JW[ii, i, None]
            dot = ((p[nearest] - palm[ok, None]) * norm[nearest]).sum(2).min(1)
            score = dot.max()
            if score > best:
                best = score
                record = (t, k, NAMES[MAIN[nearest[dot.argmax(), 0]]], ix[ok][dot.argmax()])
        if h.min() < lo:
            lo = h.min()
            at_ = (t, NAMES[MAIN[h.argmin()]])
        if t == 0:
            first = p
        for i, (k, ix) in enumerate(PAD.items()):
            padlo = min(padlo, h[ix].min())
            if st[t, i]:
                fl = max(fl, h[ix].min())
            if t and st[t - 1, i] and st[t, i]:
                active = ix[(h[ix] < 0.012) & (oh[ix] < 0.012)]
                if len(active) >= 4:
                    step = (p[active] - old[active])[:, [0, 2]] + [0, v / 60]
                    cum[i] += np.linalg.norm(step, axis=1).mean()
                    slip = max(slip, cum[i])
            else:
                cum[i] = 0
            q = p[ix][:, [0, 2]] + [0, v * t / 60]
            if not st[t, i]:
                run.pop(i, None)
                continue
            if i not in run:
                run[i] = (q, h[ix], q)
            home, hh, prev = run[i]
            z = (hh < 0.012) & (h[ix] < 0.012)
            if z.sum() >= 4:
                mx = max(mx, np.linalg.norm((q - home)[z].mean(0)))
                each = max(each, np.linalg.norm((q - prev)[z].mean(0)))
            run[i] = (home, hh, q)

        old = p
        oh = h
    hip = np.isin(MAIN, [ID[b] for b in ["010", "011", "012", "000"]]) & (V0[:, 0] < 0)
    result = {
        "格數": n,
        "踩地漂移mm": mx * 1000,
        "單步漂移mm": each * 1000,
        "累積滑動mm": slip * 1000,
        "承重掌最高mm": fl * 1000,
        "掌最低mm": padlo * 1000,
        "全身最低mm": lo * 1000,
        "最低格": at_[0],
        "最低骨": at_[1],
        "末格髖高mm": h[hip].min() * 1000,
        "肘膝最小度": np.min(flex),
        "肘膝最大度": np.max(flex),
        "局部最大轉角度": lt.max(),
        "世界最大轉角度": turn.max(),
        "轉角格": int(f + 1),
        "轉角骨": NAMES[b],
    }
    if loop:
        result["首尾最大差mm"] = np.linalg.norm(p - first, axis=1).max() * 1000
        result["接縫步最大度"] = angle(((R[-1] * R[-2]).sum((1, 2)) - 1) * 0.5).max()
    result = {k: round(float(x), 3) if isinstance(x, (float, np.floating)) else x for k, x in result.items()}
    if record:
        frame, k, _, _ = record
        tri = TRI[np.isin(TRI, OTH[k]).all(1)]
        np.savez("ray.npz", q=sk(M[frame]), tri=tri, ix=HANDV[k], tag=np.array(NAMES)[MAIN])
        subprocess.run(
            ["blender", "-b", "-t", "2", "--python-exit-code", "1", "-P", HERE / "rays.py"],
            check=True,
            stdout=sys.stderr,
        )
        result.update({"候選格": frame, "肢": k, **json.loads(Path("ray.json").read_text())})
    else:
        result["互穿mm"] = 0
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("actions", nargs="*", help="留空跑十招，或指定 " + ", ".join(NAMES_IN))
    parser.add_argument("--slope", type=int, choices=[0, 15, -15], help="留空跑平地、上下坡")
    args = parser.parse_args()
    names = args.actions or NAMES_IN
    if set(names) - set(NAMES_IN):
        parser.error("動作名稱不符")
    origin = Path.cwd()
    with tempfile.TemporaryDirectory() as temp:
        os.chdir(temp)
        try:
            load_model()
            for name in names:
                for slope in ([0, 15, -15] if args.slope is None else [args.slope]):
                    with contextlib.redirect_stdout(sys.stderr):
                        r = audit_clip(name, slope)
                    print(
                        json.dumps({"動作": name, "坡度": slope, **r}, ensure_ascii=False, allow_nan=False),
                        flush=True,
                    )
        finally:
            os.chdir(origin)


if __name__ == "__main__":
    main()
