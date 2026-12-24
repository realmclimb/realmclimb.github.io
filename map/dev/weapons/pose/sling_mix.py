"""雙手劍：lift、pivot 改過之後，用 gs_carry.py 的 sling() 重新併出「肩上 ↔ 右後」那段（數字要和播放器的 hop 一致，所以直接取用同一個函式）。用法：sling_mix.py gsm"""
import ast, hashlib, json, sys
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent; TRACKS = HERE.parents[1] / 'animation/weapon_tracks.mjs'; HEADER = 'export const tracks = '; name = sys.argv[1]
tree = ast.parse((HERE / 'gs_carry.py').read_text()); scope = {'np': np, 'ease': lambda x: (lambda x: x * x * (3 - 2 * x))(float(np.clip(x, 0, 1)))}; exec(compile(ast.Module([n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'sling'], []), 'sling', 'exec'), scope)
s = TRACKS.read_text(); T = json.loads(s.split(HEADER)[1])[name]; file = HERE.parent / f'{name}.bin'; raw = np.frombuffer(file.read_bytes(), '<i2').astype(float).copy(); row = lambda k: raw[T['ranges'][k][0] * 41:(T['ranges'][k][0] + T['ranges'][k][1] + 1) * 41].reshape(-1, 41) / 16000
at, n = T['ranges']['sling']; a = scope['sling'](row('lift'), row('pivot'), n); raw[at * 41:(at + n + 1) * 41] = np.rint(a * 16000).ravel(); blob = raw.astype('<i2').tobytes(); file.write_bytes(blob); v = hashlib.sha256(blob).hexdigest()[:10]; TRACKS.write_text(s.replace(f'"v":"{T["v"]}"', f'"v":"{v}"')); print(name, 'sling', T['v'], '→', v)
