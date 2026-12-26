"""進場冷熱快取與揭幕畫面回歸。執行參數及環境參見 dev/docs/t177/README.md。"""

import base64
import json
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from quality import software_gl
from startup import Server, configure, smoke

VIS = os.getenv("VIS")
PAIR = os.getenv("PAIR_ROOT")
root = Path(os.getenv("GAME_ROOT", smoke.ROOT))
out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)
INIT = """(()=>{
performance.setResourceTimingBufferSize(9000)
window.stages={}
let seed=177
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
Date.now=()=>1800000180000
addEventListener('click',e=>{if(e.target.id==='bStart')stages.click=performance.now()},true)
const watch=new MutationObserver(()=>{
 const b=document.getElementById('bStart'),l=document.getElementById('load')
 if(b&&!b.disabled&&!stages.title)stages.title=performance.now()
 const msg=document.getElementById('lmsg')?.textContent
 if(msg)stages[msg]=performance.now()
 if(l?.classList.contains('out')&&!stages.out){
  stages.out=performance.now()
  watch.disconnect()
  __dbg.manual(true)
 }
})
watch.observe(document,{attributes:true,childList:true,subtree:true})
})()"""
CAPTURE = """window.capture=()=>{
 const d=__dbg,r=d.renderer,c=d.CCH.api.C,v=__v6,f=c.face
 d.frame(1,0)
 const gl=r.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
 const pixels=new Uint8Array(w*h*4)
 gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
 if(gl.getError())throw Error('WebGL 讀回失敗')
 const picture=r.domElement.toDataURL("image/webp",.94)
 const names=front.map(s=>s.tpl?s.n:null)
 if(!hints.every(n=>names.includes(n)))throw Error('出生點預抓清單與擺設不符')
 const result={names,picture,w,h,prep:window.__prepMs,scalp:window.__scT,terrain:terrainMs,
  hair:!!c.hairObj,body:!!d.heroRoot,walls:!!v.WALLM,towers:!!v.TOWERM,
  foot:v.FOOT.length,planted:window.__planted?.length,quality:d.quality}
 window.pictureReady=(async()=>{
  const hash=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,"0")).join("")
  for(const [k,x] of Object.entries({pixels,indices:f.skinIdx,weights:f.skinW,skin:f.base,face:f.cx.getImageData(0,0,f.TW,f.TH).data, ...fields}))result[k]=await hash(x)
  return result
 })()
}"""


