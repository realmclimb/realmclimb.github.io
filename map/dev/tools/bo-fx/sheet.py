"""從專案根目錄執行 python map/dev/tools/bo-fx/sheet.py charge。需要本機 chromium、playwright、Pillow。"""
from playwright.sync_api import sync_playwright
import sys,json,subprocess,shutil,mimetypes,base64,time,io
from pathlib import Path
from urllib.parse import urlsplit,unquote
pw=sync_playwright().start()
b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader','--mute-audio','--proxy-server=127.0.0.1:9','--proxy-bypass-list=127.0.0.1','--disk-cache-size=1'])
p=b.new_page(viewport={'width':600,'height':378})
miss=set();got=set();logs=[]
def route(r):
 u=urlsplit(r.request.url);k=unquote(u.path)[1:]
 if u.netloc!='127.0.0.1:9876' or '..' in k or k.startswith(('map/bgm/','map/sfx/')):return r.abort()
 if k.startswith('map/g/') and not k.startswith(('map/g/hero','map/g/npc_')):return r.abort()
 if k.startswith('map/g/npc_') and not k.endswith('.json'):return r.abort()
 try:
  data=Path(k).read_bytes() if Path(k).is_file() else None
  if data is None:data=subprocess.check_output(['git','--no-lazy-fetch','show','HEAD:'+k],stderr=subprocess.DEVNULL)
  if k=='map/index.html':
   if data.count(b'updateTownLights(dt);updateWater(dt);')!=1:raise ValueError('正式後製接點已變動')
   data=data.replace(b'updateTownLights(dt);updateWater(dt);',b'updateTownLights(dt);updateWater(dt);if(!window.snapOn)return;window.poseShot?.();')
  got.add(k);return r.fulfill(body=data,content_type=mimetypes.guess_type(k)[0] or 'application/octet-stream')
 except Exception as e:print('miss',k,flush=True);miss.add(k);return r.fulfill(status=404,body='')
p.route('**/*',route)
p.on('pageerror',lambda e:print('err',str(e)[:160],flush=True))
p.on('console',lambda m:logs.append(m.text[:130]) if 'fail' in m.text else None)
url='http://127.0.0.1:9876/map/'
ev=p.evaluate
p.goto(url+'privacy.html')
ev("d=>{for(let k in d)localStorage[k]=typeof d[k]==='string'?d[k]:JSON.stringify(d[k])}",json.load(open('map/dev/test/smoke/weapon_save.json')))
sex='m'
ev("s=>localStorage.rc_look=btoa(JSON.stringify({sex:s}))",sex)

p.goto(url+'index.html?go&q=extreme&mp=0&nopos',wait_until='domcontentloaded')
try:
 p.wait_for_function("()=>window.__dbg?.manual&&__dbg.heroRoot&&__dbg.heroActs?.MH_A1&&!!window.__inv?.arms&&!document.getElementById('load')",timeout=180000)
 ev('__dbg.manual(true);__dbg.renderer.shadowMap.autoUpdate=false')
except Exception:
 print(logs[-6:]);raise


print(sex,'load',logs[-5:],flush=True)
ev("""async()=>{
let id=setInterval(()=>__dbg.frame(1,1/60),12)
try {await (await import('./dev/test/smoke/weapon_shoot.mjs')).ready('bo','tw',{x:558,y:250,yaw:0})}finally{clearInterval(id)}}""")
ev("__dbg.frame(42,1/60)")
print('ready',ev("()=>[__dbg.quality,!!__dbg.gfx.post,__dbg.hero.position,__dbg.hero.rotation.y,__dbg.heroRoot.getObjectByName('trial-bow')?.visible]"),logs[-4:])
from PIL import Image
def sheet(key,times,rows=((0,12),(0,22),(1,12),(1,22)),save=True):
 script=Path('map/dev/tools/bo-fx/client.js').read_text()
 version=str(time.time())
 for row,(side,hour) in sorted(enumerate(rows),key=lambda pair:pair[1][1]):
  for j,t in enumerate(times):
   jpg=ev(script,dict(key=key,t=t,side=side,hour=hour,version=version))
   if not jpg.startswith('data:image/jpeg;base64,'):raise RuntimeError('客戶端沒有輸出影像')
   img=Image.open(io.BytesIO(base64.b64decode(jpg.split(',')[1])))
   if row==0 and not j:sheet=Image.new('RGB',(img.width*len(times),img.height*len(rows)))
   sheet.paste(img,(j*img.width,row*img.height))
  print(key,hour,side,flush=True)

 if save:sheet.save('map/dev/docs/skills020/bo-fx/'+key+'.jpg',quality=89)

def heads():
 keys=['quick','triple','pierce','charge','bind','rain','eagle']
 times=[.349,.526,.516,1.324,.437,.488,.977]
 script=Path('map/dev/tools/bo-fx/client.js').read_text()
 version=str(time.time())
 out=Image.new('RGB',(420*4,265*len(keys)))
 for hour in (12,22):
  for side in (0,1):
   for i,(k,t) in enumerate(zip(keys,times)):
    jpg=ev(script,dict(key=k,t=t,side=side,hour=hour,version=version))
    img=Image.open(io.BytesIO(base64.b64decode(jpg.split(',')[1])))
    out.paste(img.resize((420,265),Image.Resampling.LANCZOS),(420*(2*side+(hour==22)),265*i))
   print('尖頭',hour,side,flush=True)
 out.save('map/dev/docs/skills020/bo-fx/tips.jpg',quality=92)
frames={"charge":[0.93,1.208,1.324,1.392],"eagle":[0.885,0.977,1.046],"quick":[0.304,0.349,0.712],"triple":[0.349,0.437,0.526],"pierce":[0.42,0.516,0.58],"bind":[0.437,0.554,0.938],"rain":[0.488,0.832,0.987,1.917],"hop":[0.095,0.368,0.43]}
try:
 for name in sys.argv[1:]:
  if name=="tips":heads()
  else:sheet(name,frames[name])
finally:
 b.close();pw.stop()
