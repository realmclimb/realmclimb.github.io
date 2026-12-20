"""四個獨立 Chromium 桌面客戶端在本機同房，輸出取樣 JSON。用法見 T198 報告。"""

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
if case not in ("normal", "weak", "boss", "personal", "double", "suite", "full"):
    raise SystemExit("請指定 normal、weak、double、personal、boss 、suite 或 full")
out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)
html = (
    (smoke.ROOT / "map/index.html")
    .read_text()
    .replace("let MANUAL=false;", "let MANUAL=false;renderer.render=()=>{};")
    .replace(
        "cbUpdate(dt,gdt);if(!firstFiles)",
        "cbUpdate(dt,gdt);if(window.focus198){window.__mpTick?.(dt);gameInput.endFrame();return}if(!firstFiles)",
    )
)


class Local(smoke.Local):
    # 由本機 HTTP 供應測試入口，保留瀏覽器對本機來源的正常判斷。
    def do_GET(self):
        if self.path.partition("?")[0] != "/map/index.html":
            return super().do_GET()
        data = html.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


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
        b = pw.chromium.launch(executable_path="/usr/bin/chromium", **opts)
        pages = []
        errors = []
        for i in range(4):
            ctx = b.new_context(viewport={"width": 960, "height": 540})
            ctx.add_init_script(
                "localStorage.rc_grow=JSON.stringify({lv:1,st:{},sk:['cleave']});localStorage.rc_name='"
                + f"測試{i}"
                + "';localStorage.rc_look=btoa(JSON.stringify({sex:'m',hair:0}));"
            )
            ctx.add_init_script(path=HERE / "wire.js")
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
                '!document.getElementById("load")&&window.__dbg?.creaturesReady&&window.__mobSync?.host',
                timeout=300000,
            )
            print(
                i,
                p.evaluate(
                    'i=>{window.focus198=true;document.body.style.display="none";wire.offset=3+11*i;return [__mobSync.me,__mobSync.host,wire.ws.url]}',
                    i,
                ),
            )

        def allp(expr):
            return [p.evaluate(expr) for p in pages]

        # 讓每個客戶端以真實經過時間獨立推進。跳過場景光柵，不加速網路或戰鬥。
        allp("""()=>{
            __dbg.manual(true)
            __dbg.renderer.render=()=>{}
            let last=performance.now()
            window.clock=setInterval(()=>{
                const n=performance.now()
                __dbg.frame(1,Math.min(.05,(n-last)/1000))
                last=n
            },33)
        }""")
        pages[0].wait_for_timeout(6500)
        for _ in range(30):
            if len(set(allp("__mobSync.host"))) == 1 and allp("RCMP.online") == [4] * 4:
                break
            pages[0].wait_for_timeout(500)
        else:
            raise AssertionError("四人未完成選主")

        def fight(name, ids, weak=False, cut=False, duration=14):
            print(name)
            for i, p in enumerate(pages):
                p.evaluate(
                    (HERE / "watch.js").read_text(), dict(i=i, ids=ids, weak=weak)
                )
            pages[0].wait_for_timeout(1500)
            start = int(time.time() * 1000) + 1000
            host = allp("__mobSync.host")[0]
            for i, p in enumerate(pages):
                p.evaluate(
                    """({start,host,cut,double})=>{
           setTimeout(()=>{
            if(mobs198[0].sp==='lynx'){
             __dbg.teleport(582,349);__demo.lynx(true,592,343)
            }else for(const [j,m] of mobs198.entries()){
              m.X=m.hx=423;m.Y=m.hy=239+j;m.y=__dbg.gridH(m.X,m.Y);m.bfOk=false;m.cb.agg=true
            }
            if(double)setTimeout(()=>{if(__mobSync.me===__mobSync.host){run198.secondCut=Date.now();wire.ws.close()}},7000)
            wire.reset();run198.go=true;run198.start=start
            if(cut&&host===__mobSync.me)setTimeout(()=>{run198.cut=Date.now();wire.ws.close()},2500)
           },start-Date.now())
          }""",
                    dict(start=start, host=host, cut=cut, double=name == "double"),
                )
            pages[0].wait_for_timeout((duration + 1) * 1000)
            rows = allp(
                "()=>{clearInterval(observer198);__dbg.keys.forward=false; run198.sec=wire.sec;run198.first=wire.first;return JSON.stringify(run198)}"
            )
            rows = list(map(json.loads, rows))
            (out / (name + ".json")).write_text(json.dumps(rows))

        if case in ("double", "full"):
            # 連續換手場以等級 4 測完整擊殺，沿用正常升級與配點。
            allp("""()=>{
                for(let i=0;i<3 && __grow.get().lv<4;i++) __grow.exp(__grow.get().need)
                __grow.alloc('end',20)
                __grow.alloc('str',10)
            }""")
        if case in ("suite", "full"):
            fight(
                "double" if case == "full" else "weak", [112, 113, 114], True, True, 20
            )
            pages[0].wait_for_timeout(5000)
            allp("""()=>{
                document.querySelector('#rcRevive[open] button')?.click()
                __dbg.teleport(325,380)
                wire.weak=false
            }""")
            assert not any(allp("__dbg.CB.dead"))
            case = "boss"
        if case == "boss":
            # 使用遊戲升級與分配介面準備滿級測試角色，測個人擊殺和掉落隔離。
            allp("""()=>{
                __grow.exp(10000000)
                __grow.alloc('str',125-__grow.get().st.str)
                __grow.alloc('end',__grow.get().pts)
            }""")
        if case in ("boss", "personal"):
            fight(case, ["lynx"], case == "boss", case == "boss", 52)
        else:
            fight(case, [112, 113, 114], case != "normal", case != "normal", 18)
        assert not errors, errors
        b.close()
finally:
    server.terminate()
    server.wait()
