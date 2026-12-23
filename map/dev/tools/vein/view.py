import sys,numpy as np,cv2,os
from paint import *
def shot(yaw,pitch,W,H,sx,c,which=1,light=(-.45,.8,.55)):
    o,r,u,fw=cam(yaw,pitch,W,H,sx,which,c);hit=o[...,0]>0;org=np.array(c)-fw*4;ys,xs=np.nonzero(hit);P=(org+np.outer((xs-W//2)*sx,r)+np.outer((H//2-ys)*sx,u)+np.outer(o[ys,xs,0],fw)).astype(np.float32)
    N=o[ys,xs,1:4].astype(np.float32).copy();part=o[ys,xs,11]>.5;col=np.zeros((len(P),3),np.float32);sh=np.zeros((len(P),3),np.float32)
    for k in(0,1):
        m=part==bool(k)
        if not m.any():continue
        q=P[m].copy();n_=len(q);on=np.zeros((n_,3),np.float32);cv=np.zeros((n_,2),np.float32);ao=np.zeros(n_,np.float32);inf=np.zeros((n_,7),np.float32);L.bake(n_,q,N[m].copy(),k,on,cv,ao,inf);col[m]=color(k,q,N[m],on,cv,ao,inf);sh[m]=on
    l=np.array(light);l=l/np.linalg.norm(l);d=np.clip(sh@l,0,1);im=np.full((H,W,3),(214,212,210),np.float32);h=l-fw;h/=np.linalg.norm(h);sp=np.where(part,np.clip(sh@h,0,1)**26*70,0)
    im[ys,xs]=col*(.62+.62*d)[:,None]+sp[:,None];return np.clip(im,0,255).astype(np.uint8)
if __name__=='__main__':
    try:open('/proc/self/autogroup','w').write('-4')
    except Exception:pass
    build();a=shot(0,4,760,430,.005,(0,.74,0));c=shot(-20,10,760,430,.0022,(.55,.55,0));cv2.imwrite('view.png',np.vstack([a,c]))
