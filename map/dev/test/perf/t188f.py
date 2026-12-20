"""從 map/ 執行 python3 dev/test/perf/t188f.py 輸出目錄 [high ultra extreme]。
T188_BASE 可指向僅含舊版 index.html 的目錄。測試頁只額外讀取建築和草叢。"""
import base64
import json
import os
import sys
import tempfile
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from t188d import prepare, READY, ROOT, Local, software_gl, sync_playwright, PLANTS, POSE
from t188e import SITES

VIEWS = dict(**SITES, town=[560,236,210,.12], dock=[635,224,70,.08])
# 除了沿用 T188 鏡位，再從碼頭回望整座城，並靠近市集 NPC。
PRESSURE = dict(inland=[635,224,270,.08],market=[576,211,90,.15])
DRAW = """()=>{
 const r=d.renderer, gl=r.getContext(), original=r.renderBufferDirect
 const passes={}, groups={}, houses=new Map()
 for(const h of d.houseSlots)h.lod.traverse(m=>{
   if(m.isMesh)houses.set(m.geometry,h.landmark?'landmark':'house')
 })
 const vegetation=new Set()
 for(const group of [d.s1M,d.cvM])for(const item of Object.values(group))
   for(const m of Object.values(item))if(m?.isMesh)vegetation.add(m)
 function add(table,key,tri,calls){
   const a=table[key]??={faces:0,calls:0}
   a.faces+=tri;a.calls+=calls
 }
 r.renderBufferDirect=function(c,s,g,m,o,...args){
   const info=r.info.render,old=info.triangles,n=info.calls
   original.call(this,c,s,g,m,o,...args)
   const pass=!s?'shadow':s===d.scene?'scene':'post'
   add(passes,pass,info.triangles-old,info.calls-n)
   if(pass==='scene'){
     const k=houses.get(g)||(o===d.grass?'grass':vegetation.has(o)?'plants':
       o.isSkinnedMesh?'skinned':o.isInstancedMesh?'otherInstances':'other')
     add(groups,k,info.triangles-old,info.calls-n)
   }
 }
 try{
   d.frame(1,0)
   const image=r.domElement.toDataURL()
   let grass10=0
   const a=d.grass.instanceMatrix.array
   for(let i=0;i<d.grass.count;i++)
     if(Math.hypot(a[i*16+12]+600-d.P.X,550-a[i*16+14]-d.P.Y)<10)grass10++
   const fir=d.s1M.fir,tiers={}
   for(const k of ['h','q','r','c','n','m','f']){
     const m=fir[k]
     if(m)tiers[k]=[(m.geometry.index||m.geometry.attributes.position).count/3,m.count]
   }
   return [{q:d.quality,camera:d.camera.position.toArray(),passes,groups,
     size:[gl.drawingBufferWidth,gl.drawingBufferHeight],grass:d.grass.count,grass10,tiers,
     error:gl.getError(),failed:RC_HQ.failed},image]
 }finally{r.renderBufferDirect=original}
}"""


def run(browser,port,out,tiers):
    base=os.getenv('T188_BASE')
    source=Path(base)/'index.html' if base else Path('index.html')
    with tempfile.TemporaryDirectory() as tmp:
        page=source.read_text().replace('window.__dbg={solidAt','window.__dbg={houseSlots,get grass(){return grass},solidAt')
        Path(tmp,'index.html').write_text(page)
        os.environ['T188_BASE']=tmp
        try:
            p,errors=prepare(browser,port,1920)
        finally:
            if base:
                os.environ['T188_BASE']=base
            else:
                del os.environ['T188_BASE']
        views=VIEWS if base else {**VIEWS,**PRESSURE}
        for q in tiers:
            for site,pose in views.items():
                if q in ('low','mid') and site!='grove':
                    continue
                p.evaluate(POSE,[q,pose,'clear'])
                if site=='spawn':
                    p.evaluate('()=>{d.cam.dist=7;advance(36)}')
                p.wait_for_function(READY,timeout=300000,polling=300)
                print(q,site,'ready',flush=True)
                info,img=p.evaluate(DRAW)
                print(info,errors,flush=True)
                assert info['q']==q and not errors and not info['error'] and not info['failed']
                if q not in ('low','mid'):
                    assert info['size']==[1920,1080]
                stem=out/f'{q}-{site}'
                stem.with_suffix('.png').write_bytes(base64.b64decode(img.split(',')[1]))
                if site=='grove' and q=='high':
                    sweep=[]
                    for i in range(24):
                        if i:
                            p.evaluate('i=>{d.cam.yaw=startYaw+i*Math.PI/12;advance(8)}',i)
                        sweep.append(sum(v['triangles'] for v in p.evaluate(PLANTS).values()))
                    info['sweep']=sweep
                    if not base:
                        assert info['passes']['scene']['faces']<10_000_000 and max(sweep)<10_000_000
                stem.with_suffix('.json').write_text(json.dumps(info,indent=2))
        p.close()


if __name__=='__main__':
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        b=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        run(b,server.server_port,out,sys.argv[2:] or ['low','mid','high','ultra','extreme'])
        b.close()
