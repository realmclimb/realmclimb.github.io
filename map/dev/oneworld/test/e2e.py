"""真的遊戲頁面接真的世界伺服器：套用 patches/ 與 client/ 後在無頭瀏覽器裡打狼。
用法：python3 map/dev/oneworld/test/e2e.py 拼好的目錄（見設計.md 第 10 節）。需排隊：flock -w 7000 /tmp/rc_browser.lock timeout 900。
驗的是接線：招式代號、距離、節奏、上限都用正式規則（strict），任何一刀被退就算失敗。"""
import json, subprocess, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright
ROOT = Path(sys.argv[1]).resolve(); HERE = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / 'map/dev/test/smoke'), str(ROOT / 'map/dev/test/perf')]
import smoke
from quality import software_gl
KEEP = ('/SW', 'cloak', 'wolf', 'index.json')
SRV = """import { createRequire } from 'node:module';import { serve } from '%s/platform/node_server.mjs'
const { WebSocketServer, WebSocket } = createRequire('/home/claude/lab/node_modules/ws/')('ws')
const s = await serve({ WebSocketServer, gate: { auth: 'off' } }), W = s.world, F = W.fight
console.log(s.port); let bot = null
process.stdin.on('data', d => { for (const c of d.toString().trim().split('\\n')) {
  if (c === 'bot') { bot = new WebSocket('ws://127.0.0.1:' + s.port); bot.vit = {}; bot.n = 0; bot.pays = 0
    bot.on('open', () => bot.send(JSON.stringify({ t: 'hello', v: 2, peer: 'zbot', uid: 'bot', who: 'b1', d: { g: 'm1', n: '同伴', lv: 20, mv: 9 } })))
    bot.on('message', (d, bin) => { if (bin) { bot.tick = d.readUInt16LE(1); return } const m = JSON.parse(d); if (m.pay) bot.pays += m.pay.length; for (const v of m.vit || []) bot.vit[v[0]] = v })
    setInterval(async () => { const { packUp } = await import('%s/core/proto.mjs'); if (bot.readyState === 1) bot.send(packUp(bot.tick || 0, 0, [bot.x || 303, bot.y || 262, 0, 0, 'MH_IDLE0', 0, 1, 0, 0, 1000], 24)) }, 100) }
  else if (c.startsWith('hit')) { const [, id, x, y] = c.split(' ').map(Number); bot.x = x; bot.y = y; setTimeout(() => bot.send(JSON.stringify({ t: 'p', d: { d72: [[id, F.mobs.get(id).gen, 0, bot.n, [[9, 9, 1, 0, 0, 0.18, 0, 0, 1, 0, 'a0', ++bot.n]]]] } })), 1500) }
  else console.log(JSON.stringify({ online: W.online, stats: F.stats, mobs: Object.fromEntries([...F.mobs.values()].filter(m => m.moved).map(m => [m.id, { hp: m.hp, gen: m.gen, dead: m.dead, led: [...m.led] }])), own: W.own.map(o => o.ent?.peer || ''), claims: [...W.claims.m].map(([k, l]) => [k, l.size]), bot: bot && { pays: bot.pays, vit: bot.vit } })) } })
""" % (HERE, HERE)
srv = subprocess.Popen(['node', '--input-type=module', '-e', SRV], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True); port = int(srv.stdout.readline())
def tell(c): srv.stdin.write(c + '\n'); srv.stdin.flush()
def ask(): tell('?'); return json.loads(srv.stdout.readline())
# 用真正時間推進：打包成一段在頁面裡跑
FIGHT = """async([id,secs,skill])=>{const d=__dbg,m=d.MOBS.find(m=>m.net?.id===id),P=d.P,CB=d.CB,wait=ms=>new Promise(r=>setTimeout(r,ms)),t0=performance.now(),hp0=m.cb.hp,out={first:0,dead:0,paid:0,min:hp0,swings:0};let last=performance.now(),xp=__grow.get().exp+__grow.get().lv*1e6;
 while(performance.now()-t0<secs*1000){const n=performance.now(),dt=Math.min(.1,(n-last)/1000);last=n;CB.hp=9999;CB.st=999;CB.mp=999;CB.stun=0;CB.hurt=null;
  if(m.cb.st!=='dead'){const dx=m.X-P.X,dy=m.Y-P.Y,l=Math.hypot(dx,dy);P.head=Math.atan2(dx,dy);CB.target=m;if(l>2.2&&!CB.atk&&!CB.cast){const s=Math.min(l-1.6,7*dt);d.tryMove(P.X+dx/l*s,P.Y+dy/l*s)}else if(!CB.atk&&!CB.cast){if(skill&&out.swings%4===3)d.trySkill(skill);if(!CB.cast)d.tryAttack();out.swings++}}
  d.frame(1,Math.max(.001,dt));if(!out.first&&m.cb.hp<hp0)out.first=n-t0;if(m.cb.st==='dead'&&!out.dead){out.dead=n-t0}out.min=Math.min(out.min,m.cb.hp);const g=__grow.get();if(!out.paid&&g.exp+g.lv*1e6>xp){out.paid=performance.now()-t0}if(out.dead&&performance.now()-t0>out.dead+2500)break;await wait(5)}
 return {...out,st:m.cb.st,hp:m.cb.hp,gen:m.net.gen,pos:[m.X,m.Y],me:[P.X,P.Y],lv:__grow.get().lv,receipts:localStorage['rc_wpay_hero']||''}}"""
