"""正式地圖實體按鍵測試，依賴與 smoke.py 相同。"""

from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
import sys, threading
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "test/smoke"))
from smoke import scripts, ROOT, Local


def check(p, url, dev=False):
    p.goto(url + "&mp=0" + ("&dev" if dev else ""), wait_until="domcontentloaded")
    p.wait_for_function(
        """()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return !document.getElementById('load')&&!!d.heroActs?.Idle}""",
        timeout=120000,
    )
    p.evaluate(
        """async()=>{window.pad=(await import('./dev/game/input.mjs')).input;window.d=__dbg;window.events=[];for(const id of ['interact','journal','jump','dodge','skill8'])pad.onPress(id,()=>events.push(id))}"""
    )
    key = p.keyboard.press
    get = p.evaluate
    click = p.click
    print("地圖就緒", dev, flush=True)
    key("t")
    assert not get("document.querySelector('#bSw').classList.contains('on')")
    if dev:
        # 重載時角色可能先於背包初始化。款式與背上的實體也要相符。
        p.wait_for_function("window.__inv?.INV.P.style==='steel' && d.CB.sword?.children[0]?.name==='SW2'")
        assert get("pad.label('skill1')==='J'")
        key("3")
        assert get("document.querySelector('#tide .on').dataset.t==='high'&&!d.CB.cast")
        key("Escape")
        click("#rcKeys")
        click("#rcDefaults")
        assert get("pad.label('skill1')==='1'")
        return
    p.wait_for_function('!!window.__quest && !!window.__inv')
    # 單鍵與 Alt 組合鍵共用字母，兩個面板分別驗開、錯鍵不關、同鍵關。
    p.wait_for_selector('#rcParty', state='attached')
    opened = {'party': '!rcParty.hidden', 'journal': '__questUI.busy', 'skills': '!skWin.hidden'}
    for action, letter, other in [('party','p','journal'), ('journal','q','skills'), ('skills','k','party')]:
        code = 'Key' + letter.upper()
        get(f"pad.restore();pad.bind('{action}',0,'Alt+{code}');pad.bind('{other}',0,'{code}')")
        alt = 'Alt+' + letter
        if action == 'skills':
            assert get("document.querySelector('#skBar .pg').textContent.split('Alt+K').length===2")
        for target, shortcut, wrong in [(action,alt,letter), (other,letter,alt)]:
            key(shortcut)
            assert get(opened[target]), shortcut
            key(wrong)
            assert get(opened[target]), wrong
            for ime in ['isComposing:true', 'keyCode:229']:
                get(f"""document.activeElement.dispatchEvent(new KeyboardEvent('keydown',
                    {{bubbles:true,cancelable:true,altKey:{str(target==action).lower()},code:'{code}',{ime}}}))""")
                assert get(opened[target]), (target,ime)
            key(shortcut)
            assert get('!window.RC_MODAL') and not get(opened[target])
    assert get("events.join()==='journal,journal'")
    get('events.length=0;pad.restore()')
    p.mouse.move(420, 290)
    p.mouse.down()
    p.mouse.move(460, 290)
    p.mouse.up()
    assert get("!d.CB.atk&&!d.CB.charge")
    p.wait_for_function('!!document.pointerLockElement',timeout=6000)
    yaw = get('d.cam.yaw')
    p.mouse.move(510, 315)
    assert get('d.cam.yaw') != yaw
    def panel(k, condition):
        key(k)
        p.wait_for_function('!document.pointerLockElement && (' + condition + ')', timeout=4000)
        p.wait_for_timeout(180)  # 面板會忽略 150 毫秒內的重複切換
        key(k)
        p.wait_for_function('!!document.pointerLockElement && !(' + condition + ')', timeout=4000)

    panel('c', '!chPanel.hidden')   # 12-18 能力值預設鍵改 C（Alt+S、Ctrl+S 會叫出瀏覽器存檔）
    assert get("d.P.onG && d.P.vy === 0 && !events.includes('jump') && !pad.isDown('back')")
    p.keyboard.down('s')
    assert get("pad.isDown('back')")
    p.keyboard.up('s')
    # 兩個面板共用容器，須驗證內容，並在互切期間保持游標可見。
    for k, mode in [('e','equip'), ('i','bag'), ('e','equip'), ('e',''), ('i','bag'), ('i','')]:
        p.wait_for_timeout(180)
        key(k)
        p.wait_for_function('m => __inv.SHOP.mode() === m && !!document.pointerLockElement === !m', arg=mode, timeout=4000)
    panel('m', 'mmc.width > 424')
    print('E、I 開關互切與 M 通過')
    # 單機模式沒有邀請對象，暫時啟用真正的名稱欄以測試輸入焦點。
    get("pad.bind('party',0,'Alt+KeyK')")
    get("window.released=false;document.addEventListener('pointerlockchange',()=>window.released=true,{once:true})")
    key('Alt+k')
    p.wait_for_function('rcParty.hidden===false && !document.pointerLockElement && released', timeout=4000)
    get("const field=rcParty.querySelector('input');field.disabled=false;field.focus()")
    key('k')
    key('Alt+k')
    assert get("!rcParty.hidden && document.activeElement.value==='k'")
    get("""document.activeElement.dispatchEvent(new KeyboardEvent('keydown',
        {bubbles:true,cancelable:true,code:'Escape',isComposing:true}))""")
    assert get("!rcParty.hidden && document.activeElement.matches('#rcParty input')")
    key('Escape')
    assert get("rcParty.hidden && !rcParty.contains(document.activeElement) && !window.RC_TYPING")
    p.wait_for_function('!!document.pointerLockElement',timeout=4000)
    get('pad.restore()')
    print('隊伍、日誌、技能窗單鍵與 Alt 同字母、輸入焦點與組字通過')
    panel('k', '!skWin.hidden')
    panel('q', 'window.__questUI.busy')
    key('v')
    assert get('__mpHost.camera.near < .1 && d.CB.sword.visible')
    key('v')
    assert get('__mpHost.camera.near === .2')
    key("f")
    # 背劍時第一招會先排入拔劍動作。手動模式須推進動畫才會真正起手。
    get("d.renderer.render=()=>{}")
    key("8")
    get("for(let i=0;i<25&&d.CB.blade.request;i++) d.frame(1,1/30)")
    assert get("d.CB.cast?.id==='reap'")
    get("d.CB.cast=null;d.CB.gcd=0")
    key("7")
    assert get("d.CB.cast?.id==='judge'")
    get("d.CB.cast=null;d.CB.gcd=0")
    assert get("events.join()==='journal,interact,skill8'")
    panel('m', "document.querySelector('#mm').classList.contains('big')")
    p.keyboard.down("w")
    p.keyboard.down("Control")
    p.keyboard.up("w")
    p.keyboard.up("Control")
    assert not get("pad.isDown('forward')")
    p.keyboard.down("w")
    key("Escape")
    assert get("rcSettings.open&&!pad.isDown('forward')")
    p.keyboard.up("w")
    assert get("rcGpu.textContent.includes('載入')&&rcSettings.scrollWidth<=rcSettings.clientWidth")
    for tier in ['ultra', 'extreme']:
        click(f"[data-quality={tier}]")
        assert get(f"localStorage.rc_qual==='{tier}'&&d.quality==='{tier}'")
    click("[data-quality=mid]")
    assert get("localStorage.rc_qual==='mid'")
    click("[data-quality=low]")
    p.locator("#rcVolume").fill("28")
    assert get("document.querySelector('#bgmA').volume===.28")
    p.locator('#rcSensitivity').fill('150')
    p.locator('#rcInvert').check()
    assert get("localStorage.rc_mouse_sensitivity==='1.5'&&localStorage.rc_mouse_invert==='1'")
    click("#rcKeys")

    def assign(id, slot):
        click(f'[data-action="{id}"][data-slot="{slot}"]')

    assign("skill1", 0)
    key("j")
    assert get(
        "pad.label('skill1')==='J'&&document.querySelector('#skBar .hbMain>.sk>b').textContent==='J'"
    )
    assign("skill8", 1)
    key("j")
    p.wait_for_selector("#rcSwap:visible")
    click("#rcCancel")
    assign("skill2", 0)
    key("j")
    click("#rcSwap")
    assert get("pad.label('skill2')==='J'&&pad.label('skill1')==='2'")
    assign("skill1", 0)
    key("j")
    click("#rcSwap")
    assign("journal", 1)
    p.locator("#rcCapture strong").click(button="middle")
    click("#rcSwap")
    assert get("pad.action('Mouse1')==='journal'")
    click("#rcDone")
    click("#rcResume")
    p.wait_for_function('!!document.pointerLockElement',timeout=6000)
    p.mouse.move(430, 290)
    p.mouse.click(430, 290, button="middle")
    assert get("events.at(-1)==='journal'")
    key('Escape')
    p.wait_for_function('!!document.pointerLockElement',timeout=6000)
    # 現在是單頁自訂按鍵列，開關技能窗後應保留改鍵。
    panel('k', '!skWin.hidden')
    assert get("document.querySelector('#skBar .hbMain>.sk>b').textContent==='J'")
    get(
        "document.body.insertAdjacentHTML('beforeend','<input id=writing>');writing.focus()"
    )
    key("j")
    key("Space")
    key("j")
    assert get("writing.value==='j j'&&!d.CB.cast&&!d.CB.dodge&&events.length===4")
    get("writing.remove()")
    p.mouse.down(button="right")
    assert get("d.CB.guardHeld")
    p.mouse.up(button="right")
    assert not get("d.CB.guardHeld")
    p.keyboard.down("w")
    assert get("pad.isDown('forward')&&pad.justPressed('forward')")
    get("window.dispatchEvent(new Event('blur'))")
    assert not get("pad.isDown('forward')")
    p.keyboard.up("w")
    key("Alt")
    assert get("events.at(-1)==='jump'&&d.P.vy>0")
    get("d.P.onG=true;d.P.vy=0")
    key("Space")
    assert get("events.at(-1)==='dodge'&&!!d.CB.dodge")
    get("d.CB.dodge=null")
    p.mouse.click(430, 290)
    assert get("!!d.CB.atk")
    get("d.CB.atk=null;d.CB.comboT=0")
    p.mouse.down()
    p.wait_for_function("!!d.CB.charge?.held", timeout=3000)
    p.mouse.up()
    assert get("d.CB.charge.held===false")
    get("d.CB.charge=null")
    key("j")
    assert get("d.CB.cast?.id==='cleave'")
    # 用本機測試角色取得配點與藥水，實際以鍵鼠操作。
    get("d.CB.cast=null;d.CB.gcd=0;__grow.exp(__grow.get().need,'test')")
    key("c")
    p.wait_for_function('!chPanel.hidden && !document.pointerLockElement')
    # 配點預覽不可先扣點或套用到已施放的技能。
    old_stats = get('[__grow.get(), d.CB.skCd.cleave, localStorage.rc_grow]')
    click("#chPanel [data-detail]")
    assert get("chPanel.querySelector('[data-detail]').ariaPressed==='true'")
    # v2 每點智力減冷卻 0.5%。兩次 Shift 各加五點，逐步核對重斬和未提交狀態。
    for pct, seconds in [('2.5', '5.85'), ('5', '5.7')]:
        click('#chPanel [data-k="int"][data-d="1"]', modifiers=['Shift'])
        assert f'0% → {pct}%' in p.locator('#chPanel .predict').inner_text()
        cleave = p.locator('#chPanel .skills > div').filter(has_text='重斬')
        assert cleave.locator('small').inner_text() == f'冷卻 6 → {seconds} 秒'
        assert get('[__grow.get(), d.CB.skCd.cleave, localStorage.rc_grow]') == old_stats
    click('#chPanel [data-r]')
    click('#chPanel [data-k="str"][data-d="1"]')
    assert get("chPanel.querySelector('.skills i.up') !== null")
    p.wait_for_timeout(180)
    key("Escape")
    assert get("!!chPanel.querySelector('[data-giveup]') && !document.pointerLockElement && RC_MODAL")
    key("Escape")
    assert get("!chPanel.querySelector('[data-giveup]') && !chPanel.hidden && !document.pointerLockElement")
    p.wait_for_timeout(180)
    key("c")
    assert get("!!chPanel.querySelector('[data-giveup]') && !document.pointerLockElement")
    click("#chPanel [data-giveup]")
    p.wait_for_function('chPanel.hidden && !!document.pointerLockElement && !window.RC_MODAL')
    # 能力值預設已改 C；沿用舊習慣的玩家仍可自行把副鍵設成 Alt+S。裝備標籤也須跟著改鍵。
    get("pad.bind('char',1,'Alt+KeyS');pad.bind('equip',0,'KeyH')")
    p.wait_for_timeout(180)
    panel('Alt+s', '!chPanel.hidden')
    key('h')
    p.wait_for_function("__inv.SHOP.mode()==='equip' && !document.pointerLockElement")
    assert get("rcPanel.innerText.includes('按 H')")
    p.wait_for_timeout(180)
    key('h')
    p.wait_for_function('!!document.pointerLockElement && rcPanel.hidden')
    print("C 配點、放棄確認、返回、游標、副鍵 Alt+S 與裝備改鍵通過")
    get("__inv.INV.gain(100,[]);d.teleport(603.7,286.2);d.frame(3)")
    assert p.is_visible('#prompt')
    key('f')
    get('d.frame(2)')
    assert get("__inv.SHOP.npc==='brock'") and not p.is_visible('#prompt')
    click('#rcPanel [data-tab=purchase]')
    click('#rcPanel [data-a=buySword][data-id=steel]')
    assert '青鋼已放入背包' in p.inner_text('#rcPanel .say')
    assert '青鋼' not in p.inner_text('#rcFeed')
    melt = '#rcPanel [data-a=melt][data-id=steel]'
    click('#rcPanel [data-tab=tier]')
    click(melt)
    assert p.inner_text(melt) == '確定熔掉'
    click('#rcPanel [data-tab=charm]')
    click('#rcPanel [data-tab=tier]')
    assert p.inner_text(melt) == '熔掉'
    click(melt)
    key('Escape')
    p.wait_for_function('rcPanel.hidden && !!document.pointerLockElement')
    get('d.frame(2)')
    key('f')
    p.wait_for_selector(melt)
    assert p.inner_text(melt) == '熔掉' and get("__inv.INV.owns('steel')")
    key('Escape')
    p.wait_for_function('rcPanel.hidden && !!document.pointerLockElement')
    get('d.frame(2)')
    assert p.is_visible('#prompt')
    get("d.CB.mode=false;d.CB.engagedT=0")  # 結束前段手動技能測試的交戰狀態
    assert get("__inv.INV.equipSword('steel')")
    p.wait_for_function("d.CB.sword.children[0].name==='SW2'")
    get("d.teleport(584,226);d.frame(3)")
    key("f")
    p.wait_for_function("window.RC_MODAL && !document.pointerLockElement",timeout=5000)
    key("Escape")
    p.wait_for_function("!window.RC_MODAL && !!document.pointerLockElement",timeout=5000)
    get("__inv.INV.gain(0,[['potion',1]]);d.CB.hp=25")
    count=get("__inv.INV.count('potion')")
    key("r")
    get("d.frame(100)")
    assert get("__inv.INV.count('potion')") == count-1 and get("d.CB.hp>25")
    p.keyboard.down("g")
    get("for(let i=0;i<25&&d.CB.blade.request;i++) d.frame(1,1/30)")
    assert get("d.CB.charge?.held")
    p.keyboard.up("g")
    get("d.CB.charge=null;d.teleport(250,385);d.cbSpawnWolves(3);d.frame(3)")
    key("Tab")
    assert get("!!(window.oldTarget=d.CB.lock)")
    key("t")
    assert get("!!d.CB.lock && d.CB.lock!==oldTarget")
    print("F 對話、R 喝藥、G 重擊、Tab 鎖定與 T 換目標通過")
    print("改鍵、交換、滑鼠、跳躍、閃避、蓄力、技能與輸入框通過", flush=True)


