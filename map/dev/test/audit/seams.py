"""全圖接合檢查（12-22 製作人：樹在斜坡一側懸空、棧道與橋面沒接上）。
在實際放置位置，把每個物件底部取多個點對「畫面上的地面三角形」量高度差，並沿所有走面逐格量看得到的面高。
用法（從工作樹根目錄；要先接上 map/m）：
  python3 map/dev/test/audit/seams.py dump  資料檔 [map 資料夾]    匯出放置資料（不開瀏覽器）
  python3 map/dev/test/audit/seams.py check 資料檔 輸出資料夾       量測，寫 seams.json
  python3 map/dev/test/audit/seams.py shot  機位.json 輸出資料夾    依機位拍照（修前修後共用同一份機位）
座標一律地圖 X、Y、海拔，單位公尺。"""

import base64
import json
import os
import subprocess
import sys
import threading
from collections import defaultdict
from functools import partial
from pathlib import Path

import numpy as np

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "smoke"), str(HERE.parent / "visual")]
R, NX, NY = 2.5, 481, 441
FLOAT, SEAM = 0.05, 0.05  # 超過 5 公分才列
# 本來就離地的東西：另有檢查或固定在別的物件上。新增的模型不在這裡就一律要著地。
SPAN = {
    "BR1": "橋板，由走面與支撐檢查負責",
    "DK1": "碼頭板，由走面與支撐檢查負責",
    "DK2": "棧道與坡道板，由走面與支撐檢查負責",
    "P16": "浮在水面的小舢舨",
    "WG_ARCH": "水門拱身，拱腳壓在橋墩上，由水門測試負責",
    "P28": "地圖屋外牆的樓梯，釘在牆上",
    "A08L": "鐘樓潮燈，掛在塔身",
    "A47": "浮在水面的小船",
    "TubeGeometry": "攀繩，兩頭綁在木樁上",
}
BURIED = {"LOG1": "巨倒木的根盤壓在山坡裡，樹幹架空由走面檢查負責", "P30": "首領場燈台石座擺在坡上，坡高那側會埋進去", "CWC": "水道石牆是擋土牆，靠岸那面本來就埋進土裡", "P16": "小舢舨吃水，船底在水面下", "L6G": "界門門柱立在斜坡上，坡高那側腳會埋深一點", "WG_END": "水門兩岸端牆是擋土牆，背後一截本來就埋進河岸", "rock": "散石半埋是正常擺法", "P26": "棧道木樁插進河床", "PL1": "碼頭木樁插進河床", "WL1": "城牆西南角順著山坡埋進去，牆頂同高"}
PILED = [("HB1", 192.7, 420.5, "第三捆乾草架在兩捆之間")]
STAIRS = [(614, 206, 2, "歐黛河邊小屋門前階梯"), (513, 293, 6, "地圖屋外牆樓梯")]
CURB = 0.2  # 轉角兩側、板子盡頭踩到草地：地面左右有高低，板端留一階以內
REACH = 4.0  # 走面任一點離最近的支撐（扣掉半個板寬）

# ---------------------------------------------------------------- 匯出
def dump(path, site=None, models=None):
    """不開瀏覽器：seams_dump.mjs 在 Node 裡跑 index.html 的正式擺放程式。"""
    args = [a for a in (site, models) if a]
    subprocess.run(["node", str(HERE / "seams_dump.mjs"), str(path), *args], check=True)


def load(path):
    b = np.memmap(path, "u1", "r")
    at, n = (int(v) for v in np.frombuffer(b[-16:].tobytes(), "<f8"))
    meta = json.loads(b[at : at + n].tobytes())
    kind = dict(Float32Array="<f4", Uint32Array="<u4")
    z = {k: np.frombuffer(b, kind[t], n, o) for k, (o, n, t) in meta["parts"].items()}
    z["P"], z["IX"] = z["P"].reshape(-1, 3), z["IX"].reshape(-1, 3)
    return z, meta


