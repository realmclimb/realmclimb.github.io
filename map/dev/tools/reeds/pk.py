import ctypes,numpy as np,cv2,json
L=ctypes.CDLL('/dev/shm/pk/rast.so');F=ctypes.POINTER(ctypes.c_float)
def tex(im):
    im=np.ascontiguousarray(im.astype(np.uint8));L.tex(im.ctypes.data_as(ctypes.c_char_p),im.shape[0])
def tris(m):
    """m＝(v,f,u,n)：u 逐角；v 是 0 在下的貼圖座標轉成 0 在上"""
    v,f,u,n=m;o=[];k=0
    for q in f:
        for a,b,c in((0,1,2),(0,2,3))[:len(q)-2]:
            for i in(a,b,c):o.append([*v[q[i]],u[k+i][0],1-u[k+i][1],*n[q[i]]])
        k+=len(q)
    return np.array(o,np.float32)
def shot(T,ppm,W,H,yaw,cx,cy,at=.42,pitch=0.,ox=0,oz=0):
    """T: n*8；繞 z 轉 yaw、俯角 pitch；(ox,oz) 公尺對到像素 (cx,cy)"""
    c,s=np.cos(yaw),np.sin(yaw);x=T[:,0]*c-T[:,1]*s;y=T[:,0]*s+T[:,1]*c;z=T[:,2];cp,sp=np.cos(pitch),np.sin(pitch)
    P=T.copy();P[:,0]=cx+(x-ox)*ppm;P[:,1]=cy-((z-oz)*cp+y*sp)*ppm;P[:,2]=(-y*cp+z*sp)*ppm;P[:,5]=T[:,5]*c-T[:,6]*s;P[:,6]=T[:,5]*s+T[:,6]*c
    P=np.ascontiguousarray(P);img=np.zeros((H,W,4),np.float32);zb=np.zeros((H,W),np.float32)
    n=L.draw(P.ctypes.data_as(F),len(P)//3,W,H,ctypes.c_float(at),img.ctypes.data_as(F),zb.ctypes.data_as(F));return n,img,zb>-1e8
def cover(T,dist,R=1.6,at=.42):
    ppm=1080/(2*dist*np.tan(np.radians(27.5)));S=max(8,int(2*R*ppm)+4);t=0
    for i in range(8):
        for j in range(4):n,_,_=shot(T,ppm,S,S,i*np.pi/4+.1,S/2+(j%2)*.5,S-3-(j//2)*.5,at);t+=n/32
    return t
def paint(I,M,bg):
    o=np.empty(I.shape[:2]+(3,),np.float32);o[:]=bg;c=I[...,:3]*(.38+.72*I[...,3:]);o[M]=c[M];return np.clip(o,0,255)
