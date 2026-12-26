"""本機假後端＋正式 SDK、地圖標題及選單。安裝方式同 smoke.py，完全攔截外部請求。"""
import json, sys, threading, time
from base64 import urlsafe_b64encode
from functools import partial
from hashlib import sha256
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
import smoke

files = smoke.scripts()
srv = ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{srv.server_port}/map/index.html?mp=1&q=low'
guest, other = ['00000000-0000-4000-8000-00000000000'+i for i in '12']


def enc(b):
    return urlsafe_b64encode(b).decode().rstrip('=')


class Backend:
    def __init__(self):
        self.mode = 'link'
        self.tokens = {}
        self.reads = []
        self.logouts = []
        self.fail = False
        self.errors = []

    def session(self, uid, linked):
        profile = dict(full_name='艾柏', email='user@example.org')
        user = dict(id=uid, is_anonymous=not linked, identities=[
            dict(provider='google', identity_data=profile)] if linked else [])
        payload = dict(sub=uid, exp=int(time.time())+3600, role='authenticated')
        token = 'eyJhbGciOiJIUzI1NiJ9.'+enc(json.dumps(payload).encode())+'.dGVzdA'
        self.tokens[token] = uid
        return dict(user=user, access_token=token, refresh_token='fake', expires_in=3600, token_type='bearer')

    def route(self, r):
        req = r.request
        u = urlparse(req.url)
        if req.url in files:
            return r.fulfill(path=files[req.url], content_type='application/javascript')
        if u.hostname == '127.0.0.1':
            if u.path == '/map/index.html':
                # 讓測試直接掛載正式選單，省略地形與角色模型載入。
                html = (smoke.ROOT/'map/index.html').read_text()
                return r.fulfill(content_type='text/html; charset=utf-8', body=html.replace(
                    'const accountReady=', 'const accountReady=window.accountReady='))
            if u.path == '/map/mp/mp.js':
                # 保留正式存檔器，記下啟動當下的角色與共用 client 身分。
                mp = (smoke.ROOT/'map/mp/mp.js').read_text()
                return r.fulfill(content_type='application/javascript', body=mp+"""
                    import {sessionUserId as testUID} from '../../js/sb/client.js'
                    const testCID=localStorage.rc_cid
                    const probe=setInterval(()=>{
                      if (!RCMP.dbg().sv.ready) return
                      clearInterval(probe)
                      Object.assign(RCMP,{id:SV.uid,uid:testUID(),cid:testCID})
                    },20)
                """)
            return r.continue_()
        if not u.hostname.endswith('.supabase.co'):
            return r.abort()
        headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
                   'access-control-allow-methods': 'GET,POST,OPTIONS'}
        def reply(obj, status=200):
            return r.fulfill(status=status, headers=headers, json=obj)
        if req.method == 'OPTIONS':
            return reply({})
        uid = self.tokens.get(req.headers.get('authorization', '')[7:])
        if u.path == '/return':
            return r.fulfill(content_type='text/html', body=f'<script>location.replace("{url}#error=access_denied&error_code=identity_already_exists")</script>')
        if u.path.endswith('/signup'):
            return reply(self.session(guest, False))
        if u.path.endswith('/authorize'):
            q = parse_qs(u.query)
            assert q['provider'] == ['google'] and q['code_challenge_method'][0].lower() == 's256'
            assert q.get('prompt') == ['select_account'], q   # 12-17 多個 Google 帳號：每次都顯示帳號選擇
            self.challenge = q['code_challenge'][0]
            dest = q['redirect_to'][0]
            assert dest == url
            if '/identities/' in u.path:
                assert uid == guest
                if self.mode == 'conflict':
                    return reply(dict(url='https://fake.supabase.co/return'))
                return reply(dict(url=dest+'&code=bind'))
            dest += '&error=access_denied' if self.mode == 'deny' else '&code=login'
            return r.fulfill(status=302, headers={'location': dest})
        if u.path.endswith('/token'):
            body = req.post_data_json
            assert u.query == 'grant_type=pkce'
            assert enc(sha256(body['code_verifier'].encode()).digest()) == self.challenge
            return reply(self.session(guest if body['auth_code'] == 'bind' else other, True))
        if u.path.endswith('/logout'):
            self.logouts.append(uid)
            return r.fulfill(status=204, headers=headers)
        if u.path.endswith(('/rpc/player_update','/rpc/player_set','/rpc/player_save_v')):
            body = req.post_data_json
            snap = (body.get('p_patch') or body.get('p_data') or {}).get('map1')
            if uid == other and snap:
                assert snap.get('cid') != 'local' and 'rc_inv_local' not in snap['ls']
            return reply(dict(ok=True))
        if u.path.endswith('/rpc/social'):
            # 此情境未安裝選配的好友表，只應出現登入時的狀態查詢。
            assert req.post_data_json['p']['op'] == 'state'
            return reply(dict(code='PGRST202', message='social unavailable'), 404)
        if u.path.endswith('/rpc/player_get'):
            if uid == guest:
                return reply({})
            self.reads.append(uid)
            if self.fail:
                return reply(dict(message='暫停讀取'), 403)
            if self.mode == 'empty':
                return reply({})
            return reply(dict(map1=dict(v=2, t=10, sv=5, cid='cloud', ls=dict(
                rc_name='雲端', rc_cid='cloud', rc_look='e30=', rc_grow='{}',
                rc_inv_cloud='{"swords":["steel"],"style":"steel","ld":7}', rc_qual='mid',
                rc_hotbar_cloud='[null]', rc_tut='{"version":1,"done":["risk"]}',
                rc_quest_act1_cloud='{"quest":"02"}',rc_hotbar_old='不應讀回',rc_party='不應讀回')),
                map1pos=dict(X=520, Y=221, t=12, sv=5, cid='cloud')))
        self.errors.append(u.path)
        return reply({}, 400)


