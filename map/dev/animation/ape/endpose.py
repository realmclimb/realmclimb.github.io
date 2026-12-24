# 躺平姿勢：頭、耳、肩、胸側、髖都貼地 0～15 毫米。解出 root 高度、身體傾斜、脊頸頭的側彎
import sys
from look import *
from scipy.optimize import least_squares
import clips
A=ACT['death'];nm=np.array(NAMES)[MAIN];X=V0
R_=X[:,0]<0
G=dict(頭=np.where((np.isin(nm,['030','074','075','082']))&R_&(X[:,0]>-.44))[0],耳=np.where((nm=='030')&(X[:,0]<-.46))[0],肩=np.where(np.isin(nm,['028','029'])&R_)[0],胸側=np.where(np.isin(nm,['001','002','003'])&R_)[0],髖=np.where(np.isin(nm,['010','011','012','000'])&R_)[0])
def heights(v):
    # 整套重擺（手腳目標跟著身體走）、解完四肢再量：大腿彎起來會把髖墊高
    c=dict(zip(('y','rol','pit','sy','sr','ny','nr','hy','hr'),np.r_[v[0]*.1,np.array(v[1:])*10]));g0=A.g;A.g=lambda n,t,d=0.:c[n] if n in c else g0(n,t,d)
    try:P=pose_of(A,A.dur)
    finally:A.g=g0
    y=skin(solve(P,lambda x,z:0*x)[1],False)[:,1]
    return {k:y[i].min() for k,i in G.items()}
v0=np.array([-6.,9.2,0,.3,.6,0,-1.5,-2.,-1.4])
def f(v):
    # 髖要真的著地：髖加重，脊與頸的側彎放鬆，讓身子順著地面攤平
    h=heights(v);return [((h[k]-.004)*(1 if h[k]>.002 else 3))*(160 if k=='髖' else 100) for k in G]+list((v-v0)*np.array([0,.12,.10,.05,.10,.04,.25,.04,.25]))
s=min((least_squares(f,v0+np.array(d),diff_step=.01,max_nfev=30) for d in([0]*9,[0,.8,.4,0,-1,0,.5,0,0],[0,-.8,-.4,0,1,0,-.5,0,0])),key=lambda s:s.cost);v=s.x;print(v.round(2),s.cost.round(2),{k:round(h*1000,1) for k,h in heights(v).items()})
json.dump(dict(y=v[0]*.1,rol=v[1]*10,pit=v[2]*10,sy=v[3]*10,sr=v[4]*10,ny=v[5]*10,nr=v[6]*10,hy=v[7]*10,hr=v[8]*10),open(D+'end.json','w'))
