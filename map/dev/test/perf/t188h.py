"""在 map/ 執行 python3 dev/test/perf/t188h.py 輸出目錄。軟體繪圖一輪需數分鐘。"""
import json
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from t188f import Local, POSE, PRESSURE, READY, ROOT, prepare, software_gl, sync_playwright

MEASURE = """([n,warm,split])=>{
 const raf=window.requestAnimationFrame
 window.requestAnimationFrame=()=>{throw Error('手動計時不可依賴 RAF')}
 try{
   window.tool.run(n,{warm,split})
   return window.__t188h
 }finally{window.requestAnimationFrame=raf}
}"""


def run(browser, port, out):
    page, errors = prepare(browser, port, 1920, '&bench=1080')
    page.evaluate(POSE, ['extreme', PRESSURE['inland'], 'clear'])
    page.wait_for_function(READY, timeout=300000, polling=300)
    page.evaluate("async()=>{window.tool=await import('./dev/render/trace188h.mjs')}")
    for n, warm, split in [(10, 1, True), (3, 0, False)]:
        data = page.evaluate(MEASURE, [n, warm, split])
        print(data['view'], data['average'], errors, flush=True)
        name = 'split' if split else 'whole'
        (out / (name + '.json')).write_text(json.dumps(data, indent=2) + '\n')
        assert data['status']=='done' and not errors
        assert data['view']['steps']==56 and data['view']['width']==1920 and data['view']['height']==1080
        assert len(data['rows'])==n and data['average']['shadowPasses']==1
        for row in data['rows']:
            assert row['reads']>1 if split else row['reads']==1
            assert abs(row['ms'] - sum(row[k] for k in ('update','cloud','ui','shadow','scene','reflection','post'))) < .001
    page.close()


if __name__=='__main__':
    dest = Path(sys.argv[1])
    dest.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        run(browser,server.server_port,dest)
        browser.close()