def play(b, mode):
    api = Backend()
    api.mode = mode
    ctx = b.new_context()
    ctx.route('**/*', api.route)
    p = ctx.new_page()
    p.set_default_timeout(12000)
    p.on('pageerror', lambda e: api.errors.append(str(e)))

    def wait_status(text):
        # OAuth 回跳時新文件可能還沒解析到 #accountStatus。等同一頁的提示與存檔器都就緒。
        p.wait_for_function(
            "text => window.RCMP?.id && document.getElementById('accountStatus')?.textContent.includes(text)",
            arg=text,
        )

    try:
        p.goto(url, wait_until='domcontentloaded')
        p.wait_for_function('window.RCMP?.id && !bStart.disabled')
        assert p.inner_text('#bStart') == '開始試玩（訪客）'
        assert '遊戲選單綁定 Google' in p.inner_text('#accountStatus')
        assert p.evaluate('RCMP.uid') == guest
        p.evaluate('''Object.assign(localStorage,{
            rc_hotbar_local:'[{"id":"cleave","t":"sk"}]',rc_tut:'{"version":1,"ready":["risk"]}',
            rc_qual:'high',rc_quest_act1_local:'{"quest":"01"}'
        })''')
        if mode == 'empty':
            p.evaluate("Object.assign(localStorage,{rc_cid:'old',rc_name:'旅人',rc_look:'e30=',mp_sv:'90'})")
            p.evaluate('id=>localStorage.mp_uid=id', guest)
            p.click('#googleLogin')
            p.click('#accountChoice [value=switch]')
            p.wait_for_function("!window.RCMP?.cid && window.RCMP?.id===" + json.dumps(other))
            assert p.evaluate("!localStorage.rc_name && localStorage.mp_sv!=='90' && !localStorage.rc_cid")
            assert p.evaluate('id=>localStorage.mp_uid!==id', guest)
            assert p.inner_text('#bStart') == '開始冒險'
            assert p.evaluate("!localStorage.rc_tut && !localStorage.rc_hotbar_local && !localStorage.rc_quest_act1_local && !localStorage.rc_qual")
        elif mode in ('deny','login'):
            p.click('#googleLogin')
        else:
            p.evaluate("""async()=>{
                Object.assign(localStorage,{rc_name:'旅人',rc_cid:'local',rc_look:'e30=',rc_inv_local:'背包',mp_saveT:'999'})
                const {settingsUI}=await import('./dev/game/settings_ui.mjs')
                settingsUI({account:await accountReady,refresh:()=>{},quality:()=>'low'})
                document.querySelector('#rcSettings').showModal()
            }""")
            if mode == 'link':
                p.evaluate('window.realSave=RCMP.save;RCMP.save=async()=>false')
                p.click('#linkGoogle')
                p.wait_for_function("accountMenu.textContent.includes('尚未存好')")
                p.evaluate('RCMP.save=window.realSave')
            p.click('#linkGoogle')
        if mode == 'link':
            wait_status('綁定完成')
            assert p.evaluate('[RCMP.uid,RCMP.cid]') == [guest,'local'] and not api.reads
            assert p.evaluate("JSON.parse(localStorage.rc_tut).ready[0]==='risk' && JSON.parse(localStorage.rc_hotbar_local)[0].id==='cleave' && localStorage.rc_qual==='high' && localStorage.rc_quest_act1_local")
        if mode == 'deny':
            wait_status('未完成 Google 登入')
            assert p.evaluate('RCMP.uid') == guest and not api.reads
        if mode == 'conflict':
            p.click('#accountChoice [value=cancel]')
            wait_status('已取消切換')
            assert p.evaluate('[RCMP.uid,RCMP.cid]') == [guest,'local'] and not api.reads
            p.evaluate("""async()=>{
                const {settingsUI}=await import('./dev/game/settings_ui.mjs')
                settingsUI({account:await accountReady,refresh:()=>{},quality:()=>'low'})
                document.querySelector('#rcSettings').showModal()
            }""")
            api.fail = True
            p.click('#linkGoogle')
            p.click('#accountChoice [value=switch]')
            p.wait_for_selector('#accountRetry')
            # 12-23 讀不到雲端角色也要進得了遊戲：可以先玩這台的角色。還在標題時讀到了就自己換過去，不用按重試
            assert p.evaluate('!window.RCMP && !bStart.disabled && localStorage.rc_cid==="local"')
            api.fail = False
        if mode in ('login','conflict'):
            p.wait_for_function('window.RCMP?.cid==="cloud"')
            assert p.evaluate('[RCMP.uid,RCMP.id]') == [other,other]
            assert p.evaluate('''!localStorage.rc_hotbar_old && !localStorage.rc_hotbar_local &&
                !localStorage.rc_party && !localStorage.rc_quest_act1_local &&
                localStorage.rc_hotbar_cloud==='[null]' && localStorage.rc_qual==='mid' &&
                JSON.parse(localStorage.rc_inv_cloud).style==='steel' &&
                JSON.parse(localStorage.rc_tut).done[0]==='risk' && localStorage.rc_quest_act1_cloud''')
            assert api.reads and set(api.reads) == {other}
            assert p.evaluate('!localStorage.rc_inv_local && JSON.parse(localStorage.mp_pos).X===520')
            if mode == 'conflict':
                assert p.evaluate("id=>JSON.parse(localStorage['realm.map.local.'+id]).rc_inv_local", guest) == '背包'
        if mode in ('login','conflict'):
            assert p.evaluate("RCMP.save()")
        if mode != 'deny':
            status = p.inner_text('#accountStatus')
            assert p.locator('#googleLogin').is_hidden()
            assert '艾柏' in status and 'u•••@example.org' in status and 'user@' not in status
        if mode == 'login':
            # 12-17 製作人：要能登出。登出後這個瀏覽器回到訪客，帳號角色留在雲端
            assert p.locator('#googleLogout').is_visible()
            # 存不到雲端＋備份空間不足：要再確認一次，取消就完全維持原狀
            p.evaluate("""()=>{window.realSave=RCMP.save;RCMP.save=async()=>false;const put=Storage.prototype.setItem;window.realPut=put;
              Storage.prototype.setItem=function(k,v){if(String(k).startsWith('v020/realm.map.local.'))throw new DOMException('full','QuotaExceededError');return put.call(this,k,v)}}""")
            p.click('#googleLogout')
            p.click('#accountChoice [value=switch]')
            p.wait_for_function("accountChoice.open && accountChoice.querySelector('p').textContent.includes('沒有空間備份')")
            p.click('#accountChoice [value=cancel]')
            wait_status('已取消登出')
            assert p.evaluate("localStorage.rc_cid==='cloud' && !localStorage['realm.map.signout'] && !googleLogout.disabled")
            p.evaluate("()=>{RCMP.save=window.realSave;Storage.prototype.setItem=window.realPut}")
            p.evaluate("addEventListener('pagehide',()=>localStorage.setItem('mp_pos','{\"X\":1,\"Y\":1}'))")
            p.click('#googleLogout')
            p.click('#accountChoice [value=switch]')
            p.wait_for_function("window.RCMP?.id && !bStart.disabled && !document.querySelector('#googleLogin').hidden", timeout=20000)
            assert p.evaluate("!localStorage.rc_hotbar_cloud && !localStorage.rc_inv_cloud && !localStorage.rc_tut && !localStorage.rc_quest_act1_cloud && !localStorage.rc_qual")
            assert p.evaluate("uid=>JSON.parse(localStorage['realm.map.local.'+uid]).rc_hotbar_cloud==='[null]'", other)
            assert api.logouts == [other], api.logouts
            assert p.evaluate('RCMP.uid') == guest
            assert p.inner_text('#bStart') == '開始試玩（訪客）'
            assert p.locator('#googleLogout').is_hidden()
            assert p.evaluate("id=>JSON.parse(localStorage['realm.map.local.'+id]).rc_cid", other) == 'cloud'
            assert p.evaluate("!localStorage['realm.map.signout'] && (!localStorage.mp_pos || JSON.parse(localStorage.mp_pos).X!==1)")
            assert p.evaluate("!localStorage.rc_name && !localStorage.rc_cid && !localStorage['realm.map.owner'] || localStorage['realm.map.owner']===" + json.dumps(guest))
        assert p.url == url and not api.errors, (p.url, api.errors)
        print('通過', mode, flush=True)
    except Exception:
        print(p.url, api.errors, p.locator('#accountStatus').text_content(timeout=1500))
        raise
    finally:
        ctx.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'), args=[
        '--enable-unsafe-swiftshader', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1'])   # 離頁補送不經過攔截，用不通的代理保證不會連到正式站
    for case in ['link','deny','login','empty','conflict']:
        play(browser, case)
    browser.close()
srv.shutdown()
