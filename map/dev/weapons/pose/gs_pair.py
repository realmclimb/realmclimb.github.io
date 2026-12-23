"""雙手劍。以兩掌共用同一根劍柄為約束，在角色座標中解雙臂。"""

from engine import *

GAP = 0.142
WRIST = {"d": (-19.5, 19.5), "e": (-19.5, 19.5)}
FREE_ARM = dict(b=(1, 143), φ=(-70, 154), a=(-62, 163), r=(-99, 109), p=(-98, 98), **WRIST)


def seed(run):
    l, r = (
        ((16, 2, 55, 80, 76, 0, 0), (-41, 28, 19, 68, -67, 0, 0))
        if run
        else ((22, 7, 58, 61, 52, 0, 0), (20, 13, 40, 55, 20, 0, 0))
    )
    return {s: dict(zip(KEYS, v)) for s, v in zip("LR", (l, r))}


def direction(deg, angle):
    t, u = R(deg), R(angle)
    return np.array((-np.sin(t) * np.cos(u), np.sin(u), np.cos(t) * np.cos(u)))


from functools import lru_cache
import ctypes, subprocess, tempfile


@lru_cache(None)
def solver():
    with tempfile.TemporaryDirectory() as tmp:
        path = tmp + "/ik.so"
        subprocess.run(
            [
                "c++",
                "-std=c++17",
                "-O3",
                "-shared",
                "-fPIC",
                str(Path(__file__).with_name("gs_ik.cpp")),
                "-o",
                path,
            ],
            check=True,
        )
        f = ctypes.CDLL(path).pairSolve
    f.argtypes = [np.ctypeslib.ndpointer(np.float64, flags="C_CONTIGUOUS")] * 3 + [ctypes.c_int]
    f.restype = ctypes.c_double
    return f


def fit(
    W,
    start,
    at,
    axis,
    run=0.0,
    free=False,
    keep=0.035,
    align=0.38,
    weight=28,
    rounds=38,
    aim_weight=1.6,
    bridge=False,
):
    T = yaw(W["Spine2"]).T
    B = Body(W, 0.056)
    if free and not run:
        h = W["Head"]
        a = h[:3, 3]
        b = h[:3, 1]
        B.c[2] = (a + 0.084 * b, a + 0.227 * b, 0.359)
    data = []
    for n in ["Left", "Right"]:
        A, E, H = [W[n + b][:3, 3] for b in ["Arm", "ForeArm", "Hand"]]
        data.extend([*(T @ A), np.linalg.norm(E - A), np.linalg.norm(H - E)])
    data.extend([*(T @ at), *(T @ axis), GAP, weight, align, run, keep])
    for a, b, r in B.c:
        data.extend([*(T @ a), *(T @ b), r])
    lim = {**LIMIT, **(FREE_ARM if free else WRIST)}
    bounds = np.array([lim[k] for s in "LR" for k in KEYS], float)
    if bridge:
        bounds[0:3] = [[-67, 86], [-82, 85], [-100, 169]]
        bounds[7] = [-70, 85]
    x = np.clip([start[s][k] for s in "LR" for k in KEYS], *bounds.T)
    score = solver()(np.array(data + [aim_weight]), x, bounds, rounds)
    return {s: dict(zip(KEYS, x[j * 7 : j * 7 + 7])) for j, s in enumerate("LR")}, score**0.5


# 動作一圈兩次落腳。護手跟著軀幹，劍尖延後約 1/8 圈才到最低。
def target(W, name, u):
    walk = name == "MH_WALK"
    fight = name == "Sword_Idle"
    run = name == "MH_RUN"
    hips = W["Hips"][:3, 3]
    t = u * np.pi * 2
    sway = np.sin(t)
    bob = np.sin(2 * t - 0.45)
    if run:
        at = np.array([-0.307 + 0.009 * sway, 0.836 + 0.016 * bob, 0.135 + 0.015 * sway])
        a = direction(154 + 1.6 * sway, -20 + 1.9 * np.sin(2 * t - 1.8))
    else:
        at = np.array([-0.076, 0.781, 0.385])
        if walk:
            at += [0.012 * sway, 0.012 * bob, 0.006 * np.cos(t)]
        if fight:
            at += [-0.028, 0.062, 0.004]
        a = direction(
            (22 if not fight else 26) + (2 if walk else 0.7) * sway,
            (24 if fight else 17) + (1.7 * np.sin(2 * t - 1.5) if walk else 0.7 * sway),
        )
    at += [hips[0] * 0.5, hips[1] - 0.73, hips[2] * 0.92]
    return at, a


