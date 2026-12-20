"""PC 實景圖。從 map/ 執行 python3 dev/test/perf/t188b.py 目錄 extreme ultra high。
加 --action 會在隔離的本機新分頁預載 Lv.5 測試角色，拍突進斬與三個連續轉鏡時間點。
"""
import base64
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from quality import Local, READY, ROOT, scripts, software_gl, sync_playwright

SITES = [
    ('grove',230,690,232,-.18), ('river',635,224,138,.28),
    ('square',560,236,210,.12), ('hills',440,545,0,-.09),
    ('rain',438,252,98,.1), ('hit',440,545,20,.18), ('turn',440,545,28,.18),
]
POSE = """([name,x,y,yaw,pitch])=>{
 if(name==='impact'){
   d.frame(7,1/60)
   return
 }
 if(name==='pan1'||name==='pan2'||name==='pan3'){
   d.cam.yaw+=.05236
   d.frame(1,1/60)
   return
 }
 d.teleport(x,y)
 d.cam.yaw=d.P.head=yaw*Math.PI/180
 d.cam.pitch=pitch
 const r=d.renderer,draw=r.render
 r.render=()=>{}
 try{
   d.frame(24)
   if(name==='skill'){
     d.cbSpawnWolves(1)
     if(!d.trySkill('dash'))throw Error('測試存檔未就緒')
     for(let j=0;j<90&&(!d.CB.cast||d.CB.cast.t<.20);j++)d.frame(1,1/60)
     if(!d.CB.cast)throw Error('突進斬未出招')
   }
   if(name==='rain'){__wx.force('rain');d.frame(120)}
   if(name==='hit'){__wx.force('clear');d.frame(120);d.cbSpawnWolves(1);d.tryAttack();d.frame(8)}
 }finally{r.render=draw}
}"""
FRAME = """()=>{
 const r=d.renderer
 d.frame(1,0)
 return [d.quality,d.scene.getObjectByName('雲帶').userData.steps,
         d.camera.position.toArray(),r.domElement.toDataURL('image/jpeg',.96),
         r.getContext().getError(),RC_HQ.failed]
}"""

def capture(browser, port, out, q):
    p=browser.new_page(viewport={'width':1024,'height':576})
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('console',lambda m: errors.append(m.text[:800]) if m.type=='error' else None)
    files=scripts()
    for url in files:
        p.route(url,lambda r:r.fulfill(path=files[r.request.url],content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body=''))
    p.add_init_script('let seed=188; Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)')
    if '--action' in sys.argv:
        p.add_init_script("localStorage.setItem('rc_grow',JSON.stringify({lv:5,st:{},sk:['dash']}))")
    p.goto(f'http://127.0.0.1:{port}/map/index.html?go&mp=0&wx=clear&q={q}',wait_until='commit',timeout=120000)
    p.wait_for_function(READY,polling=150,timeout=240000)
    p.evaluate("()=>{window.d=__dbg;d.setTide('mid',true);d.cam.dist=6}")
    sites=SITES
    if '--action' in sys.argv:
        sites=[('skill',440,545,57,.21),('impact',440,545,57,.21),('pan1',),('pan2',),('pan3',)]
    for site in sites:
        p.evaluate(POSE,site)
        p.wait_for_function(READY,polling=150,timeout=240000)
        data=p.evaluate(FRAME)
        img=data.pop(3)
        print(q,site[0],data,errors,flush=True)
        assert not errors and not any(data[3:]) and data[:2]==[q,{'high':0,'ultra':32,'extreme':56}[q]]
        (out/f'{q}-{site[0]}.jpg').write_bytes(base64.b64decode(img.split(',')[1]))
    p.close()

if __name__=='__main__':
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as s,sync_playwright() as pw:
        threading.Thread(target=s.serve_forever,daemon=True).start()
        for q in [v for v in sys.argv[2:] if v!='--action'] or ['high','ultra','extreme']:
            b=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
            capture(b,s.server_port,out,q)
            b.close()