IDLE = "async s=>{const d=__dbg,t=performance.now();let l=t;while(performance.now()-t<s*1000){const n=performance.now();d.frame(1,Math.min(.1,Math.max(.001,(n-l)/1000)));l=n;await new Promise(r=>setTimeout(r,20))}}"
ok = True
def check(name, v, info=''):
    global ok; ok = ok and bool(v); print(('過 ' if v else '失敗 ') + name, info, flush=True)
http = ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(ROOT))); threading.Thread(target=http.serve_forever, daemon=True).start()
try:
    with sync_playwright() as pw:
        o = software_gl(); o['args'] = [*o.get('args', []), '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1']   # 絕不連正式資料庫
        b = pw.chromium.launch(executable_path=which('chromium'), **o); a = b.new_page(viewport={'width': 640, 'height': 360})
        a.on('pageerror', lambda x: print('頁面錯誤', str(x)[:300])); a.on('console', lambda m: print('  ', m.text[:200]) if '[mp]' in m.text or '同步' in m.text else None)
        files = smoke.scripts()
        for src in files: a.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
        a.route('https://**', lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript') if r.request.url in files else r.abort())
        a.route('**/map/m/**', lambda r: r.continue_() if any(k in r.request.url for k in KEEP) else r.abort())
        a.add_init_script("""localStorage.rc_name='測試';localStorage.rc_cid='hero';localStorage.rc_look=btoa('{"sex":"m"}');if(!localStorage.rc_grow)localStorage.rc_grow=JSON.stringify({lv:10,exp:0,st:{str:65,agi:35,acc:5,int:5,luk:5,end:5},pts:0,kc:{},sk:['dash','cleave'],orb:0})""")
        url = f'http://127.0.0.1:{http.server_port}/map/index.html?go&q=low&nopos&mp=1&gt=12&wx=clear&relay=ws://127.0.0.1:{port}/world'
        def load():
            a.goto(url, wait_until='domcontentloaded')
            a.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return d.heroRoot&&window.__grow&&d.heroActs?.Idle}", polling=400, timeout=400000)
            a.evaluate("()=>{const R=__dbg.renderer;R.render=()=>{}}")
            for _ in range(120):   # 背景載入要有畫面推進
                a.evaluate(IDLE, 1.5); st = a.evaluate("()=>({連線:!!window.__mpRoom?.connected(),世界:window.__mpRoom?.world?.state||'',同步:!!window.__mobSync,背包:!!window.__inv,狼:__dbg.MOBS.filter(m=>m.sp==='wolf'&&m.net).length})")
                if st['連線'] and st['背包'] and st['狼'] > 1: break
            else: raise RuntimeError('載入未完成 ' + json.dumps(st, ensure_ascii=False))
            print('載入', json.dumps(st, ensure_ascii=False), flush=True)
        load(); a.evaluate("()=>{__dbg.teleport(312,262);window.RC_SAFE=false}"); a.evaluate(IDLE, 5)
        r = a.evaluate(FIGHT, [100, 45, 'dash']); s = ask(); m = s['mobs'].get('100'); print(json.dumps(r, ensure_ascii=False)); print(json.dumps(s, ensure_ascii=False)[:900])
        bad = {k: v for k, v in s['stats'].items() if k not in ('ok', 'row', 'respawn') and v}
        check('獨自一人打死狼，世界也記死亡', r['st'] == 'dead' and m and m['dead']); check('正常打法沒有任何一刀被退', not bad and s['stats']['ok'] > 3, bad); check('領到獎、記了收據、世界的憑據已清', r['paid'] and r['receipts'] and not s['claims'], r['receipts'])
        tell('bot'); a.evaluate(IDLE, 7); s = ask(); check('第二人進場，兩人都在世界', s['online'] == 2); check('同伴看到屍體', s['bot']['vit']['100'][3] == 1)
        w = a.evaluate("()=>{const m=__dbg.MOBS.find(m=>m.net?.id===101);return [m.X,m.Y,m.cb.hp]}"); tell(f'hit 101 {w[0]} {w[1]}'); a.evaluate(IDLE, 4); hp = a.evaluate("()=>__dbg.MOBS.find(m=>m.net?.id===101).cb.hp"); check('同伴的刀：我的畫面血量跟著掉', hp < w[2], [w[2], hp])
        r = a.evaluate(FIGHT, [101, 45, 'cleave']); a.evaluate(IDLE, 2); s = ask(); m = s['mobs'].get('101'); print(json.dumps(r, ensure_ascii=False)); print(json.dumps(s['stats']))
        bad = {k: v for k, v in s['stats'].items() if k not in ('ok', 'row', 'respawn') and v}
        check('兩人合打：都有資格、都領到', r['st'] == 'dead' and m['dead'] and len(m['led']) == 2 and '101.1' in r['receipts'] and s['bot']['pays'] == 1, m); check('兩人在場時也沒有誤退', not bad, bad)
        WEALTH = "()=>{const g=__grow.get();return [g.lv,g.exp,__inv.INV.P.gold,JSON.stringify(__inv.INV.P.inv),JSON.parse(localStorage.rc_grow).kc.wolf]}"; n = a.evaluate(WEALTH); check('兩隻狼都算進擊殺數', n[4] == 2, n); load(); a.evaluate(IDLE, 8); check('重新整理後不會重領', a.evaluate(WEALTH) == n, n)
        check('重新整理後看到的仍是屍體', a.evaluate("()=>__dbg.MOBS.find(m=>m.net?.id===101).cb.st") == 'dead' or ask()['mobs']['101']['gen'] == 2); b.close()
finally:
    srv.kill(); http.shutdown()
print('全部通過' if ok else '有失敗'); sys.exit(0 if ok else 1)
