# 躺平姿勢：頭、耳、肩、胸側、髖都貼地 0～15 毫米。解出 root 高度、身體傾斜、脊頸頭的側彎
import sys
from look import *
from scipy.optimize import least_squares
import clips
A=ACT['death'];nm=np.array(NAMES)[MAIN];X=V0
R_=X[:,0]<0
G=dict(頭=np.where((np.isin(nm,['030','074','075','082']))&R_&(X[:,0]>-.44))[0],耳=np.where((nm=='030')&(X[:,0]<-.46))[0],肩=np.where(np.isin(nm,['028','029'])&R_)[0],胸側=np.where(np.isin(nm,['001','002','003'])&R_)[0],髖=np.where(np.isin(nm,['010','011','012','000'])&R_)[0])
def heights(v):
    P=pose_of(A,A.dur);P.root=np.array([P.root[0],-LOW+v[0]*.1,P.root[2]]);r=np.radians(np.array(v[1:])*10);P.R['000']=eul(r[1],0,r[0]);spine(P,rad(13),r[2],r[3],rad(13),r[4],r[5],rad(15),r[6],r[7])
    y=skin(fk(P.R,P.T,P.root),False)[:,1];return {k:y[i].min() for k,i in G.items()}
v0=np.array([-6.,8.8,0,.5,0,.8,-.3,-1.8,-.3])
def f(v):
    h=heights(v);return [((h[k]-.005)*(1 if h[k]>.002 else 3))*100 for k in G]+list((v-v0)*np.array([0,.25,.15,.08,.3,.04,.5,.04,.5]))
s=least_squares(f,v0,diff_step=.01,max_nfev=20);v=s.x;print(v.round(2),{k:round(h*1000,1) for k,h in heights(v).items()})
json.dump(dict(y=v[0]*.1,rol=v[1]*10,pit=v[2]*10,sy=v[3]*10,sr=v[4]*10,ny=v[5]*10,nr=v[6]*10,hy=v[7]*10,hr=v[8]*10),open(D+'end.json','w'))
