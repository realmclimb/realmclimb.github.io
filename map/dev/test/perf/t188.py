"""PC 五景固定視角，從 map 執行 python3 dev/test/perf/t188.py 目錄 high ultra extreme。"""
import base64
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from quality import Local, READY, ROOT, scripts, software_gl, sync_playwright

SITES = [
    ('slope', 440, 545, 0, -.09),
    ('west', 438, 252, 98, .10),
    ('town', 560, 236, 210, .12),
    ('dock', 635, 224, 70, .08),
    ('forest', 230, 690, 310, .06),
]


def capture(browser, port, out, q):
    p = browser.new_page(viewport={'width': 1024, 'height': 576})
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text[:500]) if m.type == 'error' else None)
    files = scripts()
    for url in files:
        p.route(url, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body=''))
    p.add_init_script('let seed=188; Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)')
    p.goto(f'http://127.0.0.1:{port}/map/index.html?go&mp=0&wx=clear&q={q}', wait_until='commit', timeout=120000)
    p.wait_for_function(READY, polling=150, timeout=240000)
    p.evaluate("""()=>{window.d=__dbg; d.setTide('mid',true); d.cam.dist=6}""")
    for name,x,y,yaw,pitch in SITES:
        p.evaluate("""([x,y,yaw,pitch])=>{
          d.teleport(x,y)
          d.cam.yaw=d.P.head=yaw*Math.PI/180
          d.cam.pitch=pitch
          const r=d.renderer, draw=r.render
          r.render=()=>{}
          try{d.frame(24)}finally{r.render=draw}
        }""",[x,y,yaw,pitch])
        p.wait_for_function(READY, polling=150, timeout=240000)
        data = p.evaluate("""()=>{
          const r=d.renderer
          d.frame(1,0)
          return [d.quality, d.scene.getObjectByName('雲帶').userData.steps,
            d.camera.position.toArray(),r.domElement.toDataURL('image/jpeg',.96),
            r.getContext().getError(), RC_HQ.failed]
        }""")
        img = data.pop(3)
        print(q,name,data,errors,flush=True)
        assert not errors and not any(data[3:]) and data[:2] == [q, {'high':0,'ultra':32,'extreme':56}[q]]
        (out/f'{q}-{name}.jpg').write_bytes(base64.b64decode(img.split(',')[1]))
    p.close()


if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))) as s, sync_playwright() as pw:
        threading.Thread(target=s.serve_forever, daemon=True).start()
        b = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
        for tier in sys.argv[2:] or ['high','ultra','extreme']:
            capture(b, s.server_port, out, tier)
        b.close()
