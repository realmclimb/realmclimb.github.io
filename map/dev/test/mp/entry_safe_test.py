"""進不了遊戲的三條路（12-23）：帳號程式載不到、舊訪客憑證失效、登入了卻讀不到雲端角色。正式的首頁、account.mjs、mp.js、save.js、登入元件，後端是本機假的。
在儲存庫根目錄執行 python3 map/dev/test/mp/entry_safe_test.py [截圖目錄]。ONLY=甲,乙 只跑名稱含這些文字的案例。
按下開始之後不建地圖（省時間），改放一個假的地圖接口；真的地圖走一遍見 entry_safe_map.py。"""
import copy, json, os, sys, threading, time, traceback
from base64 import urlsafe_b64decode, urlsafe_b64encode
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import urlparse
from uuid import uuid4
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
import smoke

A, B, N = ['00000000-0000-4000-8000-00000000000' + i for i in '123']   # 甲：這台原本的訪客；乙：Google 帳號；丙：新建立的訪客
AUTH, KEPT = 'dengjie-sb-auth', 'realm.map.auth'
CUT = " await titleGate(()=>{"
HOST = "window.__mpHost={catOn:{},P:{X:500,Y:220,y:0,head:0},hero:null,ccMode:false,ccNew:false,teleport(){},walkTop:()=>0};window.entered=1;return\n"


def session(uid, left=3000, linked=False, login=None):
    """login＝這一次登入的代號（正式憑證也有）；不給就算一次新的登入。"""
    enc = lambda o: urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
    exp = int(time.time()) + left
    token = enc(dict(alg='HS256')) + '.' + enc(dict(sub=uid, exp=exp, role='authenticated', session_id=login or uuid4().hex)) + '.dGVzdA'
    user = dict(id=uid, aud='authenticated', is_anonymous=not linked, app_metadata={}, user_metadata={},
                identities=[dict(provider='google', identity_data=dict(full_name='艾柏', email='u@example.org'))] if linked else [])
    return dict(access_token=token, refresh_token='r-' + uid, expires_at=exp, expires_in=3600, token_type='bearer', user=user)


def cloud(sv, lv, dev='pc', cid='ca', name='旅人'):
    return dict(map1=dict(v=2, sv=sv, t=sv, dev=dev, cid=cid, ls=dict(rc_cid=cid, rc_name=name, rc_look='e30=', rc_grow=json.dumps(dict(lv=lv), separators=(',', ':')))))


