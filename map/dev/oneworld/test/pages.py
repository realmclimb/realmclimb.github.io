"""兩個、三個真的遊戲頁面連同一個世界：進場、互相看得到、一起打同一隻狼、斷線重連、倒下重生、獎勵各一次、換主控。
用法：先 bash test/assemble.sh 網站資料夾，再 flock -w 7000 /tmp/rc_browser.lock timeout 900 python3 test/pages.py 網站資料夾 兩人|三人 [截圖資料夾]
每個頁面走自己的代理線路（test/world_cli.mjs），帶不同的網路延遲；伺服器用正式規則，任何一刀被退都算失敗。
頁面各自在背景跑一個「玩家」，每 0.1 秒記下自己、看到的別人、附近野獸，最後拿兩邊同一時刻的紀錄逐筆比對。"""
import json, re, subprocess, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright
SITE = Path(sys.argv[1]).resolve(); JOB = sys.argv[2]; SHOTS = Path(sys.argv[3]) if len(sys.argv) > 3 else None
HERE = Path(__file__).resolve().parent; REPO = HERE.parents[3]
sys.path[:0] = [str(REPO / 'map/dev/test/smoke'), str(REPO / 'map/dev/test/perf')]
import smoke
from quality import software_gl
KEEP = ('/SW', 'cloak', 'wolf', 'index.json')
WHO = [('甲', 'heroa', 'm', 30, 8), ('乙', 'herob', 'f', 60, 20), ('丙', 'heroc', 'm', 110, 40)]   # 名字、角色、性別、單程延遲、抖動（毫秒）
WOLF = (300, 262); HOME = (470, 243)

fails = []
def check(name, ok, info=''):
    if not ok: fails.append(name)
    print(('過　' if ok else '失敗　') + name, info if isinstance(info, str) else json.dumps(info, ensure_ascii=False), flush=True)
def note(*a): print('　', *a, flush=True)

