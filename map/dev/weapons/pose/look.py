"""出圖自己看。用法（Blender 的 Python）：look.py 錄影目錄 武器體型 狀態:相位,相位 … ；環境變數 V＝視角、S＝寬,高、CLOAK＝1 穿披肩。
畫好的小圖清單寫在 錄影目錄/cells.json，再用 sheet.py 拼起來（look.sh 一次做完）。"""
import json, os, sys
from engine import *
src, name = sys.argv[1:3]; kit = Kit(src, name[:2], name[2]); want = [a.rsplit(':', 1) for a in sys.argv[3:]]; kit.make({w[0] for w in want})
print(kit.clips.note); VIEWS.update({'左前': (40, 8), '右前': (-40, 8), '左後': (140, 12), '右後': (-140, 12)}); views = os.environ.get('V', '前,左,右,後,上').split(','); w, h = map(int, os.environ.get('S', '240,300').split(','))
rig = Rig(kit.d, os.environ.get('CLOAK') == '1'); chk = Check(rig); cells = []
for key, ph in want:
    P = kit.poses[key]
    for u in ph.split(','):
        p = P[round(float(u) * (len(P) - 1))]; rig.pose(p.W, {k: v[1] for k, v in p.gear.items()}); print(key, u, '超出人體範圍', over(p.q), '相交', chk.hits())
        for v in views: rig.look(*VIEWS[v], dist=4.9, at=(0, .86, 0)); f = f'{src}/c_{len(cells)}.png'; rig.shot(f, w, h); cells.append((f, f'{key} {u} {v}'))
json.dump(cells, open(f'{src}/cells.json', 'w'), ensure_ascii=False)
