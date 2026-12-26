"""完整遊戲頁走一遍組隊與好友：真的 mp.js、friends.mjs 與兩個視窗，本機假中繼、假登入，模型貼圖換小圖省記憶體。
儲存庫根目錄：WS_PATH=<ws> python3 map/dev/test/social/game_test.py 輸出資料夾（先接好 map/m、assets、map/bgm）"""
import base64, json, subprocess, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
HERE = Path(__file__).resolve().parents[1] / 'mp'
sys.path[:0] = [str(HERE), str(HERE.parent / 'smoke')]
import smoke
from relay_port import relay_port
from playwright.sync_api import sync_playwright
from PIL import Image
import io
TINY = {}
for s, f in (('.jpg', 'JPEG'), ('.png', 'PNG')):
    o = io.BytesIO(); Image.new('RGB', (4, 4), (150, 140, 120)).save(o, f); TINY[s] = o.getvalue()
OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True); fails, errs = [], []
def ck(n, g, i=''):
    print('通過' if g else '不過', n, '' if g else str(i)[:600], flush=True)
    if not g: fails.append(n)
SOC = '''const __soc={on:true,c:[{id:'f1',handle:'a1b2c3d4',status:'friend',changed:'2026-12-26',name:'米朵',lv:9,face:'aaaa1111'}],m:[{seq:1,mine:false,body:'<b>嗨</b>，在嗎',sent:new Date().toISOString(),seen:false}],calls:[]};window.__soc=__soc;
const __ans=p=>{__soc.calls.push(p);if(!__soc.on)return {error:{code:'PGRST202'}};if(p.op==='state')return {data:{ok:true,linked:true,code:'K7M2QX94TB3H',blocked:[],contacts:__soc.c.map(c=>({...c,unread:__soc.m.filter(m=>!m.mine&&!m.seen).length}))}};
if(p.op==='history')return {data:{ok:true,messages:structuredClone(__soc.m)}};if(p.op==='read')__soc.m.forEach(m=>m.seen=true);if(p.op==='send')__soc.m.push({seq:9+__soc.m.length,mine:true,body:p.body,sent:new Date().toISOString(),seen:false});return {data:{ok:true,unread:0}}};
'''
def client(r):
    t = (HERE / 'fake_client.js').read_text(); a = 'async rpc(name, args) {'; assert a in t
    r.fulfill(body=SOC + t.replace(a, a + " if(name==='social')return __ans(args.p);"), content_type='application/javascript')
