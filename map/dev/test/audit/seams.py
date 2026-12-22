"""全圖接合檢查（12-22 製作人：樹在斜坡一側懸空、棧道與橋面沒接上）。
在實際放置位置，把每個物件底部取多個點對「畫面上的地面三角形」量高度差，並沿所有走面逐格量看得到的面高。
用法（從工作樹根目錄；要先接上 map/m、map/bgm、assets）：
  python3 map/dev/test/audit/seams.py dump  資料檔.npz            開頁面、匯出放置資料
  python3 map/dev/test/audit/seams.py check 資料檔.npz 輸出資料夾   離線量測，寫 seams.json
  python3 map/dev/test/audit/seams.py shot  機位.json 輸出資料夾    依機位拍照（修前修後共用同一份機位）
座標一律地圖 X、Y、海拔，單位公尺。"""

import base64
import json
import os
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

# ---------------------------------------------------------------- 匯出
JS = r"""()=>{
 const a=routeData,out={plants:{}};
 const enc=t=>{const b=new Uint8Array(t.buffer,t.byteOffset,t.byteLength);let s='';for(let i=0;i<b.length;i+=16384)s+=String.fromCharCode(...b.subarray(i,i+16384));return btoa(s)};
 out.G=enc(Float32Array.from(a.G));
 const geoOf=im=>{const p=im.geometry.attributes.position,n=p.count,o=new Float32Array(n*3);for(let i=0;i<n;i++){o[i*3]=p.getX(i);o[i*3+1]=p.getY(i);o[i*3+2]=p.getZ(i)}return enc(o)};
 a.plants((key,im,shape)=>{const L=out.plants[key]||(out.plants[key]={geo:geoOf(shape||im),m:[]});if(im.count)L.m.push(enc(im.instanceMatrix.array.slice(0,im.count*16)))});
 out.walk=a.WALK.map(w=>[w.x,w.y,w.c,w.s,w.hl,w.hw,w.ta===undefined?w.top:w.ta,w.tb===undefined?w.top:w.tb,w.sf||'',w.pad||0]);
 return out}"""

# 樹與地被：鏡頭拉高到 2000 m、關霧，讓遊戲自己把每一株的矩陣寫出來，不另外照抄擺放公式
PLANTS = """get G(){return G},get WALK(){return WALK},
 plants(grab){const c=camera.position.clone(),q=camera.quaternion.clone(),f=scene.fog,cv=Q.cover;scene.fog=null;
  camera.position.set(0,2000,0);camera.lookAt(0,0,-1);camera.updateMatrixWorld(true);
  lastTreeUpd=null;updTrees();for(const t in s1M)grab(t,s1M[t].f,s1M[t].n);
  for(const t in treeFar)if(!s1M[t]&&treeNear[t]){grab(t,treeNear[t]);if(treeFar[t+'_tr']?.count)grab(t+'遠景',treeFar[t+'_tr'])}
  Q.cover=1e5;lastCover=null;updCover();for(const t in cvM)grab(t,cvM[t].f,cvM[t].n);
  Q.cover=cv;scene.fog=f;camera.position.copy(c);camera.quaternion.copy(q);camera.updateMatrixWorld(true);lastTreeUpd=null;lastCover=null},"""


