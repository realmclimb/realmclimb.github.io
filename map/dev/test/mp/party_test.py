"""12-17 組隊（P 鍵）：無頭瀏覽器（玩家 A）＋假玩家 bot.mjs（玩家 B）。本機假中繼／假 Supabase，不連正式伺服器。
驗：A 用名字邀請 B → B 收到邀請（presence pinv）→ B 接受（pans）→ A 名單 2 人、左側隊伍框出現；
    B 邀請 A → A 畫面左側出現邀請卡 → A 婉拒 → B 收到 ok:0；A 把 B 移出；滾輪＋右鍵指著 B 邀請；P 鍵開關面板。
用法（儲存庫根目錄）：PATH=/tmp/smk/bin:$PATH THREE=<three> WS_PATH=<ws> python3 map/dev/test/mp/party_test.py [輸出資料夾]"""
import json, os, queue, subprocess, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'smoke'))
import smoke
from relay_port import relay_port
from playwright.sync_api import sync_playwright

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/partyout'); OUT.mkdir(parents=True, exist_ok=True)
PORT = int(os.getenv("MPPORT", "0"))
srv = subprocess.Popen(['node', str(HERE / 'fake_server.mjs'), str(PORT)], env={**os.environ}, stdout=open(OUT / 'server.log', 'w'), stderr=subprocess.STDOUT)
PORT = relay_port(srv, OUT / 'server.log')
files = smoke.scripts()
fails = []
def check(c, msg):
    print(time.strftime('%X'), ('通過 ' if c else '失敗 ') + msg, flush=True)
    if not c: fails.append(msg)