class Backend:
    """acc：帳號程式 ok／404／html（缺檔時伺服器回首頁）。auth：登入服務 up／down／gone（憑證作廢）／數字（回那個狀態碼）。cut：只切斷讀雲端角色。"""
    def __init__(self, acc='ok', auth='up', cut=False, rows=None):
        self.acc, self.auth, self.cut, self.rows = acc, auth, cut, copy.deepcopy(rows or {})   # 每個案例各自一份雲端
        self.signups, self.writes, self.errors, self.seen, self.real = 0, [], [], [], False
        self.files = smoke.scripts()

    def route(self, r):
        q, u = r.request, urlparse(r.request.url)
        if q.url in self.files:
            return r.fulfill(path=self.files[q.url], content_type='application/javascript')
        if u.hostname == '127.0.0.1':
            self.seen.append(u.path + ('?' + u.query if u.query else ''))
            if u.path.endswith('/mp/account.mjs') and self.acc != 'ok':
                return r.fulfill(status=404, body='') if self.acc == 404 else r.fulfill(body='<!doctype html>', content_type='text/html')
            if u.path.endswith('/map/index.html') and not self.real:
                html = (smoke.ROOT / 'map/index.html').read_text(encoding='utf-8')
                assert html.count(CUT) == 1
                return r.fulfill(body=html.replace(CUT, ' await titleGate(()=>{});' + HOST + CUT), content_type='text/html; charset=utf-8')
            return r.continue_()
        if not (u.hostname or '').endswith('.supabase.co') or self.auth == 'down':
            return r.abort()
        head = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS'}
        reply = lambda o, s=200: r.fulfill(status=s, headers=head, json=o)
        if q.method == 'OPTIONS':
            return reply({})
        if u.path.endswith('/signup'):
            self.signups += 1
            return reply(session(N))
        if u.path.endswith('/logout'):
            return r.fulfill(status=204, headers=head)
        if u.path.endswith('/token'):
            if self.auth == 'gone':
                return reply(dict(code=400, error_code='refresh_token_not_found', msg='Invalid Refresh Token: Refresh Token Not Found'), 400)
            if isinstance(self.auth, int):
                return reply(dict(message='稍後再試'), self.auth)
            uid = q.post_data_json['refresh_token'][2:]
            return reply(session(uid, 3600, uid == B))
        part = q.headers.get('authorization', '').split('.')
        uid = json.loads(urlsafe_b64decode(part[1] + '=='))['sub'] if len(part) == 3 else ''
        row = self.rows.get(uid)
        if u.path.endswith('/rpc/player_get'):
            return r.abort() if self.cut else reply(row)
        if u.path.endswith('/rpc/player_save_v'):
            b = q.post_data_json
            old = (row or {}).get('map1', {})
            if b.get('p_sv') and old.get('sv', 0) > b['p_base'] and old.get('dev') != b['p_dev']:   # 和 save_version.sql 相同
                return reply(dict(ok=False, sv=old['sv'], dev=old['dev'], t=1))
            if b.get('p_sv') and old.get('sv', 0) >= b['p_sv']:
                return reply(dict(ok=True, stale=True, sv=old['sv'], pos=False))
            if b.get('p_sv'):
                self.rows.setdefault(uid, {}).update(b['p_patch'])
                self.writes.append((uid, b['p_sv'], b['p_base'], b['p_patch']['map1']['ls'].get('rc_grow')))
            return reply(dict(ok=True))
        if '/rpc/hidden' in u.path:
            return reply(dict(result='ok'))
        self.errors.append(u.path)
        return reply({}, 400)


HERO = {'rc_cid': 'ca', 'rc_name': '旅人', 'rc_look': 'e30=', 'rc_grow': '{"lv":3}'}
MINE = {**HERO, 'realm.map.owner': A, 'mp_uid': A, 'mp_sv': '5', 'mp_svc': '5', 'mp_svh': 'old', 'dengjie-device': 'pc'}
shots = Path(sys.argv[1]) if len(sys.argv) > 1 and __name__ == '__main__' else None
failed = []


def case(b, url, name, api, data, run, sess=None):
    if not any(k in name for k in os.getenv('ONLY', '').split(',')):
        return
    ctx = b.new_context(viewport=dict(width=1280, height=720))
    ctx.route('**/*', api.route)
    p = ctx.new_page()
    p.set_default_timeout(30000)
    p.on('pageerror', lambda e: api.errors.append(str(e)))
    p.add_init_script("window.backs=0;addEventListener('rc:entry-back',()=>window.backs++)")
    p.goto(url.replace('index.html', 'privacy.html'))
    p.evaluate('d=>{for(const k in d)localStorage[k]=d[k]}', {**data, **({AUTH: json.dumps(sess)} if sess else {})})
    if data.get('mp_svh') == '沒動過':   # 內容和上次存檔一樣：照存檔程式的算法記下雜湊
        p.evaluate("""()=>{const o={};for(const k of ['rc_cid','rc_grow','rc_look','rc_name'])o[k]=localStorage[k];const s=JSON.stringify(o)
          let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)}localStorage.mp_svh=(h>>>0).toString(36)}""")
    try:
        t = time.time()
        p.goto(url, wait_until='domcontentloaded')
        run(p, api)
        assert not api.errors, api.errors
        print(f'通過 {name}（{time.time() - t:.1f} 秒）', flush=True)
    except Exception:
        print('失敗', name, '｜', p.evaluate("[accountStatus.textContent,bStart.textContent,bStart.disabled,window.RCMP?.dbg().sv]"), api.writes, api.signups, api.errors, flush=True)
        traceback.print_exc(limit=-5)
        failed.append(name)
    finally:
        if shots:
            shots.mkdir(parents=True, exist_ok=True)
            p.screenshot(path=str(shots / f'{name}.jpg'), type='jpeg', quality=80)
        ctx.close()


