"""只讀成品，重建原架勢同腳的高度差和世界高度表。"""
from staff import *

failures=[]
def report(key,src):
    j=json.loads(Path('c/'+key+'.json').read_text())
    n,h,_,_,_,plant,_,_=importlib.import_module(key).design
    print('## '+key.upper()+' · 著地量測（mm）\n')
    print('|性別|Hz|架勢左／右|左差最大|右差最大|左世界範圍|右世界範圍|')
    print('|---|---|---|---|---|---|---|')
    for s in 'mf':
        a=Actor(src,'st',s)
        sole=sole_fn(a)
        ref=sole(a.W0)-dict(m=93.54,f=94.51)[s]
        get=reader(a,j,key.upper())
        cache={}
        for hz in (60,120,144):
            ts=np.unique(np.r_[np.arange(int(n*hz/60)+1)*60/hz,n,h])
            for t in ts:
                if t not in cache:cache[t]=sole(get(t))
            y=np.array([cache[t] for t in ts])
            mask=np.array([plant(t) for t in ts],bool)
            err=(np.abs(y-ref)*mask).max(0)
            span=lambda v:f'{min(v):.3f}～{max(v):.3f}'
            print(f'|{s}|{hz}|{ref[0]:.3f}／{ref[1]:.3f}|{err[0]:.3f}|{err[1]:.3f}|{span(y[:,0][mask[:,0]])}|{span(y[:,1][mask[:,1]])}|')
            if max(err)>5:print(f"<!-- 超標 {key} {s} {hz} Hz -->");failures.append((key,s,hz))
    print()

if __name__=='__main__':
    for key in sys.argv[2:]:report(key,sys.argv[1])
    if failures:raise SystemExit(f"同腳超過 5 mm {failures}")
