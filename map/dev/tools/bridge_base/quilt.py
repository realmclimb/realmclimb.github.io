import cv2,numpy as np
# 拼接：從幾塊木面取小塊，沿差異最小的縫接起來；wrap＝左右可接續
def quilt(srcs,W,H,B=128,O=44,seed=1,wrap=True,tries=260):
    rng=np.random.default_rng(seed);st=B-O
    srcs=[s for s in srcs if min(s.shape[:2])>=B];out=np.zeros((H+B,W+B,3),np.float32);nx=W//st;stx=W/nx
    for y in range(0,H+st,st):
        if y+B>out.shape[0]:break
        for i in range(nx+1):
            x=int(round(i*stx));last=i==nx
            if x+B>out.shape[1]:continue
            if last and wrap:continue
            tgt=out[y:y+B,x:x+B];best=(1e18,None)
            closes=wrap and i==nx-1
            for _ in range(tries):
                s=srcs[rng.integers(len(srcs))];a=rng.integers(s.shape[0]-B+1);b=rng.integers(s.shape[1]-B+1);p=s[a:a+B,b:b+B]
                if rng.random()<.5:p=p[:,::-1]
                e=0
                if i:e+=((p[:,:O]-tgt[:,:O])**2).mean()
                if y:e+=((p[:O]-tgt[:O])**2).mean()
                if closes:
                    k=int(round(nx*stx))-x
                    if k<B:e+=((p[:,k:B]-out[y:y+B,0:B-k])**2).mean()*1.
                if e<best[0]:best=(e,p.copy())
            p=best[1];m=np.ones((B,B),np.float32)
            def cut(d):
                c=d.copy()
                for r in range(1,len(c)):
                    q=np.pad(c[r-1],1,constant_values=1e18);c[r]+=np.minimum(np.minimum(q[:-2],q[1:-1]),q[2:])
                k=int(c[-1].argmin());path=[k]
                for r in range(len(c)-2,-1,-1):
                    lo=max(0,k-1);k=lo+int(c[r][lo:k+2].argmin());path.append(k)
                return path[::-1]
            if i:
                for r,k in enumerate(cut(((p[:,:O]-tgt[:,:O])**2).sum(2))):m[r,:k]=0
            if y:
                for r,k in enumerate(cut(((p[:O]-tgt[:O])**2).sum(2).T)):m[:k,r]=0
            if closes:
                k0=int(round(nx*stx))-x
                if k0<B:
                    d=((p[:,k0:B]-out[y:y+B,0:B-k0])**2).sum(2)
                    for r,k in enumerate(cut(d)):m[r,k0+k:]=0
                    ov=out[y:y+B,0:B-k0];tgt[:,k0:B]=np.where(tgt[:,k0:B].sum(2,keepdims=True)>0,tgt[:,k0:B],ov)
                    # 縫右邊的部分搬回最左欄
            m=cv2.GaussianBlur(m,(0,0),1.6)[...,None];w=tgt*(1-m)+p*m;out[y:y+B,x:x+B]=np.where((tgt.sum(2,keepdims=True)>0),w,p)
            if closes:
                k0=int(round(nx*stx))-x
                if k0<B:out[y:y+B,0:B-k0]=out[y:y+B,x+k0:x+B]
    return np.clip(out[:H,:W],0,255).astype('u1')
def flat(a,s=60,keep=.25):
    a=a.astype(np.float32);l=cv2.GaussianBlur(a,(0,0),s);return np.clip(a-l*(1-keep)+a.mean((0,1))*(1-keep),0,255)
