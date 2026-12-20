"""從 map/ 執行 python dev/test/perf/clarity.py 輸出目錄 基準提交 [站名...]"""
from t204 import *
import subprocess, base64, os
from PIL import Image,ImageChops,ImageStat
from io import BytesIO

# 固定同一張 MSAA 解析結果與光場，只重畫全畫面四邊形。
SHOT="""([old,diagnose])=>{
 const r=d.renderer, draw=r.render, photos={}
 r.render=function(stage,camera){
   const m=stage.children[0]?.material
   if(!m?.uniforms?.lightField)return draw.apply(this,arguments)
   const current=m.fragmentShader
   try{
     const variants={before:old,raw:old.replace('float z=eye(coord);','gl_FragColor=vec4(c,1.);return;float z=eye(coord);'),after:current}
     if(diagnose){
       variants.ao=old.replace('c*=1.-min(.36','c*=1.-0.*min(.36')
       variants.cloud=old.replace('float direct=solar*nearby;', 'float direct=0.;')
       variants.bounce=old.replace('sky*.31+bounce*.036','vec3(0.)')
       variants.halo=old.replace('(bloom+shafts)','(shafts)')
       variants.shafts=old.replace('(bloom+shafts)','(bloom)')
       variants.grade=old.replace('vec3 shafts=', 'scene=c;vec3 shafts=')
     }
     for(const [label,src] of Object.entries(variants)){
       m.fragmentShader=src
       m.needsUpdate=true
       draw.call(this,stage,camera)
       photos[label]=r.domElement.toDataURL()
     }
   }finally{m.fragmentShader=current;m.needsUpdate=true}
 }
 try{
   d.frame(1,0)
   if(d.quality==='high')photos.high=r.domElement.toDataURL()
   if(!Object.keys(photos).length||r.getContext().getError())throw Error('未取得畫面')
   return photos
 }finally{r.render=draw}
}"""
out=Path(sys.argv[1])
out.mkdir(parents=True,exist_ok=True)
old=subprocess.check_output(['git','show',sys.argv[2]+':map/dev/render/finish.mjs'],text=True).split('const fragmentShader = `')[1].split('`')[0]
with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
 p,errors=prepare(browser,server.server_port,960,'&bench=1080')
 sites=p.evaluate("async()=> (await import('./dev/render/tour204.mjs')).sites")
 diagnose=bool(os.getenv('CLARITY_PROBE'))
 for q in (['extreme'] if diagnose else ['extreme','ultra','high']):
  for name,_,*pose in sites:
   if sys.argv[3:] and name not in sys.argv[3:]:continue
   p.evaluate(POSE,[q,pose,'clear'])
   p.wait_for_function("""()=>{advance(2);const g=d.stream204(true);return g.entered&&(d.quality==='high'||RC_HQ.ready)&&!g.busy&&!g.queued&&!__gate().LN&&!__gate().LQ}""",polling=150,timeout=300000)
   stats={}
   for label,data in p.evaluate(SHOT,[old,diagnose]).items():
    im=Image.open(BytesIO(base64.b64decode(data.split(',')[1])))
    if diagnose:
     rgb=im.convert('RGB')
     if label=='before':ref=rgb
     diff=ImageChops.difference(ref,rgb)
     stats[label]=dict(mean=ImageStat.Stat(rgb).mean,delta=ImageStat.Stat(diff).mean,
      changed8=sum(ImageChops.lighter(ImageChops.lighter(*diff.split()[:2]),diff.split()[2]).histogram()[8:]))
    else:im.save(out/(f'{name}-high.webp' if q=='high' else f'{name}-{q}-{label}.webp'),quality=94)
   if diagnose:(out/f'{name}.json').write_text(json.dumps(stats,indent=2))
   print(q,name,im.size,errors,flush=True)
   assert not errors
 browser.close()
