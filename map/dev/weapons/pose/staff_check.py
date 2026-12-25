from staff import *
def check(key,src,s,quick=False):
    n,hit,dual,_,_,plant,pin,point=importlib.import_module(key).design
    A=actor(src,s)
    j=json.loads((src/(key.upper()+s+'.json')).read_text())
    get=reader(A,j,key.upper())
    height=sole_fn(A);ref=sole_fn(A)(Actor(src,'st',s).W0)-dict(m=93.54,f=94.51)[s]
    audit=Audit(A)
    A.grip['trial-sword']=A.grip['trial-staff']
    audit.gear={'trial-sword':p@l[:3,:3].T+l[:3,3] for p,c,t,b,l,k in A.model.rigid if k=='STA'}
    samples={}
    for hz in ([60] if quick else [60,120,144]):
        times=np.unique(np.r_[np.arange(int(n*hz/60)+1)*60/hz,n,hit])
        bad=[];wrist=gap=slip=upper=turn=0;low=1000;err=np.zeros(2)
        prev=None
        for t in times:
            if t not in samples:
                W=get(t);samples[t]=W,height(W)-ref,audit.frame(W)
            W,y,hits=samples[t]
            for k,(d,b) in hits.items():
                if '上臂' in k:upper=max(upper,d)
                else:bad.append((round(float(t),2),k,str(b),round(float(d),2)))
            wrist=max(wrist,*(abs(q[k]) for q in E.angles(W,s).values() for k in 'de'))
            g=A.gear(W)['trial-staff']
            p=(np.linalg.inv(g)@np.r_[E.palm(W['LeftHand'],'L'),1])
            if dual:gap=max(gap,np.linalg.norm(p[:2])*1000)
            feet=np.array([W[b+'ToeBase'][[0,2],3] for b in ('Left','Right')])
            down=np.array(plant(t))
            err=np.maximum(err,np.abs(y)*down)
            low=min(low,min(y))
            if prev is not None:
                u,d,a=prev
                slip=max(slip,np.max(np.linalg.norm(feet-u,axis=1)*1000*down*d))
                turn=max(turn,np.degrees(np.arccos(np.clip(g[:3,2]@a,-1,1))))
            prev=feet,down,g[:3,2]
            if t==hit and hz==60:print('接點 杖尾 杖頭 左掌',*(np.round((g@[0,0,z,1])[:3],4) for z in [-.5667,.805]),p[:3].round(3),flush=True)
        print(s,hz,len(times),len(bad),*(round(float(x),3) for x in [wrist,gap,slip,*err,low,turn,upper]),bad[:4],flush=True)
        if not quick:assert not bad and wrist<=19.5 and gap<=15 and slip<=6 and max(err)<=5 and low>=-5 and turn<=50
    if not quick:
        frames=[0,round(hit*.5),hit-3,hit,hit+3,round((hit+n)/2),n]
        if key=='st_chain': frames=[0,12,18,23,25,30,38,51]
        cells=[picture(A,get(t),view=v,size=(309,334),dist=7.4,at=(0,1.05,.25),text=f'{s} {t}') for v in [(0,5),(81,8),(165,10)] for t in frames]
        ras.grid(cells,len(frames)).save('dev/docs/skills020/'+key+'/'+s+'.jpg',quality=91)
if __name__=='__main__':
    check(sys.argv[1],Path(sys.argv[2]),sys.argv[3],len(sys.argv)>4)
