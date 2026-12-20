"""PC 1080p。從 map/ 跑 python3 dev/test/perf/t188g.py 輸出目錄 [high extreme]。"""
import base64
import json
import os
import sys
import shutil
import tempfile
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from t188f import prepare, READY, ROOT, Local, software_gl, sync_playwright, POSE, DRAW, PRESSURE

TRACE="""async n=>{
 const r=d.renderer,gl=r.getContext(),saved={},rows=[]
 const begin=performance.now.bind(performance)
 let buffers=0,textures=0
 const patch=(k,f)=>{if(gl[k]){saved[k]=gl[k];gl[k]=f}}
 for(const k of ['clear','drawArrays','drawElements','drawElementsInstanced','drawArraysInstanced','blitFramebuffer'])patch(k,()=>{})
 for(const k of ['bufferSubData','bufferData','texImage2D','texSubImage2D'])
   patch(k,function(...args){if(k.startsWith('tex'))textures++;else buffers++;return saved[k].apply(this,args)})
 const draw=r.renderBufferDirect,objects=[]
 let capture=false,shadow=0,scene=0
 r.renderBufferDirect=function(c,s,g,m,o,...rest){
  const old=r.info.render.calls
  draw.call(this,c,s,g,m,o,...rest)
  if(old===r.info.render.calls)return
  if(!s)shadow++
  if(s!==d.scene)return
  scene++
  if(capture)objects.push([o.name,o.parent?.name,o.type,m.type,m.name,m.uuid.slice(0,5),o.isInstancedMesh?o.count:1,(g.index||g.attributes.position)?.count/3,o.position.toArray().map(Math.round),m.map?.name])
 }
 const last=window.__gMarks=new Float64Array(12)
 try{
  for(let i=-30;i<n;i++){
   buffers=textures=shadow=scene=0
   const mem=performance.memory.usedJSHeapSize
   capture=i===0
   last[0]=begin()
   d.frame(1,1/60)
   const end=begin()
   if(i>=0)rows.push([end-last[0],...last.slice(1).map((v,j)=>v-last[j]),end-last[11],buffers,textures,scene,shadow,mem])
   if(i%60===59)await new Promise(ok=>setTimeout(ok,0))
  }
 }finally{Object.assign(gl,saved);r.renderBufferDirect=draw;window.__gMarks=null}
 return {keys:['ms','step','npc','rest','mobs','plants','quest','world','detail','fog','labels','map','render','buffers','textures','scene','shadow','heap'],rows,objects}
}"""

# 在完整繪製和計時外驗 NPC 蒙皮是否在包圍球內，包含正在巡邏的角色與隱藏的遠模。
BOUNDS="""()=>{
 const T=__mpHost.THREE,v=new T.Vector3()
 let meshes=0,vertices=0,maxRadius=0
 for(const n of __npc.mix)n.g.traverse(o=>{
   if(!o.isSkinnedMesh||!o.frustumCulled)return
   const b=o.geometry.boundingSphere
   meshes++
   // r128 的 boneTransform 直接讀 UNORM8 原碼。照 GPU 先還原權重，逐骨套用完整仿射矩陣。
   const {position,skinIndex,skinWeight}=o.geometry.attributes
   const divisor=skinWeight.normalized?2**(8*skinWeight.array.BYTES_PER_ELEMENT)-1:1
   const t=new T.Vector3(),ids=new T.Vector4(),weights=new T.Vector4()
   const matrices=o.skeleton.bones.map((bone,j)=>o.bindMatrixInverse.clone()
     .multiply(bone.matrixWorld).multiply(o.skeleton.boneInverses[j]).multiply(o.bindMatrix))
   for(let i=0;i<position.count;i++){
     ids.fromBufferAttribute(skinIndex,i)
     weights.fromBufferAttribute(skinWeight,i)
     v.set(0,0,0)
     for(let j=0;j<4;j++){
       const weight=weights.getComponent(j)/divisor
       if(weight)v.addScaledVector(t.fromBufferAttribute(position,i).applyMatrix4(matrices[ids.getComponent(j)]),weight)
     }
     maxRadius=Math.max(maxRadius,b.center.distanceTo(v)/b.radius)
     vertices++
   }
 })
 return {meshes,vertices,maxRadius}
}"""