status = lambda p: p.inner_text('#accountStatus')
get = lambda p, k: p.evaluate('k=>localStorage.getItem(k)', k)
can = lambda p: p.wait_for_function('!bStart.disabled&&!!bStart.onclick')
synced = lambda p, ms=30000: p.wait_for_function('window.RCMP&&RCMP.dbg().sv.ready&&RCMP.saver.state==="synced"', timeout=ms)
# 補送：第一次寫入就是原主、依據雲端第 5 版、內容是四級。版本號只要更大（開頁後就有進度時，save.js 會多跳一號）
caught_up = lambda api: bool(api.writes) and api.writes[0][0] == A and api.writes[0][1] > 5 and api.writes[0][2:] == (5, '{"lv":4}')
back = lambda p: p.evaluate("dispatchEvent(new Event('online'))")


def shot(p, name):
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
        p.wait_for_timeout(300)
        p.screenshot(path=str(shots / f'{name}.jpg'), type='jpeg', quality=88)


def play(p, label):
    can(p)
    assert p.inner_text('#bStart') == label, p.inner_text('#bStart')
    p.click('#bStart')
    p.wait_for_function('window.entered&&window.RCMP')


def level4(p):
    p.evaluate("""()=>{localStorage.rc_grow='{"lv":4}';dispatchEvent(new CustomEvent('rc:level'))}""")
    p.wait_for_timeout(300)
    assert p.evaluate('RCMP.writable')


def lost_new(p, api):
    """帳號程式一直載不到、第一次來的人：能進創角；身分照平常由存檔程式建立一個，新角色存到那裡。"""
    can(p)
    shot(p, '標題_第一次來_帳號程式載不到')
    play(p, '開始試玩（訪客）')
    assert p.evaluate("document.body.classList.contains('ccm')")
    p.evaluate("()=>{Object.assign(localStorage,{rc_cid:'cn',rc_name:'新人',rc_look:'e30='});__mpHost.ccNew=true;document.body.classList.remove('ccm')}")
    synced(p)
    assert api.signups == 1 and get(p, 'mp_uid') == N and list(api.rows) == [N] and api.rows[N]['map1']['cid'] == 'cn', api.writes


def lost_same(p, api):
    """帳號程式一直載不到、登入的就是原主：先玩，雲端與多人在原地接上。"""
    can(p)
    assert p.locator('#bNew').is_hidden() and '自動重試' in status(p)
    shot(p, '標題_老玩家_帳號程式載不到')
    play(p, '繼續冒險')
    p.wait_for_function('RCMP.dbg().sv.ready&&!window.RC_ENTRY&&window.__mpRoom')
    level4(p)
    synced(p)
    assert api.writes[-1][0] == A and api.writes[-1][3] == '{"lv":4}' and api.writes[0][2] == 5 and not api.signups, api.writes


def lost_offline(newer):
    def run(p, api):
        play(p, '繼續冒險')
        level4(p)
        p.wait_for_timeout(3000)
        assert p.evaluate('RCMP.saver.state') == 'offline' and not api.writes and '已接上' not in p.evaluate('accountStatus.textContent')
        api.auth = 'up'
        back(p)
        if newer:
            p.wait_for_selector('#mpAsk')
            assert '兩邊的進度不一樣' in p.inner_text('#mpAsk')
            p.wait_for_timeout(1500)
            assert not api.writes and api.rows[A]['map1']['sv'] == 9 and get(p, 'rc_grow') == '{"lv":4}'
        else:
            synced(p)
            assert caught_up(api) and '已接上' in p.evaluate('accountStatus.textContent'), api.writes
        assert not api.signups
    return run


def lost_newer_only(p, api):
    """這台沒玩過、別台玩到八級：接上後讀回雲端，不能用三級蓋過去。"""
    play(p, '繼續冒險')
    p.wait_for_function("""localStorage.rc_grow==='{"lv":8}'""")
    can(p)
    p.wait_for_timeout(1500)
    assert all(w[3] == '{"lv":8}' for w in api.writes) and api.rows[A]['map1']['ls']['rc_grow'] == '{"lv":8}', api.writes


