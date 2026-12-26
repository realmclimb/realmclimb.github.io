"""PC 首次創角，熱快取保留 HTTP 與 Cache Storage，清除角色資料。"""

import sys, os, json, threading
from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "perf"))
from startup import Server, configure
from quality import software_gl
from playwright.sync_api import sync_playwright

root, out = map(lambda p: Path(p).resolve(), sys.argv[1:3])
out.mkdir(exist_ok=True, parents=True)
init = """(()=>{
localStorage.clear()
let seed=185;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const now=()=>performance.now()
const t=window.times={}
addEventListener('pointerdown',()=>{t.firstPress??=now()},true)
window.progress185=[];window.swaps185=[]
new PerformanceObserver(list=>{for(const e of list.getEntries())if(e.identifier==='rc-title')t.image=e.renderTime}).observe({type:'element',buffered:true})
setInterval(()=>{const el=document.querySelector('#load:not(.out) #lstats');if(el?.textContent){
 t.stats=el.textContent
 if(progress185.at(-1)?.[1]!==t.stats)progress185.push([now(),t.stats])
 if(!document.querySelector('#lskip')?.hidden)t.offered??=now()
}},150)
addEventListener('playing',e=>{if(e.target.id==='bgmA')t.song??=now()},true)
addEventListener('click',e=>{if(e.target.id==='bStart')t.click=now();if(e.target.id==='ccGo')t.create=now()},true)
addEventListener('load',e=>{if(e.target.id==='lbgT')requestAnimationFrame(()=>requestAnimationFrame(()=>t.title=now()))},true)
})()"""


