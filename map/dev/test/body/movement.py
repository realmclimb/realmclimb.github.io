"""在 map 下執行 python3 dev/test/body/movement.py [--high] [--before] [--shots 目錄]，相依與 smoke.py 相同。"""
import json, subprocess, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'smoke'))
from smoke import Local, ROOT, scripts, sync_playwright, which, threading, ThreadingHTTPServer, partial

src = (subprocess.check_output(['git','show','5da7e02:map/index.html']).decode()
       if '--before' in sys.argv else (ROOT/'map/index.html').read_text())
# 使用原本的輸入、戰鬥、碰撞、重力，只在大量取樣時略過水花、動畫與場景更新。
src=src.replace('window.__ok=true;', '''window.qa={get cineActive(){return CINE.t<CINE.dur},qPlay:typeof qPlay==="function"?qPlay:null,BRSEG,setTide,walkTop,gridH,blocked,slopeAt,waterAt,step,P,cam,keys,CB,MOBS,cbMobBody,ang,colBox,navTick:typeof navTick==="function"?navTick:null,
 reset(){PACK=null;PACK_T=0;if(typeof jam!=='undefined'){jam.t=jam.glide=0;jam.side=1}}};window.__ok=true;''').replace(' wadeFx(dt,P.swim',' if(!window.probe)wadeFx(dt,P.swim')
anchor=' if(first&&!CB.lock' if '--before' in sys.argv else ' if(first&&!TALKC.k&&!CB.lock'
assert anchor in src, '移動取樣位置已變更'
src=src.replace(anchor,' if(window.probe)return;'+anchor,1)
if "--shots" not in sys.argv: src=src.replace("renderer.render(scene,camera);fpsTick","fpsTick")
with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as srv,sync_playwright() as pw:
 threading.Thread(target=srv.serve_forever,daemon=True).start()
 b=pw.chromium.launch(executable_path=which('chromium'),args=['--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':1366,'height':768})
 p.add_init_script('Math.random=(()=>{let n=71;return ()=>((n=Math.imul(1664525,n)+1013904223>>>0)/4294967296)})()')
 p.on('pageerror',lambda e:print('頁面錯誤',e,file=sys.stderr))
 for url in scripts(): p.route(url,lambda r:r.fulfill(path=scripts()[r.request.url],content_type='application/javascript'))
 p.route('**/map/index.html?*',lambda r:r.fulfill(body=src,content_type='text/html'))
 p.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body='',content_type='text/css'))
 quality='high' if '--high' in sys.argv else 'low'
 p.goto(f'http://127.0.0.1:{srv.server_port}/map/index.html?go&q={quality}&mp=0',wait_until='domcontentloaded')
 p.wait_for_function('()=>{const d=window.__dbg;if(!d)return false;d.manual(true);return d.heroActs?.Idle&&d.creaturesReady&&d.sceneryReady}',polling=100,timeout=180000)
 p.evaluate("window.d=__dbg;window.draw=d.renderer.render.bind(d.renderer);d.renderer.render=()=>{};d.frame(2)")
 if '--shots' in sys.argv:
  folder=Path(sys.argv[sys.argv.index('--shots')+1])
  folder.mkdir(parents=True,exist_ok=True)
  p.wait_for_function("!document.getElementById('load')",timeout=30000)
  p.evaluate('''()=>{const {cam,P}=qa;d.teleport(470,243);cam.yaw=1.57;cam.pitch=.44;cam.dist=5.7;P.head=cam.yaw;d.frame(24)}''')
  def shot(name,n):
   print(name,p.evaluate('''n=>{const {P,cam}=qa;d.frame(n-1);d.renderer.render=draw;d.frame();d.renderer.render=()=>{};return [P.X,P.Y,P.head,cam.yaw,d.heroCur]}''',n))
   p.screenshot(path=str(folder/(name+'.jpg')),quality=92)
  p.keyboard.down('s')
  shot('back06',6)
  shot('back18',12)
  p.keyboard.up('s')
  p.keyboard.down('w')
  p.evaluate('d.frame(6)')
  p.keyboard.press('Space')
  shot('roll03',3)
  shot('roll08',5)
  shot('roll14',6)
  p.keyboard.up('w')
 else:
  result=p.evaluate(Path(__file__).with_suffix('.js').read_text())
  print(json.dumps(result,ensure_ascii=False))
  if '--before' not in sys.argv:
   assert len(result['drops'])==6 and all(c==0 and d>1 for x,y,i,c,d in result['drops']), '高處落腳後穿入或無法退出'
   assert not result['spots'], '走測卡住或重疊'
   assert len(result['bridges'])>=10 and all(b[6]<.25 for b in result['bridges']), '橋頭高差'
   assert len(result['crossing'])==2 and all(not r['wet'] and r['frames']<300 for r in result['crossing']), '舊郵筒過橋'
   assert all(e is not None and e<5 for group in result['angles'].values() for pair in group for e in pair), '出招方向'
   assert all(c[1]<300 for c in result['chase']), '野獸繞障'
   assert result['stair']['crossed'] and result['stair']['stop']<244.36, '矮階與高牆'
   assert result['tilt']<.45, '翻滾軸'
   for r in result['directions']:
    assert abs(r['body'])<=45 and not r['yaw'] and not r['error'] and r['dist']==4.34, '八向走與滾'
   back=result['directions'][4]
   assert back['clip']=='Walking_Backwards' and abs(back['speed']-result['directions'][0]['speed']*.6)<.001 and not back['body'], '後退'
   # 遠岸鏡頭還沒結束就回應，對峙結束之前必須能看見怪物且可轉動視角。
   p.evaluate("""()=>{
    const {MOBS,P,cam,qPlay}=qa
    d.teleport(583.2,347.1);cam.yaw=-1;cam.pitch=.28;d.frame(3)
    qPlay({id:'firstLightReply'});d.frame(24);qPlay({id:'lynxFight'})
   }""")
   # 遠岸回應由計時器放行。手動推幀不會推進瀏覽器的計時器。
   p.wait_for_function("qa.MOBS.some(m=>m.sp==='lynx'&&!m.hide&&m.cb.introT>0)",timeout=8000)
   intro=p.evaluate("""()=>{
    const {MOBS,P,cam}=qa
    const m=MOBS.find(m=>m.sp==='lynx'&&!m.hide),start=m.cb.introT
    d.frame(27)
    const v=m.g.position.clone().project(d.camera)
    return [start,m.cb.introT,v.x,v.y,v.z,qa.ang(cam.yaw-Math.atan2(m.X-P.X,m.Y-P.Y)),qa.cineActive]
   }""")
   print('對峙',intro)
   assert intro[0]==2.4 and intro[1]>0 and max(map(abs,intro[2:5]))<1 and abs(intro[5])<.01 and not intro[6], '夜鉤猞出場視角'
 b.close()
