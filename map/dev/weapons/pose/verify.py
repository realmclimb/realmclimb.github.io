"""交件前的總檢查：replay.mjs 的重播檔（遊戲真正載入的程式與資料、含換動作與拔收）逐格量，任何一項超標結束碼就是 1。系統 Python＋gcc，不需要 Blender。
用法：verify.py 蒙皮錄影目錄 重播前綴 shm [touch.py 的選項：--step=2 --at=340-346 …]
門檻（README 同一組數字）：
  1. 穿插：武器插進身體、頭髮、披肩、另一件武器不得超過 0.5 公分。手只豁免真的握著的掌心區（touch.py 的 palm_zone）。
  2. 轉角：每秒 60 格時，兩手與每件武器相對胸口單格不得轉超過 35 度。
  3. 握持：握緊時掌心離杖軸不得超過 3 公分；拉開弦時箭尾、勾弦手指離弦不得超過 0.5 公分。"""
import collections, json, subprocess, sys
from pathlib import Path
import numpy as np
TURN, OFF, STRING = 35, 3, .5; PALM = np.array([.046, .084, -.017])
src, pre, name = sys.argv[1:4]; more = sys.argv[4:]; info = json.load(open(pre + '.json')); names, gear, tags, nb = info['names'], info['gear'], info['tags'], len(info['names']); raw = np.fromfile(pre + '.bin', np.float32).reshape(-1, info['per']).astype(float); n = len(raw); bad = []
M = raw[:, :(nb + len(gear)) * 16].reshape(n, -1, 4, 4).transpose(0, 1, 3, 2); rest = raw[:, (nb + len(gear)) * 16:]; ix = {b: i for i, b in enumerate(names)}; dt = np.array(info.get('dt') or [1 / 60] * n)
warm = np.array([t[0][0] == '~' for t in tags]); join = np.array([i == 0 or t[0] == '~~' or tags[i - 1][0][0] != '~' and t[0][0] == '~' for i, t in enumerate(tags)])      # 錄影接點：身體本來就不連續
def tell(what, limit, unit, v, use):
    """超過門檻的依動作整理；回傳有沒有超標"""
    by = collections.OrderedDict(); [by.setdefault((tags[i][0].split(':')[-1], tags[i][1]), []).append((round(float(v[i]), 1), i)) for i in np.where(use & (v > limit))[0]]; k = max((x for i, x in enumerate(v) if use[i]), default=0)
    print(f'{what}：最大 {k:.1f} {unit}（上限 {limit}）', '合格' if not by else '超標 ' + '；'.join(f'{a}/{b} {len(l)} 格，最大 {max(l)[0]}@{max(l)[1]}' for (a, b), l in by.items()))
    if by: bad.append(what)
rot = lambda X: X[:, :3, :3] / np.linalg.norm(X[:, :3, :3], axis=1, keepdims=True); C = rot(M[:, ix['Spine2']]).transpose(0, 2, 1); print('==', name, n, '格')
use = ~warm & ~join & (dt > .012); prog = np.array([t[3] for t in tags])
for k, X in [('左手', M[:, ix['LeftHand']]), ('右手', M[:, ix['RightHand']])] + [({'sword': '劍', 'shield': '盾', 'staff': '法杖', 'bow': '弓', 'bag': '箭袋'}.get(g, g), M[:, nb + i]) for i, g in enumerate(gear) if g != 'arrow']:
    L = C @ rot(X); held = use if k not in ('左手', '右手') else use & (prog > 0); a = np.zeros(n); a[1:] = np.degrees(np.arccos(np.clip((np.einsum('nij,nij->n', L[1:], L[:-1]) - 1) / 2, -1, 1))); tell(k + '單格轉角', TURN, '度', a / np.maximum(1, dt * 60), held)
    if k in ('左手', '右手') and (a * (use & (prog == 0))).max() > TURN: print(f'  （武器收著、手空著時是主角原動作，另列不計：{k}最大 {(a * (use & (prog == 0))).max():.1f} 度）')
grip = rest[:, :2]
if name[:2] == 'st':
    S = M[:, nb]; H = M[:, ix['LeftHand']]; p = H[:, :3, 3] + rot(H) @ PALM; off = np.linalg.norm(np.cross(p - S[:, :3, 3], S[:, :3, 2]), axis=1) * 100; tell('左手握緊時掌心離杖軸', OFF, '公分', off, ~warm & (grip[:, 0] > .9))
if 'arrow' in gear:
    mid, hook, vis, nock = rest[:, 2:5], rest[:, 5:8], rest[:, 8] > 0, rest[:, 9] > 0; B = M[:, nb]; home = B[:, :3, 3] + B[:, :3, :3] @ np.array((0, 0, -.1945)); on = ~warm & nock & vis & (np.linalg.norm(mid - home, axis=1) > .015)
    tell('拉弦時箭尾離弦', STRING, '公分', np.linalg.norm(M[:, nb + 2][:, :3, 3] - mid, axis=1) * 100, on); tell('拉弦時手指離弦', STRING, '公分', np.linalg.norm(hook - mid, axis=1) * 100, on)
sys.stdout.flush(); code = subprocess.run([sys.executable, str(Path(__file__).with_name('touch.py')), src, pre, name, *more]).returncode
if code: bad.append('穿插')
print('結果', name, '不合格：' + '、'.join(bad) if bad else '全部合格'); sys.exit(1 if bad else 0)
