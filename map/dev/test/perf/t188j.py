"""極致，從 65 m 外走到樹前再側走繞一圈。逐幀讀實例，交疊帶另取實景。"""
import base64
import json
import os
import shutil
import sys
import tempfile
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from t188f import Local, POSE, READY, ROOT, prepare, software_gl, sync_playwright

ROUTE = """()=>{
 const d=__dbg,trees=d.TREES.filter(e=>e.t==='birch'||e.t==='oak')
 const opts=[]
 for(const e of trees){
   if(e.x>470||e.y>420||e.s<8)continue
   const around=trees.filter(t=>Math.hypot(t.x-e.x,t.y-e.y)<16)
   if(around.length<2)continue
   const safe=(x,y)=>{
     const h=d.gridH(x,y)
     return h>d.waterAt(x,y)+.5 && Math.abs(h-e.h)<5 && !d.blocked(x,y,h)
   }
   let ok=true
   for(let i=0;i<144;i++){
     const a=i*Math.PI/72
     for(const r of [9,9.5,10,10.5,11])if(!safe(e.x+r*Math.cos(a),e.y+r*Math.sin(a)))ok=false
   }
   if(!ok)continue
   for(let j=0;j<12;j++){
     const yaw=j*Math.PI/6,s=Math.sin(yaw),c=Math.cos(yaw)
     let score=0
     for(let k=10;k<=71;k+=.5){
       const x=e.x-s*k,y=e.y-c*k
       if(!safe(x,y)){score=Infinity;break}
       score+=Math.abs(d.gridH(x,y)-e.h)
     }
     if(!Number.isFinite(score))continue
     for(const t of trees){
       const dx=e.x-t.x,dy=e.y-t.y
       if(s*dx+c*dy>1&&s*dx+c*dy<71&&Math.abs(dx*c-dy*s)<5)score+=500
     }
     opts.push({e,score,near:around.length,yaw:j*30,x:e.x-s*65,y:e.y-c*65})
   }
 }
 return opts.sort((a,b)=>a.score-b.score).slice(0,5)
}"""

WALK = """async ([path,shots])=>{
 const {e}=path, cam=d.cam, r=d.renderer, gl=r.getContext(), render=r.render
 const dist=()=>Math.hypot(e.x-d.P.X,e.y-d.P.Y)
 const face=()=>Math.atan2(e.x-d.P.X,e.y-d.P.Y)
 const group=d.s1M[e.t],edge=Math.max(16,e.s*(.94+.12*(e.r*5.53%1))*3.5)
 const rows=[],images=[],pass=()=>{}
 let angle=0,orbit=false,prev=face(),next=0,photos=0,lastD=80
 const x=e.x-600,z=550-e.y
 function read(k){
   const m=group[k],a=m.instanceMatrix.array
   for(let j=0;j<m.count;j++)if(Math.abs(a[j*16+12]-x)<.001&&Math.abs(a[j*16+14]-z)<.001){
     const cut=m.geometry.attributes.detailCut.getX(j)
     return (cut<0?1+cut:cut)-(m.geometry.attributes.detailMin?.getX(j)||0)
   }
   return 0
 }
 try{
   d.keys.forward=true
   for(let i=0;i<2500;i++){
     if(!orbit&&dist()<=10){
       d.keys.forward=false;d.keys.right=true
       orbit=true;prev=face()
     }
     const yaw=face()
     if(orbit)angle+=Math.atan2(Math.sin(prev-yaw),Math.cos(prev-yaw))
     prev=cam.yaw=yaw
     const snap=shots&&(!i||(i>=315&&i<=319)||(!orbit&&lastD<edge+.23&&photos<7)||(orbit&&angle>=next))
     if(snap){
       if(orbit)next+=Math.PI/2
       else if(i)photos++
     }
     r.render=snap?render:pass
     d.frame(1,1/60)
     const p=d.camera.position
     lastD=Math.hypot(p.x-x,p.z-z,Math.max(0,p.y-e.h-e.s,e.h-p.y))
     rows.push([i,dist(),angle,lastD,d.close188j,read('h'),read('p'),read('q')])
     if(snap){
       const img=r.domElement.toDataURL('image/png')
       if(gl.getError())throw Error('WebGL error')
       await saveShot(i,img)
       images.push(i)
     }
     if(angle>=2*Math.PI)break
   }
 }finally{d.keys.right=d.keys.forward=false;r.render=render}
 return {path,edge,rows,images}
}"""


def run(browser,port,out):
    baseline='T188_BASE' in os.environ
    base=Path(os.environ.get('T188_BASE','.'))
    with tempfile.TemporaryDirectory() as tmp:
        page=(base/'index.html').read_text().replace('window.__dbg={solidAt','window.__dbg={get close188j(){return closeTree},solidAt')
        Path(tmp,'index.html').write_text(page)
        if baseline:
            shutil.copytree(base/'dev/render', Path(tmp,'dev/render'))
        os.environ['T188_BASE']=tmp
        p,errors=prepare(browser,port,1920,'&bench=1080')
        def save(frame,img):
            print('frame',frame,flush=True)
            (out/f'{frame}.png').write_bytes(base64.b64decode(img.split(',')[1]))
        p.expose_function('saveShot',save)
        paths=p.evaluate(ROUTE)
        print(paths,flush=True)
        path=paths[int(os.getenv('PICK','0'))]
        p.evaluate(POSE,['extreme',[path['x'],path['y'],path['yaw'],-.09],'clear'])
        p.wait_for_function(READY,timeout=300000,polling=300)
        data=p.evaluate(WALK,[path,not os.getenv('NOSHOTS')])
        (out/'route.json').write_text(json.dumps(data))
        rows=data['rows']
        print(len(rows),rows[0],rows[-1],errors,flush=True)
        assert not errors and rows[0][1]>60 and rows[-1][2]>=6.283
        assert min(r[1] for r in rows)<10.1 and max(r[5] for r in rows)>.99
        assert all(abs(sum(r[5:])-1)<1.e-5 for r in rows)
        assert all(0<=v<=1 for r in rows for v in r[5:])
        jump=max((max(abs(x-y) for x,y in zip(a[5:],b[5:])),b[0]) for a,b in zip(rows,rows[1:]))
        print('largest change, frame',jump)
        if not baseline and not int(os.getenv('PICK','0')):
            assert any(.4<r[5]<.6 and r[6]>0 for r in rows)
            assert jump[0]<.02, jump
        p.close()


if __name__=='__main__':
    dest=Path(sys.argv[1])
    dest.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        run(browser,server.server_port,dest)
        browser.close()
