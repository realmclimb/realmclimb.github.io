import cv2,numpy as np
from scipy.interpolate import CubicSpline
def rope():
    a=cv2.imread('/mnt/user-data/uploads/c94785d5-image.png');P=np.array([(150,600),(220,565),(300,535),(380,514),(460,503),(540,505),(620,513),(700,524),(780,543),(840,570)],float)/3.4+[850,490]
    t=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))];c=CubicSpline(t,P);u=np.linspace(0,t[-1],256);q=c(u);d=c(u,1);d/=np.linalg.norm(d,axis=1)[:,None];n=np.c_[-d[:,1],d[:,0]]
    v=np.linspace(-10.5,10.5,64)[:,None,None];m=(q[None]+n[None]*v).astype(np.float32)
    return cv2.remap(a,m[...,0],m[...,1],cv2.INTER_CUBIC)
if __name__=='__main__':cv2.imwrite('rope_s.png',rope())