class Server:
    def __init__(s, n):
        s.p = subprocess.Popen(['node', str(HERE / 'world_cli.mjs'), str(n)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        h = json.loads(s.p.stdout.readline()); s.port, s.ports = h['port'], h['ports']
    def ask(s, **c): s.p.stdin.write(json.dumps(c) + '\n'); s.p.stdin.flush(); return json.loads(s.p.stdout.readline())
    def state(s): return s.ask(c='state')

DRIVER = r"""()=>{const d=__dbg,P=d.P,CB=d.CB,K=d.keys,S={mode:'idle',hold:true,log:[],cost:[],id:0,to:null,near:.3,sprint:true,swings:0,skill:'',run:true,chat:[]};
 const mob=id=>d.MOBS.find(m=>m.net?.id===id),stop=()=>{K.KeyW=false;K.ShiftLeft=false},maxHp=()=>window.__grow.get().derived?.maxHp||200;
 const go=(x,y,near,sprint)=>{const dx=x-P.X,dy=y-P.Y,l=Math.hypot(dx,dy);if(l<=near){stop();return true}d.cam.yaw=Math.atan2(dx,dy);K.KeyW=true;K.ShiftLeft=!!sprint;return false};
 function fight(id){const m=mob(id);if(!m||m.cb.st==='dead'||CB.dead)return stop();const dx=m.X-P.X,dy=m.Y-P.Y,l=Math.hypot(dx,dy);if(CB.atk||CB.cast||CB.hurt||CB.stun>0){K.KeyW=false;return}
  if(l>2.5)return void go(m.X,m.Y,2.2,l>8);stop();P.head=Math.atan2(dx,dy);CB.target=m;if(S.skill&&S.swings%4===3)d.trySkill(S.skill);if(!CB.cast)d.tryAttack();S.swings++}
 S.mob=mob;S.stop=stop;S.snap=()=>{const rm={},mb={};for(const [p,r] of window.__remotes||[])rm[p]=[+r.x.toFixed(2),+r.y.toFixed(2),r.anim.n,r.name,r.vis?1:0,r.tier||0,r.cc?1:0];
  for(const m of d.MOBS)if(m.net&&Math.hypot(m.X-P.X,m.Y-P.Y)<90)mb[m.net.id]=[+m.X.toFixed(2),+m.Y.toFixed(2),m.cb.st,m.cb.hp,m.net.gen,m.net.follow?1:0];
  const R=window.__mpRoom;return{t:Date.now(),me:[+P.X.toFixed(2),+P.Y.toFixed(2),d.heroCur,CB.dead?1:0,CB.hp],on:!!R?.connected(),st:R?.world?.state||'',hud:document.querySelector('#mpHud .n')?.textContent||'',rm,mb}};
 addEventListener('rc:chat',e=>S.chat.push(e.detail));
 (async()=>{let last=performance.now(),at=0;while(S.run){const n=performance.now(),dt=Math.min(.1,Math.max(.001,(n-last)/1000));last=n;try{
  if(S.hold&&!CB.dead){CB.hp=maxHp();CB.st=Math.max(CB.st,60);CB.mp=Math.max(CB.mp,60)}
  if(S.mode==='fight')fight(S.id);else if(S.mode==='go'&&S.to){if(go(S.to[0],S.to[1],S.near,S.sprint))S.mode='idle'}else if(S.mode==='loop'){const p=S.path[S.i%S.path.length];if(go(p[0],p[1],.6,S.sprint))S.i++}else stop();
  d.frame(1,dt)}catch(e){S.err=String(e.stack||e).slice(0,400)}
  S.cost.push(performance.now()-n);if(S.cost.length>3000)S.cost.shift();if(n-at>=100){at=n;S.log.push(S.snap());if(S.log.length>3000)S.log.shift()}await new Promise(r=>setTimeout(r,14))}})();
 window.__drv=S}"""

class Player:
    def __init__(s, i, br, srv, http, files):
        s.i = i; s.name, s.cid, s.sex, s.delay, s.jit = WHO[i]; s.srv = srv; s.files = files; srv.ask(c='net', i=i, delay=s.delay, jitter=s.jit)
        s.url = f'http://127.0.0.1:{http.server_port}/map/index.html?go&q=low&nopos&mp=1&gt=12&wx=clear&relay=ws://127.0.0.1:{srv.ports[i]}/world'
        s.ctx = br.new_context(viewport={'width': 960, 'height': 540}); s.ctx.set_default_timeout(120000)
        s.ctx.add_init_script(f"if(!localStorage.rc_cid){{localStorage.rc_name='{s.name}';localStorage.rc_cid='{s.cid}';localStorage.rc_look=btoa('{{\"sex\":\"{s.sex}\"}}');localStorage.rc_grow=JSON.stringify({{lv:10,exp:0,st:{{str:45,agi:35,acc:15,int:5,luk:15,end:15}},pts:0,kc:{{}},sk:['dash','cleave'],orb:0}})}}")
        s.errors = []; s.open()
    def open(s):
        s.pg = s.ctx.new_page(); p = s.pg; s.said = []; p.on('console', lambda m: s.said.append(m.text[:200]))
        p.on('pageerror', lambda x: (s.errors.append(str(x)[:200]), print('頁面錯誤', s.name, str(x)[:300], flush=True)))
        p.route(re.compile(r'^https?://(?!127\.0\.0\.1)'), lambda r:   # 外部網址一律不連：三個 three.js 檔用本機的，其餘中斷
                r.fulfill(path=s.files[r.request.url], content_type='application/javascript') if r.request.url in s.files else r.abort())
        p.route('**/map/m/**', lambda r: r.continue_() if any(k in r.request.url for k in KEEP) else r.abort())
        s.load()
    def load(s):
        t = time.time(); s.pg.goto(s.url, wait_until='domcontentloaded')
        try: s.pg.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return d.heroRoot&&window.__grow&&d.heroActs?.Idle&&d.keys&&'KeyW' in d.keys}", polling=400, timeout=240000)
        except Exception: print(s.name, '沒載完', s.pg.evaluate("()=>[document.querySelector('#msg,#load')?.textContent,!!window.__dbg]"), *s.said[-25:], sep='\n  '); raise
        s.pg.evaluate("()=>{const R=__dbg.renderer;window.__real=R.render;R.render=()=>{}}"); s.pg.evaluate(DRIVER)
        s.pg.wait_for_function("()=>window.__mpRoom?.connected()&&window.__mobSync&&window.__inv&&__dbg.MOBS.filter(m=>m.sp==='wolf'&&m.net).length>1", polling=300, timeout=300000)
        s.pg.evaluate("()=>{window.RC_SAFE=false}"); s.peer = s.pg.evaluate("()=>__mpRoom.peerId"); note(s.name, '載入', round(time.time() - t, 1), '秒，編號', s.peer)
    def ev(s, js, a=None): return s.pg.evaluate(js, a)
    def set(s, **k): s.ev("k=>Object.assign(__drv,k)", k)
    def tp(s, x, y): s.ev("([x,y])=>{__drv.mode='idle';__drv.stop();__dbg.teleport(x,y)}", [x, y])
    def pull(s): return s.ev("()=>{const l=__drv.log;__drv.log=[];return l}")
    def snap(s): return s.ev("()=>__drv.snap()")
    def wealth(s): return s.ev("()=>{const g=JSON.parse(localStorage.rc_grow);return {lv:g.lv,exp:g.exp,wolf:g.kc.wolf||0,gold:__inv.INV.P.gold,receipts:JSON.parse(localStorage['rc_wpay_'+localStorage.rc_cid]||'[]').length}}")
    def shot(s, name):
        if not SHOTS: return
        SHOTS.mkdir(parents=True, exist_ok=True); s.ev("()=>{const R=__dbg.renderer;R.render=window.__real;__dbg.frame(1,.001);__dbg.frame(1,.001)}"); s.pg.screenshot(path=str(SHOTS / (name + '.jpg')), type='jpeg', quality=82, timeout=180000); s.ev("()=>{__dbg.renderer.render=()=>{}}")

def wait(sec): time.sleep(sec)
def until(f, sec, step=0.2):
    t = time.time()
    while time.time() - t < sec:
        if f(): return round(time.time() - t, 2)
        time.sleep(step)
    return None
def pick(a, p): a = sorted(a); return round(a[min(len(a) - 1, int(len(a) * p))], 2) if a else None

def seen(la, lb, pb):
    """甲畫面上的乙，和乙自己的位置比：找出最吻合的延後時間，回報延後與剩下的誤差（公尺）"""
    B = [(s['t'], s['me'][0], s['me'][1]) for s in lb]; A = [(s['t'], *s['rm'][pb][:2]) for s in la if pb in s['rm']]; best = None
    if len(A) < 10 or len(B) < 10: return None
    for lag in range(0, 1600, 20):
        err, j = [], 0
        for t, x, y in A:
            u = t - lag
            while j + 1 < len(B) and B[j + 1][0] <= u: j += 1
            while j > 0 and B[j][0] > u: j -= 1
            if B[j][0] > u or j + 1 >= len(B): continue
            a, b = B[j], B[j + 1]; k = (u - a[0]) / max(1, b[0] - a[0]); err.append(((a[1] + (b[1] - a[1]) * k - x) ** 2 + (a[2] + (b[2] - a[2]) * k - y) ** 2) ** .5)
        if len(err) >= 10 and (best is None or sum(err) / len(err) < best[0]): best = (sum(err) / len(err), lag, pick(err, .5), pick(err, .95), len(err))
    return best and {'畫面延後毫秒': best[1], '位置誤差中位': best[2], '位置誤差95%': best[3], '筆數': best[4]}

def agree(la, lb, ids):
    """同一時刻兩邊看到的野獸：距離、血量、生死、重生代。回報最長一段不一致有多久"""
    out = {'距離': [], '血量不同最久': 0, '生死不同最久': 0, '代數不同最久': 0, '筆數': 0}; run = {}; j = 0
    for s in la:
        while j + 1 < len(lb) and abs(lb[j + 1]['t'] - s['t']) <= abs(lb[j]['t'] - s['t']): j += 1
        z = lb[j]
        if abs(z['t'] - s['t']) > 80 or not s['on'] or not z['on']: run.clear(); continue
        for i in ids:
            a, b = s['mb'].get(str(i)), z['mb'].get(str(i))
            if not a or not b: continue
            out['筆數'] += 1; out['距離'].append(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** .5)
            for k, d in (('血量不同最久', a[3] != b[3]), ('生死不同最久', (a[2] == 'dead') != (b[2] == 'dead')), ('代數不同最久', a[4] != b[4])):
                if d: run.setdefault((i, k), s['t']); out[k] = max(out[k], s['t'] - run[(i, k)])
                else: run.pop((i, k), None)
    return {**out, '距離': [pick(out['距離'], .5), pick(out['距離'], .95), pick(out['距離'], 1)]}

def jump(log, ids):
    """野獸在一格紀錄之間最多跳多遠（公尺），換主控時不可以瞬移"""
    m = 0; last = {}
    for s in log:
        for i in ids:
            r = s['mb'].get(str(i))
            if r and i in last and s['t'] - last[i][0] < 260: m = max(m, ((r[0] - last[i][1]) ** 2 + (r[1] - last[i][2]) ** 2) ** .5 / max(1, (s['t'] - last[i][0]) / 100))
            if r: last[i] = (s['t'], r[0], r[1])
    return round(m, 2)

def clean(st): return {k: v for k, v in st['stats'].items() if k not in ('ok', 'row', 'respawn') and v}
def host(st, me): return next((p.name for p in me if any(o[1] == p.peer and o[0] == GROUP for o in st['own'])), '')
def camp(ps):
    for p, (x, y) in zip(ps, [(316, 262), (316, 256), (316, 268)]): p.tp(x, y)
def kill(ps, srv, wid, sec=60):
    for p in ps: p.set(mode='fight', id=wid, skill='dash' if p.i == 0 else 'cleave')
    t = until(lambda: srv.state()['mobs'].get(str(wid), {}).get('dead'), sec); wait(1.5)
    for p in ps: p.set(mode='idle')
    return t

def common(srv, A, B):
    """進場、互相看得到、走路、聊天、一起打狼"""
    ps = [A, B]; t = until(lambda: B.peer in A.snap()['rm'] and A.peer in B.snap()['rm'], 40); sa, sb = A.snap(), B.snap()
    check('兩人互相看得到，名字正確', t is not None and sa['rm'][B.peer][3] == B.name and sb['rm'][A.peer][3] == A.name, {'等待秒': t}); check('右上角人數兩邊相同', sa['hud'] == sb['hud'], [sa['hud'], sb['hud']])
    camp(ps); wait(6); built = until(lambda: all(q.snap()['rm'].get(o.peer, [0] * 7)[6] for q, o in ((A, B), (B, A))), 60); check('對方的完整模型建好', built is not None, {'秒': built})
    A.set(mode='loop', path=[[330, 262], [338, 275], [326, 280], [318, 268]], i=0); B.set(mode='loop', path=[[345, 240], [335, 232], [325, 244]], i=0, sprint=False); A.pull(); B.pull(); wait(12); la, lb = A.pull(), B.pull(); A.set(mode='idle'); B.set(mode='idle')
    for x, y, z in ((la, lb, B), (lb, la, A)): r = seen(x, y, z.peer); check(f'{z.name}跑動時，對方畫面上的位置跟得上', r and r['位置誤差95%'] < 0.6 and r['畫面延後毫秒'] < 700, r)
    clips = {s['rm'][A.peer][2] for s in lb if A.peer in s['rm']}; check('對方畫面上的動作是跑步', any('RUN' in c or 'Running' in c for c in clips), sorted(clips))
    A.ev("()=>RC_CHAT.say('一起打狼')"); got = until(lambda: any(c['text'] == '一起打狼' and c['name'] == A.name for c in B.ev("()=>__drv.chat")), 5); check('聊天收得到', got is not None, {'秒': got})

def fight_together(srv, ps, wid):
    before = [p.wealth() for p in ps]; camp(ps); wait(3.5)
    for p in ps: p.pull()
    t = kill(ps, srv, wid); st = srv.state(); L = [p.pull() for p in ps]; m = st['mobs'].get(str(wid), {})
    check(f'{len(ps)}人一起打倒同一隻狼', t is not None and len(m.get('led', [])) == len(ps), {'秒': t, '出傷': m.get('led')}); check('正常打法沒有任何一刀被退', not clean(st) and st['stats']['ok'] > 3, st['stats'])
    for k in range(1, len(ps)):
        r = agree(L[0], L[k], [100, 101, 102]); check(f'{ps[0].name}、{ps[k].name}畫面上的狼一致', r['筆數'] > 50 and r['距離'][1] < 2.5 and r['血量不同最久'] < 900 and r['生死不同最久'] < 900 and r['代數不同最久'] == 0, r)
    after = [p.wealth() for p in ps]; check('每人各領一次獎', all(b['wolf'] == a['wolf'] + 1 and b['receipts'] == a['receipts'] + 1 for a, b in zip(before, after)) and not st['claims'], [before, after])
    return t

def swap(srv, ps, wid):
    """主控離開：野獸不瞬移、血量不回跳"""
    st = srv.state(); h = next((p for p in ps if host(st, ps) == p.name), None); check('這群狼有主控', h, host(st, ps)); o = [p for p in ps if p is not h]
    for p in o: p.pull()
    hp = {i: st['mobs'].get(str(i), {}).get('hp') for i in (100, 101, 102)}; h.tp(700, 262); t = until(lambda: host(srv.state(), ps) in [p.name for p in o], 10); wait(3); st = srv.state(); L = o[0].pull()
    check('主控傳送走，別人立刻接手', t is not None, {'秒': t, '原本': h.name, '現在': host(st, ps)}); check('換手時野獸沒有瞬移', jump(L, [100, 101, 102]) < 2.2, {'每 0.1 秒最多移動公尺': jump(L, [100, 101, 102])})
    check('換手時血量不變', all(hp[i] is None or st['mobs'][str(i)]['hp'] == hp[i] for i in hp), hp); h.tp(316, 262); wait(2); return h

def main():
    global GROUP
    n = {'兩人': 2, '三人': 3}[JOB]; srv = Server(n); http = ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(SITE))); threading.Thread(target=http.serve_forever, daemon=True).start()
    GROUP = int(subprocess.run(['node', '--input-type=module', '-e', f"import {{buildGroups}} from '{HERE.parent}/core/mobs.mjs';console.log(buildGroups().find(g=>g.ids.includes(100)).gid)"], capture_output=True, text=True).stdout)
    try:
        with sync_playwright() as pw:
            o = software_gl(); o['args'] = [*o.get('args', []), '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows']   # 絕不連正式資料庫
            br = pw.chromium.launch(executable_path=which('chromium'), **o); files = smoke.scripts(); ps = [Player(i, br, srv, http, files) for i in range(n)]
            (two if n == 2 else three)(srv, ps); check('全程沒有頁面錯誤', not any(p.errors for p in ps) and not any(p.ev('()=>__drv.err||""') for p in ps), [p.errors[:3] for p in ps] + [p.ev('()=>__drv.err||""') for p in ps])
            for p in ps: c = p.ev("()=>__drv.cost.slice(-600)"); note(p.name, '每格運算毫秒（不含繪製）中位', pick(c, .5), '95%', pick(c, .95))
            br.close()
    finally: srv.p.kill(); http.shutdown()
    print('全部通過' if not fails else f'有 {len(fails)} 項失敗：' + '、'.join(fails)); return int(bool(fails))

