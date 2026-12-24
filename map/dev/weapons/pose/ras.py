"""輕量繪圖（系統 Python＋numpy＋Pillow，一格約 0.03 秒）。quick.py 與挑姿勢時用。手指與遊戲裡完全相同。
座標：公尺、Y 朝上、角色面向 +Z。"""
import ctypes, gzip, json, math, os, subprocess, tempfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
HERE = Path(__file__).resolve().parent; FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
VIEWS = {'前': (0, 8), '左前': (40, 8), '左': (90, 8), '左後': (140, 12), '後': (180, 8), '右後': (-140, 12), '右': (-90, 8), '右前': (-40, 8), '上': (180, 75)}
N = lambda b: b.replace('mixamorig', '')
M4 = lambda m: np.array(m, float).reshape(4, 4).T
_so = Path(tempfile.gettempdir()) / f'ras_{os.getuid()}_{int((HERE / "ras.c").stat().st_mtime)}.so'
if not _so.exists(): subprocess.run(['gcc', '-O3', '-ffast-math', '-shared', '-fPIC', str(HERE / 'ras.c'), '-o', str(_so), '-lm'], check=True)
LIB = ctypes.CDLL(str(_so)); F = np.ctypeslib.ndpointer(np.float32, flags='C'); I = np.ctypeslib.ndpointer(np.int32, flags='C'); LIB.ras.argtypes = [ctypes.c_int, F, F, I, ctypes.c_int, ctypes.c_int, F, F]


def unit(m): r = m.copy(); r[:3, :3] /= np.linalg.norm(r[:3, :3], axis=0); return r


class Model:
    def __init__(self, path, cloak=False):
        with gzip.open(path, 'rt') as f: d = json.load(f)
        self.d = d; self.names = [N(b) for b in d['bones']]; self.skin, self.rigid = [], []
        for m in d['meshes'] + (d['cloak'] if cloak else []):
            p = np.array(m['pos'], float).reshape(-1, 3); c = np.clip(np.array(m['col'], float).reshape(-1, 3), 0, None); t = np.array(m['idx'], np.int32).reshape(-1, 3)
            if 'si' in m:
                b = M4(m['bind']); p = p @ b[:3, :3].T + b[:3, 3]; B = [N(x) for x in m['bones']]; W0 = [unit(np.linalg.inv(M4(i))) for i in m['inv']]; self.skin.append((p, c, t, np.array(m['si']).reshape(-1, 4), np.array(m['sw'], float).reshape(-1, 4), B, [np.linalg.inv(x) for x in W0]))
                if m['name'] == 'Mesh_0':
                    self.bind = dict(zip(B, W0)); h = np.array(m.get('hand', [])); o = np.array(m.get('open', []), float).reshape(-1, 3) @ b[:3, :3].T + b[:3, 3]; self.hands = [(j, p[j].copy(), o[j]) for j in (np.where(h == 1)[0], np.where(h == 2)[0])] if len(h) else []; self.flesh = p
            else: self.rigid.append((p, c, t, m['parent'], M4(m['local']), m['name']))
    def build(self, W, gear, extra=()):
        """回傳 (頂點, 顏色, 三角面)"""
        V, C, T, k = [], [], [], 0
        def add(p, c, t):
            nonlocal k; V.append(p); C.append(c); T.append(t + k); k += len(p)
        for p, c, t, si, sw, B, inv in self.skin:
            M = np.array([unit(W[b]) @ i for b, i in zip(B, inv)]); q = np.einsum('vkij,vj->vki', M[si][:, :, :3, :3], p) + M[si][:, :, :3, 3]; add((q * sw[..., None]).sum(1) / np.maximum(1e-6, sw.sum(1))[:, None], c, t)
        for p, c, t, par, loc, name in self.rigid:
            if name in self.skip: continue
            m = gear.get(par) if par.startswith('trial-') else W[N(par)]
            if m is None: continue
            m = (m if par.startswith('trial-') else unit(m)) @ loc; add(p @ m[:3, :3].T + m[:3, 3], c, t)
        for p, c, t in extra: add(p, c, t)
        return np.vstack(V), np.vstack(C), np.vstack(T).astype(np.int32)
    skip = ()
    def fist(self, W, close):
        """手指照遊戲的握法彎起來：與 weapon_grip.mjs 的 articulate 完全相同（綁定姿勢 × 彎曲），圖上看到的就是遊戲裡的手"""
        W = dict(W)
        for (j, shut, o), c in zip(getattr(self, 'hands', []), close): self.flesh[j] = o + c * (shut - o)      # 頂點也照握緊程度，和 weapon_trial.mjs 一樣
        for side, s, c in (('Left', 1, close[0]), ('Right', -1, close[1])):
            hb = self.bind[side + 'Hand']; W[side + 'Hand'] = unit(W[side + 'Hand'])
            for f in ('Index', 'Middle', 'Ring', 'Pinky', 'Thumb'):
                up = side + 'Hand'
                for j in range(3):
                    n = f'{side}Hand{f}{j + 1}'; loc = np.linalg.inv(self.bind[up]) @ self.bind[n]; ax = np.linalg.inv(self.bind[n])[:3, :3] @ hb[:3, 2] * -s; ax /= np.linalg.norm(ax)
                    a = c * (.33 if f == 'Thumb' else (.88, 1.02, .77)[j]); K = np.array(((0, -ax[2], ax[1]), (ax[2], 0, -ax[0]), (-ax[1], ax[0], 0))); r = np.eye(4); r[:3, :3] = np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K
                    W[n] = W[up] @ loc @ r; up = n
        return W