def run(ctx, url, q, speed, name):
    p = ctx.new_page()
    p.set_default_timeout(250000)
    p.on("pageerror", lambda err: print("網頁錯誤", str(err)))
    # 暖啟仍走創角，保留模型和 HTTP 快取。
    p.add_init_script("localStorage.removeItem('rc_name');localStorage.removeItem('rc_look')")
    p.add_init_script(INIT.replace("__dbg.manual(true)", "__dbg.manual(true);capture()") if VIS else INIT)
    if VIS:
        p.add_init_script(CAPTURE)
    c = ctx.new_cdp_session(p)
    c.send("Network.enable")
    c.send(
        "Network.emulateNetworkConditions",
        dict(offline=False, latency=60, downloadThroughput=speed * 125000, uploadThroughput=625000),
    )
    rows = {}
    errors = []
    logs = []

    def start(e):
        u = e["request"]["url"]
        if u.startswith("http"):
            rows[e["requestId"]] = dict(
                url=urlsplit(u).path,
                key=urlsplit(u).query,
                t=e["timestamp"],
                wall=e["wallTime"],
                size=0,
                cache=False,
                parts=[],
            )

    def update(e, **kw):
        if r := rows.get(e["requestId"]):
            r.update(kw)

    def chunk(e):
        if (r := rows.get(e["requestId"])) and e["encodedDataLength"]:
            r["parts"].append([e["timestamp"], e["encodedDataLength"]])

    c.on("Network.requestWillBeSent", start)
    c.on("Network.requestServedFromCache", lambda e: update(e, cache=True))
    c.on(
        "Network.responseReceived",
        lambda e: update(e, status=e["response"]["status"], disk=e["response"]["fromDiskCache"]),
    )
    c.on("Network.dataReceived", chunk)
    c.on("Network.loadingFinished", lambda e: update(e, end=e["timestamp"], size=e["encodedDataLength"]))
    c.on("Network.loadingFailed", lambda e: update(e, end=e["timestamp"], failed=e["errorText"]))
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on(
        "console",
        lambda m: (
            logs.append(m.text[:130])
            if m.type in ["warning", "error"] or "fail" in m.text or " ok" in m.text
            else None
        ),
    )
    p.goto(url, wait_until="domcontentloaded")
    assert not errors, errors
    p.click("#bStart")
    p.wait_for_function("!!stages.out", polling=50)
    assert not errors, errors
    print(name, "out", p.evaluate("[stages.title,stages.click,stages.out,__dbg.quality]"), errors, flush=True)
    assert p.locator("#ccPanel").is_visible()
    if VIS:
        result = p.evaluate("pictureReady")
        (out / (name + ".webp")).write_bytes(base64.b64decode(result.pop("picture").split(",")[1]))
        (out / (name + ".json")).write_text(json.dumps(result, ensure_ascii=False))
        print(name, result)
        assert (
            result["quality"] == q
            and all(result["names"])
            and all(result[k] for k in ("hair", "body", "walls", "towers"))
            and not errors
        )
        p.close()
        return
    if PAIR:
        # 每次使用全新來源，確定沒有命中上一輪的 HTTP 與 Cache Storage。
        assert all(not r["cache"] and not r.get("disk") for r in rows.values())
        data = p.evaluate(
            "()=>({stages,quality:__dbg.quality,prep:window.__prepMs,scalp:window.__scT,terrain:window.terrainMs})"
        )
        assert data["quality"] == q
        (out / (name + ".json")).write_text(json.dumps(data, ensure_ascii=False))
        p.close()
        return
    # 進場後才啟動遠景串流。手動停格時需先送出角色並完成轉場。
    p.click("#ccRail button:last-child")   # 名字在最後一頁
    p.fill("#ccName", "艾柏旅人")
    p.click("#ccNext")
    p.click("#ccGo")
    p.wait_for_function("document.querySelector('#ccUI').classList.contains('out')", polling=100)
    p.evaluate("window.finishCreation()")
    p.wait_for_function(
        """__dbg.sceneryReady && __dbg.creaturesReady && RC_HQ.ready &&
   __npc.mix.length===__npc.list.length && !__gate().LN && !__gate().LQ""",
        polling=100,
    )
    if os.getenv("GUEST"):
        p.evaluate("__dbg.frame(1,1/30)")
        p.wait_for_function("window.RC_INGAME_MUSIC && !document.body.classList.contains('ccm')", polling=100)
        p.wait_for_timeout(4000)
    ready = p.evaluate("performance.now()")
    for i in range(24):
        n = len(rows)
        p.wait_for_timeout(550)
        if n == len(rows) and all("end" in r or r["url"].endswith("/basis/worker.js") for r in rows.values()):
            break
    data = p.evaluate(
        """()=>({stages,origin:performance.timeOrigin,q:__dbg.quality,npc:__npc.mix.length,mobs:__dbg.MOBS.length,hq:RC_HQ,gate:__gate(),drain:performance.now()})"""
    )
    nav = next(iter(rows.values()))
    t0 = nav["t"] + data["origin"] / 1000 - nav["wall"]
    for r in rows.values():
        for k in ("t", "end"):
            if k in r:
                r[k] = round((r[k] - t0) * 1000, 2)
        r["pre"] = (
            r["size"]
            if r.get("end", 1e12) <= data["stages"]["out"]
            else sum(n for t, n in r["parts"] if (t - t0) * 1000 <= data["stages"]["out"])
        )
        del r["parts"], r["wall"]
    data["drain"] = max(ready, max(r.get("end", 0) for r in rows.values()))
    data.update(rows=list(rows.values()), errors=errors, logs=logs)
    (out / (name + ".json")).write_text(json.dumps(data, ensure_ascii=False))
    print(
        name,
        "done",
        round(data["drain"]),
        len(rows),
        sum(r["pre"] for r in rows.values()),
        sum(r["size"] for r in rows.values()),
        errors,
        [
            r["url"]
            for r in rows.values()
            if r.get("status", 200) >= 400 or ("end" not in r and not r["url"].endswith("/basis/worker.js"))
        ][:5],
        flush=True,
    )
    p.close()
    assert not errors and not data["hq"]["failed"] and data["q"] == q
    assert all(
        not r.get("failed")
        and r.get("status", 200) < 400
        and ("end" in r or r["url"].endswith("/basis/worker.js"))
        for r in rows.values()
    )