def run(ctx, case, cache):
    q, rate = case.split("-")
    name = case + "-" + cache
    p = ctx.new_page()
    p.set_default_timeout(320000)
    p.add_init_script(
        init
        + (
            ";localStorage.setItem('rc_name','測試旅人');localStorage.setItem('rc_look',btoa(JSON.stringify({sex:'m',hair:0})))"
            if os.getenv("SAVED")
            else ""
        )
    )
    if os.getenv("HTTP_ONLY"):
        p.add_init_script("Object.defineProperty(window,'caches',{value:undefined})")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("pageerror", lambda e: print(name, "錯誤", str(e)[:160], flush=True))
    p.on(
        "console",
        lambda e: (
            print(name, e.text[:120], flush=True)
            if ("fail" in e.text or "回退" in e.text or e.type == "error")
            else None
        ),
    )
    cd = p.context.new_cdp_session(p)
    cd.send("Network.enable")
    cd.send(
        "Network.emulateNetworkConditions",
        dict(
            offline=False,
            latency=60,
            downloadThroughput=int(rate) * 125000,
            uploadThroughput=625000,
        ),
    )
    rows = {}
    chunks = []

    def start(e):
        u = urlsplit(e["request"]["url"])
        if u.scheme == "http":
            rows[e["requestId"]] = [u.path, e["timestamp"], e["wallTime"], 0]

    def chunk(e):
        if e["requestId"] in rows and e["encodedDataLength"]:
            chunks.append((e["timestamp"], e["encodedDataLength"]))

    def end(e):
        if e["requestId"] in rows:
            rows[e["requestId"]][3] = e["encodedDataLength"]

    cd.on("Network.requestWillBeSent", start)
    cd.on("Network.dataReceived", chunk)
    cd.on("Network.loadingFinished", end)
    cd.on(
        "Network.loadingFailed",
        lambda e: print(name, e["errorText"], rows.get(e["requestId"]), flush=True),
    )
    p.goto(
        f"http://127.0.0.1:{srv.server_port}/map/index.html?mp=0&q={q}",
        wait_until="commit" if os.getenv("TITLE") else "domcontentloaded",
    )
    if os.getenv("BLOCK6"):
        # 重播舊快取索引缺少的六筆。舊版只在釋放第一支主程式及全部相依腳本後恢復。
        try:
            p.wait_for_timeout(11000)
            state = "()=>({ms:performance.now(),button:!bStart.disabled,gate:typeof window.__gate,three:!!window.THREE,cc:!!window.CCEMBED,done:performance.getEntriesByType('resource').filter(e=>e.decodedBodySize).map(e=>new URL(e.name).pathname)})"
            print("阻塞中", p.evaluate(state), sorted(pending), flush=True)
            assert p.is_disabled("#bStart") and not p.evaluate("!!window.__gate")
            if os.getenv("VERIFY"):
                p.wait_for_function("!bStart.disabled",timeout=47000)
                print("自動恢復",p.evaluate(state),sorted(retried),flush=True)
                assert retried == held and not errors
            else:
                p.wait_for_timeout(7000)
                assert p.is_disabled("#bStart")
        finally:
            release.set()
        p.wait_for_function("!bStart.disabled")
        print("解除阻塞",p.evaluate(state),flush=True)
        p.close()
        return
    if os.getenv("STALL"):
        try:
            p.wait_for_selector("#bootRetry:visible", timeout=60000)
            assert p.is_disabled("#bStart")
        finally:
            release.set()
        p.wait_for_function("!document.querySelector('#bStart').disabled && !document.querySelector('#bootRetry')")
        assert not errors, errors
        print(name, "函式庫延遲時可重試，恢復後正常啟用")
        p.close()
        return
    if os.getenv("TITLE"):
        p.wait_for_function("!!times.image", timeout=25000)
        p.wait_for_timeout(100)

        p.mouse.click(5, 5)
        p.wait_for_function("times.song||!document.querySelector('#bStart').disabled")
        if not p.evaluate("!!times.song"):
            p.mouse.click(6, 6)
        p.wait_for_function("!!times.song", timeout=20000)
        v = p.evaluate("times")
        v["first"] = [r[0] for r in list(rows.values())[1:4]]
        if os.getenv("VERIFY"):
            assert v["first"] == [
                "/map/ui/title.jpg",
                "/map/bgm/title_theme_full.mp3",
                "/map/ui/load3.jpg",
            ], v
        print(name, v, [r[0] for r in list(rows.values())[:14]], flush=True)
        (out / (name + ".json")).write_text(json.dumps(v))
        p.close()
        return
    if os.getenv("IDLE"):
        p.wait_for_function("!document.querySelector('#bStart').disabled")
        p.wait_for_timeout(8000)
        print(
            name,
            "標題預取",
            len(
                [
                    1
                    for r in rows.values()
                    if r[0].startswith(("/map/m/", "/map/tex/", "/map/c/"))
                ]
            ),
            flush=True,
        )
    try:
        p.click("#bStart")
    except Exception:
        print("啟動逾時", p.evaluate("({state:document.readyState,three:!!window.THREE,cc:!!window.CCEMBED,account:document.querySelector('#accountStatus')?.textContent})"), list(rows.values())[-10:])
        raise
    if not os.getenv("SAVED"):
        p.wait_for_function(
            "window.__dbg?.CCM && document.getElementById('load')?.classList.contains('out') || window.__dbg?.CCM && !document.getElementById('load')"
        )
        p.evaluate("times.cc=performance.now()")
        p.click("#ccRail button:last-child")   # 名字在最後一頁
        p.fill("#ccName", "黎明旅人")
        p.wait_for_timeout(2000)
        p.click("#ccNext")
        p.click("#ccGo")
    if os.getenv("SKIP"):
        p.wait_for_selector("#lskip:visible")
        p.screenshot(path=str(out / (name + "-skip.jpg")))
        p.click("#lskip")
    p.wait_for_function(
        "window.__dbg && !__dbg.CCM && !document.querySelector('#load:not(.out)') && !document.body.classList.contains('ccm') && !window.RC_MODAL"
    )
    if os.getenv("SAVED"):
        p.wait_for_function("!document.querySelector('#load')")
    a = p.evaluate(
        """()=>({...times,origin:performance.timeOrigin,tier:localStorage.getItem("rc_qauto"),probe:__dbg.qProbe,play:performance.now(),hq:{...RC_HQ},near:window.inspect185()})"""
    )
    print(name, a, flush=True)
    if os.getenv("DRAW"):
        p.screenshot(path=str(out / (name + ".jpg")))
    p.wait_for_timeout(30000)
    b = p.evaluate(
        """()=>({hq:{...RC_HQ},near:window.inspect185(),mobs:__dbg.creaturesReady,world:__dbg.sceneryReady})"""
    )
    nav = next(iter(rows.values()))
    t0 = nav[1] + a["origin"] / 1000 - nav[2]
    after = sum(n for t, n in chunks if 0 < (t - t0) * 1000 - a["play"] <= 30000)
    data = dict(
        a=a,
        b=b,
        errors=errors,
        swaps=p.evaluate("swaps185"),
        progress=p.evaluate("progress185"),
        after=after,
        files=[[u, round((t - t0) * 1000), z] for u, t, wall, z in rows.values()],
    )
    (out / (name + ".json")).write_text(json.dumps(data))
    print(name, "完成", after, b, flush=True)
    assert not errors, errors
    if os.getenv("VERIFY"):
        if not os.getenv("SKIP"):
            assert a["hq"]["ready"] and not a["hq"]["failed"]
            assert a["last"]["left"] == 0, a["last"]
            if q in ("high", "ultra", "extreme"):
                assert not [row for row in data["swaps"] if 0 < row[0]-a["play"] <= 30000 and row[2] <= 0]
            if q == "auto":
                assert a["probe"]["finished"] and a["tier"] in ("low", "mid", "high")
            if q in ("ultra", "extreme"):
                assert a["near"] == 9
        else:
            assert a["offered"] - a["click"] >= 30000
            p.wait_for_function(
                "RC_HQ.ready && __dbg.creaturesReady && __dbg.sceneryReady && !__gate().LN && !__gate().LQ"
            )
            print(
                name,
                "背景補完",
                p.evaluate("({near:inspect185(),hq:RC_HQ,ms:performance.now()})"),
                flush=True,
            )
    if cache == "cold" and not os.getenv("ONCE"):
        p.wait_for_function(
            "RC_HQ.ready && !__gate().LN && !__gate().LQ && __dbg.sceneryReady && __dbg.creaturesReady"
        )
        p.wait_for_timeout(2000)
    p.close()


