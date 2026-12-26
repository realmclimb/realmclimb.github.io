"""從 map 目錄跑 python -u dev/test/mob/ward/run.py，需本機 Chromium、Playwright。
只用本機測試存檔。略過場景繪製，在送繪後還原前量掌底蒙皮。
欄序為物種、招式、距離、方位序號、是否格擋、格數、四腳最大毫米、最高格、四腳著地次數、四足同時離地格數。
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import threading
out=Path(__file__).resolve().parent
class S(SimpleHTTPRequestHandler):
 def translate_path(self,path):return str(Path('..').resolve()/Path(super().translate_path(path)).relative_to(Path.cwd()))
 def do_GET(self):
  if not self.path.startswith('/map/index.html'):return super().do_GET()
  data=Path('index.html').read_text().replace('if(Q.post&&post)post.draw(scene,camera,QN,sun,CLOUDB,window.RC_WEATHER,guard?.current);else renderer.render(scene,camera);fpsTick(t)','window.take?.(dt);fpsTick(t)').replace('heroTagTick();stepTargetPlate(dt)','heroTagTick();window.viewShot?.();stepTargetPlate(dt)').replace('window.__ok=true;window.__dbg=', 'window.qa={soleGround,PLATE,lockRing,mobAnim,a2BossLoad,hurtHero,placeTel,hideTel,mobInit,A2B};window.gradeQA=applyQuality;window.__ok=true;window.__dbg=').encode()
  data=data.replace(b'if(!firstFiles&&!firstTrip)updLazy(dt)',b'if(!window.isolate){if(!firstFiles&&!firstTrip)updLazy(dt)').replace(b'  const views=scene.userData.wardViews',b'  } const profile=window.__dbg?.stage188h;const views=scene.userData.wardViews').replace(b'  // '+ '收盾後仍以當格姿勢'.encode(),b'  if(window.isolate){window.take?.(dt);gameInput.endFrame();return}\n  // '+'收盾後仍以當格姿勢'.encode())
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(data)
 def log_message(self,*a):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),S)
threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
 p=b.new_page(viewport={'width':840,'height':540})
 p.on('pageerror',lambda e:print('ERR',str(e)[:400]))
 p.on('console',lambda m: print(m.text[:420]) if 'Shader Error' in m.text or 'WebGLProgram' in m.text else None)
 import json
 p.add_init_script("window.RC_QA=true;window.RC_SK020='all'")
 p.goto(f'http://127.0.0.1:{srv.server_port}/map/privacy.html')
 p.evaluate("save=>{for(let [k,v] of Object.entries(save))localStorage[k]=typeof v==='string'?v:JSON.stringify(v);localStorage.rc_look=btoa(JSON.stringify({sex:'m',hair:1}))}",json.loads(Path('dev/test/smoke/weapon_save.json').read_text()))
 p.goto(f'http://127.0.0.1:{srv.server_port}/map/index.html?go&dev&wx=clear&gt=12&q=extreme&mp=0&nopos&weapons=1',wait_until='domcontentloaded',timeout=180000)
 p.wait_for_function('window.__inv?.arms&&window.__cast20&&window.__dbg?.heroRoot&&window.__ok&&!document.getElementById("load")',timeout=240000)
 ev=p.evaluate
 print(ev('''async()=>{
 const d=window.d=__dbg;d.manual(true);window.C=d.CB;window.P=d.P;window.T=d.gfx.THREE;window.r=d.renderer;r.setPixelRatio(1);r.shadowMap.autoUpdate=false;window.s=d.scene;window.cam=d.camera;window.cc=d.CCH
 __inv.INV.ownsKind=()=>true;d.teleport(415,426)
 const L=__inv.arms;if(L.on)L.toggle();L.put(1,'');if(L.kind()!=='gs')L.put(0,'gs')
 __mpHost.weaponTrial.choose('gs')
 C.engagedT=500;d.frame(40,1/60)
 return [L.kind(),C.engagedT,Object.keys(d).filter(k=>k.includes('kill')||k.includes('arget')||k.includes('uality')),d.quality]
 }'''))
 p.wait_for_function('window.__dbg.MOBS.some(m=>m.sp==="boar"&&m.g)',timeout=180000)
 print(ev("()=>{d.frame(50,1/60);d.cbSpawnWolves(1,'boar');window.m=d.MOBS.find(o=>o.sp==='boar'&&o.cb);return [m.cb.hp,__cast20.clip('gsGuard')] }"))
 for i in range(100):
  if ev("()=>{d.frame(2,1/60);return !!d.heroRoot.getObjectByName('trial-sword')&&!!__cast20.clip('gsGuard')}"):break
  p.wait_for_timeout(100)
 print(ev('''async()=>{await __rcSkillPack("gs");await qa.a2BossLoad();d.frame(3,1/60);return [d.quality,Object.keys(__cast20),[...new Set(d.MOBS.map(m=>m.sp))],!!__cast20.clip("gsGuard")]}'''))

 p.wait_for_function('d.creaturesReady')
 ev((out/'stage.js').read_text())
 ev((out/'slip.js').read_text())
 ev("()=>{window.isolate=true}")
 import os
 cases=[('wolf','wolf_snap',2.32),('lynx','tiger_swipe',2.88),('boar','boar_spin',2.18),('boar','boar_kick',2.18),('marsh','boar_spin',3.35),('marsh','boar_kick',3.35),('marsh','boar_charge',4.25),('boar','boar_charge',4),('wolf','wolf_bite',3.5),('lynx','tiger_lunge',4.3),('wolf','wolf_leap',6.5),('lynx','tiger_pounce',6.6)]
 for i in range(int(os.getenv('START','0')),int(os.getenv('N','8'))):
  for sp,mv,dist in cases:
   for dd in [round(dist*.75,2) if mv!='wolf_snap' else 1.75,round(dist*.88,2),dist]:
    for attempt in range(3):
     res=ev('a=>slip(...a)',[sp,mv,dd,i])
     if res[:2]==[1,115]:break
     print('未格擋，重置後再試',sp,mv,dd,i,res)
    print('slip',sp,mv,dd,i,*res)
    assert res[:2]==[1,115] and max(map(float,res[2:6]))<=5, (sp,mv,dd,i,res)