def paired(kit, W, q):
    w = put(W, q, kit.sex)
    return Pose(w, q, {"trial-sword": ("R", kit.plan.HELD(kit, w, ""))}, (1, 1))


def cycle(kit, name, F):
    run = name == "MH_RUN"
    F = [forward(lean(kit, w) if run else w, (44, -24) if run else (33, 36)) for w in F]
    prev = seed(run)
    done = []
    n = len(F) - 1
    for i, W in enumerate(F[:-1] * 2):
        at, a = target(W, name, (i % n) / n)
        if not i:
            prev = choose(W, at, a, run, run)
        prev, _ = fit(W, prev, at, a, run, run, keep=0.088, rounds=30)
        if i >= n:
            done.append(paired(kit, W, prev))
    return done + [done[0]]


def steady_run(kit, F, share=0.7, keep=0.6):
    """跑步拖劍。cycle 讓劍停在空間裡、手臂去補胸口的起伏，左臂一格要轉近 30 度，看起來在抖。
    這裡先求整圈的中間姿勢，每格都從它出發求解；劍跟著胸口走三成，兩手握點照樣精準。"""
    seqs = cycle(kit, "MH_RUN", F)
    n = len(F) - 1
    mid = {s: {k: float(np.median([p.q[s][k] for p in seqs[:-1]])) for k in KEYS} for s in "LR"}
    Ws = [forward(lean(kit, w), (44, -24)) for w in F[:-1]]
    goal = [target(w, "MH_RUN", i / n) for i, w in enumerate(Ws)]
    spot = np.array([(np.linalg.inv(w["Spine2"]) @ np.append(a, 1))[:3] for w, (a, _) in zip(Ws, goal)])
    aim_ = np.array([w["Spine2"][:3, :3].T @ d for w, (_, d) in zip(Ws, goal)])
    p0, d0 = spot.mean(0), nz(aim_.mean(0))
    done = []
    for w, p, d in zip(Ws, spot, aim_):
        M = w["Spine2"]
        at = (M @ np.append(p0 + (p - p0) * share, 1))[:3]
        q, _ = fit(w, mid, at, M[:3, :3] @ nz(d0 + (d - d0) * share), True, True, keep=keep, rounds=60)
        done.append(paired(kit, w, q))
    return done + [done[0]]


# 橫掃以角色的正前方為零度，正角朝持劍側。時間點沿用原片的接觸格。
CONTACT = {"MH_A1": 0.188, "MH_A2": 0.26, "MH_A3": 0.336, "MH_HV": 0.657}


def action(kit, name, F, previous=None):
    # 原動作腰身本身已有近半圈旋轉。揮砍相對肩線編排，避免重複疊一圈。
    from scipy.interpolate import PchipInterpolator

    n = len(F) - 1
    if name in CONTACT:
        u = CONTACT[name] / kit.clips.dur(name)
        start = (15, 21, -0.05, -0.22, 0.39)
        left = (-49, 10, 0.11, -0.109, 0.434)
        right = (53, 19, -0.15, -0.13, 0.38)
        keys = {
            "MH_A1": [start, (42, 41, -0.13, -0.14, 0.31), (-39, 7, 0.06, -0.16, 0.36), left, left],
            "MH_A2": [left, (-34, 7, 0.08, -0.10, 0.41), (72, 10, -0.18, -0.10, 0.38), right, right],
            "MH_A3": [
                right,
                (39, 59, -0.09, -0.06, 0.33),
                (-34, 7, 0.07, -0.15, 0.39),
                (-52, -7, 0.12, -0.21, 0.37),
                left,
            ],
            "MH_HV": [
                start,
                (42, 74, -0.18, 0.05, 0.37),
                (-46, 15, 0.05, -0.10, 0.38),
                (-56, -18, 0.11, -0.21, 0.37),
                left,
            ],
        }[name]
        curve = PchipInterpolator([0, u * 0.48, u, u + 0.46 * (1 - u), 1], keys)
    F = [forward(w, (32, 32)) for w in F]
    done = []
    for i, W in enumerate(F):
        t = i / n
        if name in CONTACT:
            yaw0, pitch, *offset = curve(t)
        else:
            bump = np.sin(t * np.pi) ** 2 if name == "Sword_BlockHit" else 0.0
            yaw0, pitch = -58, 26 + 4 * bump
            offset = [-0.13, -0.061, 0.414 - 0.012 * bump]
            if name == "Sword_BlockHit":
                # 受力低頭時讓雙肘先沉，再隨回正收回。兩端沿用原格擋的握點及劍向。
                offset[1] -= (0.34 if kit.sex == "m" else 0.21) * ease(min(t * 5, (1 - t) * 3))
        T = yaw(W["Spine2"])
        p = W["Spine2"][:3, 3] + T @ offset
        d = T @ direction(yaw0, pitch)
        if i == 0:
            prev = previous or choose(W, p, d, 0, True)
        # 接觸前後以正面為準，避免原片胸口扭轉把刃帶到目標外。
        c = 0
        if name in CONTACT:
            c = {"MH_A2": 0.0, "MH_A3": 0.45}.get(name, 1.0) * np.exp(-(((t - u) / 0.177) ** 2))
            d = nz((1 - c) * d + c * np.array([0.0, 0.027, 1.0]))
            p = (1 - c) * p + c * (W["Spine2"][:3, 3] + np.array([-0.03, -0.19, 0.41]))
        prev, _ = fit(
            W,
            prev,
            p,
            d,
            free=True,
            keep=0.23 if name in ("MH_A2", "MH_A3") else 0.21,
            weight=32 if name == "MH_A2" else 42,
            align=0.58,
            aim_weight=1.6 + 3.4 * c,
        )
        done.append(paired(kit, W, prev))
    if name == "Sword_Block":
        done[-1] = done[0]
    return done


