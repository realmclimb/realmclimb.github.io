"""從 map/ 執行 python dev/test/perf/crossing_summary.py 基準.json 新版.json ...，輸出到標準輸出。"""
import sys
from pathlib import Path
from statistics import median
import json, math
def summarize(name):
 sections=json.loads(Path(name).read_text())
 events=json.loads(Path(name+'.gc').read_text())
 frames=[r for s in sections for r in s['frames']]
 out={'frames':len(frames)}
 for tag in ['ms','lazy','free','grass','trees','cover','warm','ground','scenery','fog','start','cloud','update','ui','post']:
  if tag not in frames[0]:continue
  times=sorted(r[tag] for r in frames)
  out[tag]=dict(median=round(median(times),2),p99=round(times[math.ceil(len(times)*.99)-1],2),peak=round(max(times),2),over16=sum(x>16.67 for x in times),over50=sum(x>50 for x in times))
 for tag in ['MajorGC','MinorGC']:
  times=[t/1000 for k,t in events if k==tag]
  out[tag]=dict(count=len(times),total=round(sum(times),3),peak=max(times,default=0))
 out['transitions']=[dict(x=s['x'],y=s['y'],peak=max(r['ms'] for r in s['frames']),grassCount=s['frames'][-1]['state'][1],heapDelta=s['heapDelta']) for s in sections]
 return out
result={Path(k).stem:summarize(k) for k in sys.argv[1:]}
print(json.dumps(result,indent=2))
