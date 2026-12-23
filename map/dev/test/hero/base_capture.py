"""一次性平地回放。用本機 Chromium 載入指定工作樹，模組和頁面從同一個工作樹讀取。
輸出的骨骼矩陣、蒙皮不提交。各版本用相同的輸入與步長，測試中不傳送多人資料。
"""

import base64, json, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / "smoke"))
from smoke import ROOT, Local, scripts, sync_playwright
import os
ROOT = Path(os.environ.get("HERO_TREE", ROOT)).resolve()

KEEP = ("/SW", "cloak", "index.json")  # 其他場景模型不載入，省記憶體


def main(out, prefix, sexes="mf"):
    http = ThreadingHTTPServer(("127.0.0.1", 0), partial(Local, directory=str(ROOT)))
    threading.Thread(target=http.serve_forever, daemon=True).start()
    files = scripts()
    with sync_playwright() as pw:
        for sex in sexes:
            b = pw.chromium.launch(
                executable_path=which("chromium"),
                args=[
                    "--enable-unsafe-swiftshader",
                    "--js-flags=--max-old-space-size=1500",
                ],
            )
            a = b.new_page(viewport={"width": 640, "height": 360})
            a.on("pageerror", lambda x: print("錯誤", str(x)[:300]))
            source = (ROOT / "map/index.html").read_text()
            fixture = (here / "base_replay.js").read_text().replace("\n;(", "\n(").lstrip(";")
            if prefix.endswith("X"):
                fixture = fixture.replace("globalThis.heroTestLinks", "true", 1)
            if prefix[:2] in ("up", "dn"):
                fixture = fixture.replace("globalThis.heroTestCliff", json.dumps(prefix[:2]), 1)
            # 僅覆寫本機回應，不寫入地圖。離地高度與接地查詢採同一平面。
            assert "P.y-walkTop(P.X,P.Y,P.y)),w=P.vy-JG" in source
            source = source.replace(
                "P.y-walkTop(P.X,P.Y,P.y)),w=P.vy-JG", "P.y-0),w=P.vy-JG"
            )
            source = source.replace(
                "window.__ok=true;window.__dbg=",
                "window.baseReady=()=>!!heroContact&&!!motion?.hero;window.replayHero=()=>{return (\n"
                + fixture
                + "\n)}; window.baseMesh=()=>{return (\n"
                + (here / "base_mesh.js").read_text().lstrip(";")
                + "\n)};window.__ok=true;window.__dbg=",
            )
            a.route(
                "**/map/index.html*",
                lambda r: r.fulfill(body=source, content_type="text/html"),
            )
            for src in files:
                a.route(
                    src,
                    lambda r: r.fulfill(
                        path=files[r.request.url], content_type="application/javascript"
                    ),
                )
            a.route(
                "https://fonts.googleapis.com/**",
                lambda r: r.fulfill(body="", content_type="text/css"),
            )
            a.route(
                "**/map/m/**",
                lambda r: (
                    r.continue_()
                    if any(k in r.request.url for k in KEEP)
                    else r.abort()
                ),
            )
            a.add_init_script(
                f"localStorage.rc_name='測試';localStorage.rc_cid='t1';localStorage.rc_grow=JSON.stringify({{lv:10,exp:0,st:{{str:20,agi:15,acc:5,int:20,luk:5,end:15}},pts:40,kc:{{}},sk:['cleave','dash','pierce','flurry','fire','enFire','enIce'],orb:0}});localStorage.rc_look=btoa(JSON.stringify({{sex:'{sex}'}}))"
            )
            a.add_init_script(
                """Object.defineProperty(window,"__dbg",{configurable:true,set(d){Object.defineProperty(window,"__dbg",{value:d,writable:true,configurable:true});if(d?.renderer){window.orig=d.renderer.render.bind(d.renderer);d.renderer.render=()=>{}}}})"""
            )
            a.goto(
                f"http://127.0.0.1:{http.server_port}/map/index.html?go&q=low&mp=0&nopos&gt=12&wx=clear",
                wait_until="domcontentloaded",
            )
            a.wait_for_function(
                "()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return d.heroRoot&&d.heroActs?.MH_A1&&d.heroActs?.Swim_Forward&&window.baseReady?.()}",
                polling=300,
                timeout=220000,
            )
            assert a.evaluate("__dbg.CCH.api.S.sex") == sex
            value = a.evaluate("replayHero()")
            (out / (prefix + sex + ".raw")).write_bytes(
                base64.b64decode(value.pop("arr"))
            )
            (out / (prefix + sex + ".json")).write_text(json.dumps(value))
            if prefix == "base":
                (out / ("mesh" + sex + ".json")).write_text(
                    json.dumps(a.evaluate("baseMesh()"))
                )
            b.close()
    http.shutdown()


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    main(out, sys.argv[2])
