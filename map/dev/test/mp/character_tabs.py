"""共用角色面板與假中繼。環境同 avatar_test.py，參數為截圖目錄。"""
import base64
import json
import subprocess
import sys
import threading
import urllib.request
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from playwright.sync_api import sync_playwright
from avatar_test import HERE, PORT, URL, OUT, files, send, smoke

sys.path.insert(0, str(HERE.parent / 'perf'))
from quality import software_gl

def run(browser, port):
    errors = []
    p = browser.new_page(viewport={'width':1360, 'height':920})
    p.on('pageerror', lambda e: errors.append(e.stack))
    for src in files:
        p.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    p.route('**/test/fake-supabase/client.js', lambda r: r.fulfill(path=str(HERE/'fake_client.js'), content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='',content_type='text/css'))
    p.add_init_script("""localStorage.setItem('rc_name','渡口旅人');localStorage.setItem('rc_look',btoa('{"sex":"m"}'));localStorage.setItem('rc_cid','cos')""")
    base=f'http://127.0.0.1:{port}/map/index.html?go&q=low&mp=1&relay={URL}&sbfake=http://127.0.0.1:{PORT}&nopos'
    def enter(extra):
        p.goto(base+extra, wait_until='domcontentloaded')
        p.wait_for_function("""()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
            return d.heroActs?.Idle&&d.creaturesReady&&d.sceneryReady&&window.RCMP?.connected&&window.__inv&&window.__titles}""",
            polling=150, timeout=180000)
        p.evaluate("""()=>{const d=__dbg;window.peer=()=>Array.from(RCMP.remotes.values())[0]
            d.renderer.render=()=>{};d.teleport(470,254);d.frame(45);window.root=d.CCH.root()}""")
    enter('&cosmetic=demo&title=demo')
    # 示範持有不算，切到另一個已有正式紀錄的角色時，原本的查詢函式也要跟著切換。
    def check_switch():
        assert p.evaluate("""() => {
            const title=__titles.has, cosmetic=__cosmetics.has, cid=localStorage.rc_cid
            const b='test_switch_b'
            try {
                localStorage['rc_title_'+b]=JSON.stringify({own:['eighth']})
                localStorage['rc_inv_'+b]=JSON.stringify({ownedCosmetics:['tide_lamp']})
                localStorage.rc_cid=b
                if (!title('eighth') || !cosmetic('tide_lamp') || title('ferry') || cosmetic('ferry_hat')) return false
                localStorage.removeItem('rc_cid')
                return !title('eighth') && !cosmetic('tide_lamp')
            } finally {
                localStorage.rc_cid=cid
                localStorage.removeItem('rc_inv_'+b)
                localStorage.removeItem('rc_title_'+b)
            }
        }""")
    assert p.evaluate("__titles.api.has('letter') && __inv.INV.ownsCosmetic('ferry_hat') && !__titles.has('letter') && !__cosmetics.has('ferry_hat')")
    check_switch()
    assert p.evaluate("__titles.open() && !document.querySelector('#ttWin,.ttBtn')")
    p.locator('[data-eq=letter]').click()
    assert p.evaluate("""()=>document.activeElement.dataset.eq==='letter' &&
        document.querySelector('#heroTag').textContent.includes('《回信的人》') &&
        !window.__rcTitleOn && !localStorage.rc_title_cos""")
    assert p.evaluate('''()=>{
        const t=document.querySelector('#heroTag .rcTitle'),ink=t.querySelector('.rcTitleInk')
        return getComputedStyle(t).fontSize==='17px' && getComputedStyle(t).textShadow==='none' &&
           getComputedStyle(ink).filter.split('drop-shadow').length===4 &&
           document.querySelector('#chPanel').textContent.split('全服 5 人').length===3
    }''')
    p.set_viewport_size(dict(width=390,height=844))
    p.locator('#chPanel').screenshot(path=str(OUT/'mobile-title.png'))
    p.set_viewport_size(dict(width=1360,height=920))
    p.emulate_media(reduced_motion='reduce')
    assert p.evaluate("getComputedStyle(document.querySelector('#heroTag .glint'),'::after').animationName")== 'none'
    p.emulate_media(reduced_motion='no-preference')
    p.evaluate("__ui.charOpen('cosmetic')")
    original=p.evaluate("localStorage.rc_inv_cos || null")
    for slot in ['head','back','waist']:
        p.locator(f'[data-wear={slot}]').click()
    assert p.evaluate("localStorage.rc_inv_cos || null")==original
    p.locator('#chPanel').screenshot(path=str(OUT/'wear.png'))
    p.evaluate('__ui.charClose(true)')
    assert p.evaluate("!!root.getObjectByName('cosmetic_head')")
    print('示範頁通過')
    code=base64.b64encode(b'{"sex":"f","hair":8}').decode()
    with subprocess.Popen(['node', str(HERE/'bot.mjs'),URL,'漁人',code],stdin=subprocess.PIPE,
                          stdout=open(OUT/'presence.log','w'), text=True) as bot:
        try:
            p.wait_for_function('()=>!!peer()')
            def move(x):
                send(bot,tt='eighth',cosmetics=7,cloak='cloak_wolf',s=[x,254,0,0,'Idle',0,1,0,0])
            move(471)
            p.wait_for_function("""()=>{__dbg.frame(1);const r=peer()
                return r?.root?.userData.cloak&&!!r.title&&!!r.root.getObjectByName('cosmetic_back')}""",timeout=45000)
            p.evaluate("window.orig=peer().title;void 0")
            send(bot,n='新名字')
            p.wait_for_function("()=>peer().name==='新名字'")
            assert p.evaluate("peer().title===orig && peer().lab.d.textContent==='《看見第八盞的人》新名字'")
            move(515)
            p.wait_for_function("()=>{__dbg.frame(1);return peer().lab.d.classList.contains('stillTitle')}")
            move(471)
            p.wait_for_function("()=>{__dbg.frame(1);return !peer().lab.d.classList.contains('stillTitle')}")
            send(bot,tt=None,cosmetics=0)
            p.wait_for_function("()=>!peer().title&&!peer().root.getObjectByName('cosmetic_head')")
            print('改名、距離、卸下通過')
            # 模擬已持有稀有稱號的舊存檔，正式入口不可用來建立測試資料。
            p.evaluate("localStorage.rc_title_cos=JSON.stringify({own:['ferry'],on:null})")
            enter('')
            move(471)
            # 0.17 v9：一般網址（沒有示範）收到的限定外觀要伺服器核對；隱藏任務總開關關閉 → 一律畫成沒戴、稱號也不顯示
            p.wait_for_function("()=>{__dbg.frame(1);return peer()?.root&&peer().cosIn===7&&peer().cosmetics===0&&!peer().title}",timeout=45000)
            p.evaluate("__ui.charOpen('cosmetic')")
            assert p.locator('#chPanel [data-wear]:disabled').count()==3
            assert p.evaluate('Object.values(__grow.get().cosmeticBonus).every(n=>n===0)')
            p.locator('#chPanel').screenshot(path=str(OUT/'empty.png'))
            p.set_viewport_size(dict(width=390,height=844))
            p.locator('#chPanel').screenshot(path=str(OUT/'mobile.png'))
            p.set_viewport_size(dict(width=1360,height=920))
            for item in ['ferry_hat','mail_bag','tide_lamp']:
                assert p.evaluate('id=>!__cosmetics.grant(id)&&!__inv.INV.grantCosmetic(id)&&!__cosmetics.has(id)',item)
            p.evaluate('''()=>{
              __ui.charClose(true)
              const v=JSON.parse(localStorage.rc_inv_cos||'{}')
              v.ownedCosmetics=['ferry_hat','mail_bag','tide_lamp']
              localStorage.rc_inv_cos=JSON.stringify(v)
              __inv.INV.reload()
              __ui.charOpen("cosmetic")
            }''')
            for slot in ['head','back','waist']:
                p.locator(f'[data-wear={slot}]').click()
            p.locator('#chPanel').screenshot(path=str(OUT/'equipped.png'))
            p.evaluate("__ui.charOpen('stats')")
            p.locator('#chPanel').screenshot(path=str(OUT/'stats.png'))
            assert p.evaluate("""()=>{let n=0;for(const model of [root,peer().root])
                model.traverse(o=>{if(o.name.startsWith('cosmetic_'))n++})
                __inv.INV.reload();__inv.INV.reload();const g=__grow.get()
                return !n && g.st.end===5 && g.effective.end===11 && g.effective.luk===5 && g.effective.acc===7 && g.effective.str===8 && g.effective.agi===8 && g.effective.int===5}""")
            assert p.evaluate("!__titles.api.grant && !window.grantNormalTitle && ['lamp1','lynx','eighth','letter'].every(id=>!__titles.grant(id)&&!__titles.has(id)) && __titles.api.equip('ferry')")
            assert p.evaluate("!__titles.grant('ferry') && __titles.has('ferry') && !__cosmetics.grant('ferry_hat') && __cosmetics.has('ferry_hat')")
            check_switch()
            assert p.evaluate("__titles.has('ferry') && __cosmetics.has('ferry_hat') && !__titles.has('eighth')")
            assert p.evaluate("getComputedStyle(document.querySelector('#heroTag .glint'),'::after').animationName")=='rcTtFlow'
            assert p.evaluate("getComputedStyle(document.querySelector('#heroTag .rcTitle')).fontSize")== '16px'
            p.evaluate('__titles.open()')
            p.locator('#chPanel').screenshot(path=str(OUT/'live-title.png'))
            for _ in range(25):
                with urllib.request.urlopen(f'http://127.0.0.1:{PORT}/debug/players') as response:
                    players=json.load(response)
                entries=[v['data'].get('map1',{}).get('ls',{}) for v in players.values()]
                if any(json.loads(ls.get('rc_title_cos','{}')).get('on')=='ferry' and
                       len(json.loads(ls.get('rc_inv_cos','{}')).get('ownedCosmetics',[]))==3 for ls in entries):
                    break
                p.wait_for_timeout(500)
            else:
                raise AssertionError('假雲端未收到稱號')
            assert not errors, errors
            print('正常網址、重讀、雲端通過')
        finally:
            bot.terminate()

if __name__=='__main__':
    server=subprocess.Popen(['node',str(HERE/'fake_server.mjs'),str(PORT)],stdout=subprocess.DEVNULL)
    try:
        with ThreadingHTTPServer(('127.0.0.1',0),partial(smoke.Local,directory=str(smoke.ROOT))) as hs,sync_playwright() as pw:
            threading.Thread(target=hs.serve_forever,daemon=True).start()
            run(pw.chromium.launch(executable_path=which('chromium'),**software_gl()),hs.server_port)
    finally:
        server.terminate()
