"""登入服務故障、訪客憑證作廢時的標題與補送。正式 account.mjs、mp.js、save.js、SDK，後端是本機假的。
在儲存庫根目錄執行 python3 map/dev/test/mp/account_offline_test.py [截圖目錄]。"""
import json, sys, threading, time
from base64 import urlsafe_b64encode
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
import smoke

files = smoke.scripts()
srv = ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{srv.server_port}/map/index.html?mp=1&q=low'
A, B = ['00000000-0000-4000-8000-00000000000' + i for i in '12']
shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None


def session(uid, left, linked=False):
    enc = lambda o: urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
    exp = int(time.time()) + left
    token = enc(dict(alg='HS256')) + '.' + enc(dict(sub=uid, exp=exp, role='authenticated')) + '.dGVzdA'
    user = dict(id=uid, aud='authenticated', is_anonymous=not linked, app_metadata={}, user_metadata={},
                identities=[dict(provider='google', identity_data=dict(full_name='艾柏', email='u@example.org'))] if linked else [])
    return dict(access_token=token, refresh_token='r-' + uid, expires_at=exp, expires_in=3600, token_type='bearer', user=user)


class Backend:
    """mode：up 正常、down 斷線、gone 憑證作廢、其他數字＝登入服務回那個狀態碼。rows 是每個 uid 的雲端存檔。"""
    def __init__(self, mode, rows=None):
        self.mode, self.rows = mode, rows or {}
        self.signups, self.writes, self.errors = 0, [], []

    def route(self, r):
        q, u = r.request, urlparse(r.request.url)
        if q.url in files:
            return r.fulfill(path=files[q.url], content_type='application/javascript')
        if u.hostname == '127.0.0.1':
            return r.continue_()
        if not (u.hostname or '').endswith('.supabase.co') or self.mode == 'down':
            return r.abort()
        head = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS'}
        reply = lambda o, s=200: r.fulfill(status=s, headers=head, json=o)
        if q.method == 'OPTIONS':
            return reply({})
        if u.path.endswith('/signup'):
            self.signups += 1
            return reply(session(B, 3600))
        if u.path.endswith('/token'):
            if self.mode == 'gone':
                return reply(dict(code=400, error_code='refresh_token_not_found', msg='Invalid Refresh Token: Refresh Token Not Found'), 400)
            if isinstance(self.mode, int):
                return reply(dict(message='稍後再試'), self.mode)
            return reply(session(q.post_data_json['refresh_token'][2:], 3600))
        if isinstance(self.mode, int):
            return reply(dict(message='稍後再試'), self.mode)
        tok = q.headers.get('authorization', '').split('.')
        uid = A if len(tok) > 1 and A in __import__('base64').urlsafe_b64decode(tok[1] + '==').decode() else B
        row = self.rows.get(uid)
        if u.path.endswith('/rpc/player_get'):
            return reply(row)
        if u.path.endswith('/rpc/player_save_v'):
            b = q.post_data_json
            cur = (row or {}).get('map1', {}).get('sv', 0)
            if b.get('p_sv') and cur > b['p_base']:
                return reply(dict(ok=False, sv=cur, dev='other', t=1))
            if b.get('p_sv'):
                self.rows.setdefault(uid, {}).update(b['p_patch'])
                self.writes.append((uid, b['p_sv'], b['p_base'], b['p_patch']['map1']['ls'].get('rc_grow')))
            return reply(dict(ok=True))
        self.errors.append(u.path)
        return reply({}, 400)


def cloud(sv, grow, dev='pc', cid='ca'):
    return dict(map1=dict(v=2, sv=sv, t=sv, dev=dev, cid=cid, ls=dict(rc_cid=cid, rc_name='旅人', rc_look='e30=', rc_grow=grow)))


LOCAL = {'rc_cid': 'ca', 'rc_name': '旅人', 'rc_look': 'e30=', 'rc_grow': '{"lv":3}', 'realm.map.owner': A, 'mp_uid': A,
         'mp_sv': '5', 'mp_svc': '5', 'mp_svh': 'old', 'dengjie-device': 'pc'}


def case(b, name, mode, run, rows=None, left=-600, linked=False, uid=A, extra=None):
    api = Backend(mode, rows)
    ctx = b.new_context(viewport=dict(width=1280, height=720))
    ctx.route('**/*', api.route)
    p = ctx.new_page()
    p.set_default_timeout(25000)
    p.on('pageerror', lambda e: api.errors.append(str(e)))
    p.goto(url.replace('index.html', 'privacy.html'))
    data = {**LOCAL, 'dengjie-sb-auth': json.dumps(session(uid, left, linked)), **(extra or {})}
    p.evaluate('d=>{for(const k in d)if(d[k]!=null)localStorage[k]=d[k]}', data)
    try:
        t = time.time()
        p.goto(url, wait_until='domcontentloaded')
        run(p, api)
        assert not api.errors, api.errors
        print(f'通過 {name}（{time.time() - t:.1f} 秒）', flush=True)
        if shots:
            shots.mkdir(parents=True, exist_ok=True)
            p.screenshot(path=str(shots / f'標題_{name}.jpg'), type='jpeg', quality=88)
    except Exception:
        print('失敗', name, p.locator('#accountStatus').text_content(), api.writes, api.signups, api.errors)
        raise
    finally:
        ctx.close()


