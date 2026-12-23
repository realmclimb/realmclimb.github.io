"""換武器的多人同步：真遊戲一頁（玩家 A）＋假玩家 bot.mjs（B、C），本機假中繼。
驗：A 按切換鍵，B 收到換過去、換回來的武器；晚進房的 C 一進來就看到 A 手上那把；B 換武器時 A 畫面上的人真的換模型，
    換回單手劍、送來不認得的值都回到單手劍；A 重新整理後照樣廣播手上那把。
用法（儲存庫根目錄，先接上 map/m、assets）：WS_PATH=<ws 套件目錄> python3 map/dev/test/mp/weapon_mp.py [輸出資料夾]。外層用 flock /tmp/rc_browser.lock 排隊。"""
import json, os, queue, subprocess, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'smoke'))
import smoke
from playwright.sync_api import sync_playwright

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/weaponmp'); OUT.mkdir(parents=True, exist_ok=True)
PORT = int(os.getenv('MPPORT', '18813'))
ROOM = f'ws://127.0.0.1:{PORT}/room/realmclimb-08'
srv = subprocess.Popen(['node', str(HERE / 'fake_server.mjs'), str(PORT)], stdout=open(OUT / 'server.log', 'w'), stderr=subprocess.STDOUT)
time.sleep(.8)
LOOK = 'eyJzZXgiOiJmIiwiaGFpciI6MiwiaGFpckNvbG9yIjo3fQ=='
SAVE = {'rc_name': '阿蘭測試', 'rc_cid': 't1', 'rc_grow': json.dumps(dict(lv=10, exp=0, st=dict(str=20, agi=5, acc=5, int=20, luk=5, end=15), pts=0, kc={}, sk=['cleave'], orb=0)),
        'rc_inv_t1': json.dumps(dict(v=2, gold=500, inv={}, swords=[], style='plain'))}
fails, bots, errs = [], [], []


def check(c, msg, info=''):
    print('通過' if c else '不過', msg, '' if c else info, flush=True)
    if not c: fails.append(msg)


