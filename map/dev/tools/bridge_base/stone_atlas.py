import cv2,numpy as np
from scipy import ndimage as nd
f=cv2.imread('front.png').astype(np.float32);ws=np.load('ws.npy');H,W=ws.shape;NB=ws.max()
# 樑後面補石：上排石頭往上鏡射
fill=(ws==NB)|(ws==0)
g=f.copy();lab=ws.copy();lab[ws==NB]=0
for y in range(105,10,-1):
    for_=slice(168,640);yy=min(H-1,210-y);k=fill[y,for_]
    g[y,for_][k]=f[yy,for_][k];lab[y,for_][k]=ws[yy,for_][k]+100
# 外框以外：往內取最近
o=lab==0;idx=nd.distance_transform_edt(o,return_distances=False,return_indices=True);g=g[idx[0],idx[1]]
S=2.4;big=lambda a,i=cv2.INTER_LANCZOS4:cv2.resize(a,None,fx=S,fy=S,interpolation=i)
c=np.clip(big(g),0,255);c=c+.9*(c-cv2.GaussianBlur(c,(0,0),2.2))
L=cv2.resize(lab.astype(np.float32),None,fx=S,fy=S,interpolation=cv2.INTER_NEAREST).astype(int);h,w=L.shape
# 每塊石頭各自隆起；轉角石外側不往下收
edge=nd.morphological_gradient(L,3)>0
quoin=L==0
d=nd.distance_transform_edt(~(edge&~nd.binary_dilation(quoin,iterations=4)))   # 外框邊不算縫
R=34.;t=np.clip(d/R,0,1);dome=np.sqrt(1-(1-t)**2)
sz=np.zeros(L.max()+1);
for i in np.unique(L):
    if i:sz[i]=np.clip(np.sqrt((L==i).sum())/260,.35,1.25)
amp=cv2.GaussianBlur(sz[L].astype(np.float32),(0,0),5)
rng=np.random.default_rng(5);lift=rng.uniform(-.018,.03,L.max()+1);lift[0]=0
gray=cv2.cvtColor(np.clip(c,0,255).astype('u1'),cv2.COLOR_BGR2GRAY).astype(np.float32)
det=np.clip((cv2.GaussianBlur(gray,(0,0),1.2)-cv2.GaussianBlur(gray,(0,0),14))/60,-1,1)
z=dome*(.085*amp+.02)+cv2.GaussianBlur(lift[L].astype(np.float32),(0,0),3)*dome+det*.010     # 公尺
np.save('z.npy',z.astype('f4'));print(z.min(),z.max(),w,h)
pxm=340.;zz=cv2.GaussianBlur(z.astype(np.float32),(0,0),.8)*pxm
gx=cv2.Sobel(zz,cv2.CV_32F,1,0,ksize=3)/8;gy=cv2.Sobel(zz,cv2.CV_32F,0,1,ksize=3)/8
n=np.dstack([-gx*.8,gy*.8,np.ones_like(gx)]);n/=np.linalg.norm(n,axis=2,keepdims=True)
nm=((n*.5+.5)*255)[...,::-1]
cv2.imwrite('ab_c.png',np.clip(c,0,255).astype('u1'));cv2.imwrite('ab_n.png',nm.astype('u1'));cv2.imwrite('ab_z.png',np.clip((z+.03)/.17*255,0,255).astype('u1'))
cv2.imwrite('v.jpg',cv2.resize(np.vstack([np.clip(c,0,255).astype('u1'),nm.astype('u1')]),None,fx=.6,fy=.6,interpolation=3))
