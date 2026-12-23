import wall_t as w,numpy as np,cv2,time
w.ZB=w.W0-1.55;print(w.tower());t=time.time();W,H=490,470
T,P=w.field(W,H,1,None,-5.15,5.15);print(time.time()-t,P[...,2].min(),P[...,2].max(),(T>8.9).sum(),flush=True)
dx=np.gradient(P,axis=1);dy=np.gradient(P,axis=0);n=np.cross(dy,dx);n/=np.linalg.norm(n,axis=2,keepdims=True)+1e-9;n*=np.sign(n[...,2:3]+.3*n[...,1:2]);im=(w.shade(n.reshape(-1,3))*225).reshape(H,W);out=np.abs(P[...,0])>P[...,2]+.02;im[out]=im[out]*.3;cv2.imwrite('tw.png',np.clip(im,0,255).astype(np.uint8))
