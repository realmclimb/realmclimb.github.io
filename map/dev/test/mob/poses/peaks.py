"""逐格定位嘴端跳動和上半身局部角度峰值。"""
from pathlib import Path
import sys,json,gzip,math,itertools
def analyze(src):
    rows=json.load(gzip.open(src))['rows']
    start=0
    for k,gr in itertools.groupby(rows,lambda r:r[0]):
        group=list(gr)
        end=start+len(group)
        if len(group)>1:
            turn,b,f=max((v,n,i+1) for i in range(start,end) for n,v in rows[i][5].items() if n.startswith(('head','neck','tail','jaw','ear')))
            accel,a=max((math.dist(rows[i][4],rows[i-1][4]),i+1) for i in range(max(1,start),end))
            lo,h=min((rows[i][3][1],i+1) for i in range(start,end))
            yield (k,start+1,end,round(turn,1),b,f,round(accel*1000),a,round(lo*1000),h,round(max(x[9]for x in group),1))
        start=end
if __name__=='__main__':
    for p in Path(sys.argv[1]).glob('*Frames.gz'):
        print(p.stem)
        for r in analyze(p):print(*r)
