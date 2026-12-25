"""viafix.py 組 起手 目標片段 鍵…：逐一試中途點，用真網格挑穿身最少的，寫回 tracks.via"""
import json,os,re,subprocess,sys
from concurrent.futures import ThreadPoolExecutor
exec(open('viaspin.py',encoding='utf8').read().split('def run(i)')[0].split('FROM=')[0].replace('sys.argv[1:3]','sys.argv[1],0').replace('sys.argv[3:]','[]'));s_=open('viaspin.py',encoding='utf8').read();exec(s_[s_.index('CAND='):s_.index('def run(i)')])
n,fr,to,*keys=sys.argv[1:]
def run(i):
  f=f'C:/realmclimb/tmp/p15/k2/vf_{n}_{i}.json';subprocess.run(['node','sink.mjs','C:/realmclimb/tmp/src',n,f,'--to='+to,'--from='+fr,'--arms','--jobs=1'],env={**os.environ,'FRAMES':'30','VIA':json.dumps({k:CAND[i] for k in keys})},stdout=subprocess.DEVNULL,check=True)
  r=json.load(open(f,encoding='utf8'))[0];os.remove(f);c=sum(max(0,q[0]-3.5) for t in('deep','arm') for k,v in r[t].items() if k!='披肩' and '掌' not in k for q in v);return c+4*max(0,max(r['gear'][0],r['hand'][0])-30),r['gear'][0]
with ThreadPoolExecutor(12) as p:A=list(p.map(run,range(len(CAND))))
o=sorted(range(len(CAND)),key=lambda i:A[i][0]);print(n,fr,to,[(CAND[i],round(A[i][0]),round(A[i][1])) for i in o[:3]])
P='../../animation/weapon_tracks.mjs';t=open(P,encoding='utf8',newline='').read();a=t.index(f'"{n}":');b=t.index('"via":{',a)+7
for k in keys:
  v=json.dumps(CAND[o[0]],separators=(',',':'));m=re.search(re.escape(json.dumps(k))+r':(null|\[[^\]]*\])',t[b:])
  t=(t[:b+m.start()]+json.dumps(k)+':'+v+t[b+m.end():]) if m else t[:b]+json.dumps(k)+':'+v+','+t[b:]
open(P,'w',encoding='utf8',newline='').write(t)
