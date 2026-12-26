"""登入服務故障、訪客憑證作廢時的標題與補送。正式 account.mjs、mp.js、save.js、SDK，後端是本機假的。
在儲存庫根目錄執行 python3 map/dev/test/mp/account_offline_test.py [截圖目錄]。ONLY=甲,乙 只跑名稱含這些文字的案例。"""
import json, os, sys, threading, time, traceback
from base64 import urlsafe_b64encode
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
import smoke
from entry_safe_test import CUT, HOST

files = smoke.scripts()
srv = ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{srv.server_port}/map/index.html?mp=1&q=low'
A, B = ['00000000-0000-4000-8000-00000000000' + i for i in '12']
failed = []
shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None


def session(uid, left, linked=False):
    enc = lambda o: urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
    exp = int(time.time()) + left
    token = enc(dict(alg='HS256')) + '.' + enc(dict(sub=uid, exp=exp, role='authenticated')) + '.dGVzdA'
    user = dict(id=uid, aud='authenticated', is_anonymous=not linked, app_metadata={}, user_metadata={},
                identities=[dict(provider='google', identity_data=dict(full_name='艾柏', email='u@example.org'))] if linked else [])
    return dict(access_token=token, refresh_token='r-' + uid, expires_at=exp, expires_in=3600, token_type='bearer', user=user)


# 只載入多人與帳號模組的小頁面：測遊戲進行中的行為，不用建整張地圖。
BARE = '''<!doctype html><meta charset="utf-8"><body><span id="accountStatus"></span><button id="googleLogin"></button><button id="bStart"></button><button id="bNew"></button>
<script>window.__mpHost={catOn:{},P:{X:500,Y:220,y:0,head:0},hero:null,ccMode:false,ccNew:false,teleport(){}}</script>
<script type="module">const m=await import('./mp/account.mjs');await m.startAccount();await import('./mp/mp.js');window.up=true</script>'''


class Backend:
    """mode：up 正常、down 斷線、gone 憑證作廢、其他數字＝登入服務回那個狀態碼。rows 是每個 uid 的雲端存檔。"""
    def __init__(self, mode, rows=None):
        self.mode, self.rows = mode, rows or {}
        self.signups, self.writes, self.errors, self.lose = 0, [], [], 0
        self.rest, self.after, self.tokens, self.build = None, None, [], ''   # rest：只有資料庫故障的狀態碼；after：429 附的等待秒數

    def route(self, r):
        q, u = r.request, urlparse(r.request.url)
        if q.url in files:
            return r.fulfill(path=files[q.url], content_type='application/javascript')
        if u.path.endswith('/bare.html'):
            return r.fulfill(body=BARE, content_type='text/html')
        if not self.build and u.path.endswith('/map/index.html'):   # 按下開始之後不建地圖，放一個假的地圖接口（同 entry_safe_test.py）
            html = (smoke.ROOT / 'map/index.html').read_text(encoding='utf-8')
            assert html.count(CUT) == 1
            return r.fulfill(body=html.replace(CUT, ' await titleGate(()=>{});' + HOST + CUT), content_type='text/html; charset=utf-8')
        if self.build and u.path.endswith('/map/index.html'):   # 裝成正式建置過的頁面，伺服器上已是另一版
            html = (smoke.ROOT / 'map/index.html').read_text(encoding='utf-8').replace('name="rc-build" content="dev"', f'name="rc-build" content="{self.build}"')
            return r.fulfill(body=html, content_type='text/html; charset=utf-8')
        if self.build and u.path.endswith('/version.json'):
            return r.fulfill(json=dict(version='v0.19', build='b' * 12))
        if u.hostname == '127.0.0.1':
            return r.continue_()
        if not (u.hostname or '').endswith('.supabase.co') or self.mode == 'down':
            return r.abort()
        head = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS'}
        if self.after:
            head = {**head, 'access-control-expose-headers': 'Retry-After', 'retry-after': str(self.after)}
        reply = lambda o, s=200: r.fulfill(status=s, headers=head, json=o)
        if q.method == 'OPTIONS':
            return reply({})
        if u.path.endswith('/signup'):
            self.signups += 1
            return reply(session(B, 3600))
        if u.path.endswith('/token'):
            self.tokens.append(time.time())
            if self.mode == 'odd':
                return reply(dict(code=400, error_code='something_new', msg='?'), 400)
            if self.mode == 'used':
                return reply(dict(code=400, error_code='refresh_token_already_used', msg='Invalid Refresh Token: Already Used'), 400)
            if self.mode == 'gone':
                return reply(dict(code=400, error_code='refresh_token_not_found', msg='Invalid Refresh Token: Refresh Token Not Found'), 400)
            if isinstance(self.mode, int):
                return reply(dict(message='稍後再試'), self.mode)
            return reply(session(q.post_data_json['refresh_token'][2:], 3600))
        if isinstance(self.rest or self.mode, int):
            return reply(dict(message='稍後再試'), self.rest or self.mode)
        tok = q.headers.get('authorization', '').split('.')
        uid = A if len(tok) > 1 and A in __import__('base64').urlsafe_b64decode(tok[1] + '==').decode() else B
        row = self.rows.get(uid)
        if u.path.endswith('/rpc/player_get'):
            return reply(row)
        if u.path.endswith('/rpc/player_save_v'):
            b = q.post_data_json
            cur = (row or {}).get('map1', {}).get('sv', 0)
            dev = (row or {}).get('map1', {}).get('dev')
            # 和 save_version.sql 相同：別台寫的較新才拒絕；同一台重送已收過的那一版，回 stale、不算衝突
            if b.get('p_sv') and cur > b['p_base'] and dev != b['p_dev']:
                return reply(dict(ok=False, sv=cur, dev=dev, t=1))
            if b.get('p_sv') and cur >= b['p_sv']:
                return reply(dict(ok=True, stale=True, sv=cur, pos=False))
            if b.get('p_sv'):
                self.rows.setdefault(uid, {}).update(b['p_patch'])
                self.writes.append((uid, b['p_sv'], b['p_base'], b['p_patch']['map1']['ls'].get('rc_grow')))
                if self.lose:   # 伺服器收到了，回應在路上掉了
                    self.lose -= 1
                    return r.abort()
            return reply(dict(ok=True))
        self.errors.append(u.path)
        return reply({}, 400)


