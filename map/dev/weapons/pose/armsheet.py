"""手臂近看格圖（離線繪圖，不開瀏覽器）：真的播放器播出每個動作，右前、左、後三方向各抽幾格，看肘有沒有往外翻、前臂折短、皮擠壓。
用法：armsheet.py 錄影目錄 twm 輸出.jpg [動作=起點:第一格-最後一格,…]（不寫＝待機、走、跑、戰鬥待機、三連擊、格擋、拔、收）。環境變數：COLS 每列幾格、V 視角（例 前,右,後,左）、ROWS=1 每個視角自成一列"""
import sys
import ras
from sink import *
src, name, out = sys.argv[1:4]; plan = sys.argv[4] if len(sys.argv) > 4 else 'Idle=架勢:60-150,MH_WALK=站:40-80,MH_RUN=站:40-62,Sword_Idle=一刀收招:30-60,MH_A1=架勢:1-24,MH_A2=一刀收招:1-24,MH_A3=二刀收招:1-38,Sword_Block=架勢:6-30'
M = ras.Model(f'{src}/{name}.json.gz'); K = int(os.environ.get('COLS', 7)); views = tuple(os.environ.get('V', '右前,左,後').split(',')); cells = []
def row(D, r, ids, tag):
    for v in views:
        for i in ids:
            W, G = mats(D, r['F'][min(i, len(r['F']) - 1)]); W = M.fist({b: w for b, w in zip(D['names'], W)}, (1, 1)); c = W['Spine2'][:3, 3]; cells.append(ras.label(ras.shot(M.build(W, {'trial-' + k: unit(m) for k, m in G.items() if m is not None}), v, 190, 200, dist=3.2, at=(c[0], c[1] - .12, c[2])), f'{tag} {i} {v}', 11))
for p in plan.split(','):
    to, rest = p.split('='); fr, span = rest.split(':'); a, b = map(int, span.split('-')); D = run(src, name, to, {'FROM': fr, 'FRAMES': str(b + 1)}); row(D, D['res'][0], [round(a + (b - a) * k / (K - 1)) for k in range(K)], to)
if len(sys.argv) <= 4:
    D = run(src, name, None, {'FLOW': '出招'}); rs = D['res']
    for r in rs:
        if r['to'][:1] in '拔收' and len(r['F']) > 12: row(D, r, [round(1 + (len(r['F']) - 2) * k / (K - 1)) for k in range(K)], r['to'])
ras.grid(cells, K * (len(views) if not os.environ.get('ROWS') else 1)).save(out, quality=86); print(out, len(cells))
