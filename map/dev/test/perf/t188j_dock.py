"""PC 1080p 碼頭望城。T188_BASE 可指向另一版的 index.html 與 dev/render。"""
import json
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from t188h import Local, POSE, PRESSURE, READY, ROOT, prepare, software_gl, sync_playwright, MEASURE


def run(browser, port, out, tiers):
    page, errors = prepare(browser, port, 1920, '&bench=1080')
    for tier in tiers:
        page.evaluate(POSE, [tier, PRESSURE['inland'], 'clear'])
        page.wait_for_function(READY, timeout=300000, polling=300)
        page.evaluate("async()=>{window.tool=await import('./dev/render/trace188h.mjs')}")
        print(tier, flush=True)
        data = page.evaluate(MEASURE, [8, 2, False])
        data['passes']=page.evaluate('''()=>{
          const r=d.renderer, draw=r.renderBufferDirect, passes={}
          r.renderBufferDirect=function(c,s,...args){
            const t=r.info.render,faces=t.triangles,calls=t.calls
            draw.call(this,c,s,...args)
            const k=s===d.scene?'scene':!s?'shadow':'other'
            const a=passes[k]??={faces:0,calls:0}
            a.faces+=t.triangles-faces
            a.calls+=t.calls-calls
          }
          try{d.frame(1,0)}finally{r.renderBufferDirect=draw}
          const gl=r.getContext()
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
          if(gl.getError())throw Error('WebGL')
          return passes
        }''')
        print(data['view'], data['average'], data['passes'], errors, flush=True)
        (out / (tier + '.json')).write_text(json.dumps(data, indent=2) + '\n')
        assert data['status']=='done' and not errors
        v=data['view']
        assert v['quality']==tier and v['width']==1920 and v['height']==1080
        assert all(row['reads']==1 for row in data['rows'])
    page.close()


if __name__=='__main__':
    dest=Path(sys.argv[1])
    dest.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        run(browser,server.server_port,dest,sys.argv[2:] or ['high','ultra'])
        browser.close()
