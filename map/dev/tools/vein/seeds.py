import shape as s,cv2,numpy as np,re
src=open('shape.py').read()
I=[]
for k,(sa,n) in enumerate([(12,14),(17,14),(21,15),(33,14),(44,15),(58,14)]):
    t=src.replace("-24,12,11)","-24,%d,%d)"%(n,sa));g={'__name__':'x'};exec(compile(t,'x','exec'),g);g['build']()
    im=g['shade'](*g['cam'](0,4,W=380,H=250,sx=.0088));cv2.putText(im,str(sa),(5,20),0,.6,(0,0,255),2);I.append(im)
cv2.imwrite('seeds.png',np.vstack([np.hstack(I[:3]),np.hstack(I[3:])]))