def tube(a, b, r0, r1=None, col=(.6, .5, .3), n=7):
    """一段圓管，畫弦與箭用"""
    r1 = r0 if r1 is None else r1; z = (b - a) / max(1e-9, np.linalg.norm(b - a)); x = np.cross(z, (0, 1, 0) if abs(z[1]) < .9 else (1, 0, 0)); x /= np.linalg.norm(x); y = np.cross(z, x); s = np.linspace(0, 2 * np.pi, n, endpoint=False); R = np.outer(np.cos(s), x) + np.outer(np.sin(s), y)
    t = [(i, (i + 1) % n, n + i) for i in range(n)] + [((i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]; return np.vstack((a + R * r0, b + R * r1)), np.tile(np.array(col, float), (2 * n, 1)), np.array(t, np.int32)


def shot(mesh, view, w=240, h=300, dist=4.9, at=(0, .86, 0), fov=24, ss=2, ground=True):
    V, C, T = mesh; yaw, pitch = VIEWS[view] if isinstance(view, str) else view; a, p = math.radians(yaw), math.radians(pitch); z = np.array((math.sin(a) * math.cos(p), math.sin(p), math.cos(a) * math.cos(p))); x = np.cross((0, 1, 0), z); x /= np.linalg.norm(x); y = np.cross(z, x); eye = np.array(at) + z * dist; W, H = w * ss, h * ss
    n = np.zeros_like(V); fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    for j in range(3): np.add.at(n, T[:, j], fn)
    n /= np.maximum(1e-12, np.linalg.norm(n, axis=1))[:, None]; n *= np.sign((n * (eye - V)).sum(1) + 1e-9)[:, None]
    l = z * .7 + np.array((0, 1, 0)) + x * .5; l /= np.linalg.norm(l); lit = C * (np.maximum(0, n @ l)[:, None] * .95 + .42 + .16 * n[:, 1:2])
    img = np.empty((H, W, 3), np.float32); img[:] = (.36, .43, .53); zb = np.full((H, W), 1e9, np.float32); f = H / 2 / math.tan(math.radians(fov / 2))
    def draw(V, col, T):
        q = V - eye; d = -(q @ z); P = np.stack((W / 2 + q @ x * f / d, H / 2 - q @ y * f / d, d), 1).astype(np.float32); LIB.ras(len(T), np.ascontiguousarray(P), np.ascontiguousarray(col.astype(np.float32)), np.ascontiguousarray(T), W, H, zb, img)
    if ground:
        g = np.linspace(-1.4, 1.4, 15); G = np.array([(X, 0, Z) for X in g for Z in g], float); t = []
        for i in range(14):
            for j in range(14): k = i * 15 + j; t += [(k, k + 1, k + 15), (k + 1, k + 16, k + 15)]
        gc = np.tile((.30, .36, .45), (len(G), 1)); draw(G, gc, np.array(t, np.int32))
        L = [tube(np.array((X, .001, -1.4)), np.array((X, .001, 1.4)), .002, col=(.24, .29, .37), n=3) for X in g[::2]] + [tube(np.array((-1.4, .001, Z)), np.array((1.4, .001, Z)), .002, col=(.24, .29, .37), n=3) for Z in g[::2]]
        for v, c, u in L: draw(v, c, u)
    draw(V, lit, T); s = (np.clip(img, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8); return Image.fromarray(s).resize((w, h), Image.LANCZOS)


def label(im, text, size=15):
    d = ImageDraw.Draw(im); d.text((6, 3), text, fill=(255, 255, 255), font=ImageFont.truetype(FONT, size), stroke_width=2, stroke_fill=(30, 30, 30)); return im
def grid(cells, cols):
    w, h = cells[0].size; s = Image.new('RGB', (cols * w, (len(cells) + cols - 1) // cols * h), (158, 173, 194))
    for i, c in enumerate(cells): s.paste(c, (i % cols * w, i // cols * h))
    return s
