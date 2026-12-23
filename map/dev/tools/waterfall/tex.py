# 瀑布水絲貼圖：R 長水絲、G 細沫、B 大水團、A 水霧團；上下左右無縫
import numpy as np,cv2
W,H=512,1024;rng=np.random.default_rng(7)
def noise(nx,ny,seed):   # 週期性平滑雜訊
    r=np.random.default_rng(seed).random((ny,nx)).astype(np.float32);r=np.pad(r,2,mode='wrap')
    sx,sy=W/nx,H/ny;X,Y=np.meshgrid((np.arange(W)+.5)/sx+1.5,(np.arange(H)+.5)/sy+1.5);return cv2.remap(r,X.astype(np.float32),Y.astype(np.float32),cv2.INTER_CUBIC)
def warp(a,dx,dy):
    X,Y=np.meshgrid(np.arange(W),np.arange(H));p=cv2.copyMakeBorder(a,64,64,64,64,cv2.BORDER_WRAP);return cv2.remap(p,(X+dx+64).astype(np.float32),(Y+dy+64).astype(np.float32),cv2.INTER_LINEAR)
n01=lambda a:np.clip((a-np.percentile(a,1))/(np.percentile(a,99)-np.percentile(a,1)),0,1)
bend=(noise(4,3,1)-.5)*44+(noise(9,7,2)-.5)*16
s=sum(w*(1-np.abs(noise(nx,ny,10+i)*2-1)) for i,(nx,ny,w) in enumerate([(14,3,1.),(30,5,.8),(64,8,.6),(128,14,.42)]))
R=n01(warp(s,bend,0));R=R**1.35;gap=n01(warp(noise(11,4,40),bend*1.2,0));R=np.clip(R*(.45+.8*gap),0,1)
f=sum(w*noise(nx,ny,60+i) for i,(nx,ny,w) in enumerate([(48,30,1.),(96,70,.9),(200,160,.7)]));G=n01(warp(f,bend*.6,0));G=np.clip((G-.42)*2.1,0,1)*(.35+.65*n01(noise(16,9,90)))
b=noise(5,4,120)+.6*noise(11,9,121)+.35*noise(23,20,122);B=n01(b)
# A：一格放四種水霧團（2x2），邊緣淡到 0
A=np.zeros((H,W),np.float32)
c=noise(8,16,200)+.55*noise(18,36,201)+.3*noise(40,80,202)+.16*noise(90,180,203);c=n01(c)
yy,xx=np.mgrid[0:H,0:W];u=(xx%256)/128-1;v=(yy%256)/128-1;rad=np.hypot(u,v);A=np.clip(1-rad,0,1);A=np.clip(A*1.7-.25+(c-.5)*1.1,0,1)*np.clip((1-rad)*3,0,1)
im=np.dstack([R,G,B,A]);cv2.imwrite('v.jpg',np.hstack([(x*255).astype(np.uint8) for x in(R,G,B,A)]))
from PIL import Image
Image.fromarray((im*255).astype(np.uint8)).save('waterfall.webp',quality=82,method=5,exact=True);import os;print(os.path.getsize('waterfall.webp'))
