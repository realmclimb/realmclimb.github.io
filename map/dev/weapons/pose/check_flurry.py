"""讀取匯出後的萬分位數據，檢查刀尖、握刀、踩地及穿模。"""
from skill_flurry import *
from scipy.spatial import ConvexHull, cKDTree


def decode(A,c):
    R=np.array(c['rot']).reshape(len(PARTS),-1,4)
    h=np.array(c['hips']).reshape(-1,3)/1e4
    q=local(A,A.W0)[0]
    return [world(A,{**q,**dict(zip(PARTS,Rotation.from_quat(R[:,i]).as_quat()))},p) for i,p in enumerate(h)]


def blades(A):
    # 以實際頂點求分離軸，正值是保守淨距下限。
    return {b:p[ConvexHull(p).vertices] for p,_,_,b,_,n in A.model.rigid if n=='TW1'}


def gap(A,W,B):
    g=A.gear(W)
    a,b=[p@g[k][:3,:3].T+g[k][:3,3] for k,p in B.items()]
    d,j=cKDTree(b).query(a)
    i=d.argmin()
    v=a[i]-b[j[i]]
    for _ in range(50):
        n=v/np.linalg.norm(v)
        w=a[(a@n).argmin()]-b[(b@n).argmax()]
        if w@n>0 or np.linalg.norm(v-w)<1e-8:
            break
        v+=np.clip(v@(v-w)/((v-w)@(v-w)),0,1)*(w-v)
    return round(float(w@n)*1000,1)


def audit(A,F):
    T=Audit(A)
    B=blades(A)
    hits=[]
    for i,t in enumerate(HITS):
        f=int(t)
        s=('right','left')[i%2]
        a,b=[tip(A,W,s) for W in F[f:f+2]]
        j=round(t)
        v=tip(A,F[j+1],s)-tip(A,F[j-1],s)
        hits.append((round(float(f-a[0]/(b[0]-a[0])),3),round(float(a[1]+(t-f)*(b[1]-a[1])),2),round(float(np.degrees(np.arctan2(v[1],abs(v[0])))))))
    print(A.sex,hits,flush=True)
    # 以足部本身的高度判定著地，不用編排好的步點把滑動格排除。
    # 只要格首、格尾任一端在站姿上方 15 mm 內，整個間隔都算踩地。
    grounded=[]
    for side,hit,stride in [('Right',28,190),('Left',56,135)]:
        for bone in ('Foot','ToeBase'):
            p=np.array([W[side+bone][:3,3] for W in F])*1000
            p-=p[0].copy()
            planted=p[:,1]<=15
            delta=np.linalg.norm(np.diff(p[:,[0,2]],axis=0),axis=1)
            slip=delta[planted[:-1]|planted[1:]].max()
            print(side,bone,'踏步、著地最大滑移 mm',round(p[hit,2],2),round(slip,2))
            assert slip<=6 and p[:,1].min()>=-1
            assert planted[hit-1:hit+2].all() and abs(p[hit,2]-stride)<1
            assert np.linalg.norm(p[-1])<1
            if bone=='Foot':
                grounded.append(planted)
    assert np.logical_or(*grounded).all()
    # 主刀的水平去向、垂直升降及高低兩道橫掃。
    for i,t in enumerate(HITS):
        f=round(t)
        a,b=[tip(A,F[j],('right','left')[i%2]) for j in (f-1,f+1)]
        dx,dy,_=b-a
        assert dx*(1,-1,1,-1,-1,-1)[i]>0
        if i in (1,4):
            assert abs(dy)<.25*abs(dx)
        elif i==2:
            assert dy>.25
        else:
            assert dy<-.25
    assert hits[1][1]-hits[4][1]>.30
    check(A,T,B,enumerate(F))
    check(A,T,B,((i+t,mix(A,u,v,t)) for i,(u,v) in enumerate(zip(F,F[1:]))
                 for t in (.25,.5,.75)))


def check(A,T,B,samples):
    upper, wrist, clear = 0, 0, np.inf
    for i,W in samples:
        for s in 'LR':
            angles=unread(W,s,A.sex)
            wrist=max(wrist,abs(angles['d']),abs(angles['e']))
        clear=min(clear,gap(A,W,B))
        assert wrist<=19.5 and clear>0,(i,wrist,clear)
        for k,(d,p) in T.frame(W).items():
            if '上臂' in k:
                upper=max(upper,d)
            else:
                raise AssertionError((i,k,p,d))
    print('最大腕角、刀距下限 mm、上臂貼胸 mm',wrist,clear,upper,flush=True)


if __name__=='__main__':
    src=sys.argv[1]
    for s in 'mf':
        A=Actor(src,'tw',s)
        C=json.loads((HERE.parents[2]/'c/tw_flurry.json').read_text())['clips']['TW_FLURRY'][s]
        F=decode(A,C)
        audit(A,F)
        if len(sys.argv)>2:
            paths=json.loads((Path(sys.argv[2])/f'exit{s}.json').read_text())
            q=local(A,A.W0)[0]
            check(A,Audit(A),blades(A),(((i,j),world(A,{**q,**dict(zip(PARTS,r))},h))
                 for i,path in enumerate(paths) for j,(h,r) in enumerate(path,1)
                 if not i or j<len(path)))  # 最後一格已完全交還翻滾，所有路徑相同
