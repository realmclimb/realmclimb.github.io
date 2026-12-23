import numpy as np,cv2
NX,NY,C,X0,Y0=1160,700,.25,780,932
m=np.fromfile('/dev/shm/cw2/mask.bin',np.uint8).reshape(NY,NX);h=np.fromfile('/dev/shm/cw2/h.bin',np.float32).reshape(NY,NX)
gy,gx=np.gradient(h,C);sl=np.hypot(gx,gy)
k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(7,7));cl=cv2.morphologyEx(m,cv2.MORPH_CLOSE,k)
free=((cl==0)).astype(np.uint8);f=free.copy();ff=np.zeros((NY+2,NX+2),np.uint8);cv2.floodFill(f,ff,(int((925-X0)/C),int((1030-Y0)/C)),2);reach=f==2
im=np.zeros((NY,NX,3),np.uint8);im[...,1]=np.clip(sl*80,0,255);im[reach]=im[reach]//2+[60,0,0];im[m>0]=(90,120,255)
cv2.imwrite('/dev/shm/cw2/v.png',cv2.flip(im,0))
import json,math
wall=((cl>0)|(sl>1.6)).astype(np.uint8);f=(wall==0).astype(np.uint8);cv2.floodFill(f,np.zeros((NY+2,NX+2),np.uint8),(int((925-X0)/C),int((1030-Y0)/C)),2);reach=(f==2)
# 坡再陡也會被推著走進去幾步：從走得到的地面往外再算 4 公尺，只有岩塊擋得住
g=reach.astype(np.uint8);op=(cl==0).astype(np.uint8)
for _ in range(16):g=cv2.dilate(g,np.ones((3,3),np.uint8))&op
reach=g>0
R2=cv2.dilate(reach.astype(np.uint8),np.ones((3,3),np.uint8))
cs,_=cv2.findContours(cl,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE);out=[];vis=im.copy()
for c in cs:
    if len(c)<12:continue
    a=cv2.approxPolyDP(c,1.3,True)[:,0].astype(float);n=len(a)
    for i in range(n):
        p,q=a[i],a[(i+1)%n];L=np.hypot(*(q-p))
        if L<1:continue
        t=(q-p)/L
        # 哪一側是走得到的地面
        ok=0
        for s in(1,-1):
            nn=np.array([-t[1],t[0]])*s;hit=0
            for u in np.linspace(.1,.9,7):
                z=(p+(q-p)*u+nn*3).astype(int)
                if 0<=z[0]<NX and 0<=z[1]<NY and reach[z[1],z[0]]:hit+=1
            if hit>=2:ok=s;break
        if not ok:continue
        nn=np.array([-t[1],t[0]])*ok;m=(p+q)/2+.5-nn*(.45/C)
        out.append([round(X0+m[0]*C,2),round(Y0+m[1]*C,2),round(math.atan2(t[1],t[0]),2),round(L*C/2+.08,2)])
        cv2.line(vis,tuple(int(v) for v in p),tuple(int(v) for v in q),(255,255,255),2)
cv2.imwrite('/dev/shm/cw2/v.png',cv2.flip(vis,0));print(len(out));json.dump(out,open('/dev/shm/cw2/walls.json','w'),separators=(',',':'));print(len(open('/dev/shm/cw2/walls.json').read()))