def never(p, api, wait=9000):
    """先玩本機：玩到四級，乙和甲的雲端都沒有被寫，也沒有建立新身分。"""
    rows = json.dumps(api.rows)
    play(p, '繼續冒險')
    level4(p)
    back(p)
    p.wait_for_timeout(wait)
    assert not api.writes and not api.signups and json.dumps(api.rows) == rows
    assert get(p, 'rc_grow') == '{"lv":4}' and p.evaluate('!!window.RC_ENTRY&&!window.__mpRoom&&RCMP.writable')
    # 另一個分頁剛換了主人、通知還沒到：這一頁當下就不能再寫
    assert p.evaluate("()=>{const k='realm.map.owner',o=localStorage[k];localStorage[k]='別人';const w=RCMP.writable;o===undefined?localStorage.removeItem(k):localStorage[k]=o;return w}") is False


def lost_blank(p, api):
    """登入中、這台沒有角色：不能讓他建立空白角色；檔案回來就自動讀到雲端角色。"""
    p.wait_for_selector('#accountRetry')
    p.wait_for_timeout(2500)
    assert p.is_disabled('#bStart') and '自動重試' in status(p)
    shot(p, '標題_登入中沒有角色')
    api.acc = 'ok'
    can(p)
    assert get(p, 'rc_name') == '雲端' and '雲端' in p.inner_text('#ttlS') and p.locator('#accountRetry').is_hidden() and not api.signups


def lost_moment(p, api):
    """缺檔時伺服器回的是首頁內容；檔案回來後不用玩家動手。"""
    p.wait_for_selector('#accountRetry')
    api.acc = 'ok'
    p.wait_for_function('window.RCMP&&!RCMP.off&&!window.RC_ENTRY', timeout=40000)
    synced(p)
    assert p.locator('#accountRetry').is_hidden() and p.inner_text('#bStart') == '繼續冒險' and p.locator('#bNew').is_visible()
    urls = [s for s in api.seen if '/mp/account.mjs' in s]
    assert any('again=' in s for s in urls), urls


def cut_play(old):
    def run(p, api):
        can(p)
        assert '不會混進帳號' in status(p) and '旅人' in p.inner_text('#ttlS')
        shot(p, '標題_登入了讀不到雲端角色')
        never(p, api, 3000)
        api.cut = False
        back(p)
        p.wait_for_function('window.backs===1')
        p.wait_for_timeout(2000)
        assert not api.writes and get(p, 'rc_grow') == '{"lv":4}'   # 遊戲中不換資料，只提醒
        p.reload(wait_until='domcontentloaded')
        can(p)
        assert get(p, 'rc_name') == '雲端' and get(p, 'realm.map.owner') == B
        kept = json.loads(get(p, 'realm.map.local.' + old))
        assert kept['rc_grow'] == '{"lv":4}' and kept['rc_name'] == '旅人'
        synced(p)
        assert all(w[0] == B and w[3] == '{"lv":8}' for w in api.writes) and not api.signups, api.writes
    return run


def cut_title(p, api):
    can(p)
    p.wait_for_timeout(500)
    api.cut = False
    p.wait_for_function("localStorage.rc_name==='雲端'&&window.RCMP", timeout=30000)
    assert '雲端' in p.inner_text('#ttlS') and '艾柏' in status(p) and json.loads(get(p, 'realm.map.local.' + A))['rc_name'] == '旅人'


def dead(p, api):
    can(p)
    assert '登入已失效' in status(p) and '繼續玩' in status(p) and p.locator('#googleLogin').is_visible() and p.locator('#bNew').is_hidden()
    shot(p, '標題_舊訪客憑證失效')
    p.click('#googleLogin')
    assert '備份' in p.inner_text('#accountChoice')
    p.click('#accountChoice [value=cancel]')
    never(p, api)
    p.reload(wait_until='domcontentloaded')
    can(p)
    assert get(p, 'rc_grow') == '{"lv":4}' and p.inner_text('#bStart') == '繼續冒險' and not api.signups


