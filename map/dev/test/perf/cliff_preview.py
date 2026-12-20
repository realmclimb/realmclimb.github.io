"""從 map/ 執行 python dev/test/perf/cliff_preview.py 輸出目錄。"""
from t204 import *
import base64
from io import BytesIO
from PIL import Image
out=Path(sys.argv[1])
out.mkdir(exist_ok=True,parents=True)
with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
 p,errors=prepare(browser,server.server_port,800,'&cliffdev&bench=1080')
 p.wait_for_function("()=>!!__dbg.cliffs",timeout=60000)
 p.evaluate(POSE,['low',[397,875,0,-.45],'clear'])
 result=p.evaluate("""()=>{
   const r=d.renderer
   d.frame(2,0)
   const plan=d.cliffs
   const counts={}
   for(const p of plan.slots)counts[p.kind]=(counts[p.kind]||0)+1
   const after=r.domElement.toDataURL()
   plan.dispose()
   d.frame(1,0)
   return {counts,blocked:plan.blocked.length,after,before:r.domElement.toDataURL()}
 }""")
 assert result['before']!=result['after']
 for k in ['before','after']:
  im=Image.open(BytesIO(base64.b64decode(result.pop(k).split(',')[1])))
  im.save(out/(k+'.webp'),quality=94)
 print(result,errors)
 assert not errors and len(result['counts'])==9
 browser.close()