with ThreadingHTTPServer(
    ("127.0.0.1", 0), partial(Server, directory=str(root))
) as srv, sync_playwright() as pw:
    configure(srv, root / "map/index.html")
    s = (
        srv.html.decode()
        .replace(
            "const loadingPicture=1+Math.floor(Math.random()*9)",
            "const loadingPicture=3",
        )
        .replace(
            "window.RC_HQ=hqLoad;",
            """window.RC_HQ=hqLoad;window.inspect185=()=>window.__installed?.size||0;""",
        )
    )
    s = s.replace("arrivalMeter?.stop()", "times.last=arrivalMeter?.snapshot();times.uncover=performance.now();arrivalMeter?.stop()")
    # 記錄所有換模，以主角和實際鏡頭至近模切換半徑的差判斷是否已在展示範圍。
    s = s.replace("z.st=2;z.fails=0", """camera.getWorldPosition(camW);
    swaps185.push([performance.now(),z.n,Math.min(...z.slots.map(sl=>Math.hypot(sl.X-camW.x-600,sl.Y+camW.z-550,sl.y-camW.y)-nearDist(QN==='low'?z.d:sl.d)))]);
    z.st=2;z.fails=0""").replace("h.lod.remove(near.object,far.object)", "swaps185.push([performance.now(),'house/'+h.name,0]);h.lod.remove(near.object,far.object)").replace("b.installed.add(level);","swaps185.push([performance.now(),'plant/'+K+level,0]);b.installed.add(level);")
    # 保留實際網路、解碼、組裝與遊戲迴圈，分離雲端軟體光柵化的干擾。
    if not os.getenv("DRAW"):
        s = s.replace(
            "let MANUAL=false;", "let MANUAL=false;renderer.render=()=>{};"
        ).replace("if(Q.plus&&post)post.draw", "if(false&&Q.plus&&post)post.draw")
    s = s.replace('id="lbgT" src=', 'id="lbgT" elementtiming="rc-title" src=')
    srv.html = s.encode()

    release = threading.Event()

    held = {"/vendor/three.min.js", "/map/cc/meshopt_decoder.js", "/map/cc/f1/f1sway.js", "/map/cc/cc.js"}
    pending, retried = set(), set()

    class Local(Server):
        def do_GET(self):
            path = urlsplit(self.path).path
            if os.getenv("BLOCK6") and path in held | {"/map/ui/load3.jpg","/map/bgm/title_theme_full.mp3"}:
                if "retry=1" in urlsplit(self.path).query:
                    retried.add(path)
                else:
                    pending.add(path)
                    release.wait(90)
            if os.getenv("STALL") and urlsplit(self.path).path == "/map/cc/cc.js":
                release.wait(80)
            if urlsplit(self.path).path == "/map/dev/render/hqx.mjs":
                path = root / "map/dev/render/hqx.mjs"
                raw = (
                    path.read_text()
                    .replace(
                        "source.current = model",
                        "source.current = model; if(model)(window.__installed??=new Set()).add(source.name);if(model)swaps185.push([performance.now(),'hqx/'+source.name,0])",
                    )
                    .encode()
                )
                self.send_response(200)
                self.send_header("Content-Type", "text/javascript")
                self.send_header("Content-Length", str(len(raw)))
                self.send_header("Cache-Control", "max-age=600")
                self.end_headers()
                self.wfile.write(raw)
            else:
                super().do_GET()

    srv.RequestHandlerClass = partial(Local, directory=str(root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    for case in sys.argv[3:]:
        with TemporaryDirectory(dir=out, ignore_cleanup_errors=True) as d:
            ctx = pw.chromium.launch_persistent_context(
                d,
                executable_path="/usr/bin/chromium",
                viewport={"width": 1366, "height": 768},
                **software_gl(),
            )
            for c in ("cold", "warm"):
                if not (out / (case + "-" + c + ".json")).exists() or c == "cold":
                    run(ctx, case, c)
                if os.getenv("ONCE"):
                    break
            ctx.close()