def cloud(sv, grow, dev='pc', cid='ca'):
    return dict(map1=dict(v=2, sv=sv, t=sv, dev=dev, cid=cid, ls=dict(rc_cid=cid, rc_name='旅人', rc_look='e30=', rc_grow=grow)))


LOCAL = {'rc_cid': 'ca', 'rc_name': '旅人', 'rc_look': 'e30=', 'rc_grow': '{"lv":3}', 'realm.map.owner': A, 'mp_uid': A,
         'mp_sv': '5', 'mp_svc': '5', 'mp_svh': 'old', 'dengjie-device': 'pc'}


def case(b, name, mode, run, rows=None, left=-600, linked=False, uid=A, extra=None, page=None, rest=None, build=''):
    if not any(k in name for k in os.getenv('ONLY', '').split(',')):
        return
    api = Backend(mode, rows)
    api.rest, api.build = rest, build
    ctx = b.new_context(viewport=dict(width=1280, height=720))
    ctx.route('**/*', api.route)
    p = ctx.new_page()
    p.set_default_timeout(25000)
    p.on('pageerror', lambda e: api.errors.append(str(e)))
    if build:   # 之後可以把時鐘往前撥
        p.add_init_script('{const f=Date.now;window.skip=0;Date.now=()=>f()+window.skip}')
    p.goto(url.replace('index.html', 'privacy.html'))
    data = {**LOCAL, 'dengjie-sb-auth': json.dumps(session(uid, left, linked)), **(extra or {})}
    p.evaluate('d=>{for(const k in d)if(d[k]!=null)localStorage[k]=d[k]}', data)
    try:
        t = time.time()
        p.goto(url.replace('index.html?', page if page and '?' in page else (page or 'index.html') + '?'), wait_until='domcontentloaded')
        run(p, api)
        assert not api.errors, api.errors
        print(f'通過 {name}（{time.time() - t:.1f} 秒）', flush=True)
        if shots:
            shots.mkdir(parents=True, exist_ok=True)
            p.screenshot(path=str(shots / f'標題_{name}.jpg'), type='jpeg', quality=88)
    except Exception:
        print('失敗', name, p.evaluate("document.querySelector('#accountStatus')?.textContent||''"), api.writes, api.signups, api.errors, flush=True)
        traceback.print_exc(limit=-6)
        failed.append(name)
    finally:
        ctx.close()


def ready(p):
    """能按開始；帳號還沒查清楚的（多人程式還沒載入）就先按進去玩。"""
    p.wait_for_function('!bStart.disabled&&!!bStart.onclick', timeout=40000)
    # 看得到「重試讀取」＝帳號還沒查清楚，多人程式要按了才載入。否則等它自己載好，不能搶先按進去
    p.wait_for_function('!!window.RCMP||!accountRetry.hidden', timeout=40000)
    if not p.evaluate('!!window.RCMP'):
        p.click('#bStart')
        p.wait_for_function('window.RCMP&&window.entered')


status = lambda p: p.inner_text('#accountStatus')
kept = lambda p, uid=A: p.evaluate('id=>["dengjie-sb-auth","realm.map.auth"].some(k=>JSON.parse(localStorage[k]||"{}").user?.id===id)', uid)   # 元件刪掉的會另外留一份


def offline_push(p, api):
    ready(p)
    assert '先用這台' in status(p) or '可以先玩' in status(p), status(p)
    assert p.locator('#bNew').is_hidden()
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


def blocked(p, api):
    """舊版換帳號做到一半：不能玩，也一個字都不送。"""
    p.wait_for_selector('#accountRetry')
    assert '讀到之後才能開始' in status(p) and p.evaluate('bStart.disabled&&!window.RCMP') and not api.writes and not api.signups


