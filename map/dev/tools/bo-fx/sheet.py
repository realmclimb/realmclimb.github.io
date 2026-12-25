"""在 map/ 下執行 python dev/tools/bo-fx/sheet.py ACT quick。只讀本地檔案。"""
import sys,io,json
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
sys.path.insert(0,'dev/weapons/pose')
from bo_check import setup, read, items, arrow, E, np
_,src,key=sys.argv
a=setup(src,'m')
m,at=read(a,'c/bo_'+key+'.json')
frames={
'hop':[.116,.368,.455],
'eagle':[.889,.977,1.056],
'rain':[.487,.876,1.97],
'bind':[.445,.56,.82],
'charge':[1.22,1.323,1.42],
'pierce':[.425,.524,.615],
'triple':[.34,.43,.515],
'quick':[.29,.34,.43],
}[key]
def frame(t):
 w=at(t)
 b,o,d=arrow(a,w)
 return w,dict(tip=(o+.58*E.nz(d)).tolist(),string=o.tolist(),ends=[(b@[0,j*.531,-.1945,1])[:3].tolist() for j in [-1,1]])
data={};vertices=[]
for j,t in enumerate(frames):
 w,_=frame(t)
 mesh=a.model.build(a.model.fist(w,(1,1)),a.gear(w),items(a,w,m,t)[0])
 data[str(j)]=b''.join(x.astype(tp).tobytes() for x,tp in zip(mesh,['<f4','<f4','<u4']))
 vertices.append(len(mesh[0]))
def serve(r):
 path=r.request.url.split('http://local/')[-1]
 if path.startswith("js/") and ".." not in path:return r.fulfill(path="../"+path,content_type="text/javascript")
 if path in data:return r.fulfill(body=data[path],content_type='application/octet-stream')
 if not path:return r.fulfill(body='<script src="/vendor/three-0.128.0/three.min.js"></script>',content_type='text/html')
 if '..' in path or not path.startswith(('dev/','vendor/','tex/','js/')):return r.abort()
 r.fulfill(path=path,content_type='text/javascript' if path.endswith(('.mjs','.js')) else 'image/jpeg')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
 page=browser.new_page()
 page.on("requestfailed",lambda r:print(r.url,r.failure,flush=True))
 page.route('**/*',serve)
 errors=[]
 page.on('console',lambda e:errors.append(e.text) if e.type=='error' else None)
 page.goto('http://local/')
 imgs=page.evaluate("""async x=>(await import('/dev/tools/bo-fx/scene.mjs')).render(x)""",
 dict(key=key,frames=frames,n=vertices,poses=[frame(i/120)[1] for i in range(int(m['dur']*120)+2)],shots=m['shots']))
 browser.close()
 assert not errors,errors
import base64
sheet=Image.new('RGB',(3*512,4*320))
for i,x in enumerate(imgs):sheet.paste(Image.open(io.BytesIO(base64.b64decode(x.split(',')[1]))),(512*(i%3),320*(i//3)))
sheet.save('dev/docs/skills020/bo-fx/'+key+'.jpg',quality=92)

