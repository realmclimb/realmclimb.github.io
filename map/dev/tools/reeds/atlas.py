# 蘆葦貼圖集：從設定圖切出葉、穗、莖、斷莖與三叢遠景卡，去背並把邊緣顏色往外補，避免灰邊
import cv2,numpy as np
from scipy import ndimage as nd
a=cv2.imdecode(np.fromfile('/home/claude/fixwork/show/art/蘆葦設定圖.png',np.uint8),1).astype(np.float32);H,W,_=a.shape
bg=cv2.GaussianBlur(a,(0,0),3);m=np.abs(a-np.array([216.5]*3)).sum(2);hard=m>26
hard=nd.binary_closing(hard,iterations=1);hard=nd.binary_opening(hard,iterations=1)
al=np.clip((m-14)/34,0,1)*nd.binary_dilation(hard,iterations=2);al[nd.binary_erosion(hard,iterations=2)]=1
def cut(x0,y0,x1,y1,one=False):
    c=a[y0:y1,x0:x1].copy();l=al[y0:y1,x0:x1].copy();lb,n=nd.label(l>.4);s=np.bincount(lb.ravel());s[0]=0
    keep=np.isin(lb,np.where(s>60)[0]) if not one else lb==np.argmax(s);l*=nd.binary_dilation(keep,iterations=2)
    # 半透明邊緣扣掉底色，再把實心顏色往外延伸
    core=nd.binary_erosion(l>.93,iterations=1);i=nd.distance_transform_edt(~core,return_distances=False,return_indices=True);f=c[i[0],i[1]];c=np.where(core[...,None],c,f)
    return np.dstack([c,l*255])
al2_=al.copy();al[:500,1040:1046]=0;al[500:,1022:1046]=0
C2=cut(380,15,1046,646);al=al2_.copy();al[:300,1018:1046]=0;al[300:,1018:1024]=0
C3=cut(1018,85,1520,646);al=al2_
P={'leaf':cut(34,755,490,990,True),'plume':cut(480,695,885,1008,True),'stalk':cut(866,836,1268,894),'broke':cut(1306,712,1468,986),'c1':cut(20,265,352,646),'c2':C2,'c3':C3}
for k,v in P.items():print(k,v.shape)
# 葉子拉直：沿葉脈中線展開成長條
def rot(im,ang):
    h,w=im.shape[:2];r=int(np.hypot(h,w))+4;M=cv2.getRotationMatrix2D((w/2,h/2),ang,1);M[:,2]+=[(r-w)/2,(r-h)/2];return cv2.warpAffine(im,M,(r,r),flags=cv2.INTER_CUBIC)
L=P['leaf'];ys,xs=np.where(L[...,3]>120)
# 中線：由根部到葉尖，用測地距離分段取平均
root=np.array([xs[np.argmin(xs)],ys[np.argmin(xs)]]);mask=L[...,3]>120
from skimage.graph import MCP_Geometric
g=MCP_Geometric(np.where(mask,1.,1e6));d,_=g.find_costs([(root[1],root[0])]);d=np.where(mask,d,-1);D=d.max();C=[]
for s in np.linspace(0,D,40):
    q=(d>=s-D/60)&(d<=s+D/60);yy,xx=np.where(q);C.append((xx.mean(),yy.mean()))
C=np.array(C);C=nd.gaussian_filter1d(C,1.5,axis=0,mode='nearest');t=np.linspace(0,1,40);T=np.linspace(.07,1,512);cx=np.interp(T,t,C[:,0]);cy=np.interp(T,t,C[:,1]);dx=np.gradient(cx);dy=np.gradient(cy);n=np.hypot(dx,dy);dx/=n;dy/=n
w=np.linspace(-34,34,72);mx=(cx[None]-dy[None]*w[:,None]).astype(np.float32);my=(cy[None]+dx[None]*w[:,None]).astype(np.float32)
leaf=cv2.remap(L.astype(np.float32),mx,my,cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT)
A=np.zeros((1024,1024,4),np.float32);A[...,:3]=(120,170,150)
UV={}
def put(k,im,x,y,w,h):
    A[y:y+h,x:x+w]=cv2.resize(im,(w,h),interpolation=cv2.INTER_AREA if w<im.shape[1] else cv2.INTER_CUBIC);UV[k]=[x/1024,y/1024,(x+w)/1024,(y+h)/1024]
put('leaf',leaf,4,4,512,72);s=P['stalk'];ys=np.where(s[...,3].max(1)>120)[0];s=s[ys[0]+3:ys[-1]-2,4:-4].copy();s[...,3]=255;s=cv2.GaussianBlur(s,(1,1),0);put('stalk',s,4,84,400,44)
pl=rot(P['plume'],-32);q=np.argwhere(pl[...,3]>60);y0,x0=q.min(0);y1,x1=q.max(0);pl=pl[y0:y1+1,x0:x1+1];print('穗',pl.shape);cv2.imwrite('plume.png',np.clip(pl,0,255))
put('plume',pl,524,4,300,round(300*pl.shape[0]/pl.shape[1]) if pl.shape[1]>pl.shape[0] else 420)
b=rot(P['broke'],18);q=np.argwhere(b[...,3]>60);y0,x0=q.min(0);y1,x1=q.max(0);b=b[y0:y1+1,x0:x1+1];put('broke',b,840,4,84,round(84*b.shape[0]/b.shape[1]))
print(UV)
put('c1',P['c1'],4,690,280,321);put('c2',P['c2'],290,560,470,445);put('c3',P['c3'],766,640,254,284)
rgb=A[...,:3];al2=A[...,3];core=al2>200;i=nd.distance_transform_edt(~core,return_distances=False,return_indices=True);A[...,:3]=np.where(core[...,None],rgb,rgb[i[0],i[1]])
cv2.imwrite('reed.png',np.clip(A,0,255).astype(np.uint8));import json;json.dump(UV,open('uv.json','w'))
v=A.copy();k=v[...,3:]/255;cv2.imwrite('view.jpg',v[...,:3]*k+np.array([200,120,60])*(1-k))
