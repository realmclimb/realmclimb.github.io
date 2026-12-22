"""從儲存庫根目錄執行 python3 map/dev/test/perf/capture_act2.py。
本機限定。直接呼叫場景模組與地圖竿尖，不寫任務存檔。"""
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright
sys.dont_write_bytecode = True

HERE = Path('map/dev/test/perf').resolve()
sys.path[:0] = [str(HERE.parent / 'smoke'), str(HERE.parent / 'perf')]
import smoke
from quality import software_gl


import base64
out=Path(sys.argv[1] if len(sys.argv)>1 and not sys.argv[1].startswith('--') else '/tmp/act2-019')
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
 body=body.replace('window.__ok=true;window.__dbg=',"window.zz={THREE,scene,E,loadGLB,toPhong,mdl,waterAt,gridH,cliffY,solidAt,prepModel,loadJSON,CB,MOBCB,SPEC,ropes:ROPES,bridges:BRSEG,river:RIV[0],cine,CINE,a2Line,get rod(){return A2ROD},a2RodMake,a2RodTick,get line(){return A2LINE},get Q(){return QST}};window.__ok=true;window.__dbg=")
 a.route('**/map/index.html*',lambda r:r.fulfill(body=body,content_type='text/html; charset=utf-8'))

def jump(x,y,yaw=0,pitch=.32,dist=7,h=13):
 print(e("""([x,y,yaw,pitch,dist,h])=>{__gameTime.fix(h);d.teleport(x,y);Object.assign(d.cam,{yaw,dist,pitch});d.P.head=yaw;f(20);return [x,y,d.P.y,d.quality,window.RC_MODAL,window.RC_SAFE]}""",[x,y,yaw,pitch,dist,h]))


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
 r.render=function(...args){if(window.showLine){zz.a2RodTick(0);window.plot(zz.line,zz.rod.tip,fish.hook.position,.07);zz.line.visible=true}draw(...args)};try{f()}finally{r.render=()=>{};c.updateMatrixWorld=orig;c.position.copy(pos);c.quaternion.copy(rot);c.zoom=1;c.updateProjectionMatrix();c.updateMatrixWorld()}
 return r.domElement.toDataURL()}""",[v,tar,z])
 (out/(name+'.png')).write_bytes(base64.b64decode(img.split(',')[1]))
 print(name,'painted')

def props(tag=0):
 print('props',e("""async tag=>{const p=await import('./dev/game/act2_props.mjs?v='+tag)
 if(window.cr)zz.scene.remove(cr.root,fish.root)
 window.cr=await p.chest(zz);window.fish=await p.fishing(zz);zz.scene.add(cr.root,fish.root)
 window.deckData=[cr.root.position,cr.hinge.position];return deckData}""",tag))
def crate(name,t):
 jump(612.1,602.07,1.57,.21,4,12)
 print('cr',e('t=>{cr.pose(t);return cr.root.position.y}',t))
 lens('06-'+name,(960,600),[611.97,603.94,12.61],[613.4,603,11.84],1.08)
def side(t):
 e('t=>cr.pose(t)',t)
 lens('06-side-'+str(t),(880,580),[612.49,604.39,12.28],[613.43,603,11.8],1.19)
def board(name,u):
 jump(605,726.35,1.57,.21,4,12)
 p=e("""u=>{let a=fish.pose(u);fish.end(u==3?null:a);return [a.x+600,550-a.z,a.y]}""",u)
 print('board',u,p)
 x,y,h=p
 lens('07-'+name,(960,600),[x+.62,y+1.28,h+.73],[x,y,h-.14],1.45)

def taut(k='knot',u=2.52):
 e("""()=>{window.origView=zz.Q.view;zz.Q.view=()=>({...origView(),quest:"07",step:3,count:2});window.__act2.sync()}""")
 jump(605.22,725.45,1.57,.19,5,12)
 e("__gameTime.fix(12);d.setTide('mid',true);f(6)")
 p=e("""async u=>{
 const {traceLine}=await import('./dev/game/act2_props.mjs')
 zz.rod.want=true;zz.a2RodTick(0)
 let eye=fish.pose(u,zz.rod.tip)
 zz.a2Line(true,true)
 window.showLine=true;window.plot=traceLine;traceLine(zz.line,zz.rod.tip,eye,.07);fish.end(eye)
 let attr=zz.line.geometry.attributes.position
 return [eye.x+600,550-eye.z,eye.y,zz.rod.on,new zz.THREE.Vector3().fromBufferAttribute(attr,12).distanceTo(fish.hook.position)]
 }""",u)
 print('taut',p)
 x,y,h=p[:3]
 if k=='rod':lens('07-'+k,(1080,640),[607,729,5.75],[606.85,725,3.62],1.19)
 else:lens('07-'+k,(980,630),[x+.67,y+1.24,h+.73],[x,y,h-.1],1.34)
 e('window.showLine=false;zz.a2Line(false);zz.Q.view=origView;window.__act2.sync()')

def mbinit(tag=0):
 print('marsh load',e("""async tag=>{
  const m=await import('./dev/game/marsh_motion.mjs?v='+tag)
  if(window.beast)zz.scene.remove(beast.g)
  window.beast=await m.marshModel(zz);zz.scene.add(beast.g)
  let a=[];beast.g.traverse(n=>{if(n.isMesh)a.push([n.name,n.geometry.attributes.position.count])})
  return [a,beast.k,Object.keys(beast.acts)]}""",tag))
def creature(name,key,t):
 jump(702,673,0,.25,5,12)
 print(name,e("""([key,t])=>{let {g,mix,acts}=beast;g.visible=true;mix.stopAllAction();acts[key].reset().play();mix.setTime(t)
 g.position.copy(zz.E(705,678,d.gridH(705,678)));g.rotation.set(0,1.57,0,"YXZ");g.updateMatrixWorld(true);return [g.position.y,g.children[0].position.y,acts[key].time]}""",[key,t]))
 H=e('d.gridH(705,678)')
 if name in ('coil','contact','sweep'):
  return lens('09-'+name,(900,530),[705.35,676.8,H+5.2],[705.03,678,H+.58],1.2)
 lens('09-'+name,(900,530),[705.95,674.05,H+1.82],[705.03,678,H+.58],1.27)

def rise(t):
 jump(679,670,0,.25,5,13)
 p=e("""async t=>{d.setTide('mid',true);const {riseSite,emergePose}=await import('./dev/game/marsh_motion.mjs')
 let site=riseSite(d.gridH,d.waterAt),{g,acts,mix}=beast;mix.stopAllAction();acts.emerge.reset().setLoop(zz.THREE.LoopOnce,1).play();mix.setTime(t);emergePose(g,site,t,d.gridH);g.updateMatrixWorld(true);return site}""",t)
 x,y,w=p['x'],p['y'],p['w']
 print('rise',t,p)
 lens('09-rise-'+str(t),(960,580),[x-3.25,y-4.6,w+1.62],[x-1.15,y,w+.48],1.42)

def rocks():
 print('rocks',e("""async()=>{window.plan?.dispose();let {river,gridH,solidAt,cliffY,ropes,bridges,mdl}=zz
 const a=river.P[2],b=river.P[3],falls=[[a[0],a[1],b[0],b[1],Math.max(a[3],b[3])/2+3]]
 window.plan=await (await import('./dev/render/cliff_model.mjs')).previewRock(zz.THREE,d.scene,c,{gridH,solidAt,cliffY,ropes,bridges,falls},mdl,'?cliffdev')
 return plan.slots.map(({x,y,z,h})=>[x,Math.round(y),Math.round(z),Math.round(h)])}"""))

def crag(x=401,y=868,h=59,z=1):
 jump(401,885,0,.21,5,12)
 lens('cliff-'+str(x),(1050,600),[x,y,h],[407,906,56],z)


def marsh_movies():
 # Direct in-game review, no quest state or AI displacement. All five views
 # render the exact same pose before advancing the animation clock.
 import subprocess
 jump(702,673,0,.25,5,12)
 mbinit()
 e("""async()=>{
 const T=zz.THREE,mod=await import('./dev/game/marsh_motion.mjs')
 const rig=await import('./dev/game/marsh_rig.mjs')
 window.raw=await zz.loadJSON('g/marsh_moves.json')
 const clips={}
 for(const [id,data] of Object.entries(raw))
   clips[id]=beast.mix.clipAction(rig.calibratedClip(T,id,data))
 r.setPixelRatio(1)
 r.setSize(1536,864,false)
 r.shadowMap.autoUpdate=false
 const cam=new T.PerspectiveCamera(42,512/432,.05,38)
 window.paint=(id,t)=>{
   const {g,mix}=beast,act=clips[id]
   mix.stopAllAction()
   act.reset().setLoop(T.LoopOnce,1).play()
   act.clampWhenFinished=true
   mix.setTime(t)
   g.visible=true
   let focus
   if(id==='emerge'){
     const site=mod.riseSite(d.gridH,d.waterAt)
     mod.emergePose(g,site,t,d.gridH)
     focus=zz.E(.74*(g.position.x+600)+.26*(site.x-1),site.y,.76*g.position.y+.24*site.w+.51)
   }else{
     g.position.copy(zz.E(705,678,d.gridH(705,678)))
     g.rotation.set(0,Math.PI/2,0,'YXZ')
     beast.ground()
     focus=zz.E(705,678,d.gridH(705,678)+.62)
   }
   r.setScissorTest(true)
   const zoom=id==='emerge'?1.16:1
   const views=id==='emerge'?[[3.75,4.6,0],[0,2.6,5.05],[0,5.8,.001]]:[[4.8,2.45,0],[0,2.48,4.85],[0,5.15,.001]]
   const head=g.getObjectByName('snout_01').getWorldPosition(new T.Vector3())
   const paws=g.getObjectByName('pelvis_b').getWorldPosition(new T.Vector3())
   paws.y-=id==='death'?.04:.39
   views.push([0,1.2,2.44],[1.04,.89,1.6])
   views.forEach(([x,y,z],i)=>{
     r.shadowMap.needsUpdate=i===0
     const target=i===4?head:i===3?paws:focus
     cam.position.set(x,y,z).multiplyScalar(i>=3?1:zoom).add(target)
     cam.lookAt(target)
     const w=i>=3?768:512,l=i>=3?(i-3)*768:i*512,h=i>=3?0:432
     cam.aspect=w/432
     cam.updateProjectionMatrix()
     r.setViewport(l,h,w,432)
     r.setScissor(l,h,w,432)
     draw(zz.scene,cam)
   })
   return r.domElement.toDataURL('image/jpeg',.92).split(',')[1]
 }
 }""")
 for name in ['idle','walk','lunge','tailswipe','warn','hit','death','emerge']:
  if name=='emerge':
   jump(679,670,0,.25,5,12)
   e("d.setTide('mid');r.setSize(1536,864,false)")
  duration=e('n=>raw[n].duration',name)
  fps=24
  count=round(duration*fps)
  with subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','image2pipe','-framerate',str(fps),
      '-vcodec','mjpeg','-i','-','-c:v','libx264','-preset','veryfast','-crf','17','-pix_fmt','yuv420p',
      '-threads','2','-movflags','+faststart',str(out/(name+'.mp4'))],stdin=subprocess.PIPE) as h:
   for i in range(count+1):
    data=e('([id,t])=>paint(id,t)',[name,i*duration/count])
    h.stdin.write(base64.b64decode(data))
   h.stdin.close()
   if h.wait()!=0:raise RuntimeError('ffmpeg failed: '+name)
   print(name,count+1)

with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
 start('mid')
 a.wait_for_function("()=>!!d.sceneryReady && !!zz.Q",polling=500,timeout=310000)
 if '--marsh' in sys.argv:
  marsh_movies()
  browser.close()
  http.shutdown()
  sys.exit(0)
 if '--dynamics' in sys.argv:
  import json
  jump(605.22,725.45,1.57,.19,5,12)
  data=e("""async()=>{const old=zz.Q.view;try{
    zz.Q.view=()=>({...old(),quest:'07',step:2,count:0})
    window.__act2.sync()
    const check=await import('./dev/test/perf/act2_dynamics.mjs')
    return await check.verify(zz,d)
  }finally{zz.Q.view=old;window.__act2.sync()}}""")
  (out/'dynamics.json').write_text(json.dumps(data,indent=2)+'\n')
  print(data)
  browser.close()
  http.shutdown()
  sys.exit(0)
 props();rocks()
 review='--review' in sys.argv
 if not review:
  e('''async()=>{await zz.a2RodMake();if(!zz.rod.g)throw Error('RD1')}''')
  mbinit()
 for q in ['mid','extreme']:
  e("""q=>document.querySelector('#qSel [data-q="'+q+'"]').click()""",q)
  assert e('d.quality')==q
  e('f(6)')
  crate('closed',0);crate('half',.43);crate('open',1)
  side(0);side(1)
  if review:
   crag();crag(384,850,57,1.15)
   continue
  taut('rod',2);taut();board('land',3)
  creature('idle','boar_idle',0);creature('warn','boar_charge',.70)
  creature('tailwind','boar_spin',.70);creature('tail','boar_spin',.87)
  creature('coil','boar_spin',.7);creature('contact','boar_spin',.84);creature('sweep','boar_spin',1.0)
  rise(.65);rise(1.36);rise(1.92)
  crag();crag(384,850,57,1.15)
 browser.close()
http.shutdown()
