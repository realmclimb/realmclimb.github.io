import numpy as np, ctypes as C, cv2
L=C.CDLL('/dev/shm/vein/rock.so');fp=np.ctypeslib.ndpointer(np.float32,flags='C')
L.add.argtypes=[fp,C.c_int,fp,C.c_float,C.c_int];L.render.argtypes=[C.c_int,C.c_int,fp,fp,fp,fp,C.c_float,C.c_int,fp]
L.grid.argtypes=[fp,C.c_float,C.c_int,C.c_int,C.c_int,C.c_int,C.c_int,fp];L.bake.argtypes=[C.c_int,fp,fp,C.c_int,fp,fp,fp,fp]
f=lambda *a:np.array(a,np.float32)
S=.00385;X=lambda x:(x-422)*S;Y=lambda y:(440-y)*S
def cut(x,y,z,d):
    l=(x*x+y*y+z*z)**.5;return [x/l,y/l,z/l,d]
def rock(c,r,rot,n,seed,kind=0,k=.016,flat=(.74,1.0),extra=()):
    g=np.random.default_rng(seed);a=np.radians(rot);R=np.array([[np.cos(a),-np.sin(a),0],[np.sin(a),np.cos(a),0],[0,0,1]])
    i=np.arange(n)+.5;ph=np.arccos(1-2*i/n);th=np.pi*(1+5**.5)*i+g.uniform(0,6.28);d=np.stack([np.cos(th)*np.sin(ph),np.cos(ph),np.sin(th)*np.sin(ph)],1)+g.normal(0,.17,(n,3));d/=np.linalg.norm(d,axis=1)[:,None]
    P=[]
    for v in d:
        w=R@v;s=np.linalg.norm(np.array(r)*v)*g.uniform(*flat)
        P.append([*w,s])
    for e in extra:P.append(e)
    P=np.array(P,np.float32);PL.append(P[:,:3]);L.add(f(*c),len(P),P,k,kind)
PL=[]
def build():
    L.reset();PL.clear()
    # 岩石：照定稿正面排，z 為前後
    rock((X(440),Y(150),-.10),(.68,.56,.52),-24,13,58,flat=(.72,1.0),extra=[cut(-.50,.80,.10,.37),cut(-.62,.30,.72,.44),cut(.62,.76,.10,.50),cut(.18,-.05,.98,.44)])          # A 上方大石
    rock((X(515),Y(112),-.42),(.52,.42,.42),-10,11,5)           # B 後上方
    rock((X(628),Y(325),.02),(.66,.56,.62),-8,12,23)            # C 右大石
    rock((X(160),Y(352),.04),(.56,.40,.55),-6,12,31)            # D 左大石
    rock((X(140),Y(222),-.16),(.30,.16,.30),18,11,8)            # E 左上扁石
    rock((X(238),Y(205),-.22),(.20,.20,.26),10,12,41)           # F
    rock((X(268),Y(420),.42),(.31,.23,.28),0,11,52,k=.025)      # G 前腳石
    rock((X(530),Y(436),.50),(.24,.12,.20),0,12,61,k=.02)       # H
    rock((X(735),Y(428),.42),(.27,.16,.22),0,12,72,k=.02)       # I
    rock((X(150),Y(434),.50),(.13,.09,.12),0,11,83,k=.018)
    rock((X(792),Y(385),-.28),(.24,.34,.40),0,11,91)            # 右後
    rock((X(688),Y(175),-.20),(.15,.15,.22),0,12,95,k=.02)      # 右上小石
    rock((X(330),Y(335),-.55),(.86,.50,.42),24,11,102,extra=[cut(.55,.80,-.2,.36)])           # 背面三顆
    rock((X(570),Y(318),-.60),(.54,.66,.46),-20,10,113,extra=[cut(-.35,.55,-.75,.38),cut(.70,.62,-.3,.46)])
    rock((X(430),Y(410),-.86),(.36,.26,.26),0,13,127,k=.025)
    rock((X(400),Y(330),-.12),(.78,.50,.30),0,16,140)           # 中間填實
    rock((X(415),-.34,-.12),(1.62,.36,.80),0,18,150)            # 地下的根，斜坡上不露空
    # 鐵塊：x、y 照定稿，z 找岩面再露出約一半
    probe=np.zeros((1,1,12),np.float32)
    def front(px,py):
        L.render(1,1,f(X(px),Y(py),3),f(1,0,0),f(0,1,0),f(0,0,-1),.001,0,probe);return 3-probe[0,0,0] if probe[0,0,0]>0 else 0.
    N=[(405,352,86,60,-38,34,1.),(558,150,72,47,18,30,1.),(222,250,62,27,-14,26,1.),(438,254,46,24,22,24,1.),(644,146,27,24,0,18,.9),
       (300,287,36,15,-42,18,.9),(482,212,28,14,40,16,.9),(512,388,34,15,-32,18,.9),(330,308,22,13,-40,15,.9)]
    out=[]
    for i,(px,py,rx,ry,rot,n,dz) in enumerate(N):
        z=np.median([front(px+a*rx*.5,py+b*ry*.5) for a in(-1,0,1) for b in(-1,0,1)]);r=(rx*S,ry*S,min(rx,ry)*S*1.05)
        out.append((px,py,z,r,rot,n,i))
    for px,py,z,r,rot,n,i in out:
        rock((X(px),Y(py),z+.035),(r[0]*1.08,r[1]*1.08,r[2]*1.05),rot,n,200+i,kind=1,k=.010,flat=(.88,1.0))
        rock((X(px),Y(py)-.012,z-.015),(r[0]+.055,r[1]+.055,r[2]+.012),rot,14,300+i,kind=2,k=.03,flat=(.9,1.05))
def cam(yaw,pitch,W=560,H=350,sx=.0062,which=1,c=(0,.72,0)):
    a,b=np.radians(yaw),np.radians(pitch);fw=np.array([-np.sin(a)*np.cos(b),-np.sin(b),-np.cos(a)*np.cos(b)]);r=np.array([np.cos(a),0,-np.sin(a)]);u=np.cross(r,fw)
    o=np.array(c)-fw*4;out=np.zeros((H,W,12),np.float32);L.render(W,H,f(*o),f(*r),f(*u),f(*fw),sx,which,out);return out,r,u,fw
def shade(o,r,u,fw):
    n=o[...,1:4];l=r*-.5+u*.75-fw*.6;l/=np.linalg.norm(l);d=np.clip(n@l,0,1)*.75+.25+.12*n[...,1]
    base=np.where(o[...,11:12]<.5,np.array([92,110,132.]),np.where(o[...,10:11]>.5,np.array([125,120,115.]),np.array([40,75,150.])));im=base*d[...,None]*1.25;im[o[...,0]==0]=215;return np.clip(im,0,255).astype(np.uint8)
if __name__=='__main__':
    build();V=[(0,4,1),(45,12,1),(180,10,1),(0,4,0)]
    I=[shade(*cam(y,p,which=w)) for y,p,w in V];cv2.imwrite('form.png',np.vstack([np.hstack(I[:2]),np.hstack(I[2:])]))
