"""第一幕巡檢。從儲存庫根目錄執行，安裝與輸出見 audit_1215.md。"""

import argparse
import base64
import json
import os
import sys
import threading
from functools import partial
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / k) for k in ("smoke", "visual")]
from smoke import ROOT, Local, scripts, ThreadingHTTPServer
from report import classify, render
import flicker
import geometry as geo
from inventory import scene


def instrument():
    # 只在 Playwright 回應中標示模型來源，避免收進任務菱形、樹冠、光暈或隱藏替代品。
    html = (ROOT / "map/index.html").read_text()
    for before, extra in [
        ("const SC=staticCands();", "window.auditSC=SC;"),
        ("rockLevels.push({im,low,high});", "im.userData.auditRock=true;"),
        ("function toPhong(root,n){", "root.userData.asset=n;"),
        ("FOOT.push({X:o.X", ",asset:tpl.userData.asset"),
        ("function instM(tpl,list){", "(window.batches??=[]).push({tpl,list});"),
        ("BRM.push({segs,ims,last:null", ',key:"DK1"'),
        ("L.forEach(([x,y,t],i)=>im.setMatrixAt", ""),
        ("window.__v6={", ""),
    ]:
        if html.count(before) != 1:
            raise ValueError("接點已變更 " + before)
        prefix = (
            "im.userData.pile=1;"
            if before.startswith("L.")
            else (
                "window.routeData={DKSEG,BRM,MAIN,SIG,LAMPS,E,bodyCap,heroGapAt,PR,refresh:()=>{wallLOD(true);fogCull(1)}};"
                if before.startswith("window.")
                else ""
            )
        )
        html = html.replace(before, prefix + before + extra)
    return html


def start(browser, url):
    page = browser.new_page(viewport={"width": 800, "height": 450})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text[:240]) if m.type == "error" else None)
    files = scripts()
    for src in files:
        page.route(
            src,
            lambda route: route.fulfill(
                path=files[route.request.url], content_type="application/javascript"
            ),
        )
    page.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    page.route(url, lambda r: r.fulfill(body=instrument(), content_type="text/html; charset=utf-8"))
    page.goto(url, wait_until="domcontentloaded", timeout=120000)
    page.wait_for_function(
        """()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
    return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady && window.__act1 && __v6.FOOT.some(f=>f.asset==='ST1') && __v6.WALLM && __v6.TOWERM}""",
        polling=200,
        timeout=180000,
    )
    page.evaluate(
        """async()=>{if(THREE.REVISION!=='128'||await __dbg.lookSet('C')!=='C')throw Error('需要 r128 及方案 C')}"""
    )
    return page, errors


def walk(page, tide, out):
    print(page.evaluate((HERE / "walk.js").read_text(), tide), flush=True)
    findings = []
    while True:
        result = page.evaluate("()=>walkAudit.run()")
        for f in result["events"]:
            f["shot"] = f"walk-{f['frame']}-{f['kind']}.jpg"
            (out / f["shot"]).write_bytes(base64.b64decode(f.pop("image")))
            findings.append(f)
            print(f, flush=True)
        if result["done"]:
            break
    data = page.evaluate("()=>walkAudit.summary()")
    data.update(findings=findings, failed=result.get("failed", False))
    print("走測", data["frame"], "格", flush=True)
    return data


def record(page, out, name, pos, eye):
    image = page.evaluate((HERE / "evidence.js").read_text(), dict(pos=pos, eye=eye))
    (out / name).write_bytes(base64.b64decode(image))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--tide", choices=["low", "mid", "high"], default="low")
    parser.add_argument("--out", type=Path, default=ROOT / "map/dev/out/audit_1215")
    parser.add_argument(
        "--fail-on", type=int, choices=[1, 2, 3], help="有此級或更嚴重的未豁免項目時，結束碼為 1"
    )
    parser.add_argument("--refresh", action="store_true", help="沿用 run.json 重套白名單並產生報告")
    parser.add_argument("--base", default="", help="截圖連結前綴，預設與報告同一目錄")
    args = parser.parse_args()
    out = args.out
    out.mkdir(exist_ok=True, parents=True)
    if not args.refresh:
        capture(args, out)
    data = json.loads((out / "run.json").read_text())
    data["rows"] = classify(data["rows"], json.loads((HERE / "allow.json").read_text()))
    (out / "audit.md").write_text(render(data, args.base))
    (out / "run.json").write_text(json.dumps(data, ensure_ascii=False, indent=1))
    print("報告", out / "audit.md")
    if args.fail_on and any(f["level"] <= args.fail_on and "allow" not in f for f in data["rows"]):
        raise SystemExit(1)


def capture(args, out):
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Local, directory=str(ROOT))
    ) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM") or which("chromium"),
            args=["--enable-unsafe-swiftshader"],
        )
        page, errors = start(browser, f"http://127.0.0.1:{server.server_port}/map/index.html?go&q=low")
        page.evaluate("t=>__dbg.setTide(t,true)", args.tide)
        items = scene(page)

        def heights(pts):
            return geo.terrain(page, pts)

        items, pairs, found, supports = geo.scan(items, heights)
        found += flicker.inspect(items, pairs, heights)
        print("靜態候選", len(found), flush=True)
        data = walk(page, args.tide, out)
        rules = json.loads((HERE / "allow.json").read_text())
        rows = classify(data["findings"] + found, rules)
        # 同一來源只補拍最嚴重的一筆，行走異常則每筆都在當格截取。
        shots = set()
        for f in rows:
            if "allow" in f or "frame" in f:
                continue
            group = (f["kind"], f["key"])
            if group in shots or len(shots) >= 10:
                continue
            shots.add(group)
            x, y, z = f["pos"]
            eye = f.get("eye", [x + 2, y - 2, z + 2])
            name = "static-%02d.jpg" % len(shots)
            f["shot"] = name
            record(page, out, name, f["pos"], eye)
        if data["legs"][-1]["name"] == "碼頭":
            x, y, _, z, _ = data["section"][8]
            record(page, out, "shore.jpg", [x - 2, y, z - 1], [x - 2, y - 12, z + 3])
            data["shore"] = "shore.jpg"
        data.pop("findings")
        result = dict(
            walk=data,
            rows=rows,
            supports=supports,
            tide=args.tide,
            meshes=len(items),
            objects=len({o["root"] for o in items}),
            triangles=sum(len(o["ix"]) for o in items),
        )
        if errors:
            raise RuntimeError(errors[:6])
        browser.close()
        server.shutdown()
        (out / "run.json").write_text(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
