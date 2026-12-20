"""雙客戶端逐場測試擊殺事件差。從 map 目錄執行，輸出目錄需含修前的 before.mjs。"""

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

version, first, number = sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
assert version in ("before", "after")
out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)
html = (
    (smoke.ROOT / "map/index.html")
    .read_text()
    .replace("cbUpdate(dt,gdt);if(!firstFiles", "cbUpdate(dt,gdt);if(window.focus198){window.__mpTick?.(dt);gameInput.endFrame();return}if(!firstFiles")
    .replace("window.__grow={", "window.resetPlayer=()=>{GROW.exp=0;CB.hp=D.maxHp;CB.st=D.maxSt;CB.mp=D.maxMp};window.__grow={")
    .replace("let MANUAL=false;", "let MANUAL=false;renderer.render=()=>{};")
)

assert all(mark in html for mark in ("window.resetPlayer=", "if(window.focus198)", "renderer.render=()=>{}"))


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
        for i in range(2):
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
            if version == 'before':
                p.route('**/mp/mobsync.mjs*',lambda r:r.fulfill(path=out/'before.mjs',content_type='application/javascript'))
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
                timeout=480000,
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

        allp("""()=>{
            window.focus198=true;document.body.style.display="none";let last=performance.now()
            window.clock=setInterval(()=>{
                const n=performance.now()
                __dbg.frame(1,Math.min(.05,(n-last)/1000))
                window.drive?.(); last=n
            },33)
        }""")
        pages[0].wait_for_timeout(6500)
        for _ in range(30):
            if len(set(allp("__mobSync.host"))) == 1 and allp("RCMP.online") == [2] * 2:
                break
            pages[0].wait_for_timeout(500)
        else:
            raise AssertionError("兩人未完成選主")

        allp((HERE / 'match.js').read_text())
        for j in range(first, first + number):
            for k, weak in enumerate([False, True] if j % 2 else [True, False]):
                name = f"{version}-{'weak' if weak else 'normal'}-{j:02}"
                args = dict(start=int(time.time()*1000)+700, gen=100+2*j+k, weak=weak, offset=(3+j*17)%50)
                for p in pages:
                    p.evaluate("args=>begin(args)",args)
                for i in range(250):
                    pages[0].wait_for_timeout(120)
                    if all(allp("round202.kills.length")):
                        break
                pages[0].wait_for_timeout(700)
                rows = sorted(allp("round202"),key=lambda r:not r['mine'])
                (out / (name+'.json')).write_text(json.dumps(rows))
                print(name,[(r['kills'],r['snap'],r['flips'],r['hero'],r['hp'][-1],r['loss'],r['packets']) for r in rows],flush=True)
                if errors or any(not r['hero'] or len(r['kills']) != 1 for r in rows):
                    raise AssertionError(errors or name)
        b.close()
finally:
    server.terminate()
    server.wait()
