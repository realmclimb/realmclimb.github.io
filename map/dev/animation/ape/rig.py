from ape import *
g=Glb('/home/claude/fixwork/keep/ape_tool/ape_rig.glb');_full=os.path.exists(D+'ape_full.npz') and not os.environ.get('NOLEAF');_lid=_full and os.path.exists(D+'ape_lid.npz') and not os.environ.get('NOLID');_m=np.load(D+('ape_lid.npz' if _lid else 'ape_full.npz' if _full else 'ape_mouth.npz'));V0,N0,UV,JI,JW,TRI,TEX=[_m[k] for k in('P','N','U','J','W','I','tex')];NBODY=int(_m['nbody'])
NAMES=g.names+['075'];ID={n:i for i,n in enumerate(NAMES)};NJ=len(NAMES);UP=g.up+[ID['030']];HEAD=np.r_[g.head,[[0,1.10,1.80]]];ORD=g.order+[NJ-1]
if _full:
    for n,p,h in(('076','002',(.15,1.27,.62)),('077','004',(.15,1.22,.05)),('078','002',(-.15,1.27,.62)),('079','004',(-.15,1.22,.05))):NAMES=NAMES+[n];UP=UP+[ID[p]];HEAD=np.r_[HEAD,[h]];ORD=ORD+[NJ];ID[n]=NJ;NJ+=1
LID=None
if _lid:
    LID=_m['lidT'];LIDD=_m['lidD']
    for n,sx in(('080',1),('081',-1)):NAMES=NAMES+[n];UP=UP+[ID['030']];HEAD=np.r_[HEAD,[_m['lidH']*[sx,1,1]]];ORD=ORD+[NJ];ID[n]=NJ;NJ+=1
    NAMES=NAMES+['082'];UP=UP+[ID['030']];HEAD=np.r_[HEAD,[[0,1.105,1.74]]];ORD=ORD+[NJ];ID['082']=NJ;NJ+=1
def lids(T,k,k2=None):
    '''閉眼 k：0 睜開、1 全閉'''
    for n,sx,v in(('080',1,k),('081',-1,k if k2 is None else k2)):T[n]=(LID*float(v)+LIDD*(.016*np.sin(np.pi*float(v))))*[sx,1,1]
def rx(a):c,s=np.cos(a),np.sin(a);return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def ry(a):c,s=np.cos(a),np.sin(a);return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def rz(a):c,s=np.cos(a),np.sin(a);return np.array([[c,-s,0],[s,c,0],[0,0,1]])
def fk(R,T={},root=(0,0,0)):
    """R：骨名→以原姿勢世界軸表示的轉動；T：骨名→位移。回傳每根骨相對原姿勢的 4x4"""
    M=np.zeros((NJ,4,4))
    for i in ORD:
        L=np.eye(4);n=NAMES[i]
        if n in R:L[:3,:3]=R[n]
        L[:3,3]=HEAD[i]-L[:3,:3]@HEAD[i]+(T[n] if n in T else 0)
        if UP[i]<0:L[:3,3]+=root;M[i]=L
        else:M[i]=M[UP[i]]@L
    return M
H1=np.c_[V0,np.ones(len(V0))]
def skin(M,normals=True):
    A=(M[JI]*JW[:,:,None,None]).sum(1);p=np.einsum('nij,nj->ni',A,H1)[:,:3]
    if not normals:return p
    n=np.einsum('nij,nj->ni',A[:,:3,:3],N0);return p,n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
