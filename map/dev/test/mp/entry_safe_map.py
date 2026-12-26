"""進不了遊戲的三條路，真的地圖走一遍：按開始、建完地圖、站在遊戲裡，拿到經驗存得住，雲端沒有被亂寫。後端同 entry_safe_test.py。
要先接上 map/m 與 assets（同 dev/test/README.md）。在儲存庫根目錄執行 python3 map/dev/test/mp/entry_safe_map.py 截圖目錄。ONLY 同上。"""
import json, os, sys, threading, time, traceback
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from entry_safe_test import A, AUTH, B, MINE, N, Backend, cloud, get, session, smoke

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
failed = []


def grow(lv):
    """完整的成長存檔。只有等級的殘缺存檔會被遊戲當成損壞、停止覆寫，測不到存檔。"""
    return json.dumps(dict(lv=lv, exp=0, st={k: 5 for k in ('str', 'agi', 'acc', 'int', 'luk', 'end')}, pts=(lv - 1) * 10, kc={}, sk=[], orb=lv), separators=(',', ':'))


def full(sv, lv, *a):
    row = cloud(sv, lv, *a)
    row['map1']['ls']['rc_grow'] = grow(lv)
    return row


MINE = {**MINE, 'rc_grow': grow(3)}


def enter(p, create=False):
    p.wait_for_function('!bStart.disabled&&!!bStart.onclick')
    p.click('#bStart')
    if create:
        p.wait_for_function("window.__mpHost&&!document.querySelector('#ccUI').hidden&&getComputedStyle(cc_load).display!=='grid'")
        p.wait_for_timeout(1500)
        p.click('#ccRail button:last-child')   # 名字在最後一頁
        p.fill('#ccName', '新旅人')
        p.wait_for_function("()=>{if(!localStorage.rc_name)ccGo.click();return localStorage.rc_name==='新旅人'}", polling=1500)
    p.wait_for_function("window.__mpHost&&(!document.querySelector('#load')||document.querySelector('#load').classList.contains('out'))&&!document.body.classList.contains('ccm')&&window.__grow")
    p.wait_for_timeout(2500)


def run(b, url, name, api, data, sess, online, create=False):
    if not any(k in name for k in os.getenv('ONLY', '').split(',')):
        return
    api.real = True
    ctx = b.new_context(viewport=dict(width=960, height=540))
    ctx.route('**/*', api.route)
    p = ctx.new_page()
    p.set_default_timeout(280000)
    p.on('pageerror', lambda e: api.errors.append(str(e)[:300]))
    p.goto(url.replace('index.html', 'privacy.html'))
    p.evaluate('d=>{for(const k in d)localStorage[k]=d[k]}', {**data, **({AUTH: json.dumps(sess)} if sess else {})})
    t = time.time()
    try:
        p.goto(url, wait_until='domcontentloaded')
        enter(p, create)
        took = time.time() - t
        lv = p.evaluate('__grow.get().lv')
        assert lv == (1 if create else 3), ('等級讀錯', lv)
        before = get(p, 'rc_grow')
        p.evaluate("()=>window.__grow.exp(5,'quest')")
        p.wait_for_function('b=>localStorage.rc_grow!==b', arg=before)
        p.wait_for_timeout(6000)
        assert json.loads(get(p, 'rc_grow'))['exp'] == 5 and json.loads(get(p, 'rc_grow'))['lv'] == lv
        hud = p.inner_text('#mpHud')
        p.screenshot(path=str(out / f'地圖_{name}.jpg'), type='jpeg', quality=85)
        if online:
            # 軟體算圖一格常要好幾秒，雲端回應排不上就會逾時。先記下每格時間，再停掉 3D 迴圈等同步（同 focus/real_keys.py）
            slow = p.evaluate("()=>new Promise(ok=>{let n=0,t=performance.now();const f=()=>++n<4?requestAnimationFrame(f):ok((performance.now()-t)/4000);requestAnimationFrame(f)})")
            sv = p.evaluate('RCMP.dbg().sv')
            t1 = time.time()
            p.evaluate('__dbg.manual(true)')
            p.evaluate("dispatchEvent(new Event('online'))")
            p.wait_for_function('RCMP.saver.state==="synced"&&!window.RC_ENTRY', polling=200, timeout=60000)
            print(f"    每格 {slow:.1f} 秒，停下前 {sv['state']}（逾時 {sv['fail']} 次）；停下 3D 後 {time.time() - t1:.1f} 秒同步完成", flush=True)
            assert api.writes and all(w[0] == online for w in api.writes) and json.loads(api.writes[-1][3])['exp'] == 5, api.writes
        else:
            assert p.evaluate('!!window.RC_ENTRY&&RCMP.writable') and not api.writes and not api.signups and '單機' in hud and '本機' in hud, (hud, api.writes)
        assert not api.errors, api.errors
        print(f'通過 {name}：{took:.0f} 秒進到遊戲｜{hud!r}｜寫入 {[(w[0][-1], w[1], w[2]) for w in api.writes]}', flush=True)
    except Exception:
        print('失敗', name, p.evaluate("[window.RCMP?.dbg().sv,document.body.className,!!window.__mpHost,document.querySelector('#accountStatus')?.textContent]"), api.writes, api.signups, api.errors, flush=True)
        p.screenshot(path=str(out / f'地圖_失敗_{name}.jpg'), type='jpeg', quality=85)
        traceback.print_exc(limit=-4)
        failed.append(name)
    finally:
        ctx.close()


srv = ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{srv.server_port}/map/index.html?mp=1&q=low'
both = {A: full(5, 3), B: full(9, 8, 'x', 'cb', '雲端')}
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1'])
    run(b, url, '對照_一切正常', Backend(rows={A: full(5, 3)}), MINE, session(A), A)
    run(b, url, '程式404_老玩家', Backend(404, rows={A: full(5, 3)}), MINE, session(A), A)
    run(b, url, '舊訪客憑證作廢', Backend(auth='gone', rows={A: full(5, 3)}), {k: v for k, v in MINE.items() if k != 'realm.map.owner'}, session(A, -600), None)
    run(b, url, '讀不到雲端角色', Backend(cut=True, rows=both), MINE, session(B, linked=True), None)
    run(b, url, '程式404_第一次來', Backend(404), {}, None, N, create=True)
    b.close()
srv.shutdown()
if failed:
    sys.exit('沒過：' + '、'.join(failed))
