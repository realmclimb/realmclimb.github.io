"""0.17 附魔開關的多人同步：無頭瀏覽器（玩家 A，真遊戲）＋假玩家 bot.mjs（玩家 B、C，照 room.js 訊息格式），本機假中繼。
驗：A 開關／互斥切換時 B 收到 presence.enchant；B 開附魔時 A 的名牌顯示、改名後仍在；C 晚加入時快照就帶著 A 的狀態；
    B 斷線時 A 移除名牌並發 rc:enchant-remote null；A 重新整理（重新登入）後預設關閉並廣播 null；A 倒下自動關閉並廣播。
用法（儲存庫根目錄）：THREE=<three@0.128.0 目錄> WS_PATH=<ws 套件目錄> python3 map/dev/test/mp/enchant_mp.py [輸出資料夾]
記憶體有限，只開一個瀏覽器頁面；外層請用 flock /tmp/rc_browser.lock 排隊。"""
import json, os, subprocess, sys, threading, time, queue
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'smoke'))
import smoke
from playwright.sync_api import sync_playwright

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/enchmp'); OUT.mkdir(parents=True, exist_ok=True)
PORT = int(os.getenv('MPPORT', '18797'))
ROOM = f'ws://127.0.0.1:{PORT}/room/realmclimb-08'
srv = subprocess.Popen(['node', str(HERE / 'fake_server.mjs'), str(PORT)], env={**os.environ}, stdout=open(OUT / 'server.log', 'w'), stderr=subprocess.STDOUT)
time.sleep(0.8)
files = smoke.scripts()
LOOK_F = 'eyJzZXgiOiJmIiwiaGFpciI6MiwiaGFpckNvbG9yIjo3fQ=='
GROW = {'lv': 10, 'exp': 0, 'st': {'str': 20, 'agi': 5, 'acc': 5, 'int': 20, 'luk': 5, 'end': 15}, 'pts': 0, 'kc': {}, 'sk': ['cleave', 'enFire', 'enIce'], 'orb': 0}
HB = [{'t': 'sk', 'id': 'cleave'}, {'t': 'sk', 'id': 'enFire'}, {'t': 'sk', 'id': 'enIce'}] + [None] * 17
fails = []
def check(c, msg):
    print(time.strftime('%X'), ('通過 ' if c else '失敗 ') + msg, flush=True)
    if not c: fails.append(msg)

class Bot:
    def __init__(self, name, tag):
        self.p = subprocess.Popen(['node', str(HERE / 'bot.mjs'), ROOM, name, LOOK_F, tag], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env={**os.environ})
        self.rx = queue.Queue(); self.seen = []
        threading.Thread(target=lambda: [self.rx.put(l) for l in self.p.stdout], daemon=True).start()
    def send(self, d): self.p.stdin.write(json.dumps(d, ensure_ascii=False) + '\n'); self.p.stdin.flush()
    def enchant_of_a(self, timeout=8):
        """最後看到的 A 的 enchant 值（'fire'／'ice'／None），等到逾時。回傳 (有收到, 值)。"""
        end, got, val = time.time() + timeout, False, None
        while time.time() < end:
            try: l = self.rx.get(timeout=.2)
            except queue.Empty: continue
            if not l.startswith('RX '): continue
            m = json.loads(l[3:]); d = m.get('d') or {}
            if isinstance(d, dict) and 'enchant' in d: got, val = True, d['enchant']; self.seen.append(val)
        return got, val
    def wait_value(self, want, timeout=8):
        end = time.time() + timeout
        while time.time() < end:
            got, val = self.enchant_of_a(timeout=.6)
            if got and val == want: return True
        return False
    def stop(self):
        try: self.p.terminate(); self.p.wait(5)
        except Exception: pass

