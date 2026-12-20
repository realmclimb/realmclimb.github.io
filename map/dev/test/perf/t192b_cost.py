"""PC 逐級成本。從 map/ 執行 python dev/test/perf/t192b_cost.py，輸出逐幀毫秒。"""
import json
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from t188c import START, POSE, READY, Local, ROOT, scripts, software_gl, sync_playwright

def measure(browser, port):
    p = browser.new_page(viewport={'width':1920,'height':1080})
    errors = []
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text[:400]) if m.type=='error' else None)
    for url,path in scripts().items():
        p.route(url,lambda r,request,path=path:r.fulfill(path=path,content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body=''))
    # 僅在測試副本指定階段。首級為 1920×1080，模擬高倍率面板以便測降解析度。
    src = (ROOT/'map/dev/render/frame_guard.mjs').read_text().replace('  return api', '''
  window.cost192=i=>{index=i;apply();return api.current}
  return api''')
    p.route('**/frame_guard.mjs*',lambda r:r.fulfill(body=src,content_type='application/javascript'))
    p.add_init_script('let seed=192;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)')
    p.goto(f'http://127.0.0.1:{port}/map/index.html?go&mp=0&wx=storm&q=low',wait_until='commit')
    p.wait_for_function(START,timeout=200000)
    p.wait_for_function('!!window.cost192')
    for tier,ratio,n in [('extreme',2.5,10),('ultra',2,5)]:
        p.evaluate("""ratio=>{
          Object.defineProperty(window,'devicePixelRatio',{value:ratio,configurable:true})
        }""",ratio)
        p.evaluate(POSE,[tier,'entry'])
        p.wait_for_function(READY,timeout=240000,polling=220)
        p.evaluate("""ratio=>{
          d.renderer.setSize(1920/ratio,1080/ratio,false)
          if(RC_WEATHER.flash>0)advance(28)
        }""",ratio)
        for i in [*range(n),*reversed(range(n))]:
            row=p.evaluate("""i=>{
              const r=d.renderer,gl=r.getContext(),buf=new Uint8Array(4),state=cost192(i)
              const real=performance.now.bind(performance),fixed=real(),ms=[]
              performance.now=()=>fixed
              try{
                for(let j=0;j<3;j++){
                  const t=real()
                  d.frame(1,0)
                  gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,buf)
                  ms.push(real()-t)
                }
              }finally{delete performance.now}
              const w=d.scene.children.find(o=>o.material?.uniforms?.tW).material.uniforms
              return [d.quality,i,state,gl.drawingBufferWidth,w.mirrorTier.value,ms,gl.getError(),RC_WEATHER.kind]
            }""",i)
            print(json.dumps(row),flush=True)
            assert not errors and row[-2:]==[0,'storm'],errors
    p.close()

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        measure(browser,server.server_port)
        browser.close()