ready = lambda p: p.wait_for_function('!bStart.disabled&&!bStart.hidden&&window.RCMP')
status = lambda p: p.inner_text('#accountStatus')
kept = lambda p, uid=A: p.evaluate('id=>JSON.parse(localStorage["dengjie-sb-auth"]||"{}").user?.id===id', uid)


def offline_push(p, api):
    ready(p)
    assert '連不上' in status(p) and p.locator('#bNew').is_hidden() and p.locator('#googleLogin').is_hidden()
    p.evaluate("""()=>{localStorage.rc_grow='{"lv":4}';dispatchEvent(new CustomEvent('rc:level'))}""")
    p.wait_for_timeout(300)
    assert p.evaluate('RCMP.writable&&RCMP.saver.state') == 'offline'
    assert not api.writes and not api.signups and kept(p)
    api.mode = 'up'
    p.evaluate("dispatchEvent(new Event('online'))")
    p.wait_for_function('RCMP.dbg().sv.ready&&RCMP.saver.state==="synced"', timeout=90000)
    assert api.writes and all(w[0] == A and w[2] == 5 for w in api.writes[:1]) and api.writes[-1][3] == '{"lv":4}', api.writes
    assert not api.signups


def offline_newer(p, api):
    """離線期間別台已有較新的進度：要問，沒選之前一個字都不能寫。"""
    ready(p)
    p.evaluate("""()=>{localStorage.rc_grow='{"lv":4}';dispatchEvent(new CustomEvent('rc:level'))}""")
    api.mode = 'up'
    p.evaluate("dispatchEvent(new Event('online'))")
    p.wait_for_selector('#mpAsk', timeout=90000)
    assert '兩邊的進度不一樣' in p.inner_text('#mpAsk')
    p.wait_for_timeout(1500)
    assert not api.writes and api.rows[A]['map1']['sv'] == 9


def revoked(p, api):
    p.wait_for_selector('#localPlay')
    assert p.locator('#bStart').is_hidden() and p.locator('#googleLogin').is_visible()
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
        p.screenshot(path=str(shots / '訪客作廢_1_標題.jpg'), type='jpeg', quality=88)
    p.click('#localPlay')
    assert '清除網站資料' in p.inner_text('#accountChoice')
    if shots:
        p.screenshot(path=str(shots / '訪客作廢_2_後果說明.jpg'), type='jpeg', quality=88)
    p.click('#accountChoice [value=cancel]')
    assert p.evaluate('!localStorage["realm.map.localonly"]&&!window.RCMP')
    p.click('#localPlay')
    p.click('#accountChoice [value=switch]')
    ready(p)
    api.mode = 'up'   # 就算服務正常，也不能另建身分把進度送上去
    p.evaluate("""()=>{localStorage.rc_grow='{"lv":4}';dispatchEvent(new CustomEvent('rc:level'));dispatchEvent(new Event('online'))}""")
    p.wait_for_timeout(7000)
    assert not api.signups and not api.writes and p.evaluate('RCMP.writable&&localStorage.rc_grow') == '{"lv":4}'
    p.reload(wait_until='domcontentloaded')
    ready(p)
    assert '只存在這台電腦' in status(p) and p.inner_text('#bStart') == '繼續冒險'


def blocked(p, api):
    p.wait_for_selector('#accountRetry')
    assert '混在一起' in status(p) and p.evaluate('bStart.disabled&&!window.RCMP') and not api.writes and not api.signups


def wiped(p, api):
    """登入元件遇到 429、402、540 會刪掉憑證：要放回去、當成連不上，恢復後照常補送。"""
    ready(p)
    assert '連不上' in status(p) and kept(p) and not api.signups
    offline_push(p, api)


def google_gone(p, api):
    p.wait_for_function("accountStatus.textContent.includes('重新登入')")
    assert p.locator('#localPlay').is_hidden() and p.locator('#googleLogin').is_visible() and not api.signups


def fresh_down(p, api):
    """憑證還沒過期、服務掛掉：本來就進得去，不能因為這次修改變差。"""
    ready(p)
    assert kept(p) and not api.signups and not api.writes


def dead_midway(p, api):
    """離線玩到一半才知道憑證作廢：標題畫面重查，出現只存本機的選項，不建新身分。"""
    ready(p)
    api.mode = 'gone'
    p.evaluate("import('../js/sb/client.js').then(m=>m.getClient()).then(c=>c.auth.getSession())")
    p.wait_for_selector('#localPlay:not([hidden])', timeout=70000)
    assert not api.signups and p.evaluate('localStorage.rc_name') == '旅人'


# 離頁補送不經過攔截，用不通的代理保證測試不會連到正式站。
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1'])
    case(b, '離線補送', 'down', offline_push, {A: cloud(5, '{"lv":3}')})
    case(b, '離線後雲端較新', 'down', offline_newer, {A: cloud(9, '{"lv":8}', 'other')})
    for code in (429, 402, 540, 503):
        case(b, f'登入服務回{code}', code, wiped, {A: cloud(5, '{"lv":3}')})
    case(b, '訪客憑證作廢', 'gone', revoked, {A: cloud(5, '{"lv":3}')})
    case(b, '換帳號標記還在', 'down', blocked, extra={'realm.map.switch': B})
    case(b, '憑證是乙進度是甲', 'down', blocked, uid=B)
    case(b, 'Google憑證作廢', 'gone', google_gone, linked=True)
    case(b, '憑證未過期服務故障', 'down', fresh_down, left=3000)
    case(b, '離線途中確認作廢', 'down', dead_midway)
    b.close()
srv.shutdown()