def two(srv, ps):
    A, B = ps; common(srv, A, B); A.shot('兩人_甲的畫面_進場'); B.shot('兩人_乙的畫面_進場'); fight_together(srv, ps, 100); swap(srv, ps, 101)
    # 斷線重連（一）：線路斷 2.5 秒。別人畫面上不能閃掉；斷線期間乙照樣單機打
    camp(ps); wait(3); A.ev("p=>{window.__keep=__remotes.get(p)}", B.peer); A.pull(); B.pull(); A.set(mode='fight', id=101, skill=''); B.set(mode='fight', id=101, skill=''); wait(2); srv.ask(c='net', i=1, kill=1, deny=True); wait(2.5); srv.ask(c='net', i=1, deny=False); t = until(lambda: B.snap()['on'], 15); wait(3)
    la, lb = A.pull(), B.pull(); check('短暫斷線自動連回', t is not None and any(not s['on'] for s in lb), {'恢復後幾秒連上': t, '斷線時右上角': next((s['hud'] for s in lb if not s['on']), '')})
    check('斷線期間別人畫面上不閃掉，回來是同一個角色', all(B.peer in s['rm'] for s in la) and A.ev("p=>__remotes.get(p)===window.__keep", B.peer)); back = [s for s in lb if s['on'] and s['t'] > max([z['t'] for z in lb if not z['on']], default=0) + 800]
    r = agree([s for s in la if back and s['t'] >= back[0]['t']], back, [100, 101, 102]); check('連回之後兩邊的狼一致', r['筆數'] > 5 and r['血量不同最久'] < 900 and r['生死不同最久'] < 900, r)
    kill(ps, srv, 101); st = srv.state(); w = [p.wealth() for p in ps]; check('斷線前後的刀都不重算，兩人各領一次', [x['wolf'] for x in w] == [2, 2] and [x['receipts'] for x in w] == [2, 2] and not st['claims'], [w, st['mobs'].get('101')])
    # 斷線重連（二）：靜默斷線 9 秒（像走進電梯），超過保留時間
    A.pull(); srv.ask(c='net', i=1, hold=True); wait(2); srv.ask(c='net', i=1, kill=1, deny=True); gone = until(lambda: B.peer not in A.snap()['rm'], 12); srv.ask(c='net', i=1, hold=False, deny=False); t = until(lambda: B.snap()['on'] and B.peer in A.snap()['rm'] and A.peer in B.snap()['rm'], 25); check('長時間斷線：先離開，連回又看得到', gone is not None and t is not None, {'幾秒後消失': gone, '恢復後幾秒看得到': t})
    # 倒下重生
    camp(ps); wait(3); B.set(hold=False, mode='idle'); A.set(mode='idle'); B.tp(303, 262); B.ev("()=>{__dbg.CB.hp=1}"); t = until(lambda: B.snap()['me'][3], 25); natural = t is not None
    if not natural: B.ev("()=>__dbg.heroDie()")
    t0 = time.time(); a = until(lambda: any(k in A.snap()['rm'][B.peer][2] for k in ('DEAD', 'Death')), 4, .05); check('倒下：對方畫面上也倒地', a is not None, {'被狼打倒': natural, '幾秒後看到': a, '動作': A.snap()['rm'][B.peer][2]}); A.shot('兩人_甲看到乙倒下')
    r = until(lambda: B.ev("()=>{const b=document.querySelector('#rcRevive[open] button');if(!b)return false;b.click();return true}"), 12); wait(1); p = B.snap()['me']; check('按下重生，回到西門外', r is not None and not p[3] and abs(p[0] - HOME[0]) + abs(p[1] - HOME[1]) < 6, p); B.set(hold=True)
    A.tp(400, 250); s = until(lambda: (lambda z: z and ((z[0] - p[0]) ** 2 + (z[1] - p[1]) ** 2) ** .5 < 1 and 'DEAD' not in z[2] and 'Death' not in z[2])(A.snap()['rm'].get(B.peer)), 8); check('對方也看到乙在西門外站著', s is not None, {'秒': s, '位置': A.snap()['rm'].get(B.peer)})
    # 重生後回去再打一隻
    camp(ps); wait(3); t = kill(ps, srv, 102); st = srv.state(); w = [p.wealth() for p in ps]; check('重生後照常一起打，獎勵各一次', t is not None and [x['wolf'] for x in w] == [3, 3] and not st['claims'], w); check('全程沒有誤退', not clean(st), st['stats'])
    a, b = [p.wealth() for p in ps]; B.load(); wait(8); check('重新整理後不重領', B.wealth() == b, [b, B.wealth()]); s = B.snap()['mb'] if B.tp(316, 256) is None and wait(4) is None else {}; z = A.snap()['mb']; same = {i: (z.get(i, [0] * 5)[2:5], s.get(i, [0] * 5)[2:5]) for i in ('100', '101', '102')}
    check('重新整理後看到的狼和對方一樣', all((x[0] == 'dead') == (y[0] == 'dead') and x[1:] == y[1:] for x, y in same.values()), same)

