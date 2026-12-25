"""讀回斷岳斬獨立片段，按角色原架勢逐腳比對。"""
from sole_height import *
from skill_body import Audit
def check(src,j,s,out):
    a=Actor(src,'gs',s);ground(a);f=reader(a,j,'GS_CLEAVE')
    audit=Audit(a);sole=sole_fn(a);ref=sole(a.W0)
    samples={}
    if out:
        cells=[picture(a,f(i),view=v,size=(368,319),dist=9.7 if v[1]>50 else 8.7,at=(0,1.18,.32),text=f'{s} {i}') for v in [(-24,10),(85,9),(155,12),(0,66)] for i in [0,9,17,21,23,25,30,34,40,49]]
        ras.grid(cells,10).save(out,quality=92)
    for hz in (60,120,144):
        T=np.unique(np.round(np.r_[np.arange(0,49.2,60/hz),25.2,49.2],7))
        rows=[];hits=[]
        for t in T:
            if t not in samples:
                W=f(t)
                g=a.gear(W)['trial-sword']
                p=np.linalg.inv(g)@np.append(E.palm(W['LeftHand'],'L'),1)
                foot=np.array([W[b+c][[0,2],3] for b in ('Left','Right') for c in ('ToeBase','Foot')])
                wrist=max(abs(q[k]) for q in E.angles(W,s).values() for k in 'de')
                upper=0;bad=[]
                for k,(v,b) in audit.frame(W).items():
                    if '上臂' in k:upper=max(upper,v)
                    else:bad.append((t,k,str(b),round(v,2)))
                samples[t]=(wrist,np.linalg.norm(p[:2])*1000,sole(W),foot,g[:3,2],(g@[0,0,1.4,1])[0],upper,bad)
            rows.append(samples[t]);hits+=rows[-1][-1]
        w,p,h,x,d,q,u,_=zip(*rows)
        turn=max(np.degrees(np.arccos(np.clip((np.array(d)[1:]*d[:-1]).sum(1),-1,1))))
        hit=next((l+(r-l)*(-a0)/(a1-a0) for l,r,a0,a1 in zip(T,T[1:],q,q[1:]) if l>=21 and a0<=0<a1),-1)
        delta=np.linalg.norm(np.diff(x,axis=0),axis=2)*1000
        planted=((T[1:]<=13)|((T[:-1]>=20)&(T[1:]<=33))|(T[:-1]>=44))
        move=max(delta[:,:2].max(),delta[planted,2:].max())
        e=np.abs(np.array(h)-ref);e[((T>13)&(T<20))|((T>33)&(T<44)),1]=0;e=e.max(0)
        print(s,hz,len(T),len(hits),*np.round([max(w),max(p),*e,*np.min(h,axis=0),move,turn,hit,max(u)],3),hits[:6],flush=True)
        assert not hits and max(w)<=19.3 and max(p)<=15 and max(e)<=5 and move<=6 and turn<=50 and abs(hit-25.2)<.5
if __name__=='__main__':check(sys.argv[1],json.loads(Path(sys.argv[2]).read_text()),sys.argv[3],sys.argv[4] if len(sys.argv)>4 else None)