def compare():
    # 共用已啟動的圖形驅動，分開各次的 HTTP 來源。不同連接埠隔離角色、模型快取。
    assert not VIS
    with TemporaryDirectory(dir=out) as profile, sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(
            profile,
            executable_path=which("chromium"),
            viewport={"width": 960, "height": 540},
            **software_gl(),
        )
        ports = set()

        def sample(item, version, label):
            q, speed = item.split("-")
            source = Path(PAIR) if version == "before" else root
            with ThreadingHTTPServer(("127.0.0.1", 0), partial(Server, directory=str(source))) as srv:
                assert srv.server_port not in ports
                ports.add(srv.server_port)
                configure(srv, source / "map/index.html")
                # 單獨統計同步運算，讓 __prepMs 排除等待角色下載的時間。
                js = (source / "map/cc/cc.js").read_text()
                anchor = " const root=gl.scene;let sk;"
                assert anchor in js
                js = js.replace(
                    "async function prepare(sex){const t0=performance.now();", "async function prepare(sex){"
                ).replace(anchor, " const t0=performance.now();" + anchor, 1)
                cc = out / "timed-cc.js"
                cc.write_text(js)
                srv.vendor["/map/cc/cc.js"] = cc
                srv.html = srv.html.replace(
                    b"buildTerrain();",
                    b"{const t=performance.now();buildTerrain();window.terrainMs=performance.now()-t}",
                )
                threading.Thread(target=srv.serve_forever, daemon=True).start()
                try:
                    run(
                        ctx,
                        f"http://127.0.0.1:{srv.server_port}/map/index.html?mp=0&q={q}",
                        q,
                        int(speed),
                        label,
                    )
                finally:
                    srv.shutdown()

        sample(sys.argv[2], "before", "warmup")
        for i in range(3):
            for item in sys.argv[2:]:
                for version in ["after", "before"] if i % 2 else ["before", "after"]:
                    sample(item, version, f"{item}-{i}-{version}")
        ctx.close()


if PAIR:
    compare()
    sys.exit(0)

with (
    ThreadingHTTPServer(("127.0.0.1", 0), partial(Server, directory=str(root))) as srv,
    sync_playwright() as pw,
):
    configure(srv, root / "map/index.html")
    srv.html = srv.html.replace(b"function ccmTick(dt)", b"window.finishCreation=()=>ccmTick(1.2);function ccmTick(dt)")
    if VIS:
        h = srv.html.decode().replace(
            "first.sort((a,b)=>a.dist-b.dist);",
            'first.sort((a,b)=>a.dist-b.dist);window.front=first;window.hints=typeof ENTRY_NEAR==="undefined"?[]:ENTRY_NEAR;window.fields={G,AW,AW2};',
        )
        h = h.replace(
            "buildTerrain();",
            "{const t=performance.now();buildTerrain();window.terrainMs=performance.now()-t}",
        )
        srv.html = h.encode()
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    for item in sys.argv[2:]:
        q, speed = item.split("-")
        profile = TemporaryDirectory(dir=out)
        ctx = pw.chromium.launch_persistent_context(
            profile.name,
            executable_path=which("chromium"),
            viewport={"width": 960, "height": 540},
            **software_gl(),
        )
        for cache in ("cold",) if VIS or os.getenv("ONCE") else ("cold", "warm"):
            run(
                ctx,
                f"http://127.0.0.1:{srv.server_port}/map/index.html?mp=0&q={q}",
                q,
                int(speed),
                item + "-" + cache,
            )
        ctx.close()
        profile.cleanup()