class Bot:
    def __init__(self, name, tag):
        self.p = subprocess.Popen(['node', str(HERE / 'bot.mjs'), ROOM, name, LOOK, tag], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.rx = queue.Queue(); bots.append(self)
        threading.Thread(target=lambda: [self.rx.put(x) for x in self.p.stdout], daemon=True).start()

    def send(self, d): self.p.stdin.write(json.dumps(d, ensure_ascii=False) + '\n'); self.p.stdin.flush()

    def wait(self, want, timeout=12):
        """等到 A 手上那把的廣播變成 want，回傳花了幾秒"""
        t0 = time.time()
        while time.time() < t0 + timeout:
            try: line = self.rx.get(timeout=.2)
            except queue.Empty: continue
            d = json.loads(line[3:]).get('d') if line.startswith('RX ') else None
            if isinstance(d, dict) and d.get('trialWeapon', 0) == want: return round(time.time() - t0, 2)
        return None


try:
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT))) as hs, sync_playwright() as pw:
        threading.Thread(target=hs.serve_forever, daemon=True).start()
        b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--mute-audio'])
        ctx = b.new_context(viewport=dict(width=960, height=540))
        ctx.add_init_script('if(!localStorage.rc_cid)Object.assign(localStorage,' + json.dumps(SAVE) + ')')

        def enter():
            p = ctx.new_page(); p.on('pageerror', lambda e: errs.append(str(e)[:300]))
            p.route('**/test/fake-supabase/client.js', lambda r: r.fulfill(path=str(HERE / 'fake_client.js'), content_type='application/javascript'))
            p.route('https://**', lambda r: r.abort())
            # 軟體繪圖很慢：平常不畫，要截圖才畫；不相干的模型不載
            p.add_init_script("Object.defineProperty(window,'__dbg',{configurable:true,set(d){Object.defineProperty(window,'__dbg',{value:d,writable:true,configurable:true});if(d?.renderer){d.renderer.render0=d.renderer.render.bind(d.renderer);d.renderer.render=()=>{}}}})")
            p.route('**/map/m/**', lambda r: r.continue_() if any(k in r.request.url for k in ('/SW', 'cloak', 'index.json')) else r.abort())
            p.goto(f'http://127.0.0.1:{hs.server_port}/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay={ROOM}&sbfake=http://127.0.0.1:{PORT}', wait_until='domcontentloaded')
            try: p.wait_for_function("()=>window.__dbg?.heroActs?.MH_DRAW&&window.__inv?.arms&&window.__mpHost?.weaponTrial&&window.RCMP?.connected&&!document.querySelector('#load:not(.out)')", polling=400, timeout=300000)
            except Exception: print('進不了遊戲', errs[:4], p.evaluate("[!!window.__dbg?.heroActs?.MH_DRAW,!!window.__inv?.arms,!!window.__mpHost?.weaponTrial,window.RCMP?.connected,document.querySelector('#load')?.className]")); raise
            return p
        A = enter()
        A.evaluate("()=>{const d=__dbg;d.teleport(560,240);d.P.head=Math.PI/2;d.cam.yaw=Math.PI/2+.5;d.cam.dist=6;__inv.INV.buyWeapon('gs');__inv.INV.buyWeapon('tw');__inv.arms.put(1,'gs')}")
        h = A.evaluate('()=>__mpHost.walkTop(563,240,__mpHost.walkTop(563,240,-99)+.4)')
        B = Bot('小美測試', '1'); B.send({'s': [563, 240, round(h, 2), -1.57, 'Idle', 0, 1, 0, 0]})
        A.wait_for_function('()=>RCMP.remotes.size===1&&[...RCMP.remotes.values()][0].root', polling=300, timeout=90000)
        check(A.evaluate('__inv.arms.kind()') == 'sw' and B.wait('') is not None, '一開始 B 看到 A 拿單手劍')
        press = "()=>{for(const t of['keydown','keyup'])document.body.dispatchEvent(new KeyboardEvent(t,{code:'KeyX',key:'x',bubbles:true,cancelable:true}))}"
        A.evaluate(press); t = B.wait('gs'); check(t is not None, f'A 按切換鍵，B 收到換成雙手劍（{t} 秒）')
        C = Bot('阿杰晚到', '2'); C.send({'s': [566, 242, round(h, 2), -1.57, 'Idle', 0, 1, 0, 0]})
        check(C.wait('gs', 15) is not None, '晚進房的 C 一進來就知道 A 拿雙手劍')
        A.wait_for_timeout(1500); A.evaluate(press); t = B.wait(''); check(t is not None, f'A 換回單手劍，B 也收到（{t} 秒）')
        # B 換武器，A 的畫面
        see = "k=>{const r=[...RCMP.remotes.values()].find(r=>r.name==='小美測試');return k?!!r?.weaponFX&&!r.sword.visible:!!r&&!r.weaponFX&&r.sword.visible}"
        for k, name in (('gs', '雙手劍'), ('tw', '雙刀'), ('', '單手劍'), ('gs', '雙手劍'), ('亂寫', '單手劍（不認得的值）')):
            B.send({'trialWeapon': k}); want = k if k in ('gs', 'tw') else ''
            try: A.wait_for_function(see, arg=want, polling=200, timeout=40000); good = True
            except Exception: good = False
            check(good, f'B 換成{name}，A 畫面上的模型跟著換')
            if k == 'tw': A.evaluate('__dbg.renderer.render0(__dbg.scene,__dbg.camera)'); A.screenshot(path=str(OUT / 'b_twin.jpg'), type='jpeg')
        A.evaluate(press); check(B.wait('gs') is not None, 'A 再換成雙手劍'); A.wait_for_timeout(2500); A.close(); A = enter()
        check(A.evaluate('__inv.arms.kind()') == 'gs' and B.wait('gs', 20) is not None, 'A 重新整理後還是雙手劍，B 也看得到')
        check(not errs, '沒有頁面錯誤', errs[:4]); b.close()
finally:
    for x in bots: x.p.terminate()
    srv.terminate()
sys.exit('沒過：' + '、'.join(fails) if fails else 0)
