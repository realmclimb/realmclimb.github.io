"""事件式即時存檔：假中繼／假 Supabase（fake_server.mjs）測「不能回溯」的情境。
輕量頁（save_page.html：只載 mp.js，不載地圖）測多分頁、多裝置、斷線；完整地圖測真的升級、任務推進（一次只開一個完整頁面，記憶體有限）。
用法（儲存庫根目錄）：
  PATH=/tmp/smk/bin:$PATH THREE=<three 目錄> WS_PATH=<ws 套件目錄> python3 map/dev/test/mp/save_test.py [輸出資料夾] [--light]
  環境變數 FAKE_SAVEV=1：假伺服器提供 save_version.sql 的 player_save_v（測資料庫拒絕過期寫入的路線）。
  --light：只跑輕量頁（不開完整地圖）。"""
import json, os, subprocess, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'smoke'))
import smoke
from playwright.sync_api import sync_playwright

args = [a for a in sys.argv[1:] if not a.startswith('--')]
LIGHT = '--light' in sys.argv
OUT = Path(args[0] if args else '/tmp/svout'); OUT.mkdir(parents=True, exist_ok=True)
PORT = int(os.getenv('MPPORT', '18797'))
VRPC = os.getenv('FAKE_SAVEV') == '1'
srv = subprocess.Popen(['node', str(HERE / 'fake_server.mjs'), str(PORT)], env={**os.environ}, stdout=open(OUT / 'server.log', 'w'), stderr=subprocess.STDOUT)
time.sleep(0.8)
fails = []
def check(c, msg):
    print(time.strftime('%X'), ('通過 ' if c else '失敗 ') + msg, flush=True)
    if not c: fails.append(msg)
def cloud():
    return json.loads(subprocess.run(['curl', '-s', f'http://127.0.0.1:{PORT}/debug/players'], capture_output=True, text=True).stdout)
def cloud_of(uid):
    return (cloud().get(uid) or {}).get('data') or {}
def until(fn, t=8):
    end = time.time() + t
    while time.time() < end:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(0.2)
    return False
def wait(p, js, t=15):
    p.wait_for_function(js, polling=100, timeout=t * 1000)

errs = []
def hook(p, tag):
    p.on('pageerror', lambda e: errs.append(tag + ' ' + (e.stack or str(e))))
    p.on('console', lambda m: print(f'  [{tag}]', m.text[:220]) if m.text.startswith('[mp]') else (errs.append(tag + ' ' + m.text[:300]) if m.type == 'error' and 'Failed to load resource' not in m.text else None))
