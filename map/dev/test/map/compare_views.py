"""從儲存庫根目錄執行 flock /tmp/rc_browser.lock python3 map/dev/test/map/compare_views.py 輸出目錄。"""
import base64
import subprocess
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "smoke"))
from smoke import Local, ROOT

# 普查排名、圖心 XY、鏡頭相對 XY、鏡頭及圖心相對地高（公尺）
VIEWS = [
    (4, 620.4, 592, .4, -4, 1.95, .7),
    (6, 541.4, 166.1, -1, 4, 2, .55),
    (12, 492.75, 237.6, 1.2, 3.2, 1.5, .75),
    (16, 615.8, 600, 1, -3.6, 1.6, .65),
    (17, 616.9, 605.86, -1, 3.6, 1.8, .65),
    (20, 702.26, 351.32, 3, -3, 1.8, .6),
    (23, 524.6, 320, -2, 5, 2.1, 1.2),
    (29, 883.47, 941.95, -4, 2, 2.5, 1.3),
]


def capture(pw, port, html, out, version):
    # 同一份本機資源，僅替換頁面版次與暖機入口。
    hook = "window.__ok=true;window.__dbg={"
    assert html.count(hook) == 1
    html = html.replace(hook, hook + "warm:()=>{updLazy(1);wallLOD(true)},")
    browser = pw.chromium.launch(executable_path=which("chromium"),
                                 args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
    page = browser.new_page(viewport={"width": 960, "height": 540})
    page.route("**/map/index.html?*", lambda r: r.fulfill(body=html, content_type="text/html; charset=utf-8"))
    page.route("https://**", lambda r: r.abort())
    page.goto(f"http://127.0.0.1:{port}/map/index.html?go&q=mid&mp=0&wx=clear&gt=11&nocards",
              wait_until="domcontentloaded", timeout=120000)
    page.wait_for_function("""()=>{let d=window.__dbg;if(!d)return false
      d.manual(true);return d.heroActs?.Idle&&d.sceneryReady}""", timeout=180000)
    page.wait_for_timeout(3000)
    cameras = []
    for rank, x, y, a, b, h, t in VIEWS:
        shot = page.evaluate("""([x,y,a,b,h,t])=>{
          const d=__dbg,z=d.gridH(x,y)
          d.teleport(x+a*1.6,y+b*1.6)
          d.cam.yaw=d.P.head=Math.atan2(-a,-b)
          d.shot={p:[x+a,y+b,z+h],t:[x,y,z+t]}
          d.frame(1,0);d.warm();return d.shot
        }""", [x, y, a, b, h, t])
        cameras.append(shot)
        for ms in [850, 600, 500]:
            page.wait_for_timeout(ms)
            page.evaluate("()=>{__dbg.warm();__dbg.frame(1,0)}")
        data = page.evaluate("""()=>{const d=__dbg;d.frame(1,0)
          if(d.renderer.getContext().isContextLost())throw Error('WebGL 中斷')
          return d.renderer.domElement.toDataURL("image/jpeg",.94).split(",")[1]}""")
        (out / f"{rank:02}-{version}.jpg").write_bytes(base64.b64decode(data))
    browser.close()
    return cameras


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(exist_ok=True, parents=True)
    old = subprocess.check_output(["git", "show", "f1fd6c00:map/index.html"], cwd=ROOT, encoding="utf8")
    new = (ROOT / "map/index.html").read_text()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Local, directory=str(ROOT))) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        before = capture(pw, server.server_port, old, folder, "before")
        after = capture(pw, server.server_port, new, folder, "after")
        assert before == after, "前後機位不一致"
