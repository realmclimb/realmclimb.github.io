"""PC 兩站測試。從 map/ 執行 python3 dev/test/perf/t188c.py 輸出目錄 low mid high ultra extreme。"""
import base64
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from quality import Local, ROOT, scripts, software_gl, sync_playwright

START = """()=>{if(!window.__dbg)return false;__dbg.manual(true)
 return !!__dbg.heroActs?.Idle&&__dbg.creaturesReady&&__dbg.sceneryReady&&RC_WEATHERFX.ready}"""
POSE = """([q,site])=>{
 const d=window.d=__dbg,r=d.renderer
 if(d.quality!==q)document.querySelector('#qSel [data-q='+q+']').click()
 const forest=site==='grove'
 __wx.force(forest?'clear':'storm')
 d.setTide('mid',true)
 d.teleport(forest?230:470,forest?690:243)
 d.cam.dist=forest?6:7
 d.cam.yaw=d.P.head=(forest?232:-22)*Math.PI/180
 d.cam.pitch=forest?-.18:.19
 window.advance=n=>{
  const draw=r.render
  r.render=()=>{}
  try{d.frame(n,1/30)}finally{r.render=draw}
 }
 advance(36)
}"""
READY = """()=>{advance(2)
 return RC_HQ.ready&&!__gate().LN&&!__gate().LQ&&
 (!['ultra','extreme'].includes(d.quality)||d.scene.getObjectByName('雲帶').userData.steps>0)}"""
DRAW = """site=>{
 const r=d.renderer,w=RC_WEATHER
 if(w.flash>0)advance(28)
 d.frame(1,0)
 const img=r.domElement.toDataURL('image/png')
 return [d.quality,w.kind,w.flash,d.camera.position.toArray(),r.getContext().getError(),RC_HQ.failed,img]
}"""


def prepare(browser,port,width=1024,extra=''):
    p=browser.new_page(viewport={'width':width,'height':width*9//16})
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('console',lambda m: errors.append(m.text[:800]) if m.type=='error' else None)
    for url,path in scripts().items():
        p.route(url,lambda r,request,path=path:r.fulfill(path=path,content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body=''))
    if os.getenv('T188_BASE'):
        old=Path(os.environ['T188_BASE'])
        for f in old.rglob('*'):
            if f.is_file():
                p.route('**/map/'+f.relative_to(old).as_posix()+'*',lambda r,request,f=f:r.fulfill(
                    path=f,content_type='text/html' if f.suffix=='.html' else 'application/javascript'))
    p.add_init_script('let seed=188;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)')
    p.goto(f'http://127.0.0.1:{port}/map/index.html?go&mp=0&wx=storm&q=low{extra}',wait_until='commit')
    p.wait_for_function(START,timeout=200000)
    return p,errors


def run(browser,port,out,tiers):
    p,errors=prepare(browser,port)
    for q in tiers:
        for name in ['entry','grove']:
            p.evaluate(POSE,[q,name])
            p.wait_for_function(READY,timeout=240000,polling=220)
            data=p.evaluate(DRAW,name)
            img=data.pop()
            print(q,name,data,errors,flush=True)
            assert not errors and data[0]==q and not any(data[4:]) and data[2]==0
            assert data[1]==('storm' if name=='entry' else 'clear')
            (out/f'{q}-{name}.png').write_bytes(base64.b64decode(img.split(',')[1]))
    p.close()


if __name__=='__main__':
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as s,sync_playwright() as pw:
        threading.Thread(target=s.serve_forever,daemon=True).start()
        b=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        run(b,s.server_port,out,sys.argv[2:] or ['low','mid','high','ultra','extreme'])
        b.close()
