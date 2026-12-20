"""從 map/ 執行 python3 dev/test/perf/t206.py 輸出目錄 [spawn signal creek]。"""
from t204 import *
from PIL import Image,ImageChops
import base64, sys

# 同一個 JS 工作內固定時鐘、動畫及水面，額外統計被 r128 重設的陰影通道。
SHOTS206="""modes=>{
 const s=d.scene,r=d.renderer,clock=performance.now,stamp=Date.now,flags=s.userData
 const t=clock.call(performance),date=stamp(),draw=r.render,direct=r.renderBufferDirect
 const water=s.children.find(o=>o.material?.uniforms?.tW).material.uniforms
 let shadow=0
 try{
   performance.now=()=>t
   Date.now=()=>date
   r.render=function(stage){
     if(stage===s)water.uT.value=4
     return draw.apply(this,arguments)
   }
   r.renderBufferDirect=function(c,stage){
     const triangles=r.info.render.triangles
     const value=direct.apply(this,arguments)
     if(!stage)shadow+=r.info.render.triangles-triangles
     return value
   }
   flags.before206=true
   d.frame(2,0)
   return modes.map(mode=>{
     flags.before206=mode==='before'||mode==='repeat'
     flags.noGrass206=mode==='wall'
     flags.noView206=mode==='grass'
     flags.noShadow206=mode==='grass'||mode==='view'
     if(mode==='after')d.frame(2,0)
     shadow=0
     d.frame(1,0)
     const img=r.domElement.toDataURL()
     return [mode,r.info.render.triangles,r.info.render.calls,shadow,r.domElement.width,r.getContext().getError(),img]
   })
 }finally{
   delete flags.before206
   delete flags.noGrass206
   delete flags.noView206
   delete flags.noShadow206
   r.render=draw
   r.renderBufferDirect=direct
   performance.now=clock
   Date.now=stamp
 }
}"""

def test(out,places):
 with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
  threading.Thread(target=server.serve_forever,daemon=True).start()
  browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
  p,errors=prepare(browser,server.server_port,1920,'&bench=1080')
  sites=p.evaluate("async()=> (await import('./dev/render/tour204.mjs')).sites")
  for label in places:
   site=next(a[2:] for a in sites if a[0]==label)
   for q in (['extreme','ultra','high'] if label=='spawn' else ['extreme']):
    p.evaluate(POSE,[q,site,'clear'])
    p.wait_for_function(READY,timeout=300000,polling=250)
    for i in range(2):
     p.wait_for_function('()=>{advance(2);const g=d.stream204(true);return g.entered&&RC_HQ.ready&&!g.busy&&!g.queued&&!__gate().LN&&!__gate().LQ}',polling=100,timeout=120000)
     if not i:p.evaluate('()=>d.frame(1,0)')
    modes=['before','wall' if label=='spawn' else 'grass','after','repeat']
    if label=='signal':modes.insert(2,'view')
    print(label,q,'ready',errors,flush=True)
    assert not errors,errors[0][:300]
    rows=p.evaluate(SHOTS206,modes)
    for row in rows:
     f=out/f'{q}-{label}-{row[0]}.png'
     f.write_bytes(base64.b64decode(row.pop().split(',')[1]))
     screen=Image.open(f).convert('RGB')
     if row[0]=='before':ref=screen
     r,g,b=ImageChops.difference(screen,ref).split()
     row.append(screen.width*screen.height-ImageChops.lighter(ImageChops.lighter(r,g),b).histogram()[0])
     print(q,label,row,errors,flush=True)
    (out/f'{q}-{label}.json').write_text(json.dumps(rows))
    assert not errors and all(row[-2:]==[0,0] for row in rows)
  browser.close()

if __name__=='__main__':
 out=Path(sys.argv[1])
 out.mkdir(parents=True,exist_ok=True)
 test(out,sys.argv[2:] or ['spawn','signal','creek'])