def busy(p, api):
    """服務忙，元件把訪客唯一的憑證刪了：先玩；恢復後同一頁接上，四級補上去。"""
    play(p, '繼續冒險')
    level4(p)
    assert get(p, AUTH) is None and json.loads(get(p, KEPT))['user']['id'] == A
    api.auth = 'up'
    synced(p, 100000)
    assert caught_up(api) and not api.signups and get(p, KEPT) is None, api.writes
    assert json.loads(get(p, AUTH))['user']['id'] == A


def dead_blank(p, api):
    """只開過標題、憑證失效的訪客：從頭開始，不沿用舊身分。"""
    can(p)
    assert p.inner_text('#bStart') == '開始試玩（訪客）'
    p.wait_for_function('localStorage.mp_uid', timeout=30000)
    assert get(p, 'mp_uid') == N and api.signups == 1


def sign_in(p, uid):
    """換成另一個 Google 帳號登入後重新開頁（跳去 Google 的那一段由 account_test.py 驗）。"""
    p.goto(p.url.split('/map/')[0] + '/map/privacy.html')
    p.evaluate('([k,s])=>localStorage.setItem(k,s)', [AUTH, json.dumps(session(uid, linked=True))])
    p.goto(p.url.replace('privacy.html', 'index.html?mp=1&q=low'), wait_until='domcontentloaded')


def swap_back(way):
    def run(p, api):
        """甲三級上雲、離線玩到四級 → 換到乙（或登出）→ 回甲：接四級並補存，乙的雲端不受影響；再換一次也不會倒退。"""
        play(p, '繼續冒險')
        level4(p)
        p.wait_for_timeout(1000)
        assert not api.writes
        if way == 'logout':
            p.reload(wait_until='domcontentloaded')
            can(p)
            p.click('#googleLogout')
            p.click('#accountChoice [value=switch]')
            p.wait_for_function("window.RCMP&&!localStorage.rc_name&&!bStart.disabled&&!localStorage['realm.map.signout']", timeout=40000)
        api.cut = False
        for turn in range(2):
            sign_in(p, B)
            can(p)
            assert get(p, 'rc_name') == '雲端' and json.loads(get(p, 'realm.map.local.' + A))['rc_grow'] == '{"lv":4}'
            synced(p)
            sign_in(p, A)
            can(p)
            assert get(p, 'rc_grow') == '{"lv":4}' and get(p, 'rc_name') == '旅人'
            synced(p)
            mine = [w for w in api.writes if w[0] == A]
            assert mine[0][2:] == (5, '{"lv":4}') and all(w[3] == '{"lv":4}' for w in mine), api.writes
            assert api.rows[A]['map1']['ls']['rc_grow'] == '{"lv":4}' and api.rows[B]['map1']['ls']['rc_grow'] == '{"lv":8}'
            assert p.locator('#mpAsk').count() == 0
    return run


def swap_fork(p, api):
    """別台把甲玩到六級、這台備份是四級：看到兩邊才選。取消時三份都不動；選這台的之後不再問第二次。"""
    p.wait_for_selector('#accountChoice[open]')
    text = p.inner_text('#accountChoice')
    assert '6 級' in text and '4 級' in text and '備份' in text, text
    shot(p, '標題_兩邊各有新進度')
    rows, slot = json.dumps(api.rows), get(p, 'realm.map.local.' + A)
    p.keyboard.press('Escape')
    p.wait_for_function("accountStatus.textContent.includes('還沒選擇')")
    p.wait_for_timeout(9500)
    assert p.inner_text('#bStart') == '選擇進度' and not p.evaluate('!!window.RCMP') and not p.evaluate('!!window.entered')
    shot(p, '標題_還沒選擇')
    assert not api.writes and json.dumps(api.rows) == rows and get(p, 'realm.map.local.' + A) == slot and get(p, 'rc_name') == '雲端'
    p.click('#bStart')
    p.click('#accountChoice button:has-text("這台電腦")')
    can(p)
    synced(p)
    assert get(p, 'rc_grow') == '{"lv":4}' and api.writes[0][0] == A and api.writes[0][2:] == (7, '{"lv":4}'), api.writes
    assert p.locator('#mpAsk').count() == 0 and ['{"lv":6}', '{"lv":4}'] == [json.loads(x['raw'])['rc_grow'] for x in json.loads(get(p, 'realm.map.past.' + A))]


