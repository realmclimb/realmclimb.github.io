"""從 map/ 執行 python dev/test/perf/crossing.py 結果.json [基準提交]。僅在測試回應插入計時。"""
from t204 import *
import os, subprocess, tempfile
source=subprocess.check_output(['git','show',sys.argv[2]+':map/index.html'],text=True) if len(sys.argv)>2 else Path('index.html').read_text()
at='function frame(dt,t){WXL'
assert source.count(at)==1
source=source.replace(at,"""
 const perf=window.costs={}
 for(const [name,fn,set] of [
  ['grass',updGrass,f=>updGrass=f],['lazy',updLazy,f=>updLazy=f],['free',trimNear,f=>trimNear=f],
  ['warm',warmNear,f=>warmNear=f],['ground',updateGround,f=>updateGround=f],
  ['scenery',updateScenery,f=>updateScenery=f],['fog',fogCull,f=>fogCull=f],
  ['trees',updTrees,f=>updTrees=f],['cover',updCover,f=>updCover=f]]){
   set(function(...args){const start=performance.now();try{return fn(...args)}finally{perf[name]+=performance.now()-start}})
 }
 window.grassState=()=>[grassBuilding,grass.count,lazyCold.size,lazyBusy]
 """+at)
with tempfile.TemporaryDirectory() as tmp,ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
 Path(tmp,'index.html').write_text(source)
 if len(sys.argv)>2:
  for name in ('detail','hqx'):
   path=f'dev/render/{name}.mjs'
   dest=Path(tmp,path)
   dest.parent.mkdir(parents=True,exist_ok=True)
   dest.write_bytes(subprocess.check_output(['git','show',sys.argv[2]+':map/'+path]))
 os.environ['T188_BASE']=tmp
 threading.Thread(target=server.serve_forever,daemon=True).start()
 browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
 p,errors=prepare(browser,server.server_port,640,'&bench=1080')
 print('入場',errors,flush=True)
 p.evaluate(POSE,['extreme',[470,243,98.92,.28],'clear'])
 p.wait_for_function(READY,timeout=300000,polling=250)
 print('精模就緒',errors,flush=True)
 session=p.context.new_cdp_session(p)
 session.send('Performance.enable')
 def heap():
  return next(m['value'] for m in session.send('Performance.getMetrics')['metrics'] if m['name']=='JSHeapUsedSize')
 events=[]
 session.on('Tracing.dataCollected',lambda e:events.extend(item for item in e['value'] if item['name'] in ('MinorGC','MajorGC','V8.GCScavenger')))
 session.send('Tracing.start',{'categories':'v8,devtools.timeline','transferMode':'ReportEvents'})
 rows=[]
 for x,y in [(560,236),(635,224),(232,430),(230,690),(470,243)]*2:
  start=heap()
  frames=p.evaluate("""async ([x,y])=>{
   const rows=[]
   d.teleport(x,y)
   let section,stamp
   d.stage188h=next=>{
    const end=performance.now()
    costs[section]=end-stamp
    stamp=end
    section=next
   }
   for(let i=0;i<60||i<250&&grassState()[0];i++){
    costs.grass=costs.lazy=costs.free=costs.trees=costs.cover=0
    costs.warm=costs.ground=costs.scenery=costs.fog=0
    section='start'
    const t=stamp=performance.now()
    advance(1)
    d.stage188h("end")
    rows.push({ms:performance.now()-t,...costs,state:grassState()})
    await new Promise(r=>setTimeout(r,4))
   }
   delete d.stage188h
   return rows
  }""",[x,y])
  assert not errors and not frames[-1]['state'][0],errors
  print(x,y,{k:round(max(r[k] for r in frames),2) for k in ['ms','grass','lazy','free','trees','cover']},frames[-1]['state'],flush=True)
  rows.append(dict(x=x,y=y,heapDelta=heap()-start,frames=frames))
  Path(sys.argv[1]).write_text(json.dumps(rows))
 complete=threading.Event()
 session.on('Tracing.tracingComplete',lambda _:complete.set())
 session.send('Tracing.end')
 for _ in range(300):
  if complete.is_set():break
  p.wait_for_timeout(50)
 assert complete.is_set()
 Path(sys.argv[1]+'.gc').write_text(json.dumps([(e['name'],e.get('dur',0)) for e in events]))
 browser.close()
