"""四個獨立 Chromium 桌面客戶端在本機同房，輸出取樣 JSON。用法見 T198b 報告。"""

from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer
import json, sys, time, threading, subprocess
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / x) for x in ("smoke", "mp", "perf")]
import smoke
from quality import software_gl
from relay_port import relay_port

case = sys.argv[2]
assert case in ("normal", "weak")
out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)
Local = smoke.Local

server = subprocess.Popen(
    ["node", HERE.parent / "mp/fake_server.mjs", "0"],
    stdout=open(out / "server.log", "w"),
    stderr=subprocess.STDOUT,
)
port = relay_port(server, out / "server.log")
files = smoke.scripts()
try:
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Local, directory=str(smoke.ROOT))
    ) as h, sync_playwright() as pw:
        threading.Thread(target=h.serve_forever, daemon=True).start()
        opts = software_gl()
        opts["args"] += [
            "--disable-background-timer-throttling",
            "--disable-renderer-backgrounding",
            "--disable-backgrounding-occluded-windows",
        ]
        browsers = []
        pages = []
        errors = []
        for i in range(4):
            b = pw.chromium.launch(executable_path="/usr/bin/chromium", **opts)
            browsers.append(b)
            ctx = b.new_context(viewport={"width": 960, "height": 540})
            ctx.add_init_script(
                "localStorage.rc_grow=JSON.stringify({lv:1,st:{},sk:['cleave']});localStorage.rc_name='"
                + f"測試{i}"
                + "';localStorage.rc_look=btoa(JSON.stringify({sex:'m',hair:0}));"
            )
            ctx.add_init_script(path=HERE.parent / "t198/wire.js")
            # 先進場的視窗只在等候其他頁載入時暫停，避免軟體繪製拖慢尚未進場者。
            ctx.add_init_script("""{
              const ready=setInterval(()=>{
                if(window.__dbg?.creaturesReady&&window.__mobSync?.host&&!document.getElementById('load')){
                  clearInterval(ready);__dbg.manual(true);window.ready198=true
                }
              },250)
            }""")
            p = ctx.new_page()
            pages.append(p)
            p.on(
                "pageerror",
                lambda e: (errors.append(str(e)), print("錯誤", str(e)[:160])),
            )
            for url in files:
                p.route(
                    url,
                    lambda r: r.fulfill(
                        path=files[r.request.url], content_type="application/javascript"
                    ),
                )
            p.route(
                "**/test/fake-supabase/client.js",
                lambda r: r.fulfill(
                    path=HERE.parent / "mp/fake_client.js",
                    content_type="application/javascript",
                ),
            )
            p.route(
                "https://fonts.googleapis.com/**",
                lambda r: r.fulfill(body="", content_type="text/css"),
            )
            p.goto(
                f"http://127.0.0.1:{h.server_port}/map/index.html?go&q=low&mp=1&nopos&relay=ws://127.0.0.1:{port}/room/realmclimb-08&sbfake=http://127.0.0.1:{port}",
                wait_until="domcontentloaded",
            )

        for i, p in enumerate(pages):
            p.wait_for_function(
                "window.ready198",
                timeout=300000,
            )
            print(
                i,
                p.evaluate(
                    "i=>{wire.offset=3+11*i;return [__mobSync.me,__mobSync.host,wire.ws.url]}",
                    i,
                ),
            )

        def allp(expr):
            return [p.evaluate(expr) for p in pages]

        allp("__dbg.manual(false)")
        pages[0].wait_for_timeout(6500)
        for _ in range(30):
            if len(set(allp("__mobSync.host"))) == 1 and allp("RCMP.online") == [4] * 4:
                break
            pages[0].wait_for_timeout(500)
        else:
            raise AssertionError("四人未完成選主")

        def fight(name, ids, weak=False, duration=600):
            import base64

            def grab(i, cdp):
                def save(e):
                    ts = round(e["metadata"]["timestamp"] * 1000)
                    (out / f"{i}-{ts}.jpg").write_bytes(base64.b64decode(e["data"]))
                    cdp.send("Page.screencastFrameAck", {"sessionId": e["sessionId"]})

                cdp.on("Page.screencastFrame", save)
                cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 88})

            for i, p in enumerate(pages):
                grab(i, p.context.new_cdp_session(p))
            print(name)
            for i, p in enumerate(pages):
                p.evaluate(
                    (HERE / "watch.js").read_text(), dict(i=i, ids=ids, weak=weak)
                )
            pages[0].wait_for_timeout(15000)
            start = int(time.time() * 1000) + 6000
            host = allp("__mobSync.host")[0]
            for i, p in enumerate(pages):
                p.evaluate(
                    """({start,host})=>{
           setTimeout(()=>{
            for(const [j,m] of mobs198.entries()){
              m.X=m.hx=423;m.Y=m.hy=239+j;m.y=__dbg.gridH(m.X,m.Y);m.bfOk=false;m.cb.agg=true
            }
            wire.reset();run198.go=true;run198.start=start
            run198.original=host
           },start-Date.now())
          }""",
                    dict(start=start, host=host),
                )
            for _ in range(duration // 5):
                pages[0].wait_for_timeout(5000)
                rows = allp(
                    "()=>[run198.frames.length,__mobSync.host,run198.cut||0,mobs198.map(m=>m.cb.hp),Math.round(mobs198[0].X),__dbg.renderer.info.render.triangles,wire.count]"
                )
                print(int(time.time() * 1000) - start, rows)
                if (
                    all(row[0] > 8 and abs(row[4] - 423) < 10 for row in rows)
                    and not any(row[2] for row in rows)
                    and len(set(row[1] for row in rows)) == 1
                    and any(row[3][0] < 332 for row in rows)
                ):
                    # 只允許當下四人共識的單一主控斷線。
                    chosen = next(
                        p for p in pages if p.evaluate("__mobSync.me") == rows[0][1]
                    )
                    chosen.evaluate(
                        "()=>{if(__mobSync.me===__mobSync.host&&!run198.cut){run198.cut=Date.now();wire.ws.close()}}"
                    )
                if all(not any(row[3]) for row in rows):
                    pages[0].wait_for_timeout(10000)
                    break
            rows = allp(
                "()=>{run198.stop=true;__dbg.keys.forward=false; run198.sec=wire.sec;run198.first=wire.first;return JSON.stringify(run198)}"
            )
            rows = list(map(json.loads, rows))
            (out / (name + ".json")).write_text(json.dumps(rows))
            assert (
                sum("rejoin" in r for r in rows) == sum("cut" in r for r in rows) == 1
            )

        if case in ("normal", "weak"):
            # 兩場都以等級 4 測完整擊殺，沿用正常升級與配點。
            allp("""()=>{
                for(let i=0;i<3 && __grow.get().lv<4;i++) __grow.exp(__grow.get().need)
                __grow.alloc('end',20)
                __grow.alloc('str',10)
            }""")
        fight(case, [112, 113, 114], case == "weak")
        assert not errors, errors
        for b in browsers:
            b.close()
finally:
    server.terminate()
    server.wait()