bots = []
try:
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT))) as hs, sync_playwright() as pw:
        threading.Thread(target=hs.serve_forever, daemon=True).start()
        port = hs.server_port
        b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        ctx = b.new_context(viewport={'width': 960, 'height': 540})
        ctx.add_init_script("if(!localStorage.getItem('rc_name'))localStorage.setItem('rc_name','阿蘭測試');if(!localStorage.getItem('rc_cid'))localStorage.setItem('rc_cid','t1');"
                            f"if(!localStorage.getItem('rc_grow'))localStorage.setItem('rc_grow',{json.dumps(json.dumps(GROW))});"
                            f"if(!localStorage.getItem('rc_hotbar_t1'))localStorage.setItem('rc_hotbar_t1',{json.dumps(json.dumps(HB))});"
                            "addEventListener('rc:enchant-remote',e=>{(window.__enRemote||(window.__enRemote=[])).push([e.detail.peer,e.detail.element])});")
        errs = []
        def goto():
            p = ctx.new_page()
            p.on('pageerror', lambda e: errs.append(e.stack or str(e)))
            p.on('console', lambda m: errs.append(m.text[:300]) if m.type == 'error' else None)
            for src in files: p.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
            p.route('**/test/fake-supabase/client.js', lambda r: r.fulfill(path=str(HERE / 'fake_client.js'), content_type='application/javascript'))
            p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
            p.route('https://accounts.google.com/**', lambda r: r.fulfill(body='', status=404))
            p.goto(f'http://127.0.0.1:{port}/map/index.html?go&q=low&mp=1&nopos&relay={ROOM}&sbfake=http://127.0.0.1:{PORT}', wait_until='domcontentloaded')
            p.wait_for_function("()=>window.__dbg&&window.__dbg.heroActs&&window.__dbg.heroActs.Idle&&window.__mpHost&&window.__enchant&&RCMP.connected", polling=300, timeout=240000)
            p.wait_for_function("()=>document.querySelector('#skBar .sk[data-k=enFire]')", polling=300, timeout=60000)
            print(time.strftime('%X'), '頁面就緒', flush=True)
            return p
        A = goto()
        A.evaluate("()=>{const d=window.__dbg;d.teleport(560,240);d.P.head=Math.PI/2;d.cam.yaw=Math.PI/2+.5;d.cam.dist=6;d.cam.pitch=.18}")
        g = lambda X, Y: A.evaluate(f"()=>window.__mpHost.walkTop({X},{Y},window.__mpHost.walkTop({X},{Y},-99)+.4)")
        B = Bot('小美測試', '1'); bots.append(B)
        h0 = g(563, 240); B.send({'s': [563, 240, round(h0, 2), -1.57, 'Idle', 0, 1, 0, 0]})
        A.wait_for_function("()=>RCMP.remotes.size===1", polling=300, timeout=60000)
        mp0 = A.evaluate("()=>{const C=window.__enchant;return {on:C.on,max:window.__grow.get().derived.maxMp}}")
        print('A 起始：', mp0)
        check(mp0['on'] is None, '進場預設關閉')
        # A 開火 → B 收到 fire；換冰 → ice；關 → null
        A.evaluate("()=>window.__enchant.toggle('enFire')")
        check(B.wait_value('fire'), 'A 開火焰附魔，B 收到 enchant=fire')
        A.evaluate("()=>window.__enchant.toggle('enIce')")
        check(B.wait_value('ice'), 'A 直接換冰霜附魔，B 收到 enchant=ice（不經過兩種同時開）')
        check(A.evaluate("()=>window.__enchant.on") == 'ice', 'A 本機只剩冰霜')
        hb = A.evaluate("()=>[...document.querySelectorAll('#skBar .sk[data-k^=en]')].map(e=>[e.dataset.k,e.classList.contains('ench-on'),e.dataset.ench||''])")
        print('快捷列：', hb)
        check(['enIce', True, 'ice'] in hb and ['enFire', False, 'fire'] in hb, '快捷列冰霜亮框、火焰熄掉')
        A.evaluate("()=>window.__enchant.toggle('enIce')")
        check(B.wait_value(None), 'A 關閉，B 收到 enchant=null')
        # B 開冰 → A 看到名牌與事件；B 改名後名牌仍在
        B.send({'enchant': 'ice'})
        A.wait_for_function("()=>{const r=[...RCMP.remotes.values()][0];return r.enchantEl==='ice'&&r.lab.d.querySelector('.mpEnch')}", polling=200, timeout=10000)
        lab = A.evaluate("()=>{const r=[...RCMP.remotes.values()][0];return r.lab.d.textContent}")
        check('冰霜附魔' in lab, 'A 看到 B 名牌下方「冰霜附魔」：' + lab)
        B.send({'n': '小美改名'})
        A.wait_for_function("()=>[...RCMP.remotes.values()][0].name==='小美改名'", polling=200, timeout=10000)
        lab = A.evaluate("()=>[...RCMP.remotes.values()][0].lab.d.textContent")
        check('小美改名' in lab and '冰霜附魔' in lab, 'B 改名後名牌仍顯示附魔：' + lab)
        B.send({'enchant': 'bogus'})
        A.wait_for_function("()=>[...RCMP.remotes.values()][0].enchantEl===null", polling=200, timeout=10000)
        check(A.evaluate("()=>!document.querySelector('.mpName .mpEnch')"), '不認得的值當作關閉，名牌拿掉')
        B.send({'enchant': 'fire'})
        A.wait_for_function("()=>[...RCMP.remotes.values()][0].enchantEl==='fire'", polling=200, timeout=10000)
        # 截圖：A 開火、旁邊 B 開火
        A.evaluate("()=>window.__enchant.toggle('enFire')")
        time.sleep(1.2)
        A.evaluate("()=>{const R=window.__dbg.renderer;if(R.__r0)R.render=R.__r0}")
        time.sleep(1.5)
        A.screenshot(path=str(OUT / 'enchant_mp_fire.png'))
        # C 晚加入：快照就帶著 A 的 fire
        C = Bot('阿杰晚到', '2'); bots.append(C)
        C.send({'s': [566, 242, round(h0, 2), -1.57, 'Idle', 0, 1, 0, 0]})
        check(C.wait_value('fire', timeout=15), '晚加入的 C 一進房就看到 A 開著火焰附魔（快照）')
        A.wait_for_function("()=>RCMP.remotes.size===2", polling=300, timeout=30000)
        # B 斷線：A 拿掉 B，發 null 事件
        B.stop()
        A.wait_for_function("()=>RCMP.remotes.size===1", polling=300, timeout=30000)
        ev = A.evaluate("()=>window.__enRemote||[]")
        print('rc:enchant-remote：', ev)
        peerB = [p for p, e in ev if e == 'ice'][0]
        check(ev[-1] == [peerB, None] or [peerB, None] in ev[-2:], 'B 斷線時 A 發出 rc:enchant-remote null（特效端可收掉）')
        check(A.evaluate("()=>document.querySelectorAll('.mpName .mpEnch').length") == 0, 'B 斷線後畫面上不留附魔名牌（C 沒開）')
        # A 倒下 → 自動關閉並廣播
        A.evaluate("()=>{window.__dbg.CB?window.__dbg.CB.hp=0:0}")
        died = A.evaluate("()=>{const d=window.__dbg;if(d.heroDie){d.heroDie();return true}return false}")
        if not died:
            A.evaluate("()=>{window.__dbg.CB.dead=true}")
        A.wait_for_function("()=>window.__enchant.on===null", polling=200, timeout=5000)
        check(C.wait_value(None), 'A 倒下自動關閉，C 收到 enchant=null')
        # A 重新整理（重新登入）：預設關閉
        A.evaluate("()=>window.__enchant.on")
        A.close()
        A2 = goto()
        time.sleep(2.5)
        check(A2.evaluate("()=>window.__enchant.on") is None, '重新整理後附魔預設關閉')
        check(A2.evaluate("()=>window.__enchant.toggle('enIce')") is True and C.wait_value('ice', timeout=15), '重新整理後再開，C 照常收到')
        bad = [e for e in errs if 'Failed to load resource' not in e and 'WebGL' not in e]
        check(not bad, '沒有頁面錯誤' + ('：' + ' | '.join(bad[:5]) if bad else ''))
        b.close()
finally:
    for x in bots: x.stop()
    srv.terminate()
print('全部通過' if not fails else f'{len(fails)} 項失敗')
sys.exit(1 if fails else 0)
