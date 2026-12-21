"""從 map 執行 python dev/test/perf/t192c.py 輸出目錄。保留預設介面與提示樣式。"""
import json
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from t188c import START, POSE, READY, Local, ROOT, scripts, software_gl, sync_playwright

out = Path(sys.argv[1])
out.mkdir(parents=True,exist_ok=True)

def capture(browser, port):
    p=browser.new_page(viewport={'width':1920,'height':1080},device_scale_factor=1)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    for url,path in scripts().items():
        p.route(url,lambda r,request,path=path:r.fulfill(path=path,content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body=''))
    html=(ROOT/'map/index.html').read_text().replace('window.__ok=true;', '''
      window.test192={frameModule,drsTick,get ready(){return entered},get stage(){return guard?.current}}
      window.__ok=true;''')
    p.route('**/map/index.html*',lambda r:r.fulfill(body=html,content_type='text/html'))
    p.add_init_script("localStorage.rc_name='旅人';let seed=192;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)")
    p.goto(f'http://127.0.0.1:{port}/map/index.html?go&mp=0&wx=clear&q=low',wait_until='commit')
    p.wait_for_function(START,timeout=200000)
    p.evaluate(POSE.replace("'storm'","'clear'"),['extreme','entry'])
    p.wait_for_function(READY,timeout=240000,polling=220)
    p.wait_for_function("test192.ready&&!document.getElementById('load')&&test192.stage",timeout=120000)
    p.evaluate("""()=>{
      const m=d.MOBS.find(x=>x.cb?.name==='灰狼'&&x.cb.st!=='dead')
      if(!m)throw Error('無灰狼')
      d.teleport(m.X,m.Y-6)
      d.cam.yaw=d.P.head=0
      d.cam.pitch=.14
      d.cam.dist=6
      d.CB.lock=d.CB.target=m
      advance(8)
      d.CB.lock=d.CB.target=m
    }""")
    p.wait_for_function(READY,timeout=240000,polling=220)
    print('雙向切換',p.evaluate("""async()=>{
      const {probe}=await test192.frameModule
      probe.hz=144
      const rates=[]
      for(const [x,rate] of [[window.screenX,144],[2000,60],[10,144]]){
        Object.defineProperty(window,'screenX',{value:x,configurable:true})
        for(let i=0;i<rate*10;i++)test192.drsTick(1000/rate)
        rates.push(probe.hz)
        if(probe.hz!==rate||test192.stage.cloud!=='extreme'||document.getElementById('rcFrameNotice'))throw Error('移窗誤降')
      }
      return rates
    }"""),flush=True)
    p.evaluate("""async()=>{
      await document.fonts.ready
      d.frame(1,0)
      d.renderer.getContext().finish()
      if(d.renderer.getContext().getError())throw Error('WebGL')
    }""")
    print('場景就緒',errors,flush=True)
    data=p.evaluate("""()=>{
      // 慢幀輸入交給正式保護程式建立提示。
      let frames=0
      while(frames<432&&!document.getElementById('rcFrameNotice')){test192.drsTick(1000/72);frames++}
      const result={frames,ui:document.body.dataset.ui,stage:test192.stage}
      for(const sel of ['#rcFrameNotice','.rcq-track','#cbHud .orb','#cbTgt']){
        const el=document.querySelector(sel)
        if(!el||!el.checkVisibility())throw Error(sel)
        const b=el.getBoundingClientRect()
        result[sel]=[b.left,b.top,b.right,b.bottom]
      }
      return result
    }""")
    print(data,errors,flush=True)
    p.screenshot(path=out/'notice.png')
    assert p.locator('#rcFrameNotice').is_visible() and data['ui']=='c' and not errors
    assert data['stage']['cloud']=='ultra' and 300<=data['frames']<=432
    x,y,r,b=data['#rcFrameNotice']
    for key in ['.rcq-track','#cbHud .orb','#cbTgt']:
        a,c,e,f=data[key]
        assert x>=e or r<=a or b<=c or y>=f,key
    p.set_viewport_size({'width':1366,'height':768})
    data['gap768']=p.evaluate("""()=>document.querySelector('.rcq-track').getBoundingClientRect().top-
      document.querySelector('#rcFrameNotice').getBoundingClientRect().bottom""")
    assert data['gap768']>=11
    (out/'bounds.json').write_text(json.dumps(data,indent=2)+'\n')
    p.close()

with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
    capture(browser,server.server_port)
    browser.close()
