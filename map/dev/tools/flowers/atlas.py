# 三種花叢貼圖集：六個零件轉正（莖根在下、朝上長），加三叢遠景卡
import cv2,numpy as np,json
from scipy import ndimage as nd
a=cv2.imdecode(np.fromfile('/home/claude/fixwork/show/art/花叢三款設定圖.png',np.uint8),1).astype(np.float32)
bg=np.median(a[:8].reshape(-1,3),0);m=np.abs(a-bg).sum(2);hard=nd.binary_opening(nd.binary_closing(m>24,iterations=1),iterations=1)
al=np.clip((m-14)/32,0,1)*nd.binary_dilation(hard,iterations=2)
# 白色雛菊和底色接近：封閉的花瓣內部補實
fillm=nd.binary_fill_holes(nd.binary_closing(m>16,iterations=2));al=np.maximum(al,nd.binary_erosion(fillm,iterations=2)*(np.maximum(al,.0)>-1)*(a.min(2)>224));holes=nd.binary_fill_holes(hard)&~hard;lb,n=nd.label(holes);sz=np.bincount(lb.ravel());ok=np.where((sz>25)&(sz<1500))[0];ok=[i for i in ok if i and a[lb==i].min(1).mean()>219];al[np.isin(lb,ok)]=1;al[nd.binary_erosion(hard,iterations=2)]=1
def cut(x0,y0,x1,y1,one=True,cap=60):
    c=a[y0:y1,x0:x1].copy();l=al[y0:y1,x0:x1].copy();lb,n=nd.label(l>.35,np.ones((3,3)));s=np.bincount(lb.ravel());s[0]=0
    k=(lb==np.argmax(s)) if one else np.isin(lb,np.where(s>cap)[0]);l*=nd.binary_dilation(k,iterations=2)
    core=nd.binary_erosion(l>.9,iterations=1);i=nd.distance_transform_edt(~core,return_distances=False,return_indices=True);c=np.where(core[...,None],c,c[i[0],i[1]]);return np.dstack([c,l*255])
def rot(im,ang):
    h,w=im.shape[:2];r=int(np.hypot(h,w))+4;M=cv2.getRotationMatrix2D((w/2,h/2),ang,1);M[:,2]+=[(r-w)/2,(r-h)/2];o=cv2.warpAffine(im,M,(r,r),flags=cv2.INTER_LINEAR)
    q=np.argwhere(o[...,3]>50);y0,x0=q.min(0);y1,x1=q.max(0);return o[y0:y1+1,x0:x1+1]
P={'broom':rot(cut(12,572,332,960),38),'rose':rot(cut(278,652,500,952),8),'rleaf':rot(cut(503,612,768,948),25),'bell':rot(cut(786,592,1050,964),4),'daisy':rot(cut(1068,606,1274,960),10),'leafy':rot(cut(1260,602,1510,958),0)}
keep=al.copy();al[380:535,446:474]=0
C1=cut(0,8,474,535,False);al=keep.copy();al[:345,440:486]=0;al[:300,1050:1090]=0
C2=cut(440,92,1090,535,False);al=keep.copy();al[330:440,1080:1092]=0
C={'c1':C1,'c2':C2,'c3':cut(1080,24,1536,535,False)}
A=np.zeros((1024,1024,4),np.float32);UV={}
def put(k,im,x,y,w=None,h=None):
    r=im.shape[1]/im.shape[0];w=w or round(h*r);h=h or round(w/r);A[y:y+h,x:x+w]=cv2.resize(im,(w,h),interpolation=cv2.INTER_AREA);UV[k]=[x,y,w,h]
x=6
for k,h in(('broom',330),('rose',200),('rleaf',220),('bell',320),('daisy',290),('leafy',240)):
    put(k,P[k],x,6,h=h);x+=UV[k][2]+6
print('零件右緣',x)
put('c1',C['c1'],6,360,h=310);put('c2',C['c2'],300,360,h=310);put('c3',C['c3'],6,690,h=326)
rgb=A[...,:3];core=A[...,3]>200;i=nd.distance_transform_edt(~core,return_distances=False,return_indices=True);A[...,:3]=np.where(core[...,None],rgb,rgb[i[0],i[1]])
cv2.imwrite('flower.png',np.clip(A,0,255).astype(np.uint8));json.dump(UV,open('uv.json','w'));print(UV)
k=A[...,3:]/255;cv2.imwrite('view.jpg',(A[...,:3]*k+np.array([120,60,60])*(1-k)).astype(np.uint8))