def mixed(p, api):
    """登入的是乙、這台是甲的進度，又連不上：可以先玩甲，說清楚不會混進帳號；一個字都不送。"""
    p.wait_for_function('!bStart.disabled&&!!bStart.onclick', timeout=40000)
    assert '不會混進帳號' in status(p) and p.inner_text('#bStart') == '繼續冒險', status(p)
    assert not api.writes and not api.signups and kept(p, B) and p.evaluate('localStorage["realm.map.owner"]') == A


def wiped(p, api):
    """登入元件遇到 429、402、540 會刪掉憑證：要放回去、當成連不上，恢復後照常補送。"""
    offline_push(p, api)


def google_gone(p, api):
    """Google 帳號的憑證作廢：可以先玩這台的進度，也看得到重新登入；不另建身分。"""
    p.wait_for_function("accountStatus.textContent.includes('登入已失效')")
    assert '重新登入就會接回雲端' in status(p) and p.locator('#googleLogin').is_visible() and p.inner_text('#bStart') == '繼續冒險' and not api.signups
    ready(p)
    if p.evaluate("!!document.querySelector('#load')"):
        p.click('#bStart')
        p.wait_for_function('window.entered')
    text = open_note(p)
    assert '原本的 Google 帳號登入' in text, text
    snap(p, '登入失效_重開後先玩')


def fresh_down(p, api):
    """憑證還沒過期、服務掛掉：本來就進得去，不能因為這次修改變差。"""
    ready(p)
    assert kept(p) and not api.signups and not api.writes


def dead_midway(p, api):
    """離線玩到一半才知道憑證作廢：不打斷、不建新身分，進度照樣存在這台；憑證留著，下次開遊戲還會再試。"""
    ready(p)
    api.mode = 'gone'
    p.evaluate("dispatchEvent(new Event('online'))")
    p.wait_for_timeout(6000)
    p.evaluate("""()=>{localStorage.rc_grow='{"lv":4}';dispatchEvent(new CustomEvent('rc:level'))}""")
    assert not api.signups and not api.writes and kept(p) and p.evaluate('!!window.RC_ENTRY&&RCMP.writable&&!window.RC_MODAL') and p.evaluate('localStorage.rc_name') == '旅人'
    text = open_note(p)
    assert '訪客登入已經失效' in text and '不要清除' in text, text


def other_tab(p, after):
    """另一個真的分頁在 after 秒後寫入換好的憑證（同一個瀏覽器、同一份本機資料）。"""
    n = p.context.new_page()
    n.goto(url.replace('index.html', 'privacy.html'))
    s = {**session(A, 3600), 'refresh_token': 'r-new'}
    n.evaluate('([s,ms])=>{setTimeout(()=>localStorage.setItem("dengjie-sb-auth",s),ms)}', [json.dumps(s), int(after * 1000)])
    p.bring_to_front()
    return n


def used_soon(p, api):
    """這頁先收到「已被用掉」，另一頁 1.2 秒後才寫入：不能出現失效畫面，也不重送舊憑證。"""
    p.wait_for_function("accountStatus.textContent.includes('正在確認')")
    other_tab(p, 1.2)
    ready(p)
    assert '失效' not in status(p) and not p.evaluate('!!window.RC_ENTRY') and not api.signups
    assert len(api.tokens) == 1, ('舊憑證重送了', len(api.tokens))
    p.wait_for_function('RCMP.dbg().sv.ready')


def used_late(p, api):
    """另一頁更晚才寫入：說明在等、不說失效、可以先玩；新憑證一到不用重新整理就接上。"""
    p.wait_for_function('!bStart.disabled&&window.RCMP', timeout=40000)
    assert status(p) == '另一個分頁可能正在更新登入狀態，進度已保留在本機。請稍候或重新登入。', status(p)
    assert p.locator('#googleLogin').is_visible() and p.locator('#bNew').is_hidden()
    p.evaluate("window.same=1")
    p.wait_for_timeout(3000)
    assert len(api.tokens) == 1, ('等的時候一直重送舊憑證', len(api.tokens))
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
        p.screenshot(path=str(shots / '等另一個分頁_標題.jpg'), type='jpeg', quality=88)
    api.mode = 'up'
    other_tab(p, .5)
    p.wait_for_function('window.same===1&&RCMP.dbg().sv.ready&&!RC_ACCOUNT.waiting&&!window.RC_ENTRY')
    p.wait_for_function("accountStatus.textContent.includes('已接上雲端')||accountStatus.textContent.includes('恢復')")
    assert not api.signups


note = lambda p: p.evaluate('RCMP.cloudNote?.title||""')


def open_note(p):
    """右上角一句話，點下去才看到說明；沒有彈窗、沒有停下遊戲。"""
    p.evaluate("document.querySelector('#load')?.remove()")   # 標題還在時右上角不顯示
    assert p.inner_text('#mpHud .sv') == '進度只存在這台電腦' and p.locator('#mpHud .why').is_hidden(), p.inner_text('#mpHud')
    p.click('#mpHud .sv')
    assert p.evaluate('!window.RC_MODAL&&!document.querySelector("#mpAsk")')
    return p.inner_text('#mpHud .why')


