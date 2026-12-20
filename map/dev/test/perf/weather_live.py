"""PC 五檔真實地圖。參數為截圖輸出目錄，依賴與 weather.py 相同。"""
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
import sys
import threading

from quality import ROOT, Local, scripts, software_gl, sync_playwright

SITES = [
    ('low', 470, 243, -22, 'west'),
    ('ultra', 604, 287, 0, 'forge'),
    ('ultra', 604, 287, 0, 'eaves'),
    ('extreme', 675, 262, -90, 'deck'),
    ('extreme', 675, 262, -90, 'under'),
    ('ultra', 635, 224, 70, 'river'),
    ('ultra', 655, 262, 0, 'arc'),
    ('extreme', 470, 243, -22, 'city'),
    ('extreme', 230, 690, 232, 'woods'),
    ('extreme', 635, 224, 70, 'port'),
    ('ultra', 470, 243, -22, 'street'),
    ('high', 470, 243, -22, 'normal'),
    ('high', 470, 243, -22, 'rain'),
    ('low', 470, 243, -22, 'clear'),
]
START = """()=>{
 if(!window.__dbg?.manual)return false
 __dbg.manual(true)
 return !!__dbg.heroActs?.Idle&&!document.querySelector('#load')&&window.RC_WEATHERFX?.ready
}"""
INIT = """()=>{
 window.d=__dbg
 window.rain=d.scene.getObjectByName('鏡頭雨絲')
 window.arc=d.scene.getObjectByName('閃電')
 window.w=RC_WEATHER
 window.fx=RC_WEATHERFX
 window.cover=()=>fx.shelter(d.P.X,d.P.Y,d.P.y+1)
 // 僅跳過換點後的鏡頭追趕及等雷時間。所有取樣幀都用完整的場景與材質。
 window.advance=(n,dt=1/30,until=()=>false)=>{
   const r=d.renderer,draw=r.render
   r.render=()=>{}
   try{for(let i=0;i<n&&!until();i++)d.frame(1,dt)}finally{r.render=draw}
 }
 if(w!==__wx.W||__wx.forced!=='storm')throw Error('未啟用天氣核心')
}"""
SITE = """([q,x,y,yaw,shot])=>{
 if(q!==d.quality)document.querySelector('#qSel [data-q='+q+']').click()
 if(shot==='eaves')return
 if(shot==='clear'||shot==='rain')__wx.force(shot)
 d.teleport(x,y)
 if(shot==='under')d.P.y=d.gridH(x,y)
 d.cam.dist=shot==='under'?2.6:shot==='forge'?4:7
 d.cam.yaw=d.P.head=yaw*Math.PI/180;d.cam.pitch=shot==='under'?.06:.19
 advance(15)
 if(shot==='arc'){
   advance(100,.05,()=>!w.storyStorm)
   // 前兩道在五百公尺外，容易被城牆與山稜擋住。第三道落在橋北方。
   advance(1400,.05,()=>w.lightning.id>=3)
   if(w.lightning.id!==3)throw Error('核心未派發閃電')
   d.cam.yaw=Math.atan2(w.lightning.x-d.P.X,w.lightning.y-d.P.Y)
   d.cam.pitch=-.16
   advance(2,.01)
 }else if(shot==='city')advance(30)
}"""
DRAW = """shot=>{
 // 模擬遊戲實際更新直到分幀製作的局部圖可用，閃電期間只推進極小時間。
 advance(180,.0001,()=>{
   const o=rain.material.uniforms.wxOrigin.value
   return o.z>0&&Math.abs((d.camera.position.x+600-o.x)*o.z-.5)<.125&&
     Math.abs((550-d.camera.position.z-o.y)*o.z-.5)<.125
 })
 advance(12,.0001)
 d.frame(1,1/60)
 const spray=d.scene.getObjectByName('雨水濺霧與簷滴')
 if((['extreme','ultra'].includes(d.quality)&&w.rain>0)!==spray.visible)throw Error('雨滴分級錯誤 '+[shot,spray.visible,spray.geometry.instanceCount,w.rain,rain.visible])
 if(spray.visible&&!spray.geometry.instanceCount)throw Error('缺落地或簷口粒子')
 const r=d.renderer,gl=r.getContext(),u=rain.material.uniforms
 if(w!==RC_WEATHER||w!==__wx.W||fx!==RC_WEATHERFX||u.wxRain.value!==w.rain||u.wxWet.value!==w.wet)
   throw Error('共用狀態未同步')
 if(shot==='rain'&&w.kind!=='rain')throw Error('小雨切換失敗')
 if(shot==='arc'&&(!arc.visible||arc.material.uniforms.power.value!==w.flash))throw Error('電弧與照明不同幀')
 if(shot==='river'||shot==='deck'){
   const m=d.scene.children.find(o=>o.material?.uniforms?.tW).material
   const prog=r.properties.get(m).currentProgram.program
   for(const k of ['wxRain','uWc']){
      const loc=gl.getUniformLocation(prog,k)
      if(!loc||gl.getUniform(prog,loc)!==1)throw Error('水面缺少 '+k)
   }
 }
 const h=cover(),p=d.P
 if(['deck','under','eaves','forge'].includes(shot)){
   if(!p.onG||p.swim||h!==Number(['under','eaves'].includes(shot)))throw Error('站位錯誤 '+JSON.stringify([shot,p.X,p.Y,p.y,h,p.swim,p.onG]))
   if((shot==='under'||shot==='deck')&&Math.abs(p.X-675)+Math.abs(p.Y-262)>.01)throw Error('橋面位移')
   const o=u.wxOrigin.value,t=u.wxRoof.value.image
   const i=Math.floor((p.X-o.x)*o.z*t.width),j=Math.floor((p.Y-o.y)*o.z*t.height),k=(j*t.width+i)*4
   const top=(256*t.data[k]+t.data[k+1])/100-128
   if((top>p.y+1.12)!==!!h)throw Error('高度圖與查詢不符 '+top)
 }
 return [rain.visible,rain.geometry.instanceCount,d.quality,gl.getError(),arc.visible,
   [p.X,p.Y,p.y,h,w.kind,w.flash,__wx.wind.why]]
}"""


