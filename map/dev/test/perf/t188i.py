"""從 map/ 執行 python3 dev/test/perf/t188i.py 輸出目錄。PC 1080p 隔離測試。"""
import base64
import json
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from t188f import Local, POSE, PRESSURE, READY, ROOT, prepare, software_gl, sync_playwright

# 小地圖保留真實 Canvas2D。停掉 WebGL 光柵化，保留場景提交與貼圖上傳。
UI = """async()=>{
 const {run}=await import('./dev/render/trace188h.mjs?v=3')
 const gl=d.renderer.getContext(),saved={},out={}
 try{
  for(const k of ['clear','drawArrays','drawElements','drawElementsInstanced','drawArraysInstanced','blitFramebuffer']){
   if(gl[k]){saved[k]=gl[k];gl[k]=()=>{}}
  }
  for(const mode of ['map','new','map2','new2']){
    d.compare188i(mode.startsWith('map')?'map':'')
    run(240,{warm:10,split:false,diagnose:true})
    out[mode]=__t188h
  }
 }finally{Object.assign(gl,saved);d.compare188i()}
 return out
}"""
SHOT = """mode=>{
 const r=d.renderer,gl=r.getContext(),old=r.renderBufferDirect
 d.compare188i(mode)
 let faces=0,calls=0
 r.renderBufferDirect=function(c,s,...args){
  const a=r.info.render,f=a.triangles,n=a.calls
  old.call(this,c,s,...args)
  if(s===d.scene){faces+=a.triangles-f;calls+=a.calls-n}
 }
 try{
  const t=performance.now()
  d.frame(1,0)
  gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
  return [{faces,calls,ms:performance.now()-t,error:gl.getError()},r.domElement.toDataURL()]
 }finally{r.renderBufferDirect=old}
}"""


def run(browser, port, out, tiers):
    p, errors = prepare(browser, port, 1920, '&bench=1080')
    for q in tiers:
        p.evaluate(POSE,[q,PRESSURE['inland'],'clear'])
        p.wait_for_function(READY,timeout=300000,polling=300)
        for mode in ['old','new']:
            data,img=p.evaluate(SHOT,mode)
            print(q,mode,data,errors,flush=True)
            assert not errors and not data['error']
            (out/f'{q}-{mode}.png').write_bytes(base64.b64decode(img.split(',')[1]))
        if q=='extreme':
            ui=p.evaluate(UI)
            (out/'ui.json').write_text(json.dumps(ui))
            for name,result in ui.items():
                a=result['average']
                print(name,a,flush=True)
                assert a['painted']==(1 if name.startswith('map') else .167)
            assert not errors
    p.close()


if __name__=='__main__':
    dest=Path(sys.argv[1])
    dest.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        run(browser,server.server_port,dest,sys.argv[2:] or ['extreme','high','ultra'])
        browser.close()