def initial(W, at, axis, run, free):
    # 於每段首格搜尋兩臂的可行區域，避免腕骨卡在反向的局部最小值。
    limits = {**LIMIT, **(FREE_ARM if free else WRIST)}
    lo, hi = np.asarray([limits[k] for k in KEYS]).T
    bank = np.random.default_rng(308).uniform(lo, hi, (20000, 7))
    out = {}
    for s, k in [("L", 1), ("R", -1)]:
        h, e = wrists(W, s)(bank)
        p = h[:, :3, 3] + h[:, :3, :3] @ (PALM * (k, 1, 1))
        want = at - axis * GAP if k == 1 else at
        target = W[SIDE[s][0] + "Arm"][:3, 3] + np.array(
            [0.13 * k, -0.14, -0.17 if run and k < 0 else 0.02]
        )
        cost = (
            24 * ((p - want) ** 2).sum(1)
            + 0.38 * ((h[:, :3, 2] - axis) ** 2).sum(1)
            + 0.4 * ((e - target) ** 2).sum(1)
        )
        out[s] = dict(zip(KEYS, bank[np.argmin(cost)]))
    return out


def choose(W, p, d, run, free):
    limits = {**LIMIT, **(FREE_ARM if free else WRIST)}
    lo, hi = np.array([limits[k] for k in KEYS]).T
    bank = [seed(run), initial(W, p, d, run, free)]
    for row in np.random.default_rng(387).uniform(lo, hi, (42, 2, 7)):
        bank.append({s: dict(zip(KEYS, j)) for s, j in zip("LR", row)})
    return min((fit(W, b, p, d, run, free, keep=0.022, rounds=46) for b in bank), key=lambda x: x[1])[0]


def forward(W, opening):
    # 鎖骨前引，縮短肩帶至柄尾的距離。使用連桿旋轉，保留上臂長度。
    out = dict(W)
    for s, (n, k) in SIDE.items():
        deg = opening[0 if s == "L" else 1]
        t = R(deg * k)
        a, b = np.cos(t), np.sin(t)
        M = yaw(W["Spine2"])
        rot = M @ np.array([[a, 0, -b], [0, 1, 0], [b, 0, a]]) @ M.T
        point = W[n + "Shoulder"][:3, 3]
        L = mat(rot, point - rot @ point)
        for part in ("Shoulder", "Arm", "ForeArm", "Hand"):
            out[n + part] = L @ W[n + part]
    return out