FUSE = """(()=>{const n=sessionStorage.getItem('fuse');if(n===null)return;sessionStorage.removeItem('fuse');let left=+n;window.cut=false
for(const f of ['setItem','removeItem']){const old=Storage.prototype[f];Storage.prototype[f]=function(...a){if(this===localStorage&&left--<=0){window.cut=true;throw Error('分頁已關閉')}return old.apply(this,a)}}})()"""


def odd_backup(p, api):
    """讀不懂的備份：選擇視窗看得到、按不下去；選雲端之後原字串還在。"""
    raw = get(p, 'realm.map.local.' + A)
    p.wait_for_selector('#accountChoice[open]')
    b = p.locator('#accountChoice button:has-text("讀不出來")')
    assert b.is_visible() and b.is_disabled()
    shot(p, '標題_讀不懂的備份')
    p.click('#accountChoice button:has-text("雲端")')
    can(p)
    synced(p)
    assert get(p, 'rc_grow') == '{"lv":3}' and json.loads(get(p, 'realm.map.past.' + A))[0]['raw'] == raw and all('[object' not in str(w) for w in api.writes)


def cut_logout(p, api):
    """登出清除、換帳號寫入，做到第幾步分頁就被關掉：重開、再登入甲，四級都接得上。真的瀏覽器儲存空間。"""
    p.add_init_script(FUSE)
    cuts = 0
    for way in ('logout', 'switch'):
        for n in (0, 1, 2, 3, 4, 6, 9, 12, 15):
            api.rows, api.writes = {A: cloud(5, 3), B: cloud(9, 8, 'x', 'cb', '雲端')}, []
            p.goto(p.url.split('/map/')[0] + '/map/privacy.html')
            extra = {'realm.map.signout': A + '#old'} if way == 'logout' else {}
            p.evaluate("([d,n])=>{localStorage.clear();for(const k in d)localStorage[k]=d[k];sessionStorage.fuse=n}",
                       [{**MINE, 'rc_grow': '{"lv":4}', 'rc_inv_ca': '背包', AUTH: json.dumps(session(A if way == 'logout' else B, linked=True, login='old')), **extra}, n])
            home = p.url.replace('privacy.html', 'index.html?mp=1&q=low')
            p.goto(home, wait_until='domcontentloaded')
            p.wait_for_function('window.cut||!bStart.disabled')
            p.wait_for_timeout(400)
            cuts += p.evaluate('!!window.cut')
            api.errors.clear()   # 被切斷的那一頁當然會出錯
            sign_in(p, A)
            can(p)
            assert get(p, 'rc_grow') == '{"lv":4}' and get(p, 'rc_inv_ca') == '背包', (way, n, get(p, 'rc_grow'))
            synced(p)
            assert api.rows[A]['map1']['ls']['rc_grow'] == '{"lv":4}' and all(w[3] == '{"lv":4}' for w in api.writes if w[0] == A), (way, n, api.writes)
            assert not api.errors, api.errors
    assert cuts >= 16, cuts
    print('    真的切斷', cuts, '次', flush=True)


def usual(p, api):
    can(p)
    synced(p)
    assert not p.evaluate('window.RC_ENTRY') and p.locator('#bNew').is_visible() and p.locator('#accountRetry').is_hidden() and not api.signups
    assert not any('entry.mjs' in s or 'again=' in s for s in api.seen)