def open_page(pw, size, query):
    import audit  # 瀏覽器只在拍照時用；sweep 會把 perf 的同名檔插到前面，要先載入這支

    from shutil import which

    if os.getenv("SEAMS_ROOT"):  # 修前對照：指到另一份工作樹
        audit.ROOT = Path(os.environ["SEAMS_ROOT"])
    server = audit.ThreadingHTTPServer(("127.0.0.1", 0), partial(audit.Local, directory=str(audit.ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or which("chromium"), args=["--enable-unsafe-swiftshader"])
    page, errors = audit.start(b, f"http://127.0.0.1:{server.server_port}/map/index.html?{query}")
    page.set_viewport_size(dict(width=size[0], height=size[1]))
    return b, page, errors


# ---------------------------------------------------------------- 量測
class Ground:
    """畫面上的地面：每格兩個三角形，沿右上到左下的對角線切（同 buildTerrain 的 idx）。"""

    def __init__(self, G):
        self.G = np.asarray(G, "f8").reshape(NY, NX)

    def __call__(self, x, y):
        gx = np.clip(np.asarray(x, "f8") / R, 0, NX - 1.001)
        gy = np.clip(np.asarray(y, "f8") / R, 0, NY - 1.001)
        i, j = gx.astype(int), gy.astype(int)
        u, v = gx - i, gy - j
        a, b, c, d = self.G[j, i], self.G[j, i + 1], self.G[j + 1, i], self.G[j + 1, i + 1]
        return np.where(u + v <= 1, a + (b - a) * u + (c - a) * v, d + (c - d) * (1 - u) + (b - d) * (1 - v))


def root_ring(p, low=0.035, n=16):
    """植物底部輪廓：貼近根部最低點那一圈，每個方位取最外側的點（模型座標，y 向上）。"""
    q = p[p[:, 1] < p[:, 1].min() + low * np.ptp(p[:, 1])]
    k = ((np.arctan2(q[:, 2], q[:, 0]) / (2 * np.pi) + 1) % 1 * n).astype(int) % n
    rad = np.hypot(q[:, 0], q[:, 2])
    return np.array([q[k == i][rad[k == i].argmax()] for i in range(n) if (k == i).any()])


def check_plants(z, meta, ground):
    rows, stat = [], {}
    for i, k in enumerate(meta["plants"]):
        M = z[f"pm{i}"].reshape(-1, 4, 4).transpose(0, 2, 1).astype("f8")
        if not len(M):
            continue
        ring = root_ring(z[f"pg{i}"].reshape(-1, 3))
        w = np.einsum("nij,kj->nki", M[:, :3, :3], ring) + M[:, None, :3, 3]
        X, Y, H = w[..., 0] + 600, 550 - w[..., 2], w[..., 1]
        gap = H - ground(X, Y)
        worst = gap.max(1)
        stat[k] = dict(count=len(M), floating=int((worst > FLOAT).sum()), over20=int((worst > 0.2).sum()), max=float(worst.max()), deepest=float(-gap.min()))
        for j in np.flatnonzero(worst > FLOAT):
            rows.append(dict(kind="植物懸空", key=k, pos=[float(M[j, 0, 3] + 600), float(550 - M[j, 2, 3]), float(M[j, 1, 3])], gap=float(worst[j]), size=float(np.linalg.norm(M[j, :3, 1]))))
    # 樹幹、灌木叢長在板子上
    W = np.array([w[:8] for w in meta["walk"]], "f8")
    for i, k in enumerate(meta["plants"]):
        M = z[f"pm{i}"].reshape(-1, 16)
        x, y, h, size = M[:, 12] + 600.0, 550.0 - M[:, 14], M[:, 13], np.linalg.norm(M[:, 4:7], axis=1)
        pad = 0.5 if k in ("oak", "birch", "fir", "pine", "dead") else 0
        for n, w in enumerate(W):
            dx, dy = x - w[0], y - w[1]
            u, v = dx * w[2] + dy * w[3], -dx * w[3] + dy * w[2]
            top = w[6] + (w[7] - w[6]) * np.clip((u + w[4]) / (2 * w[4]), 0, 1)
            for j in np.flatnonzero((abs(u) < w[4] + pad) & (abs(v) < w[5] + pad) & (top < h + size) & (top > h - 0.3)):
                rows.append(dict(kind="植物擋在走面上", key=k, pos=[float(x[j]), float(y[j]), float(h[j])], gap=0.0, walk=n))
    return rows, stat


class Tris:
    """三角形的平面格索引，供往下的射線使用。"""

    def __init__(self, T, own, cell=1.0):
        self.T, self.own, self.cell = T, own, cell
        a = np.floor(T[:, :, :2].min(1) / cell).astype(int)
        b = np.floor(T[:, :, :2].max(1) / cell).astype(int)
        one = (a == b).all(1)
        g = defaultdict(list)
        for k in np.flatnonzero(one):
            g[a[k, 0], a[k, 1]].append(k)
        for k in np.flatnonzero(~one):
            for i in range(a[k, 0], b[k, 0] + 1):
                for j in range(a[k, 1], b[k, 1] + 1):
                    g[i, j].append(k)
        self.g = {k: np.array(v) for k, v in g.items()}

    def hits(self, x, y):
        k = self.g.get((int(np.floor(x / self.cell)), int(np.floor(y / self.cell))))
        if k is None:
            return np.zeros(0), np.zeros(0, int)
        t = self.T[k]
        a, u, v = t[:, 0], t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
        det = u[:, 0] * v[:, 1] - v[:, 0] * u[:, 1]
        ok = abs(det) > 1e-12
        a, u, v, det, k = a[ok], u[ok], v[ok], det[ok], k[ok]
        dx, dy = x - a[:, 0], y - a[:, 1]
        s, r = (dx * v[:, 1] - dy * v[:, 0]) / det, (dy * u[:, 0] - dx * u[:, 1]) / det
        m = (s >= -1e-6) & (r >= -1e-6) & (s + r <= 1 + 1e-6)
        return (a[:, 2] + s * u[:, 2] + r * v[:, 2])[m], self.own[k[m]]


def gather(z, meta, near):
    """只留 near(平面下界, 上界) 認得的三角形。逐件挑，整張地圖六百多萬面不會一次攤開。"""
    P, IX, T, item = z["P"], z["IX"], [], []
    for i, o in enumerate(meta["items"]):
        a, n = o["p"]
        lo, hi = P[a : a + n, :2].min(0), P[a : a + n, :2].max(0)
        if not near(lo[None], hi[None])[0]:
            continue
        a, n = o["ix"]
        t = P[IX[a : a + n]]
        t = t[near(t[:, :, :2].min(1), t[:, :, :2].max(1))]
        T.append(t)
        item.append(np.full(len(t), i))
    return np.concatenate(T), np.concatenate(item)


def touching(boxes, cell=1.0):
    """把許多小方框畫進一公尺的格子，再用累加表判斷任一範圍有沒有碰到。"""
    m = np.zeros((1300, 1200), "i4")
    for x0, y0, x1, y1 in boxes:
        m[max(0, int(x0) + 40) : max(0, int(x1) + 41), max(0, int(y0) + 40) : max(0, int(y1) + 41)] = 1
    S = np.pad(m.cumsum(0).cumsum(1), ((1, 0), (1, 0)))

    def near(lo, hi):
        a = np.clip(np.floor(lo).astype(int) + 40, 0, [1299, 1199])
        b = np.clip(np.floor(hi).astype(int) + 41, 1, [1300, 1200])
        return S[b[:, 0], b[:, 1]] - S[a[:, 0], b[:, 1]] - S[b[:, 0], a[:, 1]] + S[a[:, 0], a[:, 1]] > 0

    return near


def check_objects(z, meta, ground):
    P = z["P"]
    G = defaultdict(list)
    for i, o in enumerate(meta["items"]):
        if o["key"] != "PlaneGeometry" and 0 <= o["x"] <= 1200 and 0 <= o["y"] <= 1100:
            G[o["root"]].append(i)
    info, need, cells = {}, [], set()
    for r, ids in G.items():
        pts = np.concatenate([P[a : a + n] for a, n in (meta["items"][i]["p"] for i in ids)]).astype("f8")
        lo, hi = pts.min(0), pts.max(0)
        h, w = hi[2] - lo[2], max(hi[:2] - lo[:2])
        if not np.isfinite(h + w) or h < 0.03 or w > 60:
            continue
        # 每個平面小格取最低點，只看靠近底面的那一層＝各支腳、整圈底邊
        cell = max(0.12, w / 24)
        if len(pts) < 200:  # 方塊、板子只有角上有頂點，面上補點
            t = P[np.concatenate([z["IX"][a : a + n] for a, n in (meta["items"][i]["ix"] for i in ids)])].astype("f8")
            for u, v in ((i / 20, j / 20) for i in range(21) for j in range(21 - i)):
                pts = np.concatenate([pts, t[:, 0] * (1 - u - v) + t[:, 1] * u + t[:, 2] * v])
        if sum(meta["items"][i]["p"][1] for i in ids) < 200:
            cell = 0.15
        q = pts[pts[:, 2] < lo[2] + min(0.3, 0.12 * h + 0.03)]
        c = np.floor(q[:, :2] / cell).astype(int)
        order = np.lexsort((q[:, 2], c[:, 1], c[:, 0]))
        q, c = q[order], c[order]
        f = q[np.r_[True, (np.diff(c, axis=0) != 0).any(1)]]
        g = f[:, 2] - ground(f[:, 0], f[:, 1])
        info[r] = dict(key=meta["items"][ids[0]]["key"], table=meta["items"][ids[0]]["table"], lo=lo, hi=hi, feet=f, gap=g)
        for k in np.flatnonzero(g > FLOAT):
            need.append((r, k))
            cells.add((int(f[k, 0]), int(f[k, 1])))
    print("物件", len(info), "底部點", sum(len(v["feet"]) for v in info.values()), "離地點", len(need), flush=True)
    # 離地的點再找有沒有別的物件托著（桌上的杯子、平台上的燈）
    T, item = gather(z, meta, touching([(i, j, i + 1, j + 1) for i, j in cells]))
    S = Tris(T, np.array([o["root"] for o in meta["items"]])[item])
    stacked = {}
    for r, k in need:
        v = info[r]
        # 疊放：重心正下方貼著別的物件，角落露出去是正常擺法
        if r not in stacked:
            c = (v["lo"] + v["hi"]) / 2
            h, o = S.hits(c[0], c[1])
            h = h[o != r]
            stacked[r] = bool(len(h) and (abs(h - v["lo"][2]) < 0.15).any())
        if stacked[r]:
            v["gap"][k] = 0
            continue
        f = v["feet"][k]
        h, o = S.hits(f[0], f[1])
        h, o = h[o != r], o[o != r]
        below = h <= f[2] + 0.03
        if below.any():
            v["gap"][k] = min(v["gap"][k], max(0, f[2] - h[below].max()))
        # 底部插在別的實心物件裡（牆腳埋進石基座、梁插進柱子）
        if len(np.intersect1d(o[below], o[h >= f[2] - 0.03])):
            v["gap"][k] = 0
    rows = []
    for r, v in info.items():
        if v["key"] in SPAN:
            continue
        g, height = v["gap"], v["hi"][2] - v["lo"][2]
        if any(v["key"] == k and np.hypot(*((v["lo"] + v["hi"])[:2] / 2 - (x, y))) < 1 for k, x, y, _ in PILED):
            continue
        held = v["feet"][g <= (0.3 if g.max() > 0.8 else FLOAT)][:, :2]
        if v["table"] == "程式幾何" and height < 6 and len(held):
            continue
        # 架高的屋子、平台：托住的點圍得住重心就算站穩
        c = (v["lo"] + v["hi"])[:2] / 2
        if g.max() > 0.8 and len(held) and ((held < c).any(0) & (held > c).any(0)).all():
            continue
        row = dict(key=v["key"], table=v["table"], size=[float(x) for x in v["hi"] - v["lo"]], root=int(r))
        # 模型底面本來就有凹凸，單點離地不算。底面分八個方位，某個方位連最低處都沒著地才是懸空。
        d = v["feet"][:, :2] - c
        out = np.hypot(*d.T) > 0.35 * np.hypot(*d.T).max()
        side = ((np.arctan2(d[:, 1], d[:, 0]) / (2 * np.pi) + 1) % 1 * 8).astype(int) % 8
        low = {i: np.flatnonzero(out & (side == i)) for i in range(8)}
        low = [k[g[k].argmin()] for k in low.values() if len(k)]
        bad = [k for k in low if g[k] > FLOAT]
        if bad:
            k = max(bad, key=lambda k: g[k])
            rows.append(dict(kind="一側懸空" if (g <= FLOAT).any() else "整件懸空", pos=[float(x) for x in v["feet"][k]], gap=float(g[k]), share=len(bad) / len(low), **row))
        deep = float(np.median(-g))
        if v["key"] not in BURIED and v["table"] != "程式幾何" and height > 0.15 and deep > max(0.35 * height, 0.25):
            rows.append(dict(kind="陷入過深", pos=[float(x) for x in [*(v["lo"] + v["hi"])[:2] / 2, v["hi"][2]]], gap=deep, share=deep / height, **row))
    return rows, info


def check_walks(z, meta, ground, info):
    """沿每一段走面的中線與兩側，每 10 公分往下看：看得到的面、走路用的面、地面。"""
    W = np.array([w[:8] for w in meta["walk"]], "f8")
    kind = [w[8] for w in meta["walk"]]
    shut = [w[10] for w in meta["walk"]]
    spots = []
    for x, y, co, si, hl, hw, *_ in W:
        for u in np.arange(-hl - 0.7, hl + 1.4, 1):
            px, py, w = x + u * co, y + u * si, hw + 0.2
            spots.append((px - w, py - w, px + w, py + w))
    S = Tris(*gather(z, meta, touching(spots)))
    build = np.array([o["table"] in ("程式幾何", "分段模型") or o["key"] == "WG_ARCH" for o in meta["items"]])

    def walk_top(x, y, cur):
        dx, dy = x - W[:, 0], y - W[:, 1]
        u, v = dx * W[:, 2] + dy * W[:, 3], -dx * W[:, 3] + dy * W[:, 2]
        m = (abs(u) <= W[:, 4] + 1e-6) & (abs(v) <= W[:, 5])
        t = W[m, 6] + (W[m, 7] - W[m, 6]) * (u[m] + W[m, 4]) / (2 * W[m, 4])
        t = t[t <= cur + 1]
        g = float(ground(x, y))
        top = float(t.max()) if len(t) else -99
        return max(g, top), top > g

    rows = []

    def close(run, n):
        if len(run) > 1:  # 單獨一格是板縫
            d, x, y, h = max(run, key=lambda t: abs(t[0]))
            rows.append(dict(kind="看得到的面較低或破洞" if d < 0 else "看得到的面較高", key=kind[n], pos=[x, y, h], gap=abs(d), length=round(len(run) * 0.1, 1), walk=n))

    for n, (x0, y0, co, si, hl, hw, ta, tb) in enumerate(W):
        for side in (-0.75, 0, 0.75):
            prev, run, v = None, [], side * max(0, hw - 0.2)
            cobble = 0.1 if y0 == 592 and 600 < x0 < 706 else 0  # 水門路面是鵝卵石，石縫本來就凹 5～10 公分
            grade = abs(tb - ta) / max(0.1, 2 * hl) * 0.1
            for u in np.arange(-hl - 0.6, hl + 0.61, 0.1):
                x, y = float(x0 + u * co - v * si), float(y0 + u * si + v * co)
                walk, board = walk_top(x, y, ta + (tb - ta) * np.clip((u + hl) / (2 * hl), 0, 1) + 0.6)
                h, o = S.hits(x, y)
                h = h[(h < walk + 0.05) & (h > walk - 3) | (h < walk + 0.35) & (h > walk) & build[o]]  # 擺在板上的貨箱不算
                see = max(float(h.max()) if len(h) else -99, float(ground(x, y)))
                on = abs(u) <= hl
                if on and abs(see - walk) > SEAM + 0.012 + cobble:
                    if run and (run[-1][0] > 0) != (see > walk):
                        close(run, n)
                        run = []
                    run.append((see - walk, x, y, walk))
                else:
                    close(run, n)
                    run = []
                end = (u >= 0) if not (on and prev and prev[2]) else None  # 踏出或踏上走面的那一步在哪一端
                if end is not None and shut[n][int(end)][int(side / 0.75) + 1]:
                    prev = (walk, board, on)
                    continue
                if prev is not None and (on or prev[2]) and (CURB if not (board and prev[1]) else SEAM + 0.01 if side == 0 else CURB) + grade < abs(walk - prev[0]) < 1.5:
                    rows.append(dict(kind="走面高低差", key=kind[n], pos=[x, y, walk], gap=abs(walk - prev[0]), walk=n))
                prev = (walk, board, on)
            close(run, n)
    # 架空的走面，板底附近要看得到站在地上的東西（木樁、橋墩、橋台、牆身）
    B = np.array([[*v["lo"], *v["hi"]] for v in info.values() if v["gap"].min() <= FLOAT and v["hi"][2] - v["lo"][2] > 0.6])
    for n, (x0, y0, co, si, hl, hw, ta, tb) in enumerate(W):
        bare = []
        for u in np.arange(-hl, hl + 0.01, 0.5):
            x, y, h = x0 + u * co, y0 + u * si, ta + (tb - ta) * (u + hl) / (2 * hl)
            if h - float(ground(x, y)) < 1.1:
                continue
            near = np.hypot(np.maximum(0, np.maximum(B[:, 0] - x, x - B[:, 3])), np.maximum(0, np.maximum(B[:, 1] - y, y - B[:, 4])))
            d = near[(B[:, 5] > h - 1.1) & (B[:, 2] < h - 0.6)].min(initial=99) - hw
            bare.append((d, x, y, h))
        if bare and max(bare)[0] > REACH:
            d, x, y, h = max(bare)
            rows.append(dict(kind="走面底下沒有支撐", key=kind[n], pos=[float(x), float(y), float(h)], gap=float(d), walk=n))
    # 階梯：模型一級一級，走面是沿級緣鋪的隱形坡道，兩者本來就差半級
    rows = [r for r in rows if not any(np.hypot(r["pos"][0] - x, r["pos"][1] - y) < d for x, y, d, _ in STAIRS)]
    # 同一處只留最大的一筆
    keep = []
    for r in sorted(rows, key=lambda r: -r["gap"]):
        if not any(k["kind"] == r["kind"] and np.hypot(k["pos"][0] - r["pos"][0], k["pos"][1] - r["pos"][1]) < 1.2 for k in keep):
            keep.append(r)
    return keep


def check(path, out):
    z, meta = load(path)
    ground = Ground(z["G"])
    plants, stat = check_plants(z, meta, ground)
    print(json.dumps(stat, ensure_ascii=False), flush=True)
    objects, info = check_objects(z, meta, ground)
    rows = plants + check_walks(z, meta, ground, info) + objects
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "seams.json").write_text(json.dumps(dict(plants=stat, rows=rows, gate=meta.get("gate")), ensure_ascii=False, indent=1, default=float))
    n = defaultdict(int)
    for r in rows:
        n[r["kind"]] += 1
    print(dict(n))


def shot(path, out):
    """機位：[{name, eye:[X,Y,Z], at:[X,Y,Z]}]"""
    from playwright.sync_api import sync_playwright

    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    cams = json.loads(Path(path).read_text())
    with sync_playwright() as pw:
        b, page, errors = open_page(pw, (1280, 720), "go&q=mid&mp=0&wx=clear&gt=11")
        js = (HERE / "evidence.js").read_text()
        for c in cams:
            for _ in range(2):  # 第一次觸發附近模型載入，等載好再拍
                img = page.evaluate(js, dict(pos=c["at"], eye=c["eye"]))
                page.wait_for_timeout(2500)
            img = page.evaluate(js, dict(pos=c["at"], eye=c["eye"]))
            (out / (c["name"] + ".jpg")).write_bytes(base64.b64decode(img))
            print(c["name"], flush=True)
        print("頁面錯誤", [e for e in errors if "404" not in e][:5])
        b.close()


if __name__ == "__main__":
    dict(dump=dump, check=check, shot=shot)[sys.argv[1]](*sys.argv[2:])
