import cv2,numpy as np,sys
sys.path.insert(0,'/dev/shm/tr')
from rope import rope
a=cv2.imread('/mnt/user-data/uploads/b154a8b0-image.png').astype(np.float32);art=cv2.imread('/mnt/user-data/uploads/c94785d5-image.png')
P={'dry':a[4:620,4:620],'wet':a[4:620,633:1249],'beam':a[633:1249,4:620],'iron':a[640:1244,640:1244]}
def path(e,J=14):      # 每一列最多跳 J 格：切口可以順著直裂縫走，不會是一條橫線
    c=e.astype(np.float64).copy();n=c.shape[1];lam=np.median(e)*.10;back=np.zeros(c.shape,int)
    for r in range(1,len(c)):
        best=np.full(n,1e30);arg=np.zeros(n,int)
        for d in range(-J,J+1):
            q=np.full(n,1e30);a=max(0,-d);b=min(n,n-d);q[a:b]=c[r-1][a+d:b+d]+lam*abs(d)
            m=q<best;best[m]=q[m];arg[m]=np.nonzero(m)[0]+d
        c[r]+=best;back[r]=arg
    k=int(c[-1].argmin());o=[k]
    for r in range(len(c)-1,0,-1):
        k=back[r][k];o.append(k)
    return np.array(o[::-1])
def joinx(A,B,o):   # 左右相接，重疊 o
    e=((A[:,-o:]-B[:,:o])**2).sum(2);e=cv2.GaussianBlur(e,(0,0),1.5);k=path(e);m=(np.arange(o)[None]>=k[:,None]).astype(np.float32);m=cv2.GaussianBlur(m,(0,0),1.2)[...,None]
    return np.hstack([A[:,:-o],A[:,-o:]*(1-m)+B[:,:o]*m,B[:,o:]])
joiny=lambda A,B,o:joinx(A.transpose(1,0,2),B.transpose(1,0,2),o).transpose(1,0,2)
def wrapx(A,o):     # 右邊 o 欄和左邊重疊，回傳寬度少 o
    e=((A[:,-o:]-A[:,:o])**2).sum(2);k=path(cv2.GaussianBlur(e,(0,0),1.5));m=(np.arange(o)[None]>=k[:,None]).astype(np.float32);m=cv2.GaussianBlur(m,(0,0),1.2)[...,None]
    L=A[:,-o:]*(1-m)+A[:,:o]*m;return np.hstack([L,A[:,o:-o]])
rs=lambda A,w,h:cv2.resize(A,(w,h),interpolation=cv2.INTER_AREA)
def flat(A,s=90,k=.6):
    l=cv2.GaussianBlur(A,(0,0),s);return A-(l-l.mean((0,1)))*k
d=flat(P['dry']);d=wrapx(d,64)     # 552 寬
roll=lambda A,n:np.roll(A,n,axis=1)
D=d
for q in(roll(d[::-1],190),roll(d,330)[:, ::-1],roll(d,90)[::-1,::-1],roll(d,250)):D=joiny(D,q,230)
D=rs(D[:int(D.shape[1]*3)],512,1536)
w=rs(flat(P['wet'],120,.5),330,330)
wv=wrapx(w.transpose(1,0,2),60).transpose(1,0,2);wh=wrapx(w,40)
up_=lambda A,n:np.roll(A,n,axis=0)
row=lambda k:wrapx(joinx(up_(wv,[0,120,60,190][k])[:w.shape[0]-60],up_(wv,[150,20,230,90][k])[:w.shape[0]-60, 40:],60),44)
W=row(0)
for k,q in enumerate((190,60,320)):W=joiny(W,roll(row(k+1),q),100)
W=rs(W[:int(W.shape[1]*1.5)] if len(W)>=W.shape[1]*1.5 else W,512,768)
b=rs(flat(P['beam'],90,.6),340,340);r1=wrapx(joinx(b,b[::-1],80),60);B=joiny(r1,roll(r1,170)[::-1],120);B=rs(B[:B.shape[1]],512,512)
A=np.zeros((1536,1024,3),np.float32);A[:,:512]=D;A[:768,512:]=W;A[768:1280,512:]=B;A[1280:1536,512:768]=rs(P['iron'][90:500,60:470],256,256)
A[1280:1408,768:896]=cv2.resize(art[27:106,614:693],(128,128));A[1408:1472,768:1024]=rope()
# 遊戲的日光偏暖，木頭壓一點飽和度，和橋板同色
for r in((slice(None),slice(0,512)),(slice(768,1280),slice(512,1024)),(slice(1280,1408),slice(768,896))):
    g=A[r].mean(2,keepdims=True);A[r]=(g*.24+A[r]*.76)*.97
A[1472:1536,768:1024]=(60,80,110);A[1280:1408,896:1024]=A[1280:1408,768:896]
cv2.imwrite('timber.png',np.clip(A,0,255).astype('u1'));cv2.imwrite('/dev/shm/wt191/map/dev/render/bridge_timber.webp',np.clip(A,0,255).astype('u1'),[cv2.IMWRITE_WEBP_QUALITY,84])