def change_side(kit, rest, run):
    """劍從身前往持劍側兜過，正反播放共用同一條軌跡。"""
    from scipy.interpolate import PchipInterpolator

    path = PchipInterpolator(
        [0, 0.28, 0.54, 0.77, 1],
        [
            [32, 23, -0.03, 0.78, 0.42],
            [57, 14, -0.128, 0.81, 0.37],
            [93, 6, -0.225, 0.86, 0.28],
            [127, -6, -0.27, 0.88, 0.21],
            [161, -20, -0.275, 0.83, 0.09],
        ],
    )
    frames = [run]
    q = run.q
    for i in range(23, -1, -1):
        t = i / 24
        W = mix(rest.W, run.W, t)
        a, b, *p = path(t)
        q, _ = fit(W, q, np.array(p), direction(a, b), t, True, keep=0.23, weight=48, align=0.61)
        frames.append(paired(kit, W, q))
    # 逐格往前追會在中途換一次肘向，手腕一格折二十幾度。把整段抹平當起點再解，兩端不動。
    # 有兩種解時抹平也可能卡在中間，所以幾種力道都試，留每格轉得最少的那一組
    first = frames[::-1]
    Ws = [mix(rest.W, run.W, i / 24) for i in range(25)]

    def jerk(L):
        Q = [[x for s in "LR" for x in turn(f.W, f.q[s], s, kit.sex)] for f in L]
        step = [[D(a.rotation_difference(b).angle) for a, b in zip(p, q)] for p, q in zip(Q, Q[1:])]
        return max(min(x, 360 - x) for r in step for x in r)

    top, low = first, jerk(first)
    for keep in (0.23, 0.35, 0.5):
        for times in (2, 5):
            now = first
            for _ in range(4):
                L = [(w, {k: dict(v) for k, v in f.q.items()}) for w, f in zip(Ws, now)]
                for s in "LR":
                    smooth(L, s, kit.sex, times)
                now = [first[0]]
                for i in range(1, 24):
                    a, b, *p = path(i / 24)
                    q, _ = fit(Ws[i], L[i][1], np.array(p), direction(a, b), i / 24, True, keep=keep, weight=48, align=0.61)
                    now.append(paired(kit, Ws[i], q))
                now.append(first[-1])
                x = jerk(now)
                if x < low - 0.1:
                    top, low = now, x
    print("換邊每格最大轉角", round(jerk(first)), "→", round(low), flush=True)
    return top


def draw_pair(kit, rest):
    """拔劍先接護手，抽到右側時左手扣柄尾。收劍反向。"""
    from scipy.interpolate import PchipInterpolator

    F = kit.clips.frames("Idle", 36, False, True)
    w = F[0]
    hang = kit.hang(w, "trial-sword")
    p0 = hang[:3, 3] + hang[:3, 2] * 0.009
    # 從左後方繞過背面，劍尖不從頭頂穿過。
    path = PchipInterpolator(
        [0, 0.26, 0.54, 0.74, 1],
        [
            [*p0, -94, -45],
            [-0.31, 1.14, -0.14, -166, -28],
            [-0.34, 0.95, 0.135, -226, -18],
            [-0.213, 0.895, 0.32, -273, 6],
            [-0.03, 0.78, 0.436, -328, 24],
        ],
    )
    out = []
    restq = angles(w, kit.sex)
    for s in "LR":
        for k in KEYS:
            restq[s][k] = float(np.clip(restq[s][k], *FREE_ARM[k]))
    start = 10
    last = None
    for i in range(start, 37):
        u = (i - start) / (36 - start)
        W = mix(F[i], rest.W, ease((u - 0.7) / 0.3))
        x, y, z, a, b = path(ease(u))
        p = np.array([x, y, z])
        axis = direction(a, b)
        if last is None:
            last = initial(W, p, axis, True, True)
        grip = ease((u - 0.44) / 0.31)
        last, _ = fit(W, last, p, axis, 0, True, keep=0.115, align=0.5 * grip, weight=30 * grip)
        if i == start:
            first = last
            for j in range(start):
                f = ease(j / start)
                q = blendq(restq, first, f)
                q["L"] = restq["L"]
                w = put(F[j], q, kit.sex)
                out.append(
                    Pose(w, q, {"trial-sword": (None, kit.hang(w, "trial-sword"))}, (0.25, 0.25 + 0.75 * f))
                )
        q = blendq(last, rest.q, ease((u - 0.80) / 0.2))
        q["L"] = blendq(restq, q, ease((u - 0.06) / 0.67))["L"]
        w = put(W, q, kit.sex)
        local = kit.held(w, "R", slide=-0.009, turn=rz(90))
        # 各骨長度有限，交給手掌前先從背帶移到掌心，不讓劍跳到另一個座標系。
        weapon = mix({"s": kit.hang(w, "trial-sword")}, {"s": local}, ease(u / 0.29))["s"]
        out.append(Pose(w, q, {"trial-sword": ("R", weapon)}, (0.25 + 0.75 * grip, 1)))
    return out


def lean(kit, w):
    """脊椎前傾，頭頸稍微抬回視線。以原長度轉動各節再求手臂。"""
    w = dict(w)
    for joint, a in [("Spine", 21), ("Neck", -9)]:
        pivot = w[joint]
        shift = pivot @ mat(rx(a), np.zeros(3)) @ np.linalg.inv(pivot)
        changed = {joint}
        for n in kit.d["names"]:
            if n == joint or kit.d["parent"][n] in changed:
                w[n] = shift @ w[n]
                changed.add(n)
    return w