def route(p, files=None):
    if files:
        for src in files: p.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    p.route('**/test/fake-supabase/client.js', lambda r: r.fulfill(path=str(HERE / 'fake_client.js'), content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    p.route('https://accounts.google.com/**', lambda r: r.fulfill(body='', status=404))

def light(ctx, port, tag):
    p = ctx.new_page(); hook(p, tag); route(p)
    p.goto(f'http://127.0.0.1:{port}/map/dev/test/mp/save_page.html?mp=1&relay=ws://127.0.0.1:9/none&sbfake=http://127.0.0.1:{PORT}', wait_until='domcontentloaded')
    wait(p, "()=>window.RCMP&&RCMP.saver&&RCMP.saver.S.ready&&RCMP.saver.state==='synced'", 20)
    return p
def st(p):
    return p.evaluate("()=>({...RCMP.dbg().sv,hud:document.getElementById('mpHud').innerText,ask:!!document.getElementById('mpAsk'),grow:localStorage.getItem('rc_grow'),uid:JSON.parse(localStorage.getItem('fake-sb-session')||'{}').user?.id})")
def lv_event(p, lv, why='level', exp=0):
    p.evaluate(f"()=>{{localStorage.setItem('rc_grow',JSON.stringify({{lv:{lv},exp:{exp},st:{{}},pts:0,kc:{{}}}}));window.dispatchEvent(new CustomEvent('rc:grow',{{detail:{{why:'{why}',lv:{lv}}}}}))}}")
def cloud_lv(uid):
    m = cloud_of(uid).get('map1') or {}
    try: return json.loads(m.get('ls', {}).get('rc_grow') or 'null')['lv']
    except Exception: return None

try:
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT))) as hs, sync_playwright() as pw:
        threading.Thread(target=hs.serve_forever, daemon=True).start()
        port = hs.server_port
        b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        print('==== 輕量頁情境', '（伺服器有 player_save_v）' if VRPC else '（伺服器沒有版本檢查 RPC＝目前正式環境）', flush=True)
        X = b.new_context(viewport={'width': 640, 'height': 360})
        X.add_init_script("if(!localStorage.getItem('v020/rc_name'))localStorage.setItem('v020/rc_name','測試甲');if(!localStorage.getItem('v020/rc_cid'))localStorage.setItem('v020/rc_cid','cA1')")
        p = light(X, port, 'X1'); s = st(p); uid = s['uid']
        check(s['hud'].endswith('已同步') and p.locator('#mpHud .sv').is_visible() and
              p.locator('#mpHud .sv').inner_text() == '已同步' and not p.locator('#mpHud .rt').is_visible(), f'開頁後右上顯示「已同步」：{s["hud"]}')
        # 1. 升級後 0.5 秒關頁面
        lv_event(p, 2); time.sleep(0.5); p.close(run_before_unload=True); time.sleep(1.0)
        check(cloud_lv(uid) == 2, f'升級後 0.5 秒關頁：雲端是 Lv.2（{cloud_lv(uid)}）')
        p = light(X, port, 'X2'); s = st(p)
        check(json.loads(s['grow'])['lv'] == 2 and s['ver'] == s['base'], f'重開：本機 Lv.2、版本 {s["ver"]}＝雲端 {s["base"]}')
        # 1b. 升級後立刻（同一瞬間）關頁：只靠 keepalive
        lv_event(p, 3); p.close(run_before_unload=True); time.sleep(1.0)
        check(cloud_lv(uid) == 3, f'升級後立刻關頁：keepalive 送到，雲端 Lv.3（{cloud_lv(uid)}）')
        # 2. 任務推進後立刻重整
        p = light(X, port, 'X3')
        p.evaluate("()=>{localStorage.setItem('rc_quest_act1_cA1',JSON.stringify({version:1,quest:'q02',step:1,count:0,completed:['q01'],flags:{}}));window.__save.now('quest')}")
        p.reload(wait_until='domcontentloaded'); wait(p, "()=>window.RCMP&&RCMP.saver.S.ready&&RCMP.saver.state==='synced'", 20)
        q = (cloud_of(uid).get('map1') or {}).get('ls', {}).get('rc_quest_act1_cA1')
        check(q and json.loads(q)['quest'] == 'q02', '任務推進後立刻重整：雲端有新的任務進度')
        check(json.loads(p.evaluate("()=>localStorage.getItem('rc_quest_act1_cA1')"))['quest'] == 'q02', '重整後本機任務進度沒有被舊雲端蓋回')
        # 3. 斷線期間升級，再連線
        X.set_offline(True)
        lv_event(p, 4); time.sleep(2.5)
        s = st(p)
        check('離線（進度保存在本機）' in s['hud'] and s['ver'] > s['base'], f'斷線升級：右上顯示離線、本機版本 {s["ver"]} > 雲端已確認 {s["base"]}')
        p.set_viewport_size({'width': 960, 'height': 120}); p.screenshot(path=str(OUT / 'hud_offline.png'), clip={'x': 560, 'y': 0, 'width': 400, 'height': 44}); p.set_viewport_size({'width': 640, 'height': 360})
        lv_event(p, 5, 'kill'); time.sleep(0.3)
        check(cloud_lv(uid) == 3, '斷線中雲端維持舊版（沒送出也沒弄壞）')
        X.set_offline(False); p.evaluate("()=>dispatchEvent(new Event('online'))")
        wait(p, "()=>RCMP.saver.state==='synced'", 15)
        check(cloud_lv(uid) == 5, f'再連線後補送：雲端 Lv.5（{cloud_lv(uid)}）')
        # 3b. 斷線中關掉頁面，再開（連線）→ 開頁時補送
        X.set_offline(True); lv_event(p, 6); time.sleep(0.3); p.close(run_before_unload=True); time.sleep(0.5); X.set_offline(False)
        print('  斷線中關頁後雲端：Lv.', cloud_lv(uid), '（離頁 keepalive 可能在恢復連線後才送出，5 或 6 都正常）')
        p = light(X, port, 'X4'); time.sleep(0.5)
        check(cloud_lv(uid) == 6 and json.loads(st(p)['grow'])['lv'] == 6, f'重開頁面後自動補送：雲端 Lv.6（{cloud_lv(uid)}），本機沒被舊雲端蓋回')
        p.set_viewport_size({'width': 960, 'height': 120}); p.screenshot(path=str(OUT / 'hud_synced.png'), clip={'x': 560, 'y': 0, 'width': 400, 'height': 44}); p.set_viewport_size({'width': 640, 'height': 360})
        # 3c. 開頁時就連不上雲端（另一個瀏覽器資料）：照玩、存本機；連上後自動補上
        Z = b.new_context(viewport={'width': 640, 'height': 360})
        pz = Z.new_page(); hook(pz, 'Z1'); route(pz)
        block = lambda r: r.abort()
        pz.route(f'http://127.0.0.1:{PORT}/**', block)
        pz.goto(f'http://127.0.0.1:{port}/map/dev/test/mp/save_page.html?mp=1&relay=ws://127.0.0.1:9/none&sbfake=http://127.0.0.1:{PORT}', wait_until='domcontentloaded')
        wait(pz, "()=>window.RCMP&&document.getElementById('mpHud').textContent.includes('離線')", 20)
        lv_event(pz, 4); time.sleep(0.5)
        check('離線（進度保存在本機）' in st(pz)['hud'], '開頁時連不上雲端：右上顯示離線（進度保存在本機）')
        pz.unroute(f'http://127.0.0.1:{PORT}/**', block); pz.evaluate("()=>dispatchEvent(new Event('online'))")
        wait(pz, "()=>RCMP.saver.S.ready&&RCMP.saver.state==='synced'", 20)
        zuid = st(pz)['uid']
        check(cloud_lv(zuid) == 4, f'網路恢復後自動連上雲端並補送開頁後的進度（雲端 Lv.{cloud_lv(zuid)}）')
        pz.close(); Z.close()
        # 4. 兩個分頁同時玩（同一瀏覽器）
        p2 = light(X, port, 'X5')
        wait(p, "()=>!!document.getElementById('mpAsk')", 5)
        s1 = st(p)
        check(s1['ask'] and '另一個分頁' in s1['hud'], f'開第二個分頁：舊分頁提示並暫停存檔（{s1["hud"]}）')
        p.screenshot(path=str(OUT / 'two_tabs_old.png'))
        lv_event(p2, 7)
        wait(p2, "()=>RCMP.saver.state==='synced'")
        check(cloud_lv(uid) == 7, '新分頁升級 → 雲端 Lv.7')
        # growSave 會先檢查 writable。不能用 lv_event 硬改兩頁共用的 rc_grow，
        # 否則新分頁的 poll 會把測試塞進去的 Lv.1 當成自己的進度送出。
        check(p.evaluate("()=>RCMP.writable===false"), '舊分頁已禁止寫入本機進度')
        p.evaluate("""()=>dispatchEvent(new CustomEvent('rc:grow',{detail:{why:'level',lv:1}}))""")
        time.sleep(3.5); p.evaluate("()=>dispatchEvent(new Event('pagehide'))")
        check(st(p)['sent'] == s1['sent'] and json.loads(st(p2)['grow'])['lv'] == 7 and cloud_lv(uid) == 7,
              '舊分頁收到遲來的升級事件再離頁，沒有送出存檔，本機與雲端仍是 Lv.7')
        p.close(); lv_event(p2, 8)
        wait(p2, "()=>RCMP.saver.state==='synced'")
        check(cloud_lv(uid) == 8, '關掉舊分頁後新分頁照常存檔')
        # 5. 另一台電腦（同一個帳號、不同瀏覽器資料）：較舊的那台不能覆蓋
        sess = p2.evaluate("()=>localStorage.getItem('fake-sb-session')")
        Y = b.new_context(viewport={'width': 640, 'height': 360})
        Y.add_init_script("if(!localStorage.getItem('fake-sb-session'))localStorage.setItem('fake-sb-session'," + json.dumps(sess) + ")")
        py = Y.new_page(); hook(py, 'Y1'); route(py)
        py.goto(f'http://127.0.0.1:{port}/map/dev/test/mp/save_page.html?mp=1&relay=ws://127.0.0.1:9/none&sbfake=http://127.0.0.1:{PORT}', wait_until='domcontentloaded')
        wait(py, "()=>window.RCMP&&RCMP.saver.S.ready&&RCMP.saver.state==='synced'&&localStorage.getItem('rc_grow')", 30)   # 雲端較新 → 讀回（會自動重新載入一次）
        check(json.loads(st(py)['grow'])['lv'] == 8, '另一台電腦開頁：讀回雲端 Lv.8')
        lv_event(p2, 9)
        wait(p2, "()=>RCMP.saver.state==='synced'")
        check(cloud_lv(uid) == 9, '甲電腦升到 Lv.9')
        lv_event(py, 8, 'kill', 37)   # 乙電腦還停在 Lv.8，打怪拿到經驗
        # conflict 先暫停寫入，mp.js 還要重讀雲端、嘗試合併、備份並寫入 mp_yield。
        # 提示出現前就重載會走分歧選擇，等待玩家決定，無法自動進入 synced。
        reload_button = py.locator('#mpAsk').get_by_role('button', name='重新載入', exact=True)
        reload_button.wait_for(state='visible', timeout=30000)
        s = st(py)
        check(cloud_lv(uid) == 9 and s['state'] == 'conflict' and s['ask'], f'乙電腦（還是 Lv.8 的舊狀態）存檔被擋下、提示有較新進度（雲端 Lv.{cloud_lv(uid)}，{s["hud"]}）')
        check(py.evaluate("""uid => {
            const backup = JSON.parse(localStorage.getItem('realm.map.conflict.' + uid))
            return backup?.rc_grow === localStorage.rc_grow && JSON.parse(backup.rc_grow).exp === 37
                && Number(localStorage.mp_yield) === RCMP.saver.S.conflict?.sv
        }""", uid), '乙電腦已備份未上傳的經驗，重載將採用雲端版本')
        py.screenshot(path=str(OUT / 'conflict.png'))
        py.evaluate("()=>dispatchEvent(new Event('pagehide'))"); time.sleep(0.5)
        check(cloud_lv(uid) == 9, '衝突後離頁也不覆寫')
        reload_button.click()
        wait(py, "()=>window.RCMP?.saver?.S.ready && RCMP.saver.state==='synced'", 30)
        check(json.loads(st(py)['grow'])['lv'] == 9 and cloud_lv(uid) == 9, '乙電腦重新載入：接續雲端 Lv.9')
        # 6. 位置與進度分開：只移動時只送 map1pos
        before = (cloud_of(uid).get('map1') or {}).get('sv')
        p2.evaluate("()=>{window.__mpHost.P.X+=80}"); time.sleep(4.2)
        c = cloud_of(uid)
        px = p2.evaluate('()=>window.__mpHost.P.X')
        check(abs((c.get('map1pos') or {}).get('X', 0) - px) < .1 and c['map1']['sv'] == before, '位移 80 m：數秒內只更新位置 map1pos，進度 map1 沒重送')
        # 6b. 另一台電腦只移動（進度沒變）→ 這台重開要接續那邊的位置
        yx = py.evaluate("()=>{window.__mpHost.P.X+=60;window.__mpHost.P.Y+=5;return window.__mpHost.P.X}")
        until(lambda: abs((cloud_of(uid).get('map1pos') or {}).get('X', 0) - yx) < .1, 8)
        p2.reload(wait_until='domcontentloaded'); wait(p2, "()=>window.RCMP&&RCMP.saver.S.ready&&RCMP.saver.state==='synced'", 20); time.sleep(0.5)
        check(abs(p2.evaluate('()=>window.__mpHost.P.X') - yx) < .1, f'另一台電腦只移動：這台重開接續那邊的位置（{p2.evaluate("()=>window.__mpHost.P.X")} vs {yx}）')
        # 7. 新舊版共用存檔列（萬獸原野舊版）
        row = cloud_of(uid)
        check('name' not in row, '只玩新地圖：存檔列沒有舊版角色欄位（舊版 js/game.js 改看 name，首開舊版會走新角色流程，不會誤認已有角色）')
        tok = json.loads(sess)['access_token']
        old_row = {'uid': 7, 'name': '舊版角色', 'created': '2026-12-01T00:00:00Z', 'lv': 12}
        subprocess.run(['curl', '-s', '-X', 'POST', f'http://127.0.0.1:{PORT}/rest/v1/rpc/player_set', '-H', 'Content-Type: application/json', '-H', 'Authorization: Bearer ' + tok, '--data-binary', json.dumps({'p_data': old_row})], capture_output=True)
        if VRPC: check('map1' in cloud_of(uid), '模擬舊版匯入角色（整列 set；套用 save_version.sql 的 B 段後保留 map1）')
        else: check('map1' not in cloud_of(uid), '模擬舊版匯入角色（整列 set，目前伺服器會蓋掉 map1）')
        p2.reload(wait_until='domcontentloaded'); wait(p2, "()=>window.RCMP&&RCMP.saver.S.ready&&RCMP.saver.state==='synced'", 20); time.sleep(0.3)
        row = cloud_of(uid)
        check(cloud_lv(uid) == 9 and json.loads(st(p2)['grow'])['lv'] == 9 and row.get('name') == '舊版角色' and row.get('lv') == 12, f'舊版匯入後回新地圖：本機 Lv.9 沒被清掉、自動補回雲端 map1，舊版欄位保留（雲端 Lv.{cloud_lv(uid)}，name={row.get("name")}）')
        log = (OUT / 'server.log').read_text()
        check(log.count('UPDATE') + log.count('SAVEV') > 0, f'伺服器寫入次數 {log.count("UPDATE") + log.count("SAVEV")}')
        py.close(); p2.close(); X.close(); Y.close()

        if VRPC:
            from progress_cases import progress_cases
            progress_cases(b, port, light, st, wait, cloud_of, check)
        if not LIGHT:
            print('==== 完整地圖情境', flush=True)
            files = smoke.scripts()
            G = b.new_context(viewport={'width': 960, 'height': 540})
            G.add_init_script("if(!localStorage.getItem('v020/rc_name'))localStorage.setItem('v020/rc_name','阿蘭測試');")
            def full(tag, qs=''):
                pg = G.new_page(); hook(pg, tag); route(pg, files)
                pg.goto(f'http://127.0.0.1:{port}/map/index.html?go&q=low&mp=1&relay=ws://127.0.0.1:{PORT}/room/realmclimb-08&sbfake=http://127.0.0.1:{PORT}' + qs, wait_until='domcontentloaded')
                pg.wait_for_function("()=>window.__dbg&&window.__dbg.heroActs&&window.__dbg.heroActs.Idle&&window.__mpHost&&window.__grow&&window.__grow.stats()&&window.RCMP&&RCMP.saver.S.ready&&window.__quest", polling=300, timeout=240000)
                pg.evaluate("()=>{const R=window.__dbg.renderer;if(!R.__r0){R.__r0=R.render;R.render=()=>{}}}")   # 不截圖時不畫（軟體繪圖很慢，會拖慢網路請求）
                print(time.strftime('%X'), tag, '完整地圖就緒', flush=True)
                return pg
            A = full('G1', '&nopos')
            guid = A.evaluate("()=>JSON.parse(localStorage.getItem('fake-sb-session')).user.id")
            lv0 = A.evaluate("()=>__grow.get().lv")
            A.evaluate("()=>__grow.exp(__grow.get().need-__grow.get().exp+1)")
            lv1 = A.evaluate("()=>__grow.get().lv")
            time.sleep(0.5); A.close(run_before_unload=True); until(lambda: cloud_lv(guid) == lv1, 6)
            check(lv1 == lv0 + 1 and cloud_lv(guid) == lv1, f'完整地圖：升級（Lv.{lv0}→{lv1}）後 0.5 秒關頁，雲端 Lv.{cloud_lv(guid)}')
            A = full('G2')
            check(A.evaluate("()=>__grow.get().lv") == lv1, '重開後等級沒有回溯')
            # 配點：連點 5 下，1 秒內合併
            progw = lambda: sum(1 for l in (OUT / 'server.log').read_text().splitlines() if (l.startswith('UPDATE') or l.startswith('SAVEV')) and 'map1+' in l or l.endswith(' map1') or ' map1 ' in l)   # 只算進度（map1）寫入，不算純位置
            n0 = progw()
            for i in range(5): A.evaluate("()=>__grow.alloc('str',1)"); time.sleep(0.12)
            sl = A.evaluate("()=>__grow.get().st.str")
            until(lambda: json.loads(cloud_of(guid)['map1']['ls']['rc_grow'])['st']['str'] == sl, 8)
            n1 = progw()
            g = json.loads(cloud_of(guid)['map1']['ls']['rc_grow'])
            check(g['st']['str'] == A.evaluate("()=>__grow.get().st.str") and n1 - n0 <= 2, f'連續配點 5 次 → 雲端進度寫入 {n1 - n0} 次，力量 {g["st"]["str"]}')
            # 從舊檔缺少按鍵列的狀態出發，實際按技能窗的學習按鈕。
            A.evaluate('''()=>{
              dispatchEvent(new Event('rc:open-skills'))
              document.querySelector('#skWin [data-learn="cleave"]').click()
              document.querySelector('#skWin [data-x]').click()
            }''')
            # 任務推進後立刻重整
            v0 = A.evaluate("()=>{const v=__quest.view();return {q:v.quest,s:v.step,c:v.count,m:v.marker&&v.marker.id,on:v.marker&&v.marker.on}}")
            A.evaluate("()=>{const v=__quest.view(),m=v.marker;if(!m)return;if(m.on==='talk')__quest.talk(m.id);else if(m.on==='interact')__quest.interact(m.id);const w=__quest.view();if(w.dialog&&w.dialog.choices&&w.dialog.choices.length)__quest.confirm(0);else if(w.dialog)__quest.confirm()}")
            v1 = A.evaluate("()=>{const v=__quest.view();return {q:v.quest,s:v.step,c:v.count}}")
            A.reload(wait_until='domcontentloaded')
            A.wait_for_function("()=>window.__quest&&window.RCMP&&RCMP.saver.S.ready", polling=300, timeout=240000)
            A.evaluate("()=>{const R=window.__dbg.renderer;R.__r0=R.render;R.render=()=>{}}")
            v2 = A.evaluate("()=>{const v=__quest.view();return {q:v.quest,s:v.step,c:v.count}}")
            cq = cloud_of(guid)['map1']['ls']; cid = A.evaluate("()=>localStorage.getItem('rc_cid')")
            check('cleave' in json.loads(cq['rc_grow'])['sk'] and
                  json.loads(cq['rc_hotbar_' + cid])[0]['id'] == 'cleave' and
                  A.evaluate("JSON.parse(localStorage['rc_hotbar_'+localStorage.rc_cid])[0].id==='cleave'"),
                  '技能窗學重斬，自動放入第一格，重整後雲端與本機保留技能和按鍵列')
            cv = json.loads(cq.get('rc_quest_act1_' + cid) or 'null') or {}
            print('任務：推進前', v0, '推進後', v1, '重整後', v2, '雲端', {k: cv.get(k) for k in ('quest', 'step', 'count')})
            check(v1 != {'q': v0['q'], 's': v0['s'], 'c': v0['c']} and v2 == v1 and (cv.get('quest'), cv.get('step'), cv.get('count')) == (v1['q'], v1['s'], v1['c']), '任務推進後立刻重整：本機與雲端都是推進後的進度')
            A.wait_for_function("()=>RCMP.saver.state==='synced'", polling=200, timeout=20000)
            A.evaluate("()=>{const R=window.__dbg.renderer;if(typeof R.__r0==='function')R.render=R.__r0}")
            A.evaluate("()=>{const d=window.__dbg;d.cam.dist=6;for(const id of ['info','tools','help'])document.getElementById(id)&&(document.getElementById(id).style.visibility='hidden')}"); time.sleep(1.5)
            A.screenshot(timeout=120000, path=str(OUT / 'game_hud.png'))
            A.screenshot(timeout=120000, path=str(OUT / 'game_hud_corner.png'), clip={'x': 560, 'y': 0, 'width': 400, 'height': 60})
            A.evaluate("()=>{__dbg.renderer.render=()=>{}}")
            owner = light(G, port, 'G接手')
            wait(A, "()=>!RCMP.writable")
            assert owner.evaluate('''async()=>{
              const {createInventory}=await import('../../game/inventory.mjs')
              const inv=createInventory({key:'rc_inv_'+localStorage.rc_cid})
              inv.gain(100)
              return inv.buySword('steel') && inv.equipSword('steel') && RCMP.save()
            }''')
            read = "()=>[localStorage['rc_inv_'+localStorage.rc_cid],localStorage.rc_grow,localStorage.rc_tut]"
            before = owner.evaluate(read)
            A.evaluate("()=>{__inv.INV.gain(555);__grow.exp(30);__tut.reset()}")
            check(before == owner.evaluate(read) and before[0] == cloud_of(guid)['map1']['ls']['rc_inv_'+cid],
                  '新分頁買劍後，舊地圖分頁不能覆寫本機背包、成長與教學')
            owner.close()
            A.close(); G.close()
        b.close()
finally:
    srv.terminate()
errs = [e for e in errs if 'player_save_v' not in e and 'ws://127.0.0.1:9/none' not in e]   # 輕量頁故意不連中繼
check(not errs, '沒有頁面錯誤' + ('：' + ' | '.join(errs[:5]) if errs else ''))
print('全部通過' if not fails else f'{len(fails)} 項失敗：' + '；'.join(fails))
sys.exit(1 if fails else 0)