def snap(p, name):
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
        p.screenshot(path=str(shots / f'{name}.jpg'), type='jpeg', quality=88)


def lost_playing(google):
    def run(p, api):
        """遊戲中憑證作廢：不彈窗、進度照記；沒有登入身分時一次都不往雲端送。點得到怎麼接回；登入回來後補送這段進度。"""
        p.wait_for_function('window.up&&RCMP.dbg().sv.ready&&RCMP.saver.state==="synced"')
        p.evaluate("()=>{document.querySelector('#load')?.remove();window.same=1}")
        api.mode, n = 'gone', len(api.writes)
        p.evaluate("()=>{const s=JSON.parse(localStorage['dengjie-sb-auth']);s.expires_at=1;localStorage['dengjie-sb-auth']=JSON.stringify(s)}")
        p.evaluate("import('../js/sb/client.js').then(m=>m.getClient()).then(c=>c.auth.getSession())")
        p.wait_for_function('!!RCMP.cloudNote')
        text = open_note(p)
        snap(p, '登入失效_遊戲中_' + ('綁過Google' if google else '訪客'))
        if google:
            assert '原本的 Google 帳號登入' in text and '回標題重新登入' in text, text
        else:
            assert '重新登入' not in text and '不要清除' in text and p.locator('#mpHud .do').is_hidden(), text
        p.click('#mpHud .alt')
        assert p.locator('#mpHud .why').is_hidden() and p.inner_text('#mpHud .rt').startswith('怎麼接回雲端')
        p.evaluate("""()=>{localStorage.rc_grow='{"lv":4}';dispatchEvent(new CustomEvent('rc:level'))}""")
        p.wait_for_timeout(5000)
        assert len(api.writes) == n and not api.signups and kept(p) and p.evaluate('RCMP.writable&&+localStorage.mp_sv>+localStorage.mp_svc&&window.same===1')
        api.mode = 'up'
        if google:   # 回標題：看得到登入；登入同一個帳號（憑證換新）就接上
            p.click('#mpHud .rt')
            with p.expect_navigation():
                p.click('#mpHud .do')
            p.wait_for_function('window.up')
        else:
            other_tab(p, .2)
        p.wait_for_function('!RCMP.cloudNote&&RCMP.saver.state==="synced"')
        assert api.writes[-1][3] == '{"lv":4}' and not api.signups, api.writes
        assert p.inner_text('#mpHud .sv') == '已同步' and p.locator('#mpHud .why').is_hidden()
    return run


def used_playing(p, api):
    """遊戲中：換新時被另一頁搶先，先不打斷；太久沒消息才說明；新憑證一到就收起來接著存檔。"""
    p.wait_for_function('window.up&&RCMP.dbg().sv.ready')
    p.evaluate("()=>{document.querySelector('#load')?.remove()}")
    api.mode = 'used'
    old = p.evaluate("()=>{const s=JSON.parse(localStorage['dengjie-sb-auth']);s.expires_at=1;localStorage['dengjie-sb-auth']=JSON.stringify(s)}")
    p.evaluate("import('../js/sb/client.js').then(m=>m.getClient()).then(c=>c.auth.getSession())")
    p.wait_for_timeout(2500)
    assert not note(p), '太早說失效'
    p.wait_for_function('!!RCMP.cloudNote')
    text = open_note(p)
    assert '失效' not in text and '另一個分頁可能正在更新登入狀態' in text and '自動接上' in text, text
    assert p.locator('#mpAsk').count() == 0 and p.evaluate('RCMP.writable&&!window.RC_MODAL')
    snap(p, '等另一個分頁_遊戲中')
    api.mode = 'up'
    other_tab(p, .2)
    p.wait_for_function("!RCMP.cloudNote&&document.querySelector('#mpHud .why').hidden")
    p.evaluate("""()=>{localStorage.rc_grow='{"lv":4}';dispatchEvent(new CustomEvent('rc:level'))}""")
    p.wait_for_function('RCMP.writable&&!window.RC_MODAL&&RCMP.saver.state==="synced"')
    assert api.writes[-1][3] == '{"lv":4}' and not api.signups, api.writes


# 把這台的存檔空間塞到只剩 left 個字元（真的瀏覽器上限）
FILL = """left=>{delete localStorage.filler;let lo=0,hi=8e6;while(hi-lo>64){const m=(lo+hi)>>1;try{localStorage.filler='x'.repeat(m);lo=m}catch{hi=m}delete localStorage.filler}
  localStorage.filler='x'.repeat(lo-left)}"""
OLD = lambda lv, t, pad=40000: json.dumps(dict(rc_cid='ca', rc_name='旅人', rc_look='e30=', rc_grow='{"lv":%d}' % lv, mp_svt=str(t), rc_inv_ca='x' * pad))


