"""PC 連續實景。python3 dev/test/perf/t188d.py 輸出目錄 [ultra extreme]，加 --cost 測五檔。"""
import base64
import json
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from t188c import prepare, READY, ROOT, Local, software_gl, sync_playwright

SITES = dict(grove=[230,690,232,-.18], bridge=[470,243,-67.62,.16], dock=[635,224,138,.28])
POSE = """([q,[x,y,yaw,pitch],wx])=>{
 const d=window.d=__dbg,r=d.renderer
 if(d.quality!==q)document.querySelector('#qSel [data-q='+q+']').click()
 __wx.force(wx)
 d.keys.forward=d.keys.sprint=false
 d.setTide('mid',true)
 d.teleport(x,y)
 d.cam.dist=6
 window.startYaw=d.cam.yaw=d.P.head=yaw*Math.PI/180
 window.startPitch=d.cam.pitch=pitch
 window.advance=n=>{
  const draw=r.render
  r.render=()=>{}
  try{d.frame(n,1/30)}finally{r.render=draw}
 }
 advance(36)
}"""
STEP = """i=>{
 const c=d.cam, r=d.renderer
 d.keys.forward=i>=3&&i<=9
 d.keys.sprint=i>=7&&i<=9
 const a=Math.PI*2
 c.dist=6-3.35*Math.pow(Math.sin(Math.PI*Math.min(1,i/6)),2)
 c.yaw=startYaw+.39*Math.sin(a*Math.max(0,i-3)/9)
 c.pitch=startPitch+.31*Math.pow(Math.sin(Math.PI*i/8),2)-.35*Math.pow(Math.sin(Math.PI*Math.max(0,i-8)/4),2)
 d.frame(1,1/12)
 const src=r.domElement.toDataURL('image/png')
 return [r.getContext().getError(),RC_HQ.failed,d.P.X,d.P.Y,c.dist,c.yaw,d.camera.position.toArray(),src]
}"""


# 讀遊戲的視錐與距離分級結果，不含陰影複繪、草葉與遠樹看板。
PLANTS = """()=>{
 const stats={}
 for(const [kind,group] of Object.entries({trees:d.s1M,cover:d.cvM})){
   let count=0,triangles=0,nearest=0
   for(const item of Object.values(group)){
     for(const [key,m] of Object.entries(item)){
       if(!m?.isMesh||!m.visible||!m.count||key==='caster')continue
       const g=m.geometry
       const faces=m.count*(g.index?.count||g.attributes.position.count)/3
       count+=m.count
       triangles+=faces
       if(key==='h')nearest+=faces
     }
   }
   stats[kind]={count,triangles,nearest}
 }
 return stats
}"""


def return_test(p,q,out):
    # 凍結動畫與雲層時鐘。在原視角、半像素小轉、大轉、轉回四個位置重繪。
    p.evaluate(POSE,[q,[470,243,-67.62,-.075],'clear'])
    p.wait_for_function(READY,timeout=300000,polling=300)
    p.evaluate("()=>{window.skyNow=performance.now();window.yaw0=d.cam.yaw}")
    for key in ('start','half','pan','back'):
        img=p.evaluate("""key=>{
          const angle=Math.atan(Math.tan(d.camera.fov*Math.PI/360)/1080)
          d.cam.yaw=yaw0+(key==='half'?angle:key==='pan'?.35:0)
          const clock=performance.now,r=d.renderer,draw=r.render
          const mat=d.scene.children.find(o=>o.material?.uniforms?.tW).material
          const water=mat.uniforms
          // 讀取資產需時不固定，鎖住兩次試驗的水波相位。
          r.render=function(s,...args){
            if(s===d.scene)water.uT.value=4
            return draw.call(this,s,...args)
          }
          try{
            performance.now=()=>skyNow
            d.frame(1,0)
            const gl=r.getContext(),program=r.properties.get(mat).currentProgram.program
            const loc=gl.getUniformLocation(program,'mirrorTier')
            if(!loc||gl.getUniform(program,loc)!==(d.quality==='extreme'?2:1))throw Error('倒影未啟用')
            if(gl.getError())throw Error('WebGL')
            return d.renderer.domElement.toDataURL('image/png')
          } finally {performance.now=clock;r.render=draw}
        }""",key)
        (out/f'{q}-{key}.png').write_bytes(base64.b64decode(img.split(',')[1]))


def record(browser,port,out,tiers,cost):
    extra='&bench=1080&trim=plants' if '--plants' in sys.argv else ''
    p,errors=prepare(browser,port,1920 if cost or '--pan' in sys.argv else 640,extra)
    for q in tiers:
        if '--pan' in sys.argv:
            return_test(p,q,out)
            assert not errors,errors
            continue
        if cost:
            plants={}
            for name,pose in SITES.items():
                p.evaluate(POSE,[q,pose,'clear'])
                p.wait_for_function(READY,timeout=300000,polling=300)
                plants[name]=p.evaluate(PLANTS)
            (out/f'{q}-plants.json').write_text(json.dumps(plants,indent=2))
            if '--counts' in sys.argv or extra:
                continue
        for site in (['bridge'] if cost else SITES):
            p.evaluate(POSE,[q,SITES[site],'storm' if cost else 'clear'])
            p.wait_for_function(READY,timeout=300000,polling=300)
            if cost:
                info=p.evaluate(Path(__file__).with_name('t188d_cost.js').read_text())
                print(q,info,errors,flush=True)
                (out/f'{q}.json').write_text(json.dumps(info,ensure_ascii=False))
                assert not errors and not info['error'] and not info['failed'] and info['width']==1920
                if q in ('ultra','extreme'):
                    return_test(p,q,out)
                    assert not errors,errors
                continue
            rows=[]
            for i in range(13):
                row=p.evaluate(STEP,i)
                img=row.pop()
                print(q,site,i,row,errors,flush=True)
                assert not errors and not any(row[:2])
                (out/f'{q}-{site}-{i:02d}.png').write_bytes(base64.b64decode(img.split(',')[1]))
                rows.append(row)
            (out/f'{q}-{site}.json').write_text(json.dumps(rows))
    p.close()


if __name__=='__main__':
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    cost='--cost' in sys.argv or '--counts' in sys.argv or '--plants' in sys.argv
    tiers=[q for q in sys.argv[2:] if not q.startswith('--')] or (['low','mid','high'] if cost else [])+['ultra','extreme']
    if '--coast' in sys.argv:
        SITES.pop('grove')
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as s,sync_playwright() as pw:
        threading.Thread(target=s.serve_forever,daemon=True).start()
        b=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        record(b,s.server_port,out,tiers,cost)
        b.close()