def main():
    srv = ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{srv.server_port}/map/index.html?mp=1&q=low'
    same, others = {A: cloud(5, 3)}, {A: cloud(5, 3), B: cloud(9, 8, 'x', 'cb', '雲端')}
    choice = 'id="localPlay"' in (smoke.ROOT / 'map/index.html').read_text(encoding='utf-8')   # 有「只存本機」按鈕的版本，憑證失效由 account_offline_test.py 驗
    google = session(B, linked=True)
    # 離頁補送不經過攔截，用不通的代理保證測試不會連到正式站
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1'])
        go = lambda name, api, data, run, sess=None: case(b, url, name, api, data, run, sess)
        go('一切正常', Backend(rows=dict(same)), MINE, usual, session(A))
        go('程式404_第一次來', Backend(404), {}, lost_new)
        go('程式404_原主原地接上', Backend(404, rows=dict(same)), MINE, lost_same, session(A))
        go('程式404_斷線玩到四級再恢復', Backend(404, 'down', rows=dict(same)), MINE, lost_offline(False), session(A))
        go('程式404_恢復時別台較新', Backend(404, 'down', rows={A: cloud(9, 8, 'x')}), MINE, lost_offline(True), session(A))
        go('程式404_這台沒玩過別台較新', Backend(404, rows={A: cloud(9, 8, 'x')}), {**MINE, 'mp_svh': '沒動過'}, lost_newer_only, session(A))
        go('程式404_登入的是別的帳號', Backend(404, rows=dict(others)), MINE, never, google)
        go('程式404_登入中沒有角色', Backend(404, rows=dict(others)), {}, lost_blank, google)
        go('程式缺檔回首頁_自己恢復', Backend('html', rows=dict(same)), MINE, lost_moment, session(A))
        go('讀不到雲端_先玩再恢復', Backend(cut=True, rows=dict(others)), MINE, cut_play(A), google)
        go('讀不到雲端_沒有主人記號', Backend(cut=True, rows=dict(others)), HERO, cut_play('guest'), google)
        go('讀不到雲端_標題自己恢復', Backend(cut=True, rows=dict(others)), MINE, cut_title, google)
        old = {k: v for k, v in MINE.items() if k != 'realm.map.owner'}
        go('換帳號_來回接得上', Backend(cut=True, rows=dict(others)), MINE, swap_back('switch'), session(A, linked=True))
        go('換帳號_登出再登入', Backend(cut=True, rows=dict(others)), MINE, swap_back('logout'), session(A, linked=True))
        there = {**{k: v for k, v in MINE.items() if k.startswith(('rc_', 'mp_'))}, 'rc_grow': '{"lv":4}'}
        go('換帳號_兩邊各有新進度', Backend(rows={A: cloud(7, 6, 'x'), B: others[B]}), {'rc_cid': 'cb', 'rc_name': '雲端', 'rc_look': 'e30=', 'rc_grow': '{"lv":8}', 'mp_sv': '9', 'mp_svc': '9',
            'realm.map.owner': B, 'mp_uid': B, 'realm.map.local.' + A: json.dumps(there)}, swap_fork, session(A, linked=True))
        go('換帳號_讀不懂的備份', Backend(rows=dict(others)), {'rc_cid': 'cb', 'rc_name': '雲端', 'rc_look': 'e30=', 'rc_grow': '{"lv":8}', 'realm.map.owner': B, 'mp_uid': B,
            'realm.map.local.' + A: json.dumps({**HERO, 'rc_grow': dict(lv=4)})}, odd_backup, session(A, linked=True))
        go('換帳號_做到一半關頁', Backend(rows=dict(others)), MINE, cut_logout, session(A, linked=True))
        if choice:
            go = lambda *a: None
        go('舊訪客憑證作廢', Backend(auth='gone', rows=dict(same)), old, dead, session(A, -600))
        go('舊訪客沒有憑證', Backend(rows=dict(same)), old, dead)
        go('舊訪客服務忙429', Backend(auth=429, rows=dict(same)), MINE, busy, session(A, -600))
        go('失效又沒有角色', Backend(auth='gone'), {'mp_uid': A, 'realm.map.owner': A, 'mp_sv': '1', 'mp_svc': '1'}, dead_blank, session(A, -600))
        b.close()
    srv.shutdown()
    if failed:
        sys.exit('沒過：' + '、'.join(failed))


if __name__ == '__main__':
    main()
