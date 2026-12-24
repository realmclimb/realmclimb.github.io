import cv2,numpy as np
from scipy import ndimage as nd
from skimage.segmentation import watershed
f=cv2.imread('front.png');H,W=f.shape[:2]
a=cv2.imread('/mnt/user-data/uploads/a45fcb5d-image.png');bg=a[5,5].astype(int);m=(np.abs(f.astype(int)-bg).max(2)>16)
m=nd.binary_fill_holes(nd.binary_opening(m,iterations=2))
S=[[(110,90),(190,122),(100,60),(130,110),(135,80),(90,120)],[(690,90),(610,122),(715,60),(670,110),(665,80),(725,120),(690,122)],[(110,170)],[(100,245)],[(90,340),(60,360),(130,350)],[(693,178)],[(725,262)],[(730,345),(690,350),(770,350)],[(268,120)],[(335,114)],[(390,110)],[(485,132),(450,130),(520,130)],[(567,118)],[(230,158)],[(178,155)],[(172,190)],[(338,165),(300,175),(380,150)],[(447,193)],[(512,178)],[(585,172)],[(530,208)],[(220,228)],[(287,222)],[(265,268)],[(372,262),(330,250),(420,250)],[(505,250)],[(615,237)],[(250,325),(210,310),(300,340)],[(662,280)],[(368,335)],[(372,372)],[(545,330),(480,340),(620,300)],[(660,306)],[(155,395)],[(242,395)],[(437,393)],[(597,395)],[(672,402)]]
g=cv2.cvtColor(f,cv2.COLOR_BGR2GRAY);sm=cv2.bilateralFilter(g,7,25,4)
bl=cv2.morphologyEx(sm,cv2.MORPH_BLACKHAT,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(19,19))).astype(float)
hsv=cv2.cvtColor(f,cv2.COLOR_BGR2HSV);green=((hsv[...,0]>27)&(hsv[...,0]<50)&(hsv[...,1]>110)).astype(float)
el=cv2.GaussianBlur(bl+green*18,(0,0),1.5)
beam=np.zeros((H,W),bool);beam[0:106,105:704]=1
mk=np.zeros((H,W),int)
for i,s in enumerate(S):
    for x,y in s:cv2.circle(mk_:=np.zeros((H,W),'u1'),(x,y),7,1,-1);mk[mk_>0]=i+1
# 樑：上方矩形（缺口石頂面除外）
bm=np.zeros((H,W),bool);bm[18:60,112:700]=1;bm[60:98,172:640]=1;bm[4:106,172:224]=1;bm[4:106,588:640]=1
mk[bm]=len(S)+1
ws=watershed(el+np.abs(cv2.GaussianBlur(cv2.Laplacian(sm,cv2.CV_64F),(0,0),2))*0,mk,mask=m)
rng=np.random.default_rng(3);pal=rng.integers(40,255,(len(S)+2,3));pal[0]=0
vis=(f*.55+pal[ws]*.45).astype('u1');vis[nd.morphological_gradient(ws,3)>0]=(0,0,255)
cv2.imwrite('seg.png',cv2.resize(vis,None,fx=1.6,fy=1.6));np.save('ws.npy',ws)
