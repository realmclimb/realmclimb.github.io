"""兩個獨立桌面視窗進入同一個本機房間。只在觀察端延後／漏掉姿勢訊息。"""

from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer
import json, sys, os, threading, subprocess
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / x) for x in ("smoke", "mp", "perf")]
import smoke
from quality import software_gl
from relay_port import relay_port

out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)
server = subprocess.Popen(
    ["node", HERE.parent / "mp/fake_server.mjs", "0"],
    stdout=open(out / "server.log", "w"),
    stderr=subprocess.STDOUT,
)
port = relay_port(server, out / "server.log")
files = smoke.scripts()
code = (smoke.ROOT / "map/mp/mp.js").read_text()
hook = """
let seed=190, count=0, due=0;
function testPose(r,s) {
  if (window.testEnd && s[4]==='MH_A1')window.terminal=true
  if (window.terminal && s[4]==='Sword_Idle') {
    window.terminal=false;window.lostAt=performance.now();return
  }
  if (!window.jitter) return ingest(r,s)
  const rnd=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  if(count%20===0)window.lose=count+Math.floor(rnd()*20)
  if(count++===window.lose){window.loss++;return}
  const t=performance.now()
  due=Math.max(due,t+80+rnd()*120)
  setTimeout(()=>ingest(r,s),due-t)
}
"""
code = (
    code.replace("ingest(r, pr.s);", "testPose(r, pr.s);")
    .replace("function ingest(r, s) {", hook + "function ingest(r, s) {")
    .replace(
        "if (r.ns === 0) { r.x = X;",
        "window.samples?.push([now,...s]); if (r.ns === 0) { r.x = X;",
    )
    .replace(
        "interp(r, now); animTick(r, now);",
        "interp(r, now); animTick(r, now); window.ft=now;",
    )
)
try:
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(smoke.Local, directory=str(smoke.ROOT))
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
                + ["測試劍士", "觀察者"][i]
                + "';localStorage.rc_look=btoa(JSON.stringify({sex:'m',hair:0}));"
            )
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
            html = (
                (smoke.ROOT / "map/index.html")
                .read_text()
                .replace(
                    "let MANUAL=false;", "let MANUAL=false;renderer.render=()=>{};"
                )
                .replace(
                    "cbUpdate(dt,gdt);if(!firstFiles)",
                    "cbUpdate(dt,gdt);if(window.focus190){window.__mpTick(dt);gameInput.endFrame();return}if(!firstFiles)",
                )
            )
            p.route(
                "**/map/index.html*",
                lambda r: r.fulfill(body=html, content_type="text/html"),
            )
            if i:
                p.route(
                    "**/mp/mp.js*",
                    lambda r: r.fulfill(
                        body=code, content_type="application/javascript"
                    ),
                )
            p.goto(
                f"http://127.0.0.1:{h.server_port}/map/index.html?go&q=low&mp=1&nopos&relay=ws://127.0.0.1:{port}/room/realmclimb-08&sbfake=http://127.0.0.1:{port}",
                wait_until="domcontentloaded",
            )
        A, B = pages
        for i, p in enumerate(pages):
            p.wait_for_function(
                '!document.getElementById("load")&&window.__dbg?.creaturesReady&&window.RCMP?.connected',
                timeout=300000,
            )
            print("進場", i)
            p.evaluate(
                """i=>{
         const d=__dbg;d.teleport(560+i*4,240);d.P.head=d.cam.yaw=i?-1.57:1.57;d.cam.pitch=.18;d.cam.dist=5;
         // 軟體顯卡的雙窗光柵低於 3 fps，進場後改量原速 rAF。觀察窗只保留多人每幀更新與骨架。
         d.renderer.render=()=>{};document.body.style.display='none';window.focus190=true
         if(i){
          d.manual(true)
          let t=performance.now()
          function observe(now){window.__mpTick(Math.max(0,Math.min(.05,(now-t)/1000)));t=now;requestAnimationFrame(observe)}
          requestAnimationFrame(observe)
         }
        }""",
                i,
            )
        for p in pages:
            p.wait_for_function(
                "[...RCMP.remotes.values()].some(r=>r.mix&&r.cur&&r.vis)",
                timeout=120000,
            )
        print("雙窗就緒", B.evaluate("RCMP.dbg().remotes"))
        B.evaluate("""()=>{
       const tick=__mpTick
       window.__mpTick=dt=>{
        tick(dt)
        const r=[...RCMP.remotes.values()][0]
        if(r?.cur&&window.frames190)frames190.push([ft,dt,r.anim.n,r.anim.rs,r.anim.ts,r.cur.time,r.cur.getClip().duration,r.cur.getClip().name])
       }
    }""")
        for weak in [False, True]:
            B.evaluate(
                "w=>{window.samples=[];window.frames190=[];window.jitter=w;window.loss=0}",
                weak,
            )
            src = A.evaluate((HERE / "fight.js").read_text())
            B.wait_for_timeout(1300)
            data = B.evaluate("()=>({frames:frames190,samples,loss})")
            data.update(src=src, errors=errors)
            (out / ("weak.json" if weak else "normal.json")).write_text(
                json.dumps(data, ensure_ascii=False)
            )
            print(
                weak,
                len(data["frames"]),
                len(data["samples"]),
                data["loss"],
                sorted(set(r[2] for r in data["frames"])),
                src["actions"][:14],
            )
        # 同片段連播與漏收最後一筆的定向測試，獨立於打狼量測。
        B.evaluate(
            "()=>{window.testEnd=true;window.jitter=false;window.samples=[];window.frames190=[]}"
        )
        A.evaluate("""async()=>{
      const d=__dbg; d.manual(true)
      const tick=__mpTick, start=performance.now()
      let t=start, prev=-1, act
      await new Promise(ok=>{
        function step(now){
          const n=Math.max(0,Math.floor((now-start)/550))
          if(n!==prev){
            prev=n
            if(n<3){d.heroPlayCB('MH_A1',0,0,true);act=d.heroActs.MH_A1}
            else if(n===3){d.heroPlayCB('Sword_Idle',.1,1,false);act=d.heroActs.Sword_Idle}
          }
          act.time=n<3?Math.min(.4,(now-start-n*550)/1000):((now-start-1650)/1000)%act.getClip().duration
          tick(Math.min(.05,(now-t)/1000));t=now
          if(now-start<3000)requestAnimationFrame(step);else ok()
        }
        requestAnimationFrame(step)
      })
    }""")
        extra = B.evaluate("()=>({samples,frames:frames190,lostAt:window.lostAt})")
        (out / "boundary.json").write_text(json.dumps(extra))
        print(
            "重播與漏收",
            [(v[5], v[6], v[9]) for v in extra["samples"]],
            extra.get("lostAt"),
        )
        assert len({v[9] for v in extra["samples"] if v[5] == "MH_A1"}) == 3
        assert extra.get("lostAt") and extra["frames"][-1][2] == "Sword_Idle"
        assert not errors, errors
        b.close()
finally:
    server.terminate()
    server.wait()