def instrument(src):
    src=src.replace('window.__dbg={solidAt','window.__dbg={houseSlots,get grass(){return grass},solidAt')
    detail='detail?.update(camera,QN,oldTown188);' if 'oldTown188' in src else 'detail?.update(camera,QN);'
    paint='const paint=mmDue(dt);' if 'const paint=mmDue(dt);' in src else 'drawMinimap();'
    points=['for(const n of NPCMIX){const d=', 'stepMobs(gdt);','cbUpdate(dt,gdt);','UVT.value=t/1000;', 'WU.uT.value=t/1000;', detail,'fogCull(dt);', 'if(window.__mpTick)window.__mpTick(dt);',paint,'if(Q.plus&&post)post.draw']
    for n,s in reversed(list(enumerate(points))):
        assert src.count(s)==1,s
        src=src.replace(s,f'if(window.__gMarks)__gMarks[{1 if not n else n+2}]=performance.now();'+s)
    return src.replace('n.lod[1].visible=far}}','n.lod[1].visible=far}}if(window.__gMarks)__gMarks[2]=performance.now();')

def profiled(mode):
    # 只有細分對照才在每次提交前後讀取時鐘，避免影響一般曲線。
    src=TRACE.replace('last[0]=begin()',"""performance.mark('rc'+i)
      last[0]=begin()""")
    if mode in ('buffers','textures'):
        cond="k==='bufferSubData'" if mode=='buffers' else "k.startsWith('tex')&&args[7]===gl.FLOAT"
        src=src.replace('return saved[k].apply',f'if({cond})return;return saved[k].apply')
    if mode=='shadow':
        src=src.replace('const draw=r.renderBufferDirect','r.shadowMap.autoUpdate=false;const draw=r.renderBufferDirect').replace('Object.assign(gl,saved)','r.shadowMap.autoUpdate=true;Object.assign(gl,saved)')
    src=src.replace('const last=window', '''let shadowCost=0,matrixCost=0,bufferCost=0,texCost=0,directCost=0
    const sr=r.shadowMap.render,sm=d.scene.updateMatrixWorld
    r.shadowMap.render=function(...args){const t=begin();sr.apply(this,args);shadowCost+=begin()-t}
    d.scene.updateMatrixWorld=function(...args){const t=begin();sm.apply(this,args);matrixCost+=begin()-t}
    const last=window''')
    src=src.replace('draw.call(this,c,s,g,m,o,...rest)', '''const start=begin()
     draw.call(this,c,s,g,m,o,...rest)
     directCost+=begin()-start''')
    src=src.replace('return saved[k].apply(this,args)', '''const t=begin();saved[k].apply(this,args);if(k.startsWith('tex'))texCost+=begin()-t;else bufferCost+=begin()-t''')
    src=src.replace('buffers=textures=shadow=scene=0','shadowCost=matrixCost=bufferCost=texCost=directCost=buffers=textures=shadow=scene=0')
    src=src.replace('shadow,mem]', 'shadow,mem,shadowCost,matrixCost,bufferCost,texCost,directCost]')
    src=src.replace("'heap']", "'heap','shadowMs','matricesMs','bufferMs','textureMs','directMs']")
    src=src.replace('window.__gMarks=null','window.__gMarks=null;r.shadowMap.render=sr;d.scene.updateMatrixWorld=sm')
    return src


