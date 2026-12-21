"""在 repo 根目錄用 python3 map/dev/test/watergate/capture.py 輸出水門 A/B。
只對本機測試分頁替換橋墩，保留 SC1 橋面與遊戲時鐘。不修改原始地圖。
"""
import json
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright
sys.dont_write_bytecode = True

HERE = Path('map/dev/test/watergate').resolve()
sys.path[:0] = [str(HERE.parent / 'smoke'), str(HERE.parent / 'perf')]
import smoke
from quality import software_gl


import base64
out=Path(sys.argv[1] if len(sys.argv)>1 else '/tmp/watergate')
out.mkdir(parents=True,exist_ok=True)
http=ThreadingHTTPServer(('127.0.0.1',0),partial(smoke.Local,directory=str(smoke.ROOT)))
threading.Thread(target=http.serve_forever,daemon=True).start()
files=smoke.scripts()
def start(q):
 global a,e
 a=browser.new_page(viewport={'width':1200,'height':720})
 e=a.evaluate
 a.on('pageerror',lambda x:print(str(x)[:150]))
 for src in files:a.route(src,lambda r:r.fulfill(path=files[r.request.url],content_type='application/javascript'))
 a.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body='',content_type='text/css'))
 a.add_init_script("""localStorage.rc_name="Astra測試";localStorage.rc_cid='hero';localStorage.rc_look=btoa('{"sex":"m"}');localStorage.rc_title_hero=JSON.stringify({own:['lamp1','lynx'],on:null});let seed7345=7345;Math.random=()=>((seed7345=Math.imul(1664525,seed7345)+1013904223>>>0)/4294967296)""")
 route19(a)
 a.goto(f'http://127.0.0.1:{http.server_port}/map/index.html?go&q={q}&mp=0&nopos&gt=12&wx=clear',wait_until='domcontentloaded')
 a.wait_for_function("""()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);if(!window.draw){window.draw=d.renderer.render.bind(d.renderer);d.renderer.render=()=>{}}return d.heroRoot&&window.__gameTime}""",polling=300,timeout=250000)
 print(e('''()=>{window.d=__dbg;window.r=d.renderer;window.c=d.camera;window.f=(n=1)=>d.frame(n,.033);f(8);return [d.quality,c.fov,__gameTime.hour]}'''))
def route19(a):
 body=Path("map/index.html").read_text()
 old='box(x,592,b,6,9,top-b,mats.stone);colBox(x,592,0,3,4.5,top)'
 assert old in body
 body=body.replace(old,"if(x<633||x>671){box(x,592,b,6.55,9,top-b,mats.stone);colBox(x,592,0,3,4.5,top)}")
 body=body.replace('window.__ok=true;window.__dbg=',"window.zz={THREE,scene,E,loadGLB,toPhong,waterAt,gridH};window.__ok=true;window.__dbg=")
 a.route('**/map/index.html*',lambda r:r.fulfill(body=body,content_type='text/html; charset=utf-8'))
def size(w,h):
 a.set_viewport_size({'width':w,'height':h})
 e('f(4)')
 a.wait_for_timeout(650)
def lens(k,sz,v,tar,z):
 size(*sz)
 name=e('d.quality')+'-'+k
 img=e("""([p,t,z])=>{const v=([x,y,h])=>[x-600,h,550-y];const orig=c.updateMatrixWorld,rot=c.quaternion.clone(),pos=c.position.clone()
 c.position.set(...v(p));c.lookAt(...v(t));const q=c.quaternion.clone()
 c.updateMatrixWorld=function(force){c.position.set(...v(p));c.quaternion.copy(q);c.zoom=z;c.fov=55;c.updateProjectionMatrix();orig.call(c,force)}
 r.render=draw;try{f()}finally{r.render=()=>{};c.updateMatrixWorld=orig;c.position.copy(pos);c.quaternion.copy(rot);c.zoom=1;c.updateProjectionMatrix();c.updateMatrixWorld()}
 return r.domElement.toDataURL()}""",[v,tar,z])
 (out/(name+'.png')).write_bytes(base64.b64decode(img.split(',')[1]))
 print(name,'painted')
def wginit():
 print('wgload',e("""async()=>{if(window.wg)zz.scene.remove(wg.root);window.wg=await (await import('./dev/test/watergate/layout.mjs')).preview(zz,d.walkTop(652,592,999));return wg.show('A')}"""))
poses={'wide':([653,544,9.6],[652,592,7.2],1.46),'west':([631,575,8.8],[647,592,7.4],1.04),'east':([675,612,10.8],[654,592,8],1.05),'road':([632.4,592.3,14.65],[656,592,9.85],1.28)}
def wgshot(i,k):
 p,t,z=poses[k]
 e("""([i,k])=>{wg.show(i);__gameTime.fix(12);d.setTide("mid",true);d.teleport(k==='road'?636:655,592);d.P.head=1.57;d.cam.yaw=1.57;f(18)}""",[i,k])
 lens('wg-'+i+'-'+k,(1000,563),p,t,z)
def measure():
 data=e("""()=>{const {THREE:T,E}=zz,ray=new T.Raycaster(),down=new T.Vector3(0,-1,0),up=new T.Vector3(0,1,0)
 const res={}
 for(const stage of ['low','mid','high'])for(const name of ['A','B']){d.setTide(stage,true);
  let p=wg.show(name),g=wg.root,rows=[]
  function height(nodes,x,y,z,D){ray.set(E(x,y,z),D);let a=ray.intersectObjects(nodes,true);return a[0]?.point.y}
  for(let X of [640.65,652,663.35]){
   let min=1e3,gnd=-999,depth=1e3
   for(let dx=-1.5;dx<=1.501;dx+=.25)for(let dy=-5;dy<=5.001;dy+=.25){
    let x=X+dx,y=592+dy,w=d.waterAt(x,y),b=d.gridH(x,y)
    gnd=Math.max(gnd,b);depth=Math.min(depth,w-b);let hit=height([g],x,y,w,up)
    if(hit!=null)min=Math.min(min,hit-w)
   }
   rows.push({X,min,gnd,depth})
  }
  let overlap=[]
  for(let i=0;i<2;i++){
   let x=p.piers[i].x
   for(let j of [-1,1]){
    let contact=0,miss=0
    for(let a=.15;a<=1.4;a+=.25)for(let b=-1.9;b<1.91;b+=.25){
     let top=height([g.children[i+3]],x+j*a,592+b,17,down),base=height([g.children[i+(j>0?1:0)]],x+j*a,592+b,1,up)
     if(top!=null&&base!=null&&top>=base)contact++;else miss++
    }
    overlap.push({i,j,contact,miss})
   }
  }
  res[stage+name]={rows,overlap}
 }
 return res}""")
 print('measure',data)
 (out/'clearance.json').write_text(json.dumps(data,indent=1))

with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
 start('mid')
 a.wait_for_function("()=>!!d.sceneryReady",polling=500,timeout=310000)
 wginit()
 measure()
 for q in ['mid','extreme']:
  e('''q=>document.querySelector('#qSel [data-q="'+q+'"]').click()''',q)
  assert e('d.quality')==q
  for k in poses:
   for i in ['A','B']:wgshot(i,k)
 browser.close()
http.shutdown()
