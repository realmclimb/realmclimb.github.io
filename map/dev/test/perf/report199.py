"""從 t199.py 的原始結果生成可審查的時間、下載排名與載入進度資料。"""
import csv
import json
import re
import sys
from pathlib import Path

src, dest = map(Path,sys.argv[1:3])
dest.mkdir(exist_ok=True,parents=True)
timing, tops, progress = [], [], []
for tier in ('high','extreme'):
    for speed, latency in ((50,40),(20,60),(8,80)):
        for mode in (('base','new') if len(sys.argv)==3 else ('full',)):
            key = f'{tier}-{speed}'
            row = json.loads((src/mode/(key+'.json')).read_text())
            assert row['q']==tier and not row['errors']
            h = row['hq']
            assert h['packed'] and not h['failed'] and h['done']==h['total']
            prefix = [tier,speed,latency,mode]
            for rank,(url,b,t,end) in enumerate(row['wire'][:10],1):
                tops.append(prefix+[rank,url,b,t,end])
            assert sum(r[1] for r in row['wire']) == row['total']
            face = sum(b for u,b,*_ in row['wire'] if u=='/map/cc/face.json')
            worst = drop = 0
            last = {}
            for t,msg in row['progress']:
                m = re.search(r'(\d+)%.*?下載 ([.\d]+) MB.*?總計 ([.\d]+) MB',msg)
                if not m or row['creator']<=t<row['ccGo']:
                    continue
                pct,received,planned = m.groups()
                phase = 'start' if t<row['creator'] else 'enter'
                oldt,oldpct = last.get(phase,(t,int(pct)))
                worst = max(worst,t-oldt)
                drop = max(drop,oldpct-int(pct))
                last[phase]=(t,int(pct))
                progress.append(prefix+[phase,t,pct,received,planned])
            assert last
            timing.append(prefix+[row[x] for x in ('title','bStart','creator','ccGo','transition','ready')]+
                          [row['total'],face,worst,drop,h['done'],h['packed'],h['fallback']])
for name,header,rows in [
    ('timing','title_ms start_ms creator_ms submit_ms transition_ms ready_ms bytes face_bytes gap_ms drop_pp models packed fallback',timing),
    ('top10','rank path bytes start_ms end_ms',tops),
    ('progress','phase time_ms percent downloaded_MB total_MB',progress),
]:
    with (dest/(('full-' if len(sys.argv)>3 else '')+name+'.csv')).open('w',newline='') as f:
        w=csv.writer(f,lineterminator='\n')
        w.writerow(('quality Mbps latency_ms variant '+header).split())
        w.writerows(rows)
