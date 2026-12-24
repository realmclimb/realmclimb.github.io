"""雙手劍：lift、pivot 改過之後，用 gs_carry.py 的 sling() 重新併出「肩上 ↔ 右後」那段（數字要和播放器的 hop 一致，所以直接取用同一個函式）。用法：sling_mix.py gsm"""
import ast, hashlib, json, sys
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent; TRACKS = HERE.parents[1] / 'animation/weapon_tracks.mjs'; HEADER = 'export const tracks = '; name = sys.argv[1]
tree = ast.parse((HERE / 'gs_carry.py').read_text()); scope = {'np': np, 'ease': lambda x: (lambda x: x * x * (3 - 2 * x))(float(np.clip(x, 0, 1)))}; exec(compile(ast.Module([n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'sling'], []), 'sling', 'exec'), scope)
def clamp(a, most=np.radians(19.7)):
    """併線時手腕可能略超過 20 度：收回（和播放器的 wristLimit 相同）"""
    from scipy.spatial.transform import Rotation as Rot
    for o, side in ((12, 1), (28, -1)):
        for r in a:
            m = Rot.from_quat(r[o:o + 4]).as_matrix(); th, y = m[:, 2], m[:, 1]; d = np.arcsin(np.clip(th[1], -1, 1)); t = np.array((th[0], 0, th[2])); t /= np.linalg.norm(t); Y = np.array((0, 1, 0)); ne = Y * np.cos(d) - t * np.sin(d); p = np.cross(th, ne) * -side; e = np.arctan2(y @ p, y @ ne)
            if max(abs(d), abs(e)) <= most: continue
            d, e = np.clip((d, e), -most, most); th = t * np.cos(d) + Y * np.sin(d); ne = Y * np.cos(d) - t * np.sin(d); p = np.cross(th, ne) * -side; y = ne * np.cos(e) + p * np.sin(e); q = Rot.from_matrix(np.stack((np.cross(y, th), y, th), 1)).as_quat(); r[o:o + 4] = q if q @ r[o:o + 4] >= 0 else -q
    return a
s = TRACKS.read_text(); T = json.loads(s.split(HEADER)[1])[name]; file = HERE.parent / f'{name}.bin'; raw = np.frombuffer(file.read_bytes(), '<i2').astype(float).copy(); row = lambda k: raw[T['ranges'][k][0] * 41:(T['ranges'][k][0] + T['ranges'][k][1] + 1) * 41].reshape(-1, 41) / 16000
at, n = T['ranges']['sling']; a = scope['sling'](row('lift'), row('pivot'), n); a = clamp(a); raw[at * 41:(at + n + 1) * 41] = np.rint(a * 16000).ravel(); blob = raw.astype('<i2').tobytes(); file.write_bytes(blob); v = hashlib.sha256(blob).hexdigest()[:10]; TRACKS.write_text(s.replace(f'"v":"{T["v"]}"', f'"v":"{v}"')); print(name, 'sling', T['v'], '→', v)
