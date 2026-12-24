"""用現有輸入與任務 UI 測試提示、改鍵、重載和重設。只需 Playwright 與 Chromium。"""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent


def check(page, url):
    page.goto(url)
    get = page.evaluate
    get("""async()=>{
      const {input}=await import('./input.mjs')
      const {createQuestEngine}=await import('./quest.mjs')
      const {mountQuestUI}=await import('./quest_ui.mjs')
      const {mountTutorial}=await import('./tutorial.mjs')
      const {pick}=await import('./npc_talk.mjs')
      const q=createQuestEngine(await(await fetch('./quests_act1.json')).json())
      const ui=mountQuestUI(q,{journalCode:()=>input.code('journal',0)})
      const tut=mountTutorial({quest:q})
      Object.assign(window,{q,ui,tut,input,pick,fire:(name,detail)=>dispatchEvent(new CustomEvent('rc:'+name,{detail}))})
      addEventListener('rc:talk',e=>q.talk(e.detail.id))
      q.sync()
    }""")
    page.wait_for_function("document.querySelector('link[data-rc-tutorial]').sheet!==null")


with ThreadingHTTPServer(
    ("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(HERE))
) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=which("chromium"))
    page = browser.new_page(viewport={"width": 375, "height": 700})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    url = f"http://127.0.0.1:{server.server_port}/test.html"
    page.route(
        url,
        lambda r: r.fulfill(
            content_type="text/html", body='<canvas id="c" width="360" height="600"></canvas>'
        ),
    )
    check(page, url)
    get = page.evaluate

    def expect(step):
        assert get("tut.current") == step, (step, get("tut.current"))
        if step:
            assert get(
                "()=>{const n=document.querySelector('.rc-tut');return n.scrollWidth<=n.clientWidth+1}"
            )

    expect("move")
    assert get("!!pick('elaine',q.view()) && pick('elaine',{...q.view(),marker:{on:'talk',id:'elaine'}})===null && !!pick('fishv',q.view())")
    get("input.bind('forward',0,'KeyZ')")
    assert get("document.querySelector('.rc-tut kbd').textContent==='Z'")
    get("input.press('KeyZ')")
    expect("camera")
    page.mouse.move(90, 420)
    page.mouse.down()
    page.mouse.move(120, 440)
    page.mouse.up()
    expect("elaine")
    get("q.interact('letter');q.cancel()")
    expect("elaine")
    get("q.interact('letter');q.confirm()")
    expect("journal")
    page.keyboard.press("q")
    assert get("ui.busy")
    expect(None)
    page.keyboard.press("Escape")
    get("fire('combat');fire('level',{lv:2});tut.tideHint()")
    expect("combat")
    # 12-22：打完第一場只接一張「倒下的代價」，技能留到郵筒旁學第一招時才講
    get("q.kill('boar');fire('kill',{sp:'boar'})")
    expect("risk")
    assert all(t in get("document.querySelector('.rc-tut').textContent") for t in ("3%", "15 分鐘"))
    page.click(".rc-tut button")
    expect("level")
    get("q.interact('S5');q.confirm()")
    expect("skills")
    assert get("document.querySelector('.rc-tut').textContent.includes('學習')")
    get("input.bind('skill1',0,'KeyJ')")
    assert get("document.querySelector('.rc-tut').textContent.includes('J')")
    get("input.press('KeyJ')")
    expect("skills")
    get("q.learn('S5')")
    expect("level")
    check(page, url)
    expect("level")
    if get("input.label('char')"):
        get("input.press(input.code('char',0))")
    else:
        page.click(".rc-tut button")
    expect("tide")
    page.click(".rc-tut button")
    expect(None)
    check(page, url)
    get("fire('level');fire('combat');fire('kill');fire('tideHint')")
    expect(None)
    assert get("JSON.parse(localStorage.rc_tut).done.length===9")
    # 舊版八張卡都看過，下次交戰只補倒下提示。倒數結束再讀檔不重播。
    get("const s=JSON.parse(localStorage.rc_tut);s.done=s.done.filter(k=>k!=='risk');localStorage.rc_tut=JSON.stringify(s)")
    check(page, url)
    expect(None)
    get("fire('combat')")
    expect(None)
    get("fire('kill',{sp:'boar'})")
    expect("risk")
    page.wait_for_function("tut.current===null", timeout=16000)
    check(page, url)
    get("fire('combat')")
    expect(None)
    get("tut.reset()")
    expect("move")
    assert get("q.view().step===4 && input.label('forward')==='Z'")
    # 已完成移動的存檔重設後，不送按鍵或 touchmove，靠實際位移完成教學。
    get("window.__mpHost={P:{X:10,Y:20}}")
    page.wait_for_timeout(650)
    get("__mpHost.P.X=13")
    page.wait_for_timeout(650)
    expect("move")
    get("__mpHost.P.X=14")
    page.wait_for_function("tut.current==='camera'", timeout=3000)
    # 12-22 一路用走的：走過 15 公尺、目標還遠才提醒按住衝刺鍵；真的按了就收掉，不再出現
    get("input.press(input.code('forward',0))")
    get("localStorage.rc_tut=JSON.stringify({version:1,done:['move','camera','elaine','journal','combat','skills','risk','level','tide'],ready:[]})")
    check(page, url)
    get("window.__mpHost={P:{X:470,Y:243}}")
    page.wait_for_timeout(650)
    expect(None)
    for i in range(4):
        get("__mpHost.P.X-=5")
        page.wait_for_timeout(650)
    expect("run")
    assert get("document.querySelector('.rc-tut').textContent.includes('Shift')")
    get("input.press('ShiftLeft')")
    expect(None)
    check(page, url)
    get("window.__mpHost={P:{X:470,Y:243}}")
    for i in range(5):
        page.wait_for_timeout(550)
        get("__mpHost.P.X-=5")
    expect(None)
    get("tut.destroy();fire('combat')")
    assert get("!document.querySelector('.rc-tut')")
    assert not errors, errors
    browser.close()
    print("九張提示、任務優先、改鍵、事件佇列、存讀與重設通過")