def run(browser, port, out):
    page = browser.new_page(viewport={'width': 960, 'height': 540})
    files = scripts()
    for src in files:
        page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    errors = []
    page.on("console",lambda m: print("GPU",m.text[:1600],flush=True) if m.type=="error" else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.goto(f'http://127.0.0.1:{port}/map/index.html?go&q=low&mp=0&wx=storm', wait_until='domcontentloaded')
    page.wait_for_function(START, timeout=180000)
    page.evaluate(INIT)
    for q, x, y, yaw, shot in SITES:
        page.evaluate(SITE, [q, x, y, yaw, shot])
        if shot == 'eaves':
            page.keyboard.down('w')
            trace = page.evaluate("""()=>{
              const a=[cover()]
              for(let i=0;i<80&&cover()<1;i++){advance(1,1/60);a.push(cover())}
              return [...new Set(a)]
            }""")
            page.keyboard.up('w')
            print('走進屋簷', trace, flush=True)
            assert trace[0] == 0 and trace[-1] == 1 and len(trace) >= 3
            page.evaluate('__wx.story(true)')
            page.wait_for_timeout(2200)

        page.wait_for_timeout(1600)
        visible, count, tier, error, bolt, state = page.evaluate(DRAW, shot)
        print(q, shot, visible, count, error, bolt, state, flush=True)
        assert tier == q and visible == (shot != 'clear') and not error and not errors, errors
        assert (count > 0) == visible
        if shot in ('eaves', 'under'):
            assert state[-1] == '遮雨', state
        if shot == 'under':
            page.evaluate('__wx.story(false)')
        if shot in ('arc', 'clear'):
            assert bolt == (shot == 'arc')
        page.screenshot(path=str(out / (shot + '.jpg')), quality=94)
    page.close()


if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(exist_ok=True, parents=True)
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
        run(browser, server.server_port, out)
        browser.close()
        server.shutdown()
