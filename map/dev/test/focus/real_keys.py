"""全螢幕、Esc、提示框按鍵、按住 Alt：在虛擬螢幕開完整版 Chrome，送作業系統層級的真按鍵和真滑鼠（網頁層的模擬按鍵測不到「Esc 離開全螢幕」）。
在儲存庫根目錄：PYTHONPATH=<python-xlib 的位置> xvfb-run -a -s "-screen 0 1280x800x24" python3 map/dev/test/focus/real_keys.py 截圖目錄"""
import glob, json, os, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from Xlib import X, XK, display
from Xlib.ext import xtest
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
import smoke

D = display.Display()
out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
fails, table = [], []
A = '00000000-0000-4000-8000-000000000001'


def code(name): return D.keysym_to_keycode(XK.string_to_keysym(name))
def down(name): xtest.fake_input(D, X.KeyPress, code(name)); D.sync()
def up(name): xtest.fake_input(D, X.KeyRelease, code(name)); D.sync()
def key(name, hold=.06):
    down(name); time.sleep(hold); up(name); time.sleep(.12)
def move(x, y): xtest.fake_input(D, X.MotionNotify, x=int(x), y=int(y)); D.sync(); time.sleep(.05)
def click(b=1): xtest.fake_input(D, X.ButtonPress, b); D.sync(); time.sleep(.05); xtest.fake_input(D, X.ButtonRelease, b); D.sync(); time.sleep(.1)


