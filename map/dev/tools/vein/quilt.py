import numpy as np,cv2
ref=cv2.imdecode(np.fromfile('/home/claude/fixwork/show/art/鐵礦脈_定稿圖.png',np.uint8),1).astype(np.float32)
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
R=[patch(985,812,1148,918,1.),patch(545,248,692,364,1.5),patch(322,98,432,208,1.5),patch(550,742,702,852,1.5),patch(860,600,960,690,1.)]
I=[patch(1330,600,1445,695,1.),patch(1215,795,1300,865,1.1),patch(930,705,1055,800,1.)]
U=[patch(1238,648,1312,745,1.1),patch(1395,755,1495,855,1.)]
np.savez('strokes.npz',rock=quilt(R,900,84,24,1),iron=quilt(I,500,60,18,2),rust=quilt(U,500,60,18,3))
d=np.load('strokes.npz');cv2.imwrite('st.png',np.hstack([np.clip(d['rock'][:500,:500]*120,0,255),np.clip(d['iron']*120,0,255),np.clip(d['rust']*120,0,255)]))