def clean_menu(p, api):
    """設定選單的清理：空間夠時不出現；快滿才出現，逐份列時間與等級，勾選後按兩次才刪，只刪選的；快滿時主動說一聲、只說一次。"""
    p.wait_for_function('window.up&&RCMP.dbg().sv.ready')
    p.evaluate("""async()=>{
      document.body.insertAdjacentHTML('beforeend','<audio id="bgmA"></audio><i id="bMus"></i><i id="bSfx"></i>');window.said=[]
      const {settingsUI}=await import('./dev/game/settings_ui.mjs');window.menu=settingsUI({account:null,refresh(){},clearDrag(){},quality:()=>'low',notify:t=>said.push(t)})}""")
    p.evaluate('menu.home()')
    assert p.locator('#rcCleanup').is_hidden(), '空間還夠就出現了'
    p.evaluate('rcSettings.close()')
    p.evaluate(FILL, 600000)
    p.evaluate('menu.home()')
    assert p.locator('#rcCleanup').is_visible() and p.evaluate("localStorage['realm.map.room']==null")
    p.click('#rcCleanup')
    rows = p.locator('#rcBackups li')
    text = rows.all_inner_texts()
    assert len(text) == 3 and all(f'\u3000{n} 級' in t and '2026' in t for n, t in zip((4, 6, 8), text)), text
    snap(p, '清理舊備份')
    rows.nth(1).click()
    p.click('#rcBackups button')
    assert '確定刪除這 1 份' in p.inner_text('#rcBackups button') and rows.count() == 3
    snap(p, '清理舊備份_再按一次才刪')
    p.click('#rcBackups button')
    left = [json.loads(json.loads(x['raw'])['rc_grow'])['lv'] for x in json.loads(p.evaluate("id=>localStorage['realm.map.past.'+id]", A))]
    assert left == [8, 4] and rows.count() == 2 and p.evaluate('localStorage.rc_grow') == '{"lv":3}', left
    p.click('#rcBack')
    assert p.inner_text('#rcHeading') == '遊戲選單'
    p.evaluate('rcSettings.close()')
    p.evaluate(FILL, 30000)
    p.wait_for_function('said.length===1', timeout=30000)
    assert '清理舊備份' in p.evaluate('said[0]')


def title_full(p, api):
    """換帳號時這台放不下原本角色的備份：不換、說清楚；在標題清掉舊備份就自動換過去，原本的角色有備份。"""
    p.goto(url.replace('index.html', 'privacy.html'))
    p.evaluate(FILL, 20000)
    p.goto(url, wait_until='domcontentloaded')
    p.wait_for_function("accountStatus.textContent.includes('空間滿了')", timeout=40000)
    assert not api.writes and p.evaluate('localStorage["realm.map.owner"]') == A and p.evaluate('localStorage.rc_grow') == '{"lv":3}'
    snap(p, '標題_空間滿了')
    p.click('button:has-text("清理舊備份")')
    p.locator('#titleBackups li').nth(0).click()
    p.locator('#titleBackups li').nth(1).click()
    snap(p, '標題_清理舊備份')
    p.click('#titleBackups .rcBk button')
    p.click('#titleBackups .rcBk button')
    p.click('#titleBackups > button')
    p.wait_for_function("localStorage.rc_grow==='{\"lv\":7}'&&window.RCMP", timeout=40000)
    assert json.loads(json.loads(p.evaluate("id=>localStorage['realm.map.local.'+id]", A))['rc_grow'])['lv'] == 3
    assert p.locator('button:has-text("清理舊備份")').count() == 0


def recover(kind, limit, after=None):
    def run(p, api):
        ready(p)
        api.after = after
        p.wait_for_function('RCMP.dbg().cloud')
        p.wait_for_timeout(1000)
        if after:   # 等帶著 Retry-After 的那次回應
            n = len(api.tokens)
            p.evaluate("dispatchEvent(new Event('online'))")
            while len(api.tokens) == n:
                p.wait_for_timeout(200)
            p.wait_for_timeout(500)
        api.mode, t = 'up', time.time()
        if kind == 'online':
            p.evaluate("dispatchEvent(new Event('online'))")
        elif kind == 'front':
            p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        elif kind == 'button':
            p.evaluate("document.querySelector('#mpHud .rt').click()")
        p.wait_for_function('RCMP.dbg().sv.ready', timeout=100000)
        t = time.time() - t
        print(f'    恢復用了 {t:.1f} 秒', flush=True)
        assert t < limit, t
        if after:
            assert t > after - 2, ('比伺服器要求的早', t)
        assert not api.signups and kept(p)
    return run


def recreate_blocked(p, api):
    """憑證有效、資料庫故障：看不到雲端就不能重新創角；恢復後可以。"""
    ready(p)
    p.click('#bNew')
    p.wait_for_function("accountStatus.textContent.includes('還不能重新創角')")
    assert not p.evaluate("document.body.classList.contains('ccm')") and p.locator('#bStart').is_enabled() and not api.writes
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
        p.screenshot(path=str(shots / '重新創角_連不上雲端.jpg'), type='jpeg', quality=88)
    api.rest = None
    p.wait_for_timeout(3200)
    p.click('#bNew')
    p.wait_for_function("document.body.classList.contains('ccm')")
    assert all(w[3] == '{"lv":8}' for w in api.writes), api.writes   # 只可能是原本的 8 級角色在補送