def three(srv, ps):
    A, B, C = ps; common(srv, A, B); t = until(lambda: all(o.peer in p.snap()['rm'] for p in ps for o in ps if o is not p), 40); check('三人互相都看得到', t is not None, {'秒': t, '右上角': [p.snap()['hud'] for p in ps]}); fight_together(srv, ps, 100)
    for p in ps: p.shot(f'三人_{p.name}的畫面')
    # 打到一半主控關掉網頁：別人接手，血量不回跳；關網頁的人回來補領一次
    camp(ps); wait(3); before = [p.wealth() for p in ps]; [p.set(mode='fight', id=101, skill='') for p in ps]; until(lambda: srv.state()['mobs'].get('101', {}).get('hp', 999) < 200 and len(srv.state()['mobs']['101']['led']) == 3, 40, .1); st = srv.state(); h = next(p for p in ps if p.name == (host(st, ps) or 'x')); rest = [p for p in ps if p is not h]
    [p.pull() for p in rest]; hp = st['mobs']['101']['hp']; h.pg.close(run_before_unload=False); t = until(lambda: host(srv.state(), rest), 10); gone = until(lambda: all(h.peer not in p.snap()['rm'] for p in rest), 12); dead = until(lambda: srv.state()['mobs']['101']['dead'], 60); wait(1.5); [p.set(mode='idle') for p in rest]; st = srv.state(); L = [p.pull() for p in rest]
    low = [min((s['mb']['101'][3] for s in l[k:k + 1] if '101' in s['mb']), default=None) for l in L for k in range(0, len(l), 5)]; up = max((b - a for a, b in zip(low, low[1:]) if a and b and a > 0), default=0)
    check('主控關掉網頁：別人接手、角色離場', t is not None and gone is not None, {'關掉的是': h.name, '接手秒': t, '離場秒': gone}); check('剩下兩人把狼打倒，血量沒有回跳', dead is not None and up < 60, {'關掉時血量': hp, '最多回升': up}); check('換手時野獸沒有瞬移', jump(L[0], [101]) < 2.2, jump(L[0], [101])); r = agree(L[0], L[1], [100, 101, 102]); check('剩下兩人的畫面一致', r['血量不同最久'] < 900 and r['生死不同最久'] < 900, r)
    check('關網頁的人那份獎，世界幫他留著', [c for c in st['claims'] if h.cid in c[0]] != [], st['claims']); h.open(); ok = until(lambda: h.wealth()['wolf'] == before[ps.index(h)]['wolf'] + 1, 25); wait(6); a = h.wealth(); check('回來補領，而且只有一次', ok is not None and a['wolf'] == before[ps.index(h)]['wolf'] + 1 and not srv.state()['claims'], [before[ps.index(h)], a])
    # 組隊：沒出手的隊友在旁邊分到經驗
    camp(ps); wait(4); A.ev("n=>RC_PARTY.invite(n)", B.name); until(lambda: B.ev("()=>RC_PARTY.state().incoming.length"), 6); B.ev("()=>RC_PARTY.accept(RC_PARTY.state().incoming[0].peer)"); t = until(lambda: all(len(p.ev("()=>RC_PARTY.state().members")) == 2 for p in (A, B)), 12); check('組隊成功，兩邊名單相同', t is not None, [A.ev("()=>RC_PARTY.state().members.map(m=>m.name)"), B.ev("()=>RC_PARTY.state().members.map(m=>m.name)")])
    b0, c0 = B.wealth(), C.wealth(); C.tp(360, 262); B.tp(318, 256); A.set(mode='fight', id=102, skill='dash'); dead = until(lambda: srv.state()['mobs'].get('102', {}).get('dead'), 70); wait(3); A.set(mode='idle'); b1, c1 = B.wealth(), C.wealth(); check('沒出手的隊友分到經驗，沒組隊的人沒有', dead is not None and (b1['exp'] > b0['exp'] or b1['lv'] > b0['lv']) and b1['wolf'] == b0['wolf'] and c1 == c0, [b0, b1, c0, c1]); st = srv.state(); check('全程沒有誤退', not clean(st), st['stats'])

if __name__ == '__main__': sys.exit(main())
