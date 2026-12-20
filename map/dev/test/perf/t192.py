"""PC 繪製檢查。僅測試副本暴露輸入幀時間的入口。從 map 執行 python dev/test/perf/t192.py。"""
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from t188c import START, POSE, READY, Local, ROOT, scripts, software_gl, sync_playwright

def run(browser, port, bench):
    p = browser.new_page(viewport={'width':960,'height':540})
    errors = []
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text[:400]) if m.type=='error' else None)
    for url,path in scripts().items():
        p.route(url,lambda r,request,path=path:r.fulfill(path=path,content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body=''))
    html = (ROOT/'map/index.html').read_text().replace('window.__ok=true;', '''
    window.test192={frameModule,drsTick,get current(){return guard?.current},get ready(){return entered}};
    window.__ok=true;''')
    p.route('**/map/index.html*',lambda r:r.fulfill(body=html,content_type='text/html'))
    p.goto(f'http://127.0.0.1:{port}/map/index.html?go&mp=0&wx=storm&q=low'+('&bench=1080' if bench else ''),wait_until='commit')
    p.wait_for_function(START,timeout=200000)
    p.evaluate(POSE,['extreme','entry'])
    p.wait_for_function(READY,timeout=240000,polling=220)
    p.wait_for_function('test192.ready',timeout=120000)
    print('量測模式',bench,errors,flush=True)
    p.evaluate("""()=>{
      window.draw192=(n)=>{
        for(let i=0;i<n;i++)test192.drsTick(1000/74)
        d.frame(1,0)
        const gl=d.renderer.getContext()
        gl.finish()
        const sun=d.scene.children.find(o=>o.isDirectionalLight)
        const water=d.scene.children.find(o=>o.material?.uniforms?.tW)?.material
        return [d.quality,d.scene.getObjectByName('雲帶').userData.steps,
          water.uniforms.mirrorTier.value,test192.current?.glow,sun.shadow.map.width,
          d.renderer.getPixelRatio(),gl.getError(),document.querySelectorAll('#rcFrameNotice').length]
      }
    }""")
    if bench:
        assert p.evaluate('test192.frameModule===null')
    else:
        actual=p.evaluate('async()=>(await test192.frameModule).probe.hz')
        print('Chromium rAF 更新率',actual,flush=True)
        assert actual>0
        # 先驗證低刷新上限，後續關卡改為注入 144 Hz，重播同一組壓力資料。
        p.evaluate('''async()=>{
          const {probe}=await test192.frameModule
          for(const hz of [60,75]){
            probe.hz=hz
            for(let i=0;i<=hz*10;i++)test192.drsTick(1000/hz)
            if(test192.current.cloud!=='extreme'||document.getElementById('rcFrameNotice'))throw Error('誤降')
          }
          probe.hz=144
        }''')
    rows = [p.evaluate('draw192(0)')]
    for i in range(7):
        rows.append(p.evaluate('draw192(371)'))
        print(rows[-1],flush=True)
    assert not errors and all(r[6]==0 and r[5]==1 for r in rows),errors
    if bench:
        assert all(r==rows[0] for r in rows) and not p.locator('#rcFrameGuard').count()
        assert p.evaluate("()=>{for(let j=0;j<600;j++)test192.drsTick(30);return draw192(0)}")==rows[0]
        # T188d 的單項對照仍應可用，關閉倒影不可把空目標交給讀取貼圖的 begin。
        assert p.evaluate("""async()=>{
          const {finishPass}=await import('./dev/render/finish.mjs')
          const r=d.renderer, water={uniforms:{}}, world=new THREE.Scene()
          const pass=finishPass(THREE,r,water,[],'water')
          pass.draw(world,d.camera,'extreme')
          pass.release()
          return [water.uniforms.mirrorTier.value,r.getContext().getError()]
        }""")==[0,0]
    else:
        assert [r[1] for r in rows]==[56,32,32,32,32,0,0,0]
        assert [r[4] for r in rows]==[6144]*4+[4096]*2+[3072]*2
        assert rows[0][2]==2 and rows[2][2]==0 and rows[2][3] and not rows[3][3]
        assert rows[1][-1]==1
        # 測試高倍率顯示與回升。用相同的渲染器查詢實際像素比，不把測試用的視窗放大。
        ratios = p.evaluate("""()=>{
          d.renderer.setSize(384,216,false)
          const original=Object.getOwnPropertyDescriptor(window,'devicePixelRatio')
          Object.defineProperty(window,'devicePixelRatio',{value:2.5,configurable:true})
          const ratios=[]
          for(const [fps,repeats,seconds] of [[74,9,5],[100,9,20]]){
            for(let i=0;i<repeats;i++){
              for(let j=0;j<=fps*seconds;j++)test192.drsTick(1000/fps)
              ratios.push(d.renderer.getPixelRatio())
            }
          }
          Object.defineProperty(window,'devicePixelRatio',original)
          test192.drsTick(12)
          d.renderer.setSize(960,540,false)
          return ratios
        }""")
        print('倍率',ratios,flush=True)
        assert ratios==[2.5]*6+[2.25,2,1.75,2,2.25]+[2.5]*7
        assert p.evaluate('draw192(371)')[1]==32
        p.evaluate("document.getElementById('rcFrameGuard').click()")
        assert p.evaluate('draw192(4000)')==rows[0]
        assert p.evaluate("localStorage.rc_frame_guard")=='0'
        p.evaluate("document.getElementById('rcFrameGuard').click()")
        p.evaluate(POSE,['ultra','entry'])
        p.wait_for_function(READY,timeout=240000,polling=220)
        assert p.evaluate('draw192(0)')[1]==32
        assert p.evaluate('draw192(371)')[1]==0
        p.evaluate(POSE,['high','entry'])
        assert p.evaluate('draw192(0)')[:2]==['high',0]
    assert not errors,errors
    p.close()

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as s,sync_playwright() as pw:
        threading.Thread(target=s.serve_forever,daemon=True).start()
        b=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        for mode in (False,True):
            run(b,s.server_port,mode)
        b.close()
