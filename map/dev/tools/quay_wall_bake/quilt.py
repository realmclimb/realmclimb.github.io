import numpy as np,cv2
ref=cv2.imdecode(np.fromfile('/home/claude/fixwork/show/art/碼頭岸牆_定稿圖.png',np.uint8),1).astype(np.float32)
def patch(x0,y0,x1,y1,s):
    p=ref[y0:y1,x0:x1];p=cv2.resize(p,None,fx=s,fy=s,interpolation=cv2.INTER_CUBIC);lo=cv2.GaussianBlur(p,(0,0),16,borderType=cv2.BORDER_REFLECT);return np.clip(p/np.maximum(lo,8),.55,1.6).astype(np.float32)
def cut(e):   # 最小誤差接縫
    h,w=e.shape;c=e.copy()
    for i in range(1,h):
        l=np.r_[1e9,c[i-1,:-1]];r=np.r_[c[i-1,1:],1e9];c[i]+=np.minimum(np.minimum(l,c[i-1]),r)
    m=np.zeros((h,w),np.float32);j=int(c[-1].argmin())
    for i in range(h-1,-1,-1):
        m[i,j:]=1
        if i:a=max(0,j-1);j=a+int(c[i-1,a:j+2].argmin())
    return m
def quilt(lib,N,B,O,seed):
    g=np.random.default_rng(seed);S=B-O;n=int(np.ceil((N-O)/S));out=np.zeros((n*S+O,)*2+(3,),np.float32)
    for a in range(n):
        for b in range(n):
            best=None;y,x=a*S,b*S;cur=out[y:y+B,x:x+B]
            for _ in range(90 if a or b else 1):
                p=lib[g.integers(len(lib))]
                if min(p.shape[:2])<B:continue
                i=g.integers(p.shape[0]-B+1);j=g.integers(p.shape[1]-B+1);q=p[i:i+B,j:j+B]
                if g.random()<.5:q=q[::-1,::-1]
                e=0
                if a:e+=((q[:O]-cur[:O])**2).sum()
                if b:e+=((q[:,:O]-cur[:,:O])**2).sum()
                if best is None or e<best[0]:best=(e,q)
            q=best[1];m=np.ones((B,B),np.float32)
            if b:m[:,:O]*=cut(((q[:,:O]-cur[:,:O])**2).sum(2))
            if a:m[:O]*=cut(((q[:O]-cur[:O])**2).sum(2).T).T
            m=cv2.GaussianBlur(m,(0,0),1.)[...,None] if a or b else m[...,None]
            if a==0 and b==0:m[:]=1
            else:
                if b==0:m[:,:1]=m[:,1:2]
            out[y:y+B,x:x+B]=cur*(1-m)+q*m
    o=out[:N,:N];return o/cv2.GaussianBlur(o,(0,0),30)
R=[patch(540,745,932,962,1.),patch(436,186,640,250,1.6),patch(300,354,516,430,1.6),patch(545,354,790,430,1.6),patch(545,102,735,165,1.6)]
W=[patch(545,1030,932,1120,1.),patch(320,550,545,625,1.6),patch(450,470,665,522,1.6),patch(100,560,280,620,1.6)]
np.savez('strokes.npz',dry=quilt(R,900,84,24,1),wet=quilt(W,700,70,20,2))
