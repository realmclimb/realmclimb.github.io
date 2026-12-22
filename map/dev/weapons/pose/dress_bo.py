"""quick.py 用：畫弦（跟著右手彎）。箭由錄影檔裡的模型畫（parts.mjs 加進去）。"""
import numpy as np
from ras import tube
def dress(M, W, p):
    M.skip = ('trial-bow',); B = p['gear']['trial-bow'][1]; tip = [B[:3, :3] @ np.array((0, y, -.195)) + B[:3, 3] for y in (.531, -.531)]; mid = p['gear']['trial-arrow'][1][:3, 3] if p.get('nock') else (tip[0] + tip[1]) / 2
    if not p.get('show'): M.skip += ('arrow',)
    return [tube(a, mid, .003, col=(.8, .72, .55), n=5) for a in tip]