def unknown(p, api):
    ready(p)
    assert '暫時無法確認帳號狀態' in status(p) and kept(p) and not api.signups
    assert p.evaluate("RC_ACCOUNT.log.some(x=>x.kind==='unknown'&&x.code==='something_new')&&!JSON.stringify(RC_ACCOUNT.log).includes('r-')")


def direct_cc(p, api):
    """?cc 直接創角也要先看過雲端。"""
    p.wait_for_function("accountStatus.textContent.includes('還不能重新創角')")
    assert not p.evaluate("document.body.classList.contains('ccm')") and not api.writes


def confirm_new(p, api):
    """按下「進入遊戲」時再驗一次：沒變放行；讀不到就不建；別台又存過就先讓玩家看兩邊。"""
    p.wait_for_function('window.up&&RCMP.dbg().sv.ready&&RCMP.saver.state==="synced"')
    assert p.evaluate("RCMP.confirmNew('新人')") == 'ok'
    api.rest = 503
    assert p.evaluate("RCMP.confirmNew('新人')") == 'offline'
    api.rest = None
    api.rows[A] = cloud(20, '{"lv":9}', 'other')
    api.writes.clear()
    p.evaluate("()=>{window.RC_MODAL=true;RCMP.confirmNew('新人').then(v=>window.got=v)}")
    p.wait_for_selector('#mpAsk')
    text = p.inner_text('#mpAsk')
    assert 'Lv.9' in text and '新人' in text and 'Lv.1' in text, text
    p.click('#mpAsk .alt')
    p.wait_for_function("window.got==='ok'&&window.RC_MODAL===true")
    p.evaluate(NEW)   # 同一版已經選過，不再問第二次
    p.wait_for_function('RCMP.saver.state==="synced"')
    assert p.locator('#mpAsk').count() == 0 and api.writes[0][2:] == (20, '{"lv":1}'), api.writes


def real_map(p, api):
    """真的地圖：創角頁按「進入遊戲」時雲端斷了就不建、外觀和名字留著；恢復後再按才建立。進遊戲後新版提示一開打就收。"""
    p.set_default_timeout(240000)
    ready(p)
    p.click('#bNew')
    p.wait_for_function("document.body.classList.contains('ccm')&&!document.querySelector('#ccUI').hidden&&window.__mpHost")
    p.click('#ccRail button:last-child')   # 名字在最後一頁
    p.fill('#ccName', '新旅人')
    api.rest = 503
    p.evaluate("ccGo.click()")
    p.wait_for_function("cc_toast.classList.contains('show')&&cc_toast.textContent.includes('連不上雲端')", polling=100)
    assert p.evaluate("[localStorage.rc_cid,localStorage.rc_grow,ccName.value,ccUI.inert]") == ['ca', '{"lv":8}', '新旅人', False]
    if shots:
        p.screenshot(path=str(shots / '創角送出_連不上雲端.jpg'), type='jpeg', quality=88)
    api.rest = None
    p.evaluate("ccGo.click()")
    # 四個時間點分開等、分開記：哪一段慢或沒到，一看就知道
    t0 = time.time()
    frame = 0
    for name, js in [('寫入本機', "localStorage.rc_cid!=='ca'&&localStorage.rc_name==='新旅人'"), ('取回控制權', "!document.body.classList.contains('ccm')&&!window.RC_MODAL"), ('雲端確認', "performance.getEntriesByName('rc-cc-cloud').length>0")]:
        if name == '雲端確認':   # 軟體算圖一格常要好幾秒，雲端回應會排不上而逾時。量完每格時間就停掉 3D 迴圈（同 entry_safe_map.py）
            frame = p.evaluate("()=>new Promise(ok=>{let n=0,t=performance.now();const f=()=>++n<4?requestAnimationFrame(f):ok((performance.now()-t)/4000);requestAnimationFrame(f)})")
            print(f"    這台機器每格 {frame:.2f} 秒，停下前逾時 {p.evaluate('RCMP.dbg().sv.fail')} 次", flush=True)
            p.evaluate('__dbg.manual(true)')
            p.evaluate("dispatchEvent(new Event('online'))")
        try:
            p.wait_for_function(js, polling=100)
        except Exception:
            print('    卡在', name, p.evaluate("[document.body.className,!!window.RC_MODAL,RCMP.dbg().sv,__mpHost.ccMode]"), flush=True)
            raise
        print(f'    {name}：等到 {time.time() - t0:.1f} 秒', flush=True)
    m = p.evaluate("Object.fromEntries(['submit','local','control','cloud'].map(k=>[k,performance.getEntriesByName('rc-cc-'+k).at(-1).startTime]))")
    turn = (m['control'] - m['local']) / 1000
    print(f"    送出→本機 {(m['local'] - m['submit']) / 1000:.2f} 秒，轉場 {turn:.2f} 秒，本機→雲端確認 {(m['cloud'] - m['local']) / 1000:.2f} 秒", flush=True)
    assert turn < 1.2 + 3 * max(frame, .1) + 1, ('轉場沒有照實際時間走', turn, frame)
    p.wait_for_function("RCMP.saver.state==='synced'", polling=100)
    assert p.locator('#mpAsk').count() == 0 and api.rows[A]['map1']['ls']['rc_name'] == '新旅人'
    # 新版提示：把時鐘往前撥，不真的等十分鐘
    p.evaluate("window.skip=601000")
    p.wait_for_timeout(5000)
    p.evaluate("window.skip+=31000")
    try:
        p.wait_for_function("document.querySelector('#rcNewVer')?.hidden===false", polling=100, timeout=60000)
    except Exception:
        print('    提示沒出現', p.evaluate("[document.body.className,!!window.RC_MODAL,__inFight(),__mpHost.CB.engagedT,document.querySelector('meta[name=rc-build]').content,document.hidden]"), flush=True)
        raise
    if shots:
        p.screenshot(path=str(shots / '新版提示.jpg'), type='jpeg', quality=88)
    took = p.evaluate("""()=>new Promise(ok=>{const t=performance.now();__mpHost.CB.engagedT=30;const f=()=>rcNewVer.hidden?ok(performance.now()-t):setTimeout(f,10);f()})""")
    print(f'    開打後 {took:.0f} 毫秒收起', flush=True)
    assert took < 1000, took
    p.evaluate("()=>{window.stay=1;rcNewVer.hidden=false;rcNewVer.querySelector('button').click()}")   # 收起前一刻按到也不重載
    p.wait_for_timeout(1500)
    assert p.evaluate('window.stay===1&&rcNewVer.hidden')