log = OUT / 'server.log'; srv = subprocess.Popen(['node', str(HERE / 'fake_server.mjs'), '0'], stdout=open(log, 'w'), stderr=subprocess.STDOUT); PORT = relay_port(srv, log); bot = None
try:
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT))) as hs, sync_playwright() as pw:
        threading.Thread(target=hs.serve_forever, daemon=True).start()
        b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--mute-audio', '--js-flags=--max-old-space-size=1400'])
        p = b.new_context(viewport=dict(width=1280, height=720)).new_page(); p.set_default_timeout(60000)
        p.add_init_script("if(!localStorage.rc_name){localStorage.rc_name='阿蘭測試';localStorage.rc_look=btoa(JSON.stringify({sex:'m',hair:2}));localStorage.rc_tut=JSON.stringify({version:1,done:['move','camera','elaine','attack','risk'],ready:[]})}")
        p.on('pageerror', lambda e: errs.append((e.stack or str(e))[:300])); p.on('console', lambda m: errs.append(m.text[:200]) if 'ui fail' in m.text else None)
        def tiny(r):
            s = Path(r.request.url.split('?')[0]).suffix
            r.fulfill(body=TINY[s], content_type='image/' + ('jpeg' if s == '.jpg' else 'png')) if s in TINY else r.continue_()
        p.route('**/map/m/**', tiny)
        for z in ('sfx', 'bgm'): p.route(f'**/map/{z}/**', lambda r: r.abort())
        p.route(lambda u: '127.0.0.1' not in u, lambda r: r.abort()); p.route('**/test/fake-supabase/client.js', client)
        p.goto(f'http://127.0.0.1:{hs.server_port}/map/index.html?go&q=low&mp=1&nopos&gt=11&wx=clear&relay=ws://127.0.0.1:{PORT}/room/realmclimb-08&sbfake=http://127.0.0.1:{PORT}', wait_until='domcontentloaded')
        ev = p.evaluate
        p.wait_for_function("()=>!document.getElementById('load')&&window.__dbg?.heroActs?.Idle&&window.__mpHost&&window.RC_PARTY&&window.RC_FRIEND&&document.getElementById('rcFriend')", polling=500, timeout=400000); print('進場', flush=True)
        ev("()=>{const d=__dbg;d.teleport(560,240);d.cam.yaw=Math.PI/2;d.cam.dist=6;d.renderer.render=()=>{}}")
        bot = subprocess.Popen(['node', str(HERE / 'bot.mjs'), f'ws://127.0.0.1:{PORT}/room/realmclimb-08', '小美測試', 'TE9PSw=='], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        got = []; threading.Thread(target=lambda: [got.append(json.loads(l[3:])) for l in bot.stdout if l.startswith('RX ')], daemon=True).start()
        say = lambda d: (bot.stdin.write(json.dumps(d, ensure_ascii=False) + '\n'), bot.stdin.flush())
        p.wait_for_function("()=>Number.isInteger(window.__mobSync?.version)"); mv = ev('__mobSync.version')
        say({'mv': mv, 'lv': 7, 'pv20': [150, 172, 40, 88, 2, 0], 's': [565, 240, 1, 0, 'Idle', 0, 1, 0, 0]})
        p.wait_for_function('()=>RC_PARTY.nearby().length===1&&RC_PARTY.nearby()[0].weapon'); me = ev('__mpRoom.peerId'); bp = ev('RC_PARTY.nearby()[0].peer')
        ck('附近玩家帶外觀碼', ev('RC_PARTY.nearby()[0].look') == 'TE9PSw==')
        p.mouse.click(700, 200); p.wait_for_timeout(300); p.keyboard.press('p'); p.wait_for_timeout(600); ck('P 打開隊伍', ev('!rcParty.hidden'))
        p.click('#rcParty [data-inv]'); p.wait_for_timeout(1500); inv = [m['d']['pinv'] for m in got if (m.get('d') or {}).get('pinv')]
        now = ev('Date.now()'); ck('送出的邀請帶到期時刻', inv and 55000 < inv[-1][0].get('x', 0) - now <= 60500, inv[-1:]); pid = ev('RC_PARTY.state().id'); p.keyboard.press('Escape')
        say({'pans': [{'to': me, 'id': pid, 'ok': 1, 'n': 1}], 'pty': {'v': 2, 'term': 0, 'id': pid, 'ld': me, 'm': []}}); p.wait_for_function('()=>RC_PARTY.state().members.length===2'); say({'pty': {'v': 2, 'term': 0, 'id': pid, 'ld': me, 'm': [me, bp]}}); p.wait_for_timeout(1200)
        ck('左側隊友列與外觀碼', '小美測試' in ev('rcPartyFrame.innerText') and ev("RC_PARTY.state().members.every(m=>m.look)"), ev('RC_PARTY.state().members'))
        ev('RC_PARTY.leave()'); say({'pty': {'v': 2, 'term': 0, 'id': 'q', 'ld': bp, 'm': [bp]}, 'pinv': [{'to': me, 'id': 'q', 'n': 7, 't': 0, 'x': ev('Date.now()') + 23000}]}); p.wait_for_selector('#rcPartyInv .card'); p.wait_for_timeout(300)
        t = p.inner_text('#rcPartyInv'); left = ev('RC_PARTY.state().incoming[0].left'); ck('收到的邀請從剩下的秒數倒數', 15 <= left <= 23 and f'剩 {left}' in p.inner_text('#rcPartyInv') or f'剩 {left+1}' in t, [left, t]); p.keyboard.press('n')
        p.wait_for_function("()=>RC_FRIEND.state().enabled"); mine = ev("__soc.calls.filter(c=>c.card).at(-1)?.card"); ck('自己的名片有送', bool(mine) and mine['name'] == '阿蘭測試' and mine['lv'] == 1 and len(mine['look']) > 10, mine)
        p.keyboard.press('o'); p.wait_for_timeout(900); ck('O 打開好友、伺服器帶來的名字與等級、訊息是純文字', '米朵' in ev('rcFriend.innerText') and 'Lv.9' in ev('rcFriend.innerText') and ev("[...document.querySelectorAll('#rcFriend .ms')].some(e=>e.textContent==='<b>嗨</b>，在嗎')"), ev('rcFriend.innerText')); p.screenshot(path=str(OUT / '實機_好友視窗.png'))
        x = ev('[__dbg.P.X,__dbg.P.Y]'); p.click('#rcFriend [name=msg]'); p.keyboard.type('wasd 1 r p o', delay=30); p.keyboard.press('Enter')   # 假中繼不回好友通知，資料層要等逾時才確認
        try: p.wait_for_selector('#rcChat .pm', timeout=25000)
        except Exception: pass
        ck('打字不移動、不關視窗、訊息送出', ev('[__dbg.P.X,__dbg.P.Y]') == x and ev("!rcFriend.hidden&&__soc.m.at(-1).body==='wasd 1 r p o'&&!!document.querySelector('#rcChat .pm')"))
        n = ev("__soc.calls.filter(c=>c.op==='state').length"); p.wait_for_timeout(20000); ck('放著 20 秒不再問伺服器', ev("__soc.calls.filter(c=>c.op==='state').length") == n)
        p.keyboard.press('Escape'); p.wait_for_timeout(200); ck('Esc 關閉好友', ev('rcFriend.hidden&&!RC_MODAL&&!RC_TYPING')); ck('沒有頁面錯誤', not errs, errs[:6]); b.close()
finally:
    srv.kill()
    if bot: bot.kill()
print('結果', '全部通過' if not fails else fails); sys.exit(bool(fails))
