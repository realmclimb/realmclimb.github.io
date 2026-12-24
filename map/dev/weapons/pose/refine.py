"""避讓表的收尾：detour.py 假設劍能照表平移，實際播放會被手腕上限、兩手扣柄拉走一部分。這支把殘留的切換拿出來，直接用真正的播放結果（sink.py 的三角面）比幾十種避讓，挑最淺的寫回。
用法：refine.py 錄影目錄 gsm 盤點.json（sink.py --json 的輸出；只處理超過 20 毫米（環境變數 OVER 可改）或單格轉角超過 35 度的鍵，左掌扣柄不算）"""
import fcntl, time
from sink import *
TRACKS = HERE.parents[1] / 'animation/weapon_tracks.mjs'; H = 'export const tracks = '; src, name, audit = sys.argv[1:4]; read = lambda: json.loads(TRACKS.read_text().split(H)[1])
hard = lambda r: max([max(v)[0] * (.4 if k == '披肩' else 1) for k, v in r['deep'].items() if k not in ('左掌', '頭髮')] or [0]); SKIP = {('三刀收招', 'MH_JUMP_LAND')}
todo = [(r['from'], r['to']) for r in json.load(open(audit)) if (hard(r) > float(os.environ.get('OVER', 20)) or r['gear'][0] > 35) and (r['from'], r['to']) not in SKIP]; F = None
WIN = None; won = {}
def score(D):
    global F
    F = F or Flesh(src, name, D['names']); C = D['names'].index('Spine2'); L = D['names'].index('LeftHand'); sc = 0; deep = 0; top = 0; at = []
    for r in D['res']:
        last = None
        for i, f in enumerate(r['F']):
            W, G = mats(D, f); W = norm(W); now = [W[C][:3, :3].T @ unit(G['sword'])[:3, :3], W[C][:3, :3].T @ W[L][:3, :3]]
            if last: top = max(top, angle(now[0], last[0]), .8 * angle(now[1], last[1]))
            last = now
            if WIN and not WIN[0] <= i <= WIN[1]: continue      # 只細量有問題的前後幾格
            for (g, k), (d, c) in F.measure(W, G).items():
                if k == '頭髮': continue
                d *= .4 if k in ('左掌', '披肩') else 1; sc += max(0, d - 3); deep = max(deep, d if k != '左掌' else 0)
                if d > 5: at.append(i)
    return sc + 3 * max(0, top - 33), deep, top, at
def bump(n, c, w, v): t = np.clip(1 - np.abs(np.arange(n) - c) / w, 0, 1); return np.rint((t * t * (3 - 2 * t))[:, None] * v * 1000).astype(int)
for frm, to in todo:
    WIN = None; t0 = time.time(); T = read()[name]; N = 26; go = lambda key=None, path=None, via=None: run(src, name, to, {'FROM': frm, 'FRAMES': str(N), 'PHASES': '1', **({'DET': json.dumps({key: path})} if key else {}), **({'VIA': json.dumps({key: via})} if via is not None else {})})
    D = go(); key = D['res'][0]['F'][-1]['E']; base = score(D); best = (*base, 'same'); old = T['detour'].get(key) or []; O_ = np.array(old + [0] * (3 * 30 - len(old)), int).reshape(-1, 3)[:30]
    if base[0] < 4 or not key: print(name, frm, to, key, '已合格', np.round(base[:3], 1), flush=True); continue
    WIN = (max(0, min(base[3]) - 6), max(base[3]) + 6) if base[3] else None
    def tryit(p, tag):
        global best
        s = score(go(key, p.ravel().tolist()))
        if s[0] < best[0] - 1: best = (*s, p.copy()); return True
    for p in won.get(to, []): best[0] >= 5 and tryit(p, '沿用')
    for k in (0, .5, 1.4): best[0] >= 5 and tryit(np.rint(O_ * k).astype(int), k)
    for rnd in range(2):
        if best[0] < 8: break
        B = O_ if isinstance(best[4], str) else best[4]; mid = float(np.mean(best[3])) if best[3] else 8.
        for v in ((0, 1, 0), (0, 0, 1), (0, .7, .7), (1, 0, 0), (-1, 0, 0), (.6, .5, .6), (-.6, .5, .6), (0, -.7, .7), (0, .7, -.7), (0, 0, -1)):
            for m in (.03, .06):
                if best[0] >= 5: tryit(B + bump(30, mid, 8, np.array(v) * m), v)
    if not isinstance(best[4], str):
        p = best[4]; won.setdefault(to, []).insert(0, p); last = max((i for i in range(30) if p[i].any()), default=-1)
        with open('/tmp/rc_tracks.lock', 'w') as l: fcntl.flock(l, fcntl.LOCK_EX); h, t = TRACKS.read_text().split(H); A = json.loads(t); A[name]['detour'].pop(key, None); last >= 0 and A[name]['detour'].update({key: p[:last + 1].ravel().tolist()}); TRACKS.write_text(h + H + json.dumps(A, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n')
    print(name, frm, to, key, '分數、最深、單格', np.round(base[:3], 1), '→', np.round(best[:3], 1), f'{time.time() - t0:.0f} 秒', flush=True)
