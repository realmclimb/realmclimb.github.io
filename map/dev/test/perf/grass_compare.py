"""同一頁對照未分批與分批草地，從 map/ 執行 python dev/test/perf/grass_compare.py 輸出.json。"""
from t204 import *
import os, subprocess, tempfile
base=subprocess.check_output(['git','show','4f8749b:map/index.html'],text=True)
with tempfile.TemporaryDirectory() as tmp,ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
 html=Path(tmp,'index.html')
 html.write_text(Path('index.html').read_text())
 start=base.index('function updGrass()')
 end=base.index('// 動線標色',start)
 old=base[start:end].replace('function updGrass()', 'function originalGrass()')
 html.write_text(html.read_text().replace('function updGrass()',old+"""
 window.compareGrass=(x,y)=>{
   const savedX=P.X,savedY=P.Y
   P.X=x;P.Y=y
   const runs=[]
   let reference
   for(const fn of [originalGrass,updGrass]){
     lastGrass=null;grassTier=null;grassBuilding=false
     const ms=[]
     do{
       const t=performance.now()
       fn()
       ms.push(performance.now()-t)
     }while(grassBuilding&&ms.length<300)
     if(grassBuilding)throw Error('未完成')
     const arrays=[grass.instanceMatrix.array.slice(0,grass.count*16),grass.instanceColor.array.slice(0,grass.count*3)]
     if(reference&&arrays.some((a,i)=>a.length!==reference[i].length||a.some((v,j)=>v!==reference[i][j])))throw Error('草地矩陣或顏色改變')
     reference=arrays
     runs.push({n:grass.count,max:Math.max(...ms),slices:ms.length,ms})
   }
   P.X=savedX;P.Y=savedY
   return runs
 }
 function updGrass()"""))
 os.environ['T188_BASE']=tmp
 threading.Thread(target=server.serve_forever,daemon=True).start()
 browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
 p,errors=prepare(browser,server.server_port,640,'&bench=1080')
 p.evaluate(POSE,['extreme',[470,243,98.92,.28],'clear'])
 p.wait_for_function(READY,timeout=300000,polling=250)
 sites=p.evaluate("async()=> (await import('./dev/render/tour204.mjs')).sites")
 results={}
 for name,_,x,y,*rest in sites:
  a,b=p.evaluate('([x,y])=>compareGrass(x,y)',[x,y])
  print(name,a['n'],a['max'],b['max'],b['slices'],flush=True)
  results[name]=[a,b]
  assert not errors,errors
 Path(sys.argv[1]).write_text(json.dumps(results))
 browser.close()
