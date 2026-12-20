"""PC 軟體 WebGL 短巡檢。從 map/ 跑 python3 dev/test/perf/t204.py /tmp/t204.json [幀數]。"""
import json
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from t188f import Local, POSE, PRESSURE, ROOT, prepare, software_gl, sync_playwright

READY = """()=>{
  advance(2)
  return d.stream204().entered && RC_HQ.ready && !__gate().LN && !__gate().LQ
}"""
TOUR = """async frames=>{
  const tour=await import('./dev/render/tour204.mjs')
  return tour.run({frames,warm:1,budget:900000})
}"""

def run(browser,port,out,frames):
    page, errors = prepare(browser,port,1920,'&bench=1080')
    page.on('console',lambda m:print(m.text,flush=True) if m.text.startswith('T204') else None)
    page.evaluate(POSE,['extreme',PRESSURE['inland'],'clear'])
    page.wait_for_function(READY,timeout=300000,polling=300)
    try:
        page.evaluate(TOUR,frames)
    finally:
        data = page.evaluate('window.__t204')
        out.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
        page.close()
    assert data['status']=='done' and not errors, errors
    assert len(data['results'])==10
    for row in data['results']:
        view=row['view']
        assert (view['width'],view['height'],view['steps'])==(1920,1080,56)
        assert row['frames']==len(row['rows'])==frames
        assert row['triangles']>0 and row['calls']>0
    print('ms',data['elapsedMs'])

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        run(browser,server.server_port,Path(sys.argv[1]),int(sys.argv[2]) if len(sys.argv)>2 else 5)
        browser.close()