def open_page(pw, size=(800, 450), query="go&q=low&nocards&mp=0&wx=clear&gt=11"):
    from shutil import which

    import audit

    base = audit.instrument

    def instrument():
        html, k = base(), "window.routeData={"
        assert html.count(k) == 1, "audit.py 的接點已變更"
        return html.replace(k, k + PLANTS)

    audit.instrument = instrument
    server = audit.ThreadingHTTPServer(("127.0.0.1", 0), partial(audit.Local, directory=str(audit.ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or which("chromium"), args=["--enable-unsafe-swiftshader"])
    page, errors = audit.start(b, f"http://127.0.0.1:{server.server_port}/map/index.html?{query}")
    audit.instrument = base
    page.set_viewport_size(dict(width=size[0], height=size[1]))
    return b, page, errors


def f32(s):
    return np.frombuffer(base64.b64decode(s), "<f4")


def dump(path):
    from playwright.sync_api import sync_playwright

    from inventory import scene

    with sync_playwright() as pw:
        b, page, errors = open_page(pw)
        page.evaluate("()=>__dbg.setTide('low',true)")
        raw = page.evaluate(JS)
        items = scene(page)
        print("頁面錯誤", errors[:5])
        b.close()
    data = dict(G=f32(raw["G"]))
    meta = dict(walk=raw["walk"], plants=list(raw["plants"]), items=[])
    for i, v in enumerate(raw["plants"].values()):
        data[f"pg{i}"] = f32(v["geo"])
        data[f"pm{i}"] = np.concatenate([f32(m) for m in v["m"]]) if v["m"] else np.zeros(0, "f4")
    ps, ixs, n, t = [], [], 0, 0
    for o in items:
        p, ix = o["p"].astype("f4"), o["ix"].astype("u4")
        meta["items"].append(dict(key=str(o["key"]), table=o["table"], root=o["root"], x=o["x"], y=o["y"], p=[n, len(p)], ix=[t, len(ix)]))
        ps.append(p)
        ixs.append(ix + n)
        n += len(p)
        t += len(ix)
    data["P"], data["IX"] = np.concatenate(ps), np.concatenate(ixs)
    data["meta"] = np.frombuffer(json.dumps(meta).encode(), "u1")
    np.savez(path, **data)
    print("匯出", len(items), "件，三角形", t, "，植物", {k: len(data[f"pm{i}"]) // 16 for i, k in enumerate(meta["plants"])})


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
    return rows, stat


class Tris:
    """三角形的平面格索引，供往下的射線使用。"""

    def __init__(self, T, own, cell=1.0):
        self.T, self.own, self.cell = T.astype("f8"), own, cell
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


def owners(meta, n, field):
    own = np.zeros(n, "i8")
    for i, o in enumerate(meta["items"]):
        a, k = o["ix"]
        own[a : a + k] = o["root"] if field == "root" else i
    return own


def check_objects(z, meta, ground):
    P, IX = z["P"], z["IX"]
    G = defaultdict(list)
    for i, o in enumerate(meta["items"]):
        if o["key"] != "PlaneGeometry" and 0 <= o["x"] <= 1200 and 0 <= o["y"] <= 1100:
            G[o["root"]].append(i)
    info, need, cells = {}, [], set()
    for r, ids in G.items():
        pts = np.concatenate([P[a : a + n] for a, n in (meta["items"][i]["p"] for i in ids)]).astype("f8")
        lo, hi = pts.min(0), pts.max(0)
        h, w = hi[2] - lo[2], max(hi[:2] - lo[:2])
        if h < 0.03 or w > 60:
            continue
        # 每個平面小格取最低點，只看靠近底面的那一層＝各支腳、整圈底邊
        cell = max(0.12, w / 24)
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
    T = P[IX]
    lo, hi = T[:, :, :2].min(1), T[:, :, :2].max(1)
    near = np.zeros((1206, 1106), bool)
    for i, j in cells:
        near[max(0, i - 1) : i + 2, max(0, j - 1) : j + 2] = True
    c = np.clip(((lo + hi) / 2).astype(int), 0, [1205, 1105])
    use = near[c[:, 0], c[:, 1]] | ((hi - lo).max(1) > 1.5)
    S = Tris(T[use], owners(meta, len(IX), "root")[use])
    for r, k in need:
        f = info[r]["feet"][k]
        h, o = S.hits(f[0], f[1])
        h = h[(o != r) & (h <= f[2] + 0.03)]
        if len(h):
            info[r]["gap"][k] = min(info[r]["gap"][k], max(0, f[2] - h.max()))
    rows = []
    for r, v in info.items():
        g, height = v["gap"], v["hi"][2] - v["lo"][2]
        row = dict(key=v["key"], table=v["table"], size=[float(x) for x in v["hi"] - v["lo"]], root=int(r))
        bad = g > FLOAT
        if bad.any():
            rows.append(dict(kind="整件懸空" if bad.all() else "一側懸空", pos=[float(x) for x in v["feet"][g.argmax()]], gap=float(g.max()), share=float(bad.mean()), **row))
        deep = float(np.median(-g))
        if height > 0.15 and deep > max(0.35 * height, 0.25):
            rows.append(dict(kind="陷入過深", pos=[float(x) for x in [*(v["lo"] + v["hi"])[:2] / 2, v["hi"][2]]], gap=deep, share=deep / height, **row))
    return rows


def check_walks(z, meta, ground):
    """沿每一段走面的中線與兩側，每 10 公分往下看：看得到的面、走路用的面、地面。"""
    W = np.array([w[:8] for w in meta["walk"]], "f8")
    kind = [w[8] for w in meta["walk"]]
    T = z["P"][z["IX"]]
    c, rad = T[:, :, :2].mean(1), np.ptp(T[:, :, :2], axis=1).max(1)
    near = np.zeros(len(T), bool)
    for x, y, co, si, hl, hw, *_ in W:
        dx, dy = c[:, 0] - x, c[:, 1] - y
        near |= (abs(dx * co + dy * si) < hl + 1.5 + rad) & (abs(-dx * si + dy * co) < hw + 0.5 + rad)
    S = Tris(T[near], owners(meta, len(T), "item")[near])

    def walk_top(x, y, cur):
        dx, dy = x - W[:, 0], y - W[:, 1]
        u, v = dx * W[:, 2] + dy * W[:, 3], -dx * W[:, 3] + dy * W[:, 2]
        m = (abs(u) <= W[:, 4] + 1e-6) & (abs(v) <= W[:, 5])
        t = W[m, 6] + (W[m, 7] - W[m, 6]) * (u[m] + W[m, 4]) / (2 * W[m, 4])
        t = t[t <= cur + 1]
        g = float(ground(x, y))
        return max(g, float(t.max())) if len(t) else g

    rows = []

    def close(run, n):
        if run:
            d, x, y, h = max(run, key=lambda t: abs(t[0]))
            rows.append(dict(kind="看得到的面較低或破洞" if d < 0 else "看得到的面較高", key=kind[n], pos=[x, y, h], gap=abs(d), length=round(len(run) * 0.1, 1), walk=n))

    for n, (x0, y0, co, si, hl, hw, ta, tb) in enumerate(W):
        for side in (-0.75, 0, 0.75):
            prev, run, v = None, [], side * max(0, hw - 0.2)
            grade = abs(tb - ta) / max(0.1, 2 * hl) * 0.1
            for u in np.arange(-hl - 0.6, hl + 0.61, 0.1):
                x, y = float(x0 + u * co - v * si), float(y0 + u * si + v * co)
                walk = walk_top(x, y, ta + (tb - ta) * np.clip((u + hl) / (2 * hl), 0, 1) + 0.6)
                h, _ = S.hits(x, y)
                h = h[(h < walk + 0.35) & (h > walk - 3)]
                see = max(float(h.max()) if len(h) else -99, float(ground(x, y)))
                on = abs(u) <= hl
                if on and abs(see - walk) > SEAM:
                    if run and (run[-1][0] > 0) != (see > walk):
                        close(run, n)
                        run = []
                    run.append((see - walk, x, y, walk))
                else:
                    close(run, n)
                    run = []
                if prev is not None and (on or prev[1]) and SEAM + grade < abs(walk - prev[0]) < 1.5:
                    rows.append(dict(kind="走面高低差", key=kind[n], pos=[x, y, walk], gap=abs(walk - prev[0]), walk=n))
                prev = (walk, on)
            close(run, n)
    # 同一處只留最大的一筆
    keep = []
    for r in sorted(rows, key=lambda r: -r["gap"]):
        if not any(k["kind"] == r["kind"] and np.hypot(k["pos"][0] - r["pos"][0], k["pos"][1] - r["pos"][1]) < 1.2 for k in keep):
            keep.append(r)
    return keep


def check(path, out):
    z = np.load(path)
    z = {k: z[k] for k in z.files}
    meta = json.loads(bytes(z["meta"]))
    ground = Ground(z["G"])
    plants, stat = check_plants(z, meta, ground)
    print(json.dumps(stat, ensure_ascii=False), flush=True)
    walks = check_walks(z, meta, ground)
    print("走面", len(walks), flush=True)
    rows = plants + walks + check_objects(z, meta, ground)
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "seams.json").write_text(json.dumps(dict(plants=stat, rows=rows), ensure_ascii=False, indent=1, default=float))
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
        print("頁面錯誤", errors[:5])
        b.close()


if __name__ == "__main__":
    dict(dump=dump, check=check, shot=shot)[sys.argv[1]](*sys.argv[2:])