def main():
    http = ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT)))
    threading.Thread(target=http.serve_forever, daemon=True).start()
    root = f'http://127.0.0.1:{http.server_port}/map/'
    chrome = sorted(glob.glob('/opt/pw-browsers/chromium-*/chrome-linux64/chrome'))[-1]
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=chrome, headless=False, ignore_default_args=['--enable-automation'], args=[
            '--no-sandbox', '--enable-unsafe-swiftshader', '--window-position=0,0', '--window-size=1280,800', '--no-first-run',
            '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1'])
        p = b.new_context(no_viewport=True).new_page()
        p.set_default_timeout(60000)
        errors = []
        p.on('pageerror', lambda e: 'acquireProgram' in (e.stack or '') or errors.append((e.stack or str(e))[:600]))   # 虛擬螢幕沒有顯示卡，著色器編譯失敗不算
        get = p.evaluate
        p.goto(root + 'privacy.html')
        # 連不上雲端的訪客：右上角會有「怎麼接回雲端」
        get('d=>{for(const k in d)localStorage[k]=d[k]}', {'rc_cid': 'ca', 'rc_name': '旅人', 'rc_look': 'e30=', 'realm.map.owner': A, 'mp_uid': A, 'mp_sv': '5', 'mp_svc': '5',
            'dengjie-sb-auth': json.dumps(dict(access_token='x.y.z', refresh_token='r', expires_at=1, expires_in=1, token_type='bearer', user=dict(id=A, is_anonymous=True, identities=[], app_metadata={}, user_metadata={})))})
        p.goto(root + 'index.html?go&mp=1&q=low&gt=12&wx=clear', wait_until='domcontentloaded')
        # 連不上雲端時標題會停下來，讓人自己按「先玩」（網址的 ?go 不會替他按）
        p.wait_for_function("!document.getElementById('load')||bStart.onclick&&!bStart.disabled", timeout=90000, polling=200)
        if get("!!document.getElementById('load')&&!load.classList.contains('ing')"): p.click('#bStart')
        try: p.wait_for_function("()=>!document.getElementById('load')&&window.__quest&&window.__inv?.SHOP&&window.__tut&&window.__ui?.char", timeout=300000, polling=500)
        except Exception:
            print('沒進到遊戲', get("[!!document.getElementById('load'),!!window.__quest,!!window.__inv,!!window.__tut,document.querySelector('#lstats')?.innerText,document.querySelector('#accountStatus')?.innerText]"), errors); p.screenshot(path=str(out / '沒進遊戲.png')); return 1
        # 這裡只驗按鍵與介面：停掉 3D 迴圈，機器很忙時也不會因為畫面算不完而誤判
        p.wait_for_function("!document.body.classList.contains('rc-cine')", timeout=300000)
        get('__dbg.manual(true)'); p.wait_for_timeout(1500)
        origin = get('[screenX+(outerWidth-innerWidth),screenY+(outerHeight-innerHeight)]')
        def spot(sel):
            r = get('s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}', sel)
            full = get('!!document.fullscreenElement')
            return [r[0] + (0 if full else origin[0]), r[1] + (0 if full else origin[1])]
        def until(js, ms=15000):
            try:
                p.wait_for_function(js, timeout=ms, polling=50); return True
            except Exception: return False
        def ok(name, js, ms=15000):
            good = until(js, ms) if isinstance(js, str) else bool(js)
            print(('通過 ' if good else '不過 ') + name, flush=True)
            if not good:
                fails.append(name); p.screenshot(path=str(out / f'不過_{len(fails)}.png'))
                print('   ', get("({full:!!document.fullscreenElement,lock:!!document.pointerLockElement,modal:!!window.RC_MODAL,kb:window.__rcKbLock,focus:document.hasFocus(),menu:document.querySelector('#rcSettings')?.open})"))
            return good
        FULL, LOCK = '!!document.fullscreenElement', '!!document.pointerLockElement'
        CX, CY = 640 + origin[0], 330 + origin[1]
        move(CX, CY); click()
        ok('點場景後滑鼠進入轉視角', LOCK)

        # ---- 按住 Alt 放出滑鼠，去按全螢幕鈕
        get("window.jumps=0;import('./dev/game/input.mjs').then(m=>{window.pad=m.input;m.input.onPress('jump',()=>jumps++)})")
        icon = "document.querySelector('.hbFull').innerHTML+document.querySelector('.hbFull').getAttribute('aria-pressed')"
        before = get(icon)
        down('Alt_L'); ok('按住 Alt 放出滑鼠', '!document.pointerLockElement')
        move(*spot('.hbFull')); click()
        ok('按住 Alt 時點得到全螢幕鈕', FULL)
        up('Alt_L'); ok('放開 Alt 回到轉視角', LOCK); ok('按住 Alt 不會跳', get('jumps') == 0)
        p.wait_for_timeout(600)
        ok('鍵盤鎖定成功', 'window.__rcKbLock===true'); ok('進全螢幕有說明怎麼開選單', "rcFHint.hidden===false&&rcFHint.textContent.includes('長按 Esc')")
        ok('快捷列圖示變成離開全螢幕', get(icon) != before)
        p.screenshot(path=str(out / '1_全螢幕.png'))
        ok('右上連線列不壓到時鐘', "(()=>{const a=mpHud.getBoundingClientRect(),c=[...document.querySelectorAll('#rcClock,[id*=lock]')].find(e=>e.getClientRects().length&&e.getBoundingClientRect().left>innerWidth/2);return !c||a.bottom<=c.getBoundingClientRect().top+1})()")
        print('   連線列高度', get('mpHud.getBoundingClientRect().height'))

        # ---- 全螢幕時開關每一種面板
        panels = [('遊戲選單（Esc）', 'Escape', "document.querySelector('#rcSettings').open"), ('遊戲選單（U）', 'u', "document.querySelector('#rcSettings').open"), ('背包', 'i', "!rcPanel.hidden"),
                  ('當前裝備', 'e', "!rcPanel.hidden"), ('能力值', 'c', "!chPanel.hidden"), ('技能窗', 'k', "!skWin.hidden"), ('隊伍', 'p', "!rcParty.hidden"),
                  ('任務日誌', 'q', "!!document.querySelector('.rcq-modal[open]')"), ('大地圖', 'm', "document.body.classList.contains('mmbig')")]
        for name, k, js in panels:
            key(k)
            a = ok(name + ' 打開、放出滑鼠、仍在全螢幕', f'{js}&&!document.pointerLockElement&&{FULL}')
            if name == '遊戲選單（Esc）': p.screenshot(path=str(out / '2_全螢幕中的選單.png'))
            p.wait_for_timeout(250); key('Escape')
            c = ok(name + ' 按 Esc 關閉、仍在全螢幕、回到轉視角', f'!({js})&&{FULL}&&{LOCK}')
            table.append((name, a and c)); p.wait_for_timeout(250)
        get("dispatchEvent(new CustomEvent('rc:talk',{detail:{id:'elaine'}}))")
        if ok('對話 打開、仍在全螢幕', f"!!document.querySelector('.rcq-modal[open]')&&!document.pointerLockElement&&{FULL}"):
            for _ in range(20):
                if get("!document.querySelector('.rcq-modal[open]')"): break
                key('Return'); p.wait_for_timeout(450)
                if get("!!document.querySelector('.rcq-modal[open]')"): key('Escape')
            ok('對話 結束、仍在全螢幕、回到轉視角', f"!document.querySelector('.rcq-modal[open]')&&{FULL}&&{LOCK}")

        # ---- 提示框逐一用鍵盤按掉（滑鼠一直被鎖住）
        def prompt(name, show, sel, k, gone):
            get(show)
            a = ok(name + ' 出現，按鈕寫著按鍵', f"(()=>{{const b=document.querySelector({json.dumps(sel)});return !!b&&b.getClientRects().length>0&&!!b.querySelector('kbd')}})()&&{LOCK}")
            label = get('s=>document.querySelector(s)?.innerText', sel)
            p.screenshot(path=str(out / f'提示_{name}.png'))
            key(k)
            c = ok(f'{name} 按 {k} 有效，滑鼠仍在轉視角', f'({gone})&&{LOCK}&&{FULL}')
            table.append((f'{name}［{label}］', a and c))
        get('__tut.reset()')
        seen = []
        while len(seen) < 3 and get('__tut.current') and get('__tut.current') not in seen:
            step = get('__tut.current'); seen.append(step)
            prompt('教學卡 ' + step, '0', '.rc-tut button', 'Return', f"__tut.current!=='{step}'")
            p.wait_for_timeout(300)
        # 替身只換邀請相關的幾個，其餘一開始就轉給原本的隊伍物件（小地圖每格都會問隊友在哪）
        get("""()=>{window.asked=[];window.party0=window.RC_PARTY;const inc=[{peer:'z1',name:'乙',size:1,left:60},{peer:'z2',name:'丙',size:1,left:60}],
          fake={online:true,state:()=>({members:[],invited:[],incoming:inc}),nearby:()=>[],accept(x){asked.push('接受 '+x);inc.shift()},decline(x){asked.push('婉拒 '+x);inc.shift()}}
          window.RC_PARTY=new Proxy(party0,{get:(t,k)=>k in fake?fake[k]:typeof t[k]==='function'?t[k].bind(t):t[k]})}""")
        ok('邀請替身保留原本的隊伍方法', "Object.keys(party0).every(k=>k in RC_PARTY&&typeof RC_PARTY[k]===typeof party0[k]||k in {online:1})")
        p.wait_for_timeout(1500)
        prompt('隊伍邀請 婉拒', '0', '#rcPartyInv .card [data-dec]', 'n', "asked.length===1&&asked[0].startsWith('婉拒')")
        p.wait_for_timeout(1300)
        prompt('隊伍邀請 接受', '0', '#rcPartyInv .card [data-acc]', 'y', "asked.length===2&&asked[1].startsWith('接受')")
        ok('最後一張邀請回覆後就消失', "!document.querySelector('#rcPartyInv .card')", 3000)
        get("window.RC_PARTY=party0"); p.wait_for_timeout(1200)
        get("dispatchEvent(new CustomEvent('rc:stale'))"); until("document.querySelector('#rcNewVer')?.hidden===false", 6000)
        prompt('新版提示 稍後', '0', '#rcNewVer [data-rckey=no]', 'n', 'rcNewVer.hidden')
        get("window.kicks=0;addEventListener('visibilitychange',()=>0);document.querySelector('#mpHud .rt').addEventListener('click',()=>kicks++)")
        ok('右上角說進度只存在這台電腦', "document.querySelector('#mpHud .sv').textContent==='進度只存在這台電腦'")
        WHY = "document.querySelector('#mpHud .why')"
        prompt('怎麼接回雲端 打開說明', '0', '#mpHud .rt', 'y', f'kicks===1&&!{WHY}.hidden')
        ok('說明沒有被任務卡、時鐘或其他東西蓋住', f"(()=>{{const w={WHY},r=w.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&[.03,.5,.97].every(x=>[.03,.25,.5,.75,.97].every(y=>w.contains(document.elementFromPoint(r.left+r.width*x,r.top+r.height*y))))}})()")
        prompt('說明 立即重試', '0', '#mpHud .do', 'y', f"/重試|再試/.test({WHY}.querySelector('.say').textContent)")
        prompt('說明 收起', '0', '#mpHud .alt', 'n', f'{WHY}.hidden')

        # ---- 聊天輸入中不搶鍵；沒有卡片時 Enter 照舊開聊天
        get('__tut.reset()'); p.wait_for_timeout(300)
        get("document.querySelector('.rc-tut').hidden=true"); key('Return')
        if ok('沒有卡片時 Enter 開聊天', 'window.RC_TYPING===true'):
            get("document.querySelector('.rc-tut').hidden=false"); step = get('__tut.current')
            for k in 'yn': key(k)
            ok('打字時 y、n 進到輸入框', "[...document.querySelectorAll('input')].some(i=>i.value==='yn')")
            key('Return'); ok('打字時 Enter 是送出，教學卡還在', f"!window.RC_TYPING&&__tut.current==='{step}'")
            ok('聊天結束回到轉視角', LOCK)

        # ---- 走路途中按住 Alt，角色不停
        down('w'); p.wait_for_timeout(300); down('Alt_L'); until('!document.pointerLockElement'); ok('走路中按住 Alt 仍在走', "pad.isDown('forward')"); up('Alt_L'); ok('放開後還在走、滑鼠回來', f"pad.isDown('forward')&&{LOCK}"); up('w')

        # ---- 長按 Esc 真的離開全螢幕，圖示跟著變。放開後等一下再短按 Esc 關選單：不能自己重開，下一次按鍵就回到轉視角（12-22 Astra P2，連做三次）
        MENU = "document.querySelector('#rcSettings').open"
        get("window.opens=0;new MutationObserver(()=>{if(rcSettings.open)opens++}).observe(rcSettings,{attributes:true,attributeFilter:['open']})")
        for n in range(1, 4):
            if n > 1:
                origin[:] = get('[screenX+(outerWidth-innerWidth),screenY+(outerHeight-innerHeight)]')
                down('Alt_L'); until('!document.pointerLockElement'); move(*spot('.hbFull')); click(); up('Alt_L')
                ok(f'第 {n} 次進全螢幕、在轉視角', f'{FULL}&&{LOCK}&&window.__rcKbLock===true'); p.wait_for_timeout(600)
            key('Escape', 2.2); ok(f'長按 Esc 離開全螢幕（{n}）', '!document.fullscreenElement')
            if n == 1: ok('離開後圖示換回來', get(icon) == before)
            p.wait_for_timeout(1500)
            opens = get('opens'); print('   長按後選單開著：', get(MENU))
            if get(MENU): key('Escape')
            p.wait_for_timeout(2000)
            ok(f'選單關得掉、兩秒內不會自己再跳出來（{n}）', get(f'!{MENU}&&opens==={opens}'))
            print('   關掉後滑鼠鎖著：', get(LOCK))
            if not get(LOCK): key('d', .1)
            ok(f'最多再按一個鍵就回到轉視角（{n}）', LOCK); p.wait_for_timeout(700)
        # ---- 視窗模式：用 Esc 關面板，放開 Esc 不會把選單帶出來
        for name, k, js in panels[2:6]:
            opens = get('opens'); key(k); ok(f'視窗模式 {name} 打開', f'{js}&&!document.pointerLockElement'); p.wait_for_timeout(400)
            key('Escape', .12); p.wait_for_timeout(1200)
            ok(f'視窗模式 {name} 按 Esc 關掉、選單沒有跳出來', get(f'!({js})&&opens==={opens}'))
            if not get(LOCK): print('   要多按一個鍵才回來'); key('d', .1)
            ok(f'視窗模式 {name} 關掉後回到轉視角', LOCK); p.wait_for_timeout(600)

        # ---- 瀏覽器不給鎖 Esc（Firefox、Safari 的情況）
        get("navigator.keyboard.lock=async()=>{throw Error('no')};rcFHint.hidden=true")
        origin[:] = get('[screenX+(outerWidth-innerWidth),screenY+(outerHeight-innerHeight)]')
        down('Alt_L'); until('!document.pointerLockElement'); move(*spot('.hbFull')); click(); up('Alt_L'); ok('不支援鎖 Esc 時仍能全螢幕', FULL)
        ok('不支援時提示改按 U', "rcFHint.hidden===false&&rcFHint.textContent.includes('請按 U')"); p.screenshot(path=str(out / '3_不支援鎖定的提示.png'))
        if not until(LOCK, 1500): move(CX, CY); click()
        ok('回到轉視角', LOCK); p.wait_for_timeout(500)
        key('u'); ok('按 U 開選單、不掉出全螢幕', f"document.querySelector('#rcSettings').open&&{FULL}")
        p.wait_for_timeout(200); key('u'); ok('再按 U 關閉、回到轉視角', f"!document.querySelector('#rcSettings').open&&{FULL}&&{LOCK}")
        print('頁面錯誤', errors)
        b.close()
    http.shutdown()
    print('\n'.join(('○ ' if v else '× ') + n for n, v in table))
    print('沒過：' + '、'.join(fails) if fails else '全部通過')
    return 1 if fails or errors else 0


if __name__ == '__main__':
    sys.exit(main())
