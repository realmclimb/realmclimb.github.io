"""從 map/ 執行 python3 dev/test/perf/t196.py 輸出目錄 [畫質...]。"""
import base64
import json
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from t188f import Local, POSE, PRESSURE, READY, ROOT, prepare, software_gl, sync_playwright

AUDIT="""()=>{
 const seen=new Set(),sizes={},names={},images=new Set(),textures=new Set()
 d.scene.traverse(o=>{
   if(!o.geometry)return
   const g=o.geometry, label=g.name||o.name||o.material?.map?.name||o.parent?.name||o.type
   for(const [k,att] of Object.entries({...g.attributes,index:g.index,mat:o.instanceMatrix,rgb:o.instanceColor})){
     const b=att?.array?.buffer
     if(!b||seen.has(b))continue
     seen.add(b)
     sizes[k]=(sizes[k]||0)+b.byteLength
     names[label]=(names[label]||0)+b.byteLength
   }
   for(const t of Object.values(o.material||{}))if(t?.isTexture){
     textures.add(t);images.add(t.image)
   }
 })
 const gl=d.renderer.getContext(),big=[]
 for(const t of textures){
   const z=d.renderer.properties.get(t).__webglTexture
   if(!z)continue
   const bytes=tex196(gl,z)
   if(bytes>1000000)big.push([t.name||t.image?.src?.slice(0,100)||t.uuid,t.image?.width,t.image?.height,bytes])
 }
 big.sort((a,b)=>b[3]-a[3])
 return {big,gpu:gpu196(gl),sizes,largest:Object.entries(names).sort((a,b)=>b[1]-a[1]).slice(0,20),
   textures:textures.size,images:images.size,info:d.renderer.info.memory,error:gl.getError(),failed:RC_HQ.failed}
}"""

def run(browser,port,out,tier):
    with browser.new_context(viewport={'width':1920,'height':1080}) as ctx:
        ctx.add_init_script(path=Path(__file__).with_name('memory196.js'))
        ctx.add_init_script("if(location.pathname.endsWith('/map/index.html'))history.replaceState(null,'',location.href.replace('q=low','q="+tier+"').replace('wx=storm','wx=clear'))")
        class Pages:
            def new_page(self,**kwargs):
                return ctx.new_page()
        p,errors=prepare(Pages(),port,1920,'&bench=1080')
        c=ctx.new_cdp_session(p)
        rows=[]
        if os.getenv('PORTRAIT'):
            p.evaluate('()=>{window.d=__dbg}')
            images=p.evaluate(Path(__file__).with_name('portrait196.js').read_text())
            for i,data in enumerate(images):
                (out/f'face{i}.png').write_bytes(base64.b64decode(data.split(',')[1]))
            assert not errors,errors
            return
        soak=os.getenv('SOAK196')
        def dock(reset=True):
            # 回到同一鏡位。預取可能在第一次完整繪製後才入列，故再等一次。
            if reset:
                p.evaluate(POSE.replace("'mid'","'low'"),[tier,PRESSURE['inland'],'clear'])
            for _ in range(2):
                p.evaluate('window.quiet196=0')
                p.wait_for_function("""()=>{
                  advance(10)
                  quiet196=d.idle196?quiet196+1:0
                  return quiet196>=4
                }""",timeout=180000,polling=250)
                p.evaluate("""()=>{
                  d.frame(1,0)
                  const gl=d.renderer.getContext()
                  gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
                }""")
            assert p.evaluate("d.idle196 && d.census196.cached>0")

        def sample(name):
            before=c.send('Runtime.getHeapUsage')
            c.send('HeapProfiler.collectGarbage')
            heap=c.send('Runtime.getHeapUsage')
            row=p.evaluate(AUDIT)
            row['hero']=p.evaluate('''()=>{const c=d.CCH.api.C,f=c.face;return {hair:c.hairId,mask:f.mx.canvas.width,base:f.base.byteLength,md:f.md?.data.byteLength||0,points:c.scalp.T.length,scalp:(c.scalp.P?.byteLength||0)+(c.scalp.N?.byteLength||0)}}''')
            row.update(name=name,before=before,heap=heap)
            if soak:
                row['census']=p.evaluate('d.census196')
                row['dom']=c.send('Memory.getDOMCounters')
            rows.append(row)
            print(tier,name,heap,row['gpu'],errors[:1],flush=True)
            (out/(tier+'.json')).write_text(json.dumps(rows,indent=2,ensure_ascii=False)+'\n')
            assert not row['error'] and not row['failed'] and not errors
        p.evaluate(POSE,[tier,PRESSURE['inland'],'clear'])
        p.wait_for_function(READY,timeout=300000,polling=300)
        p.wait_for_function('()=>{const c=d.CCH?.api.C;return c?.hairObj&&(!c.sampleScalp||!c.scalp.P)}',timeout=90000,polling=250)
        assert p.evaluate('d.quality')==tier
        p.evaluate('()=>{advance(90);d.frame(1,0)}')
        img=p.evaluate("()=>{d.frame(1,0);return d.renderer.domElement.toDataURL()}")
        (out/(tier+'.png')).write_bytes(base64.b64decode(img.split(',')[1]))
        if soak:
            if os.getenv('WALK')=='0':
                # 單獨重現 T196 首測到串流完成的差距，固定中潮且不動鏡頭。
                sample('early')
                dock(reset=False)
            else:
                dock()
        sample('dock')
        if os.getenv('WALK'):
            plan=Path('dev/test/audit/walk.js').read_text()
            plan=plan[plan.index('  let avoid'):plan.index('  const trace')]
            p.evaluate(Path(__file__).with_name('walk196.js').read_text().replace('/* 尋路 */',plan))
            import csv
            route=[[float(r[2]),float(r[3])] for r in list(csv.reader(open('dev/docs/t182/route.csv')))[1:]]
            route.append(PRESSURE['inland'][:2])
            p.evaluate('()=>d.setTide("low",true)')
            legs=[]
            for loop in range(int(os.environ['WALK'])):
                for i,xy in enumerate(route):
                    leg=p.evaluate('xy=>leg196(xy)',xy)
                    print(loop,i,leg,flush=True)
                    legs.append(leg)
                    (out/(tier+'-legs.json')).write_text(json.dumps(legs,indent=2))
                    assert leg['remaining']<3.1 and not leg['dead']
                    if i in [6,11,20,len(route)-1]:
                        p.evaluate('''()=>{advance(8);d.frame(1,0)
                          const gl=d.renderer.getContext()
                          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
                        }''')
                        sample(f'{loop+1}-{i}')
                if soak:
                    dock()
                    sample(f'dock-{loop+1}')
        if os.getenv('FACE'):
            faces=p.evaluate(Path(__file__).with_name('face196.js').read_text())
            (out/'faces.json').write_text(json.dumps(faces,indent=2))
            assert not errors,errors
        if os.getenv('SNAP'):
            c.send('HeapProfiler.enable')
            with (out/'snapshot.json').open('w') as f:
                c.on('HeapProfiler.addHeapSnapshotChunk',lambda v:f.write(v['chunk']))
                c.send('HeapProfiler.takeHeapSnapshot',{'reportProgress':False})


if __name__=='__main__':
    dest=Path(sys.argv[1])
    dest.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        for q in sys.argv[2:] or ['high','ultra','extreme']:
            run(browser,server.server_port,dest,q)
        browser.close()
