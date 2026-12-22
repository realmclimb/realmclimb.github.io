"""快速出圖（系統 Python）。用法：quick.py 錄影目錄 暫存目錄 shm 輸出.jpg up:MH_A1:0,.376,.8 …
環境變數：V＝視角、S＝寬,高、D＝鏡頭距離、C＝欄數、AT＝對準哪根骨頭（例 RightHand）、CLOAK＝1 穿披肩、HIDE＝不畫的武器。先用 solve.py 存好姿勢。"""
import pickle, sys
sys.dont_write_bytecode = True
from ras import *
src, tmp, name, out = sys.argv[1:5]; E = os.environ.get; w, h = map(int, E('S', '200,250').split(',')); views = E('V', '前,左前,左,後,右後,右').split(','); far = float(E('D', '4.9')); at = E('AT')
M = Model(f'{src}/{name}.json.gz', E('CLOAK') == '1'); cells = []
try: M.dress = __import__('dress_' + name[:2]).dress      # 程式在遊戲裡會改的零件（弦、箭、盾帶）
except ImportError: M.dress = None
for a in sys.argv[5:]:
    key, ph = a.rsplit(':', 1); L = pickle.load(open(f'{tmp}/{name}_{key.replace(":", "_")}', 'rb'))
    for u in ph.split(','):
        p = L[int(u[1:]) if u[0] == '#' else round(float(u) * (len(L) - 1))]; W = M.fist(p['W'], p['close']); G = {k: v[1] for k, v in p['gear'].items() if k != 'trial-' + E('HIDE', '')}; ex = M.dress(M, W, p) if M.dress else (); m = M.build(W, G, ex); c = (0, .86, 0)
        if at: H = unit(W[at]); c = tuple(H[:3, 3] + H[:3, :3] @ np.array(((.046 if at[0] == 'L' else -.046), .084, -.017)))
        cells += [label(shot(m, v, w, h, dist=far, at=c, ground=not at), f'{key.split("_")[-1] if len(key) > 14 else key} {u} {v}', 12) for v in views]
grid(cells, int(E('C', len(views)))).save(out, quality=88)