def weak_first(newer):
    def run(p, api):
        """換到這台後第一次開、雲端還連不上，3 級升到 4 級：恢復後不能被讀回成 3 級。"""
        p.wait_for_function('window.up&&RCMP.dbg().cloud')
        p.evaluate("""()=>{localStorage.rc_grow='{"lv":4}';dispatchEvent(new CustomEvent('rc:level'))}""")
        p.wait_for_timeout(300)
        api.rest = None
        p.evaluate("dispatchEvent(new Event('online'))")
        if newer:
            p.wait_for_selector('#mpAsk')
            assert '兩邊的進度不一樣' in p.inner_text('#mpAsk') and not api.writes
        else:
            p.wait_for_function('RCMP.saver.state==="synced"')
            assert api.writes[-1][3] == '{"lv":4}', api.writes
        assert p.evaluate('localStorage.rc_grow') == '{"lv":4}'
    return run


NEW = """()=>{localStorage.rc_cid='cb';localStorage.rc_name='新人';localStorage.rc_grow='{"lv":1}';__mpHost.ccNew=true;dispatchEvent(new CustomEvent('rc:level'))}"""


def recreate_outage(pick):
    def run(p, api):
        """故障中重創、恢復後：先問，沒選之前雲端仍是 8 級。"""
        p.wait_for_function('window.up&&RCMP.dbg().cloud')
        p.evaluate(NEW)
        api.rest = None
        p.evaluate("dispatchEvent(new Event('online'))")
        p.wait_for_selector('#mpAsk')
        text = p.inner_text('#mpAsk')
        assert 'Lv.8' in text and 'Lv.1' in text and '新人' in text, text
        p.wait_for_timeout(1500)
        assert not api.writes and api.rows[A]['map1']['ls']['rc_grow'] == '{"lv":8}'
        if shots:
            shots.mkdir(parents=True, exist_ok=True)
            p.screenshot(path=str(shots / '重新創角_恢復後先問.jpg'), type='jpeg', quality=88)
        if pick == 'new':
            p.click('#mpAsk .alt')
            p.wait_for_function('RCMP.saver.state==="synced"')
            assert api.writes[0][2:] == (5, '{"lv":1}'), api.writes
        else:
            p.click('#mpAsk button:not(.alt)')
            p.wait_for_function('localStorage.rc_cid==="ca"&&window.up')
            p.wait_for_timeout(1500)
            assert p.evaluate('localStorage.rc_grow') == '{"lv":8}' and all(w[3] == '{"lv":8}' for w in api.writes), api.writes
    return run


def recreate_lost_reply(p, api):
    """新角色存到了、回應卻掉了（慢電腦逾時也一樣）：重送時認得是自己寫的，不跳「雲端已經有一個角色」。"""
    p.wait_for_function('window.up&&RCMP.dbg().sv.ready&&RCMP.saver.state==="synced"')
    api.writes.clear()
    api.lose = 1
    p.evaluate(NEW)
    p.wait_for_function('RCMP.saver.state==="synced"&&performance.getEntriesByName("rc-cc-cloud").length>0')
    assert p.locator('#mpAsk').count() == 0 and len(api.writes) == 2 and api.rows[A]['map1']['cid'] == 'cb', api.writes


