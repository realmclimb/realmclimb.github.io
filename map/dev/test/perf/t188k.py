"""從 map/ 執行 python3 dev/test/perf/t188k.py 輸出目錄 [extreme high ultra]。"""
import base64
import json
import sys
import os
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from PIL import Image, ImageChops
from t188f import Local, POSE, PRESSURE, READY, ROOT, prepare, software_gl, sync_playwright

# 同一個 JS 工作內切換，避免網路回應、時鐘及角色動畫在截圖間推進。
SHOTS = """modes=>{
 const s=d.scene,r=d.renderer,clock=performance.now,stamp=Date.now
 const t=performance.now(),date=Date.now(),draw=r.render
 const water=s.children.find(o=>o.material?.uniforms?.tW).material.uniforms
 try{
   performance.now=()=>t
   Date.now=()=>date
   r.render=function(stage){
     if(stage===s)water.uT.value=4
     return draw.apply(this,arguments)
   }
   d.frame(2,0)
   return modes.map(mode=>{
     s.userData.test188k=mode==='repeat'?'before':mode
     d.frame(1,0)
     const img=r.domElement.toDataURL()
     const sky=s.children.find(o=>o.material?.uniforms?.sd)
     const solid=s.children.filter(o=>o.visible&&o.isInstancedMesh&&o.name.startsWith('分級')&&
       o.material.rcSolid?.rcFull).length
     return [mode,r.info.render.triangles,r.info.render.calls,sky.renderOrder,solid,r.getContext().getError(),img]
   })
 }finally{
   delete s.userData.test188k
   r.render=draw
   performance.now=clock
   Date.now=stamp
 }
}"""

def test_view(browser,port,q,out):
    p,errors=prepare(browser,port,1920,'&bench=1080')
    p.evaluate(POSE,[q,PRESSURE['inland'],'clear'])
    p.wait_for_function(READY,timeout=300000,polling=300)
    p.evaluate("()=>d.frame(2,0)")
    p.wait_for_timeout(1500)
    modes=['before','box','solid','trees','after','repeat'] if q=='extreme' else ['before','after']
    rows=p.evaluate(SHOTS,modes)
    for row in rows:
        data=base64.b64decode(row.pop().split(',')[1])
        file=out/(q+'-'+row[0]+'.png')
        file.write_bytes(data)
        screen=Image.open(file).convert('RGB')
        if row[0]=='before':
            ref=screen
        delta=ImageChops.difference(screen,ref)
        r,g,b=delta.split()
        changes=screen.width*screen.height-ImageChops.lighter(ImageChops.lighter(r,g),b).histogram()[0]
        row.append(changes)
        print(q,row,errors,flush=True)
    (out/(q+'.json')).write_text(json.dumps(rows,indent=2))
    if os.getenv("T188_COMPARE"):
        result=p.evaluate("""async n=>{
          const m=await import('./dev/render/trace188k.mjs')
          return m.compare(n,1)
        }""",int(os.environ["T188_COMPARE"]))
        (out/(q+'-timing.json')).write_text(json.dumps(result,indent=2))
    p.close()
    assert not errors and all(row[-2:]==[0,0] for row in rows)
    if q=='extreme':
        assert rows[1][1]<rows[0][1] and rows[2][4]>0 and rows[4][3]==10
    else:
        assert rows[0][1:]==rows[1][1:] and rows[1][3:5]==[-10,0]

if __name__=='__main__':
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        for q in sys.argv[2:] or ['extreme','high','ultra']:
            test_view(browser,server.server_port,q,out)
        browser.close()