def isolate(p, out, clock=False):
    # 只在另開的測試分頁停用提交，正式頁不使用這些攔截。
    results={}
    for mode in ('clock',) if clock else ('control','buffers','textures','shadow','control2'):
        client=p.context.new_cdp_session(p)
        events=[]
        done=[]
        client.on('Tracing.dataCollected',lambda e,events=events:events.extend(e['value']))
        client.on('Tracing.tracingComplete',lambda e,done=done:done.append(True))
        client.send('Tracing.start',dict(categories='devtools.timeline,blink.user_timing,v8',transferMode='ReportEvents'))
        src=profiled(mode)
        if clock:
            src=src.replace('const end=begin()', "const end=begin();performance.mark('rcEnd'+i)")
        data=p.evaluate(src,600)
        client.send('Tracing.end')
        for _ in range(500):
            if done:
                break
            p.wait_for_timeout(20)
        marks={e['name']:e for e in events if e['name'].startswith('rc')}
        assert done and 'rc599' in marks
        gc=[(e['ts'],e['dur']) for e in events if e['name'] in ('MinorGC','MajorGC') and e.get('dur') and e['tid']==marks['rc0']['tid']]
        for i,row in enumerate(data['rows']):
            t=marks['rc'+str(i)]['ts']
            row.append(sum(max(0,min(t+row[0]*1000,s+dur)-max(s,t)) for s,dur in gc)/1000)
            if clock:
                row.append((marks['rcEnd'+str(i)]['tts']-marks['rc'+str(i)]['tts'])/1000)
        data['keys'].append('gcMs')
        if clock:
            data['keys'].append('threadMs')
        data.pop('objects')
        results[mode]=data
        print(mode,len(gc),flush=True)
        p.evaluate('performance.clearMarks()')
        if clock:
            out.with_suffix('.clock.json').write_text(json.dumps(data))
        else:
            (out/'isolation.json').write_text(json.dumps(results))
        client.detach()



def run(browser,port,out,tiers):
    base=Path(os.getenv('T188_BASE','.'))
    with tempfile.TemporaryDirectory() as tmp:
        page=instrument((base/'index.html').read_text())
        Path(tmp,'index.html').write_text(page)
        if 'T188_BASE' in os.environ:
            shutil.copytree(base/'dev/render',Path(tmp,'dev/render'))
        os.environ['T188_BASE']=tmp
        p,errors=prepare(browser,port,1920)
        for q in tiers:
            for site,pose in PRESSURE.items():
                p.evaluate(POSE,[q,pose,'clear'])
                p.wait_for_function(READY,timeout=300000,polling=300)
                stem=out/f'{q}-{site}'
                print(stem,flush=True)
                info,img=p.evaluate(DRAW)
                print(info['passes'],errors,flush=True)
                assert not errors and not info['error'] and not info['failed'] and info['size']==[1920,1080]
                stem.with_suffix('.png').write_bytes(base64.b64decode(img.split(',')[1]))
                if os.getenv('T188_CLOCK'):
                    isolate(p,stem,True)
                    continue
                if os.getenv('T188_ISOLATE'):
                    isolate(p,out)
                    p.close()
                    return
                sync=p.evaluate('()=>{'+Path('dev/render/trace188g.mjs').read_text().replace('export function','function')+';return sample(8)}')
                print('sync',[round(row[0]) for row in sync['rows']],flush=True)
                trace=p.evaluate(TRACE,600)
                trace['sync']=sync
                if base==Path('.'):
                    info['npc']=p.evaluate(BOUNDS)
                    print(info['npc'],flush=True)
                    assert info['npc']['meshes'] and info['npc']['maxRadius']<1
                stem.with_suffix('.json').write_text(json.dumps(dict(**info,**trace)))
                print('done',errors,flush=True)
                assert not errors
        p.close()


if __name__=='__main__':
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        opts=software_gl()
        opts['args'].append('--enable-precise-memory-info')
        b=pw.chromium.launch(executable_path=which('chromium'),**opts)
        run(b,server.server_port,out,sys.argv[2:] or ['high','extreme'])
        b.close()