with ThreadingHTTPServer(
    ("127.0.0.1", 0), partial(Local, directory=str(ROOT))
) as srv, sync_playwright() as pw:
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    b = pw.chromium.launch(
        executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"]
    )
    p = b.new_page(viewport={"width": 1366, "height": 768})
    # 新訪客預設空列。用已習得三招的存檔測試 1、7、8 與改鍵後的施放。
    p.add_init_script("""if (!localStorage['v020/rc_cid']) {
      localStorage['v020/rc_cid'] = 'keys'
      localStorage['v020/rc_grow'] = JSON.stringify({lv:8, st:{}, sk:['cleave','judge','reap']})
      localStorage['v020/rc_hotbar_keys'] = JSON.stringify(['cleave',null,null,null,null,null,'judge','reap']
        .map(id => id && {t:'sk',id}))
    }""")
    errors = []
    p.on("pageerror", lambda e: errors.append(e.stack))
    for src, path in scripts().items():
        p.route(
            src,
            lambda r: r.fulfill(
                path=scripts()[r.request.url], content_type="application/javascript"
            ),
        )
    p.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body=""))
    for dev in [False, True]:
        check(p, f"http://127.0.0.1:{srv.server_port}/map/index.html?go&q=low", dev)
    assert not errors, errors
    b.close()
    print("重新載入、除錯隔離與恢復預設通過")
