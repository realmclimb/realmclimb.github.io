"""從 map 執行 prepare 與量測，使用 Wrangler Pages 的本機靜態網站。"""

import json, sys, shutil
from pathlib import Path
from types import SimpleNamespace
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "perf"))
from startup import configure
from quality import software_gl

out = Path(sys.argv[1]).resolve()
site = out / "site"
host = "http://127.0.0.1:8934"
if sys.argv[2] == "prepare":
    if site.exists():
        raise ValueError("請指定空的輸出目錄")
    for folder in ["js", "assets"]:
        shutil.copytree("../" + folder, site / folder)
    shutil.copytree(
        ".",
        site,
        dirs_exist_ok=True,
        ignore=shutil.ignore_patterns(
            "test", "docs", "out", ".wrangler", "__pycache__"
        ),
    )
    cfg = SimpleNamespace()
    configure(cfg, site / "index.html")
    (site / "vendor").mkdir()
    for url, f in cfg.vendor.items():
        shutil.copyfile(f, site / url[1:])
    (site / "index.html").write_bytes(
        cfg.html.replace(
            b"let MANUAL=false;", b"let MANUAL=false;renderer.render=()=>{};"
        ).replace(b"location.hostname==='realmclimb.pages.dev'", b"true")
    )
    f = site / "dev/render/model_cache.mjs"
    f.write_text(f.read_text().replace("https://realmclimb.pages.dev/", host + "/"))
    f = site / "dev/render/basis/worker.js"
    f.write_text(
        f.read_text().replace(
            "self.location.hostname === 'realmclimb.pages.dev'", "true"
        )
    )
    sys.exit()

with sync_playwright() as pw:
    if (out / "browser").exists():
        raise ValueError("冷啟必須使用全新瀏覽器目錄")
    ctx = pw.chromium.launch_persistent_context(
        out / "browser",
        executable_path="/usr/bin/chromium",
        viewport={"width": 1366, "height": 768},
        **software_gl()
    )
    for case in ["cold", "warm"]:
        p = ctx.new_page()
        p.set_default_timeout(240000)
        p.add_init_script(
            """performance.setResourceTimingBufferSize(5000);localStorage.rc_name='測試旅人';localStorage.rc_look=btoa(JSON.stringify({sex:'m',hair:0}));let seed=191;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)"""
        )
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)[:180]))
        p.on(
            "response",
            lambda r: errors.append([r.status, r.url]) if r.status >= 400 else None,
        )
        wire = {}
        session = ctx.new_cdp_session(p)
        session.send("Network.enable")
        session.on(
            "Network.loadingFinished",
            lambda e: wire.update({e["requestId"]: e["encodedDataLength"]}),
        )
        p.goto(host + "/?mp=0&q=high", wait_until="domcontentloaded")
        p.click("#bStart")
        print(case, "開始", flush=True)
        p.wait_for_function(
            "!document.getElementById('load') && window.__dbg?.creaturesReady"
        )
        print(case, "進場", flush=True)
        p.wait_for_timeout(30000)
        rows = p.evaluate(
            """()=>[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')].map(e=>[e.name,e.transferSize,e.encodedBodySize,e.decodedBodySize])"""
        )
        (out / (case + ".json")).write_text(json.dumps(rows))
        print("CDP", len(wire), sum(wire.values()), flush=True)
        print(
            case,
            len(rows),
            sum(r[1] for r in rows),
            sum(r[1] for r in rows if "/_rc/" in r[0]),
            "錯誤",
            errors[:5],
            flush=True,
        )
        p.close()
        assert not errors, errors[:5]
    ctx.close()
