"""PC 任務提示複驗。傳入截圖輸出目錄，依賴與 smoke 相同。"""

import sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "smoke"))
from smoke import Local, ROOT, scripts

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
http = ThreadingHTTPServer(("127.0.0.1", 0), partial(Local, directory=str(ROOT)))
threading.Thread(target=http.serve_forever, daemon=True).start()
with sync_playwright() as pw:

    b = pw.chromium.launch(
        executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"]
    )
    p = b.new_page(viewport=dict(width=1366, height=768))
    for src, path in scripts().items():
        p.route(
            src,
            lambda r: r.fulfill(
                path=scripts()[r.request.url], content_type="application/javascript"
            ),
        )
    p.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body=""))
    p.route("https://accounts.google.com/**", lambda r: r.abort())
    errors = []
    p.on("pageerror", lambda m: errors.append(str(m)))
    p.add_init_script(
        """localStorage.rc_cid='t180';localStorage.rc_name='晴川';if(!localStorage.rc_quest_act1_t180)localStorage.rc_quest_act1_t180=JSON.stringify({version:1,quest:'04',step:4,count:0,completed:['01','02','03'],flags:{reply:'clear',obsBroken:true}})"""
    )
    e = p.evaluate

    def snap(name):
        e("d.renderer.render=draw;tick();d.renderer.render=no")
        p.wait_for_timeout(700)
        p.screenshot(path=out / (name + ".jpg"), quality=94, timeout=90000)

    def start():
        p.goto(
            f"http://127.0.0.1:{http.server_port}/map/index.html?go&mp=0&q=low",
            wait_until="domcontentloaded",
        )
        p.wait_for_function(
            "()=>{if(!window.__dbg?.manual)return false;__dbg.manual(true);return !!window.__quest&&!!__dbg.heroActs?.Idle&&__dbg.creaturesReady&&__dbg.sceneryReady&&!document.querySelector('#load')}",
            timeout=180000,
        )
        e(
            """()=>{window.d=__dbg;window.draw=d.renderer.render;window.no=()=>{};d.renderer.render=no;window.tick=(n=1)=>d.frame(n,1/30);window.info=()=>[__quest.view().step,d.qM,document.querySelector('.rcq-track').innerText,document.querySelector('.pg').title];tick(10)}"""
        )
        print(e("info()"))

    start()
    e(
        """async()=>{window.pad=(await import('./dev/game/input.mjs')).input;window.m=d.MOBS.find(o=>o.sp==='lynx');window.place=(x,y)=>{m.X=x;m.Y=y;m.cb.introT=8;m.cb.st='roam';m.hide=false;tick(5);return info()}}"""
    )
    e("d.teleport(599,348);d.cam.yaw=0;d.cam.pitch=.32;tick(10);place(599,355)")
    assert not e("!!document.querySelector('#skBar .pg.learnable')")
    assert e("()=>{__grow.exp(__grow.get().need);return __grow.alloc('str',7)}")
    p.wait_for_selector("#skBar .pg.learnable")
    assert e("!!document.querySelector('#skBar .pg.learnable')")
    p.wait_for_timeout(4500)
    snap("skill")
    print(e("pad.bind('skills',0,'Alt+KeyK');info()"))
    assert "Alt+K" in e("info()[3]")
    p.keyboard.press("Alt+k")
    p.click("[data-learn=cleave]", timeout=5000)
    p.keyboard.press("Escape")
    assert e(
        "!document.querySelector('#skBar .pg.learnable')&&JSON.parse(localStorage.rc_hotbar_t180)[0].id==='cleave'"
    )
    print(e("d.cam.yaw=Math.PI;tick(5);info()"))
    assert e("d.qM") == [592, 343]
    print(e("d.cam.yaw=0;d.teleport(585,348);tick(8);place(585,358)"))
    assert e("d.qM") == [592, 343]
    p.wait_for_timeout(3500)
    snap("blocked")
    print(e("d.teleport(599,348);tick(8);place(599,355)"))
    assert e("d.qM") == [599, 355] and "夜鉤猞・7 m" in e("info()[2]")
    snap("visible")
    print(e("__mobWorld.mobDie(m,0);info()"))
    assert e("d.qM") == [575, 320] and "北門" in e("info()[2]")
    e("tick(6)")
    snap("north")
    e("d.teleport(575,320);tick(14);d.teleport(515,214);tick(12)")
    p.keyboard.press("f")
    for i in range(15):
        if not e("__quest.view().dialog"):
            break
        p.wait_for_timeout(280)
        e("document.querySelector('.rcq-go')?.click();tick(2)")
    print(e("tick(16);info()"))
    assert "回看你的選擇與回信" in e("info()[2]")
    e("d.teleport(519,220);d.cam.yaw=.45;tick(75)")
    p.wait_for_timeout(7000)
    snap("finished")
    p.click(".rcq-track")
    assert "遠岸的回信" in e("document.querySelector('.rcq-book').innerText")
    snap("recap")
    e(
        "localStorage.rc_quest_act1_t180=JSON.stringify({...JSON.parse(localStorage.rc_quest_act1_t180),flags:{}})"
    )
    start()
    assert "回顧第一幕" in e("info()[2]") and not e(
        "!!document.querySelector('#skBar .learnable')"
    )
    assert not errors, errors
    b.close()
    print("PASS")