def recreate_moved(p, api):
    """確認重創時雲端是第 5 版；寫入前別台又存到第 9 版：重新問，選了才寫。"""
    p.wait_for_function('window.up&&RCMP.dbg().sv.ready')
    p.wait_for_timeout(500)
    api.writes.clear()
    api.rows[A] = cloud(9, '{"lv":9}', 'other')
    p.evaluate(NEW)
    p.wait_for_selector('#mpAsk')
    assert 'Lv.9' in p.inner_text('#mpAsk') and not api.writes and api.rows[A]['map1']['sv'] == 9
    p.wait_for_timeout(1500)
    api.rows[A] = cloud(12, '{"lv":10}', 'other')   # 還在選的時候又變了：再問一次
    p.click('#mpAsk .alt')
    p.wait_for_function("document.querySelector('#mpAsk')?.textContent.includes('Lv.10')")
    assert not api.writes
    p.click('#mpAsk .alt')
    p.wait_for_function('RCMP.saver.state==="synced"')
    assert api.writes[0][2:] == (12, '{"lv":1}'), api.writes


# 離頁補送不經過攔截，用不通的代理保證測試不會連到正式站。
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1'])
    case(b, '離線補送', 'down', offline_push, {A: cloud(5, '{"lv":3}')})
    case(b, '離線後雲端較新', 'down', offline_newer, {A: cloud(9, '{"lv":8}', 'other')})
    for code in (429, 402, 540, 503):
        case(b, f'登入服務回{code}', code, wiped, {A: cloud(5, '{"lv":3}')})
    case(b, '換帳號標記還在', 'down', blocked, extra={'realm.map.switch': B})
    case(b, '憑證是乙進度是甲', 'down', mixed, uid=B)
    case(b, 'Google憑證作廢', 'gone', google_gone, linked=True)
    case(b, '憑證未過期服務故障', 'down', fresh_down, left=3000)
    case(b, '離線途中確認作廢', 'down', dead_midway)
    case(b, '雙分頁1.2秒後寫入', 'used', used_soon, {A: cloud(5, '{"lv":3}')})
    case(b, '雙分頁很晚才寫入', 'used', used_late, {A: cloud(5, '{"lv":3}')})
    case(b, '遊戲中雙分頁', 'up', used_playing, {A: cloud(5, '{"lv":3}')}, left=3000, page='bare.html')
    for google in (True, False):
        case(b, '遊戲中登入失效' + ('綁過Google' if google else '訪客'), 'up', lost_playing(google), {A: cloud(5, '{"lv":3}')}, left=3000, linked=google, page='bare.html')
    pasts = lambda who: {'realm.map.past.' + who: json.dumps([dict(raw=OLD(lv, t)) for lv, t in ((8, 1782000000000), (4, 1780000000000), (6, 1781000000000))])}
    case(b, '清理舊備份', 'up', clean_menu, {A: cloud(5, '{"lv":3}')}, left=3000, extra=pasts(A), page='bare.html')
    case(b, '換帳號時空間滿了', 'up', title_full, {B: cloud(9, '{"lv":7}', 'other', 'cb')}, left=3000, linked=True, uid=B, extra={**pasts(B), 'rc_inv_ca': 'y' * 30000})
    for code in (402, 429, 540, 503):
        case(b, f'自動恢復{code}', code, recover('', 45), {A: cloud(5, '{"lv":3}')})
    for kind in ('online', 'front', 'button'):
        case(b, f'立即恢復{kind}', 540, recover(kind, 5), {A: cloud(5, '{"lv":3}')})
    case(b, '照伺服器等待時間429', 429, recover('', 25, 15), {A: cloud(5, '{"lv":3}')})
    old = {'rc_grow': '{"lv":8}'}
    case(b, '重創看不到雲端', 'up', recreate_blocked, {A: cloud(5, '{"lv":8}')}, left=3000, rest=503, extra=old)
    for pick in ('new', 'cloud'):
        case(b, f'故障中重創選{pick}', 'up', recreate_outage(pick), {A: cloud(5, '{"lv":8}')}, left=3000, rest=503, extra=old, page='bare.html')
    case(b, '重創後回應掉了', 'up', recreate_lost_reply, {A: cloud(5, '{"lv":8}')}, left=3000, extra=old, page='bare.html')
    case(b, '重創後雲端又變', 'up', recreate_moved, {A: cloud(5, '{"lv":8}')}, left=3000, extra=old, page='bare.html')
    case(b, '狀態不明', 'odd', unknown, {A: cloud(5, '{"lv":3}')})
    case(b, '重創直接進創角', 'up', direct_cc, {A: cloud(5, '{"lv":8}')}, left=3000, rest=503, extra=old, page='index.html?cc&')
    case(b, '重創送出前再驗', 'up', confirm_new, {A: cloud(5, '{"lv":8}')}, left=3000, extra=old, page='bare.html')
    first = {'mp_svh': None, 'mp_svo': A}
    case(b, '弱網首次升級後補送', 'up', weak_first(False), {A: cloud(5, '{"lv":3}')}, left=3000, rest=503, extra=first, page='bare.html')
    case(b, '弱網首次升級遇到別台較新', 'up', weak_first(True), {A: cloud(9, '{"lv":5}', 'other')}, left=3000, rest=503, extra=first, page='bare.html')
    case(b, '真地圖創角與新版提示', 'up', real_map, {A: cloud(5, '{"lv":8}')}, left=3000, extra=old, build='a' * 12)
    b.close()
srv.shutdown()
if failed:
    sys.exit('沒過：' + '、'.join(failed))