try:
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT))) as hs, sync_playwright() as pw:
        threading.Thread(target=hs.serve_forever, daemon=True).start()
        port = hs.server_port
        b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        # TOUCH_WIDTH=390 或 844 跑手機流程。保留桌面測試的滑鼠組合鍵。
        width = int(os.getenv('TOUCH_WIDTH', '0'))
        ctx = b.new_context(viewport={'width': width or 1280, 'height': {390:844,844:390}.get(width,720)},
                            is_mobile=bool(width), has_touch=bool(width))
        ctx.add_init_script("if(!localStorage.getItem('v020/rc_name'))localStorage.setItem('v020/rc_name','阿蘭測試');")
        perf = os.getenv('PARTY_PERF')
        if perf:
            if perf not in ('full', 'sync', 'logic'): raise ValueError('PARTY_PERF=full、sync 或 logic')
            ctx.add_init_script(path=HERE/'party_perf.js')
        A = ctx.new_page(); errs = []
        A.on('pageerror', lambda e: errs.append(e.stack or str(e)))
        A.on('console', lambda m: errs.append(m.text[:300]) if m.type == 'error' and 'Failed to load' not in m.text else None)
        for src in files: A.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
        A.route('**/test/fake-supabase/client.js', lambda r: r.fulfill(path=str(HERE / 'fake_client.js'), content_type='application/javascript'))
        A.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        A.route('https://accounts.google.com/**', lambda r: r.fulfill(body='', status=404))
        A.goto(f'http://127.0.0.1:{port}/map/index.html?go&q=low&mp=1&nopos&relay=ws://127.0.0.1:{PORT}/room/realmclimb-08&sbfake=http://127.0.0.1:{PORT}', wait_until='domcontentloaded')
        # 遮罩還在時只有預熱首幀。等實際進場再移動，否則相機仍停在出生點，投影會落在螢幕外。
        A.wait_for_function("()=>!document.getElementById('load')&&window.__dbg&&window.__dbg.heroActs&&window.__dbg.heroActs.Idle&&window.__mpHost&&window.RC_PARTY", polling=300, timeout=300000)
        A.evaluate("()=>{const d=window.__dbg;d.teleport(560,240);d.P.head=Math.PI/2;d.cam.yaw=Math.PI/2;d.cam.dist=6;d.cam.pitch=.18}")
        # 一般測試保留 3D。量測時先讓背景資產載入，三組從同一個場景開始。
        if perf:
            A.evaluate("()=>{window.savedRender=__dbg.renderer.render;__dbg.renderer.render=()=>{}}")
            A.wait_for_function("window.rcParty && __dbg.sceneryReady", polling=200, timeout=150000)
            A.evaluate("mode=>{__dbg.renderer.render=savedRender;monitorParty(mode)}", perf)
            A.wait_for_function("partyPerf.frames.length>=6", polling=300, timeout=90000)
        elif width or os.getenv('NO_RENDER'):
            # 與 mobsync 一樣，保留實際更新和網路同步，避免軟體繪圖延誤邀請時限。
            A.evaluate('__dbg.renderer.render=()=>{}')

        def dump():
            if perf:
                data = A.evaluate('partyPerf')
                (OUT/'perf.json').write_text(json.dumps(data))
                print(time.strftime('%X'), '幀數', len(data['frames']), '事件', len(data['events']), flush=True)

        def shot(name):
            # 截圖期間保留上一張 3D 畫面，讓合成器有空讀回畫面。更新、DOM 和網路都照常跑。
            A.evaluate("""name=>{
                const r=__dbg.renderer
                window.resumeDraw=r.render
                r.render=()=>{}
                window.partyPerf?.shots.push({name,start:performance.now()})
            }""", name)
            t = time.perf_counter()
            try:
                A.screenshot(path=OUT/name)
            finally:
                elapsed = time.perf_counter() - t
                A.evaluate("""()=>{
                    __dbg.renderer.render=resumeDraw
                    delete window.resumeDraw
                    if (window.partyPerf) partyPerf.shots.at(-1).end=performance.now()
                }""")
                print(name, round(elapsed, 2), '秒', flush=True)
                dump()
        dump()
        bot = subprocess.Popen(['node', str(HERE / 'bot.mjs'), f'ws://127.0.0.1:{PORT}/room/realmclimb-08', '小美測試', ''], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env={**os.environ})
        rx = queue.Queue(); threading.Thread(target=lambda: [rx.put(l) for l in bot.stdout], daemon=True).start()
        def bsend(d): bot.stdin.write(json.dumps(d, ensure_ascii=False) + '\n'); bot.stdin.flush()
        h0 = A.evaluate("()=>window.__mpHost.walkTop(565,240,99)")
        A.wait_for_function("()=>Number.isInteger(window.__mobSync?.version)",timeout=30000)
        mv=A.evaluate("window.__mobSync.version")
        bsend({'mv': mv, 's': [565, 240, round(h0, 2), -1.57, 'Idle', 0, 1, 0, 0]})
        A.wait_for_function("()=>window.RC_PARTY.online&&window.RC_PARTY.nearby().length===1", polling=300, timeout=150000)
        me = A.evaluate("()=>window.__mpRoom.peerId"); bp = A.evaluate("()=>window.RC_PARTY.nearby()[0].peer")
        def last_rx(key, until=8, match=None):
            t0 = time.monotonic()
            while time.monotonic() - t0 < until:
                try: l = rx.get(timeout=0.3)
                except queue.Empty: continue
                if not l.startswith('RX '): continue
                d = json.loads(l[3:]).get('d') or {}
                if key in d and (match is None or match(d[key])):
                    return d[key]
            return None
        # 1. 桌面用名稱邀請，手機點附近名單
        if width:
            A.tap('#rcPartyOpen')
            shot('0_near.png')
            A.tap('#rcParty [data-inv]')
            A.tap('#rcParty [data-x]')
            check(A.evaluate("RC_PARTY.state().invited[0]?.peer") == bp, '點附近名單邀請 B')
        else:
            r = A.evaluate("()=>window.RC_PARTY.invite('小美測試')")
            check(r['ok'], 'A 用名字邀請 B：' + r['msg'])
        inv = last_rx('pinv')
        check(bool(inv) and inv[-1]['to'] == bp, 'B 收到 A 的邀請（pinv.to＝B）')
        pid = inv[-1]['id'] if inv else ''
        # 2. B 接受
        bsend({'pans': {'to': me, 'id': pid, 'ok': 1, 'n': 1}, 'pty': {'id': pid, 'ld': me, 'm': []}})
        A.wait_for_function("()=>window.RC_PARTY.state().members.length===2", polling=200, timeout=8000)
        st = A.evaluate("()=>window.RC_PARTY.state()")
        check(st['isLeader'] and [m['name'] for m in st['members']] == ['阿蘭測試', '小美測試'], 'B 接受後 A 是隊長、名單 2 人')
        check(A.evaluate("()=>!document.getElementById('rcPartyFrame').hidden"), '左側顯示隊伍框')
        pty = last_rx('pty', match=lambda v: v.get('id') == pid and bp in v.get('m', []))
        check(bool(pty) and bp in (pty.get('m') or []), 'A 廣播的隊伍名單含 B')
        save = A.evaluate("""async () => {
          const before = RCMP.dbg().sv, start = performance.now()
          const ok = await RCMP.save()
          return {before, ok, after:RCMP.dbg().sv, ms:Math.round(performance.now()-start)}
        }""")
        print('入隊存檔', save, flush=True)
        assert save['ok'], save
        uid = A.evaluate("JSON.parse(localStorage.getItem('fake-sb-session')).user.id")
        players = json.loads(subprocess.check_output(['curl', '-fsS', f'http://127.0.0.1:{PORT}/debug/players']))
        saved = players[uid]['data']['map1']
        check(pid and pid not in json.dumps(saved) and pid not in A.evaluate("JSON.stringify(localStorage)")
              and not any(k.startswith('rc_party') for k in saved['ls']), '組隊時存檔，隊伍 ID 只留在 presence')
        if not width and not perf:
            x, y = A.evaluate('[__mpHost.P.X,__mpHost.P.Y]')
            for dist in (39, 41, 40, 5):
                bsend({'s': [x + dist, y, round(h0, 2), -1.57, 'Idle', 0, 1, 0, 0]})
                A.wait_for_function("""([peer,d]) => Math.abs(RC_PARTY.distance(peer)-d)<.01 &&
                  (document.querySelector('#rcPartyFrame small')?.textContent || '') ===
                  (d>40 ? '較遠・41 公尺' : d+' 公尺')""", arg=[bp, dist], polling=150, timeout=15000)
                print('隊伍框距離', dist, flush=True)
                if dist == 41: shot('1_far.png')
        if width: A.tap('#rcPartyOpen')
        else: A.keyboard.press('KeyP')
        A.wait_for_timeout(700)
        check(A.evaluate("()=>!document.getElementById('rcParty').hidden"), '打開隊伍面板')
        shot('1_party.png')
        if width: A.tap('#rcParty [data-tab=raid]')
        else: A.evaluate("()=>document.querySelector('#rcParty [data-tab=raid]').click()")
        A.wait_for_timeout(400)
        shot('2_raid.png')
        if width: A.tap('#rcParty [data-x]')
        else: A.keyboard.press('KeyP')
        A.wait_for_timeout(500)
        check(A.evaluate("()=>document.getElementById('rcParty').hidden"), '關閉面板')
        # 3. B 邀請 A（A 已有隊伍）→ 畫面出現邀請卡 → 婉拒
        bsend({'pinv': [{'to': me, 'id': bp + '.x', 'n': 9, 't': int(time.time() * 1000)}]})
        A.wait_for_function("()=>document.querySelectorAll('#rcPartyInv .card').length===1", polling=200, timeout=8000)
        A.wait_for_timeout(400)  # 等邀請卡淡入
        shot('3_invite.png')
        check('小美測試' in A.inner_text('#rcPartyInv'), '受邀時出現「小美測試 邀請你加入隊伍」')
        (A.tap if width else A.click)('#rcPartyInv [data-dec]')
        pans = last_rx('pans')
        check(any(v['to'] == bp and v['ok'] == 0 for v in (pans if isinstance(pans, list) else [pans] if pans else [])), 'A 婉拒，B 收到 ok:0')
        # 4. 移出 B
        # 慢速繪圖期間佇列可能累積舊名單。驗證本機移出成功，並等 B 實際收到更新或解散。
        kicked = A.evaluate("peer=>RC_PARTY.kick(peer)", bp)
        pty = last_rx('pty', match=lambda v: v.get('id') in (pid, '') and 'm' in v and bp not in v['m'])
        check(kicked and bool(pty), 'A 把 B 移出後，名單不含 B')
        # 5. B 離開（pty 清空）後 A 的隊伍只剩自己仍保留，主動離隊後解散
        bsend({'pty': {'id': '', 'ld': '', 'm': []}, 'pinv': []})
        check(A.evaluate("()=>window.RC_PARTY.state().id") == pid, '移出最後一人仍保留隊伍')
        A.evaluate("()=>window.RC_PARTY.leave()")
        A.wait_for_function("()=>!window.RC_PARTY.state().id", polling=300, timeout=8000)
        # 6. 指著 B 按滾輪＋右鍵邀請（游標對準 B 頭上）
        if not width:
            pt = A.evaluate("()=>{const H=window.__mpHost,r=[...RCMP.remotes.values()][0],v=new H.THREE.Vector3(r.x-600,r.h+1.2,550-r.y).project(H.camera);return [(v.x+1)/2*innerWidth,(1-v.y)/2*innerHeight]}")
            A.mouse.move(pt[0], pt[1]); A.mouse.down(button='middle'); A.mouse.down(button='right'); A.mouse.up(button='right'); A.mouse.up(button='middle')
            inv = last_rx('pinv', match=lambda v: v and v[-1]['to'] == bp and v[-1]['id'] != pid)
            check(bool(inv) and inv[-1]['to'] == bp, f'滾輪＋右鍵指著 B 就送出邀請（游標 {pt[0]:.0f},{pt[1]:.0f}）')
            check(not A.evaluate("()=>window.__dbg.CB.lock"), '滾輪＋右鍵不會鎖定目標')
        # 7. 第二個假玩家 C：撤回的邀請卡要撤下；同一個送出週期內接受 B、婉拒 C，兩筆回覆都要送到（Astra #185 審查 P1）
        botc = subprocess.Popen(['node', str(HERE / 'bot.mjs'), f'ws://127.0.0.1:{PORT}/room/realmclimb-08', '阿強測試', '', '2'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env={**os.environ})
        def csend(d): botc.stdin.write(json.dumps(d, ensure_ascii=False) + '\n'); botc.stdin.flush()
        threading.Thread(target=lambda: [None for l in botc.stdout], daemon=True).start()
        csend({'mv': mv, 's': [566, 242, round(h0, 2), -1.57, 'Idle', 0, 1, 0, 0]})
        A.wait_for_function("()=>window.RC_PARTY.nearby().length===2", polling=300, timeout=60000)
        cp = A.evaluate("()=>window.RC_PARTY.nearby().find(v=>v.name==='阿強測試').peer")
        now = int(time.time() * 1000)
        csend({'pinv': [{'to': me, 'id': cp + '.y', 'n': 1, 't': now}]})
        A.wait_for_function("()=>window.RC_PARTY.state().incoming.some(v=>v.name==='阿強測試')", polling=200, timeout=8000)
        csend({'pinv': []})
        try:
            A.wait_for_function("()=>!window.RC_PARTY.state().incoming.some(v=>v.name==='阿強測試')", polling=200, timeout=6000); ok = True
        except Exception: ok = False
        check(ok, 'C 撤回邀請後，A 的邀請卡跟著撤下')
        while not rx.empty(): rx.get_nowait()
        bsend({'pinv': [{'to': me, 'id': bp + '.z', 'n': 10, 't': now}], 'pty': {'id': bp + '.z', 'ld': bp, 'm': [bp]}})
        csend({'pinv': [{'to': me, 'id': cp + '.w', 'n': 2, 't': now}]})
        A.wait_for_function("()=>window.RC_PARTY.state().incoming.length===2", polling=200, timeout=8000)
        if width:
            A.tap(f'#rcPartyInv [data-p="{bp}"] [data-acc]')
            A.tap(f'#rcPartyInv [data-p="{cp}"] [data-dec]')
        else:
            A.evaluate(f"()=>{{window.RC_PARTY.accept({json.dumps(bp)});window.RC_PARTY.decline({json.dumps(cp)})}}")
        # 先前的回覆過期也會送空 pans。桌機只驗第一個含本次邀請的封包，
        # 觸控分兩次點可等第二包，但不能跨包拼湊兩筆回覆。
        expected = {bp + '.z': (bp, 1), cp + '.w': (cp, 0)}
        deadline = time.monotonic() + 8
        answers = {}
        while time.monotonic() < deadline:
            pans = last_rx('pans', .5)
            if not isinstance(pans, list): continue
            current = {v['id']: (v['to'], v['ok']) for v in pans if v['id'] in expected}
            if not current: continue
            answers = current
            if not width or len(answers) == 2: break
        check(answers == expected, '同一週期接受 B、婉拒 C：兩筆回覆都在 pans 裡')
        check(A.evaluate("()=>window.RC_PARTY.state().pending"), 'A 等待隊長 B 確認')
        # 8. 隊長 B 在確認前離線、之後沒有任何玩家事件：A 要靠本機計時器自己退出等待
        bot.kill(); botc.kill()
        try:
            A.wait_for_function("()=>{const s=window.RC_PARTY.state();return !s.id&&!s.pending}", polling=500, timeout=20000); ok = True
        except Exception: ok = False
        check(ok, '隊長確認前離線：A 在 20 秒內退出等待、可以再邀人')
        for e in errs[:10]: print('ERR', e)
        check(not [e for e in errs if 'party' in e.lower() or '組隊' in e], '沒有組隊相關錯誤')
        dump()
        b.close()
finally:
    srv.kill(); srv.wait()
    for x in ('bot', 'botc'):
        if x in globals(): globals()[x].kill()
print('結果：', '全部通過' if not fails else f'{len(fails)} 項失敗：{fails}')
sys.exit(1 if fails else 0)
