import json,struct,numpy as np,sys
def load(f):
    b=open(f,'rb').read();n=struct.unpack('<I',b[12:16])[0];return json.loads(b[20:20+n]),b[28+n:]
U='/mnt/user-data/uploads/Meshy_AI_Blank_Slate_Figure_20261224_'
def acc(j,B,i):
    a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];T={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[a['componentType']];c={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
    o=v.get('byteOffset',0)+a.get('byteOffset',0);s=v.get('byteStride');z=np.dtype(T).itemsize*c
    if s and s!=z:return np.stack([np.frombuffer(B,T,c,o+k*s) for k in range(a['count'])])
    return np.frombuffer(B,T,a['count']*c,o).reshape(-1,c)
j,B=load(U+'animate.glb');h,H=load(U+'texture_remesh_tri.glb')
p=j['meshes'][0]['primitives'][0]['attributes'];P=acc(j,B,p['POSITION']);N0=acc(j,B,p['NORMAL']);UV=acc(j,B,p['TEXCOORD_0']);J=acc(j,B,p['JOINTS_0']);W=acc(j,B,p['WEIGHTS_0']).astype(float)
I=acc(j,B,j['meshes'][0]['primitives'][0]['indices']).ravel();W/=W.sum(1,keepdims=True)
q=h['meshes'][0]['primitives'][0]['attributes'];P2=acc(h,H,q['POSITION']);UV2=acc(h,H,q['TEXCOORD_0'])
print('貼圖座標相同',np.abs(UV-UV2).max(),'尺寸比',(P[:,1].max()-P[:,1].min())/(P2[:,1].max()-P2[:,1].min()),'權重和',W.sum(1).min(),'最大影響',(W>0).sum(1).max())
NN=j['nodes'];S=j['skins'][0];IB=acc(j,B,S['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype(float)
par={c:i for i,x in enumerate(NN) for c in x.get('children',[])};nm={x.get('name'):i for i,x in enumerate(NN)}
def qm(q):
    X,Y,Z,W=q;return np.array([[1-2*(Y*Y+Z*Z),2*(X*Y-Z*W),2*(X*Z+Y*W)],[2*(X*Y+Z*W),1-2*(X*X+Z*Z),2*(Y*Z-X*W)],[2*(X*Z-Y*W),2*(Y*Z+X*W),1-2*(X*X+Y*Y)]])
def rot(ax,d):
    a=np.radians(d);ax=np.array(ax,float);ax/=np.linalg.norm(ax);K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]);return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
def world(R={}):
    M={}
    def g(i):
        if i in M:return M[i]
        x=NN[i];L=np.eye(4);L[:3,:3]=qm(x.get('rotation',[0,0,0,1]))*np.array(x.get('scale',[1,1,1]));L[:3,3]=x.get('translation',[0,0,0]);Q=(g(par[i]) if i in par else np.eye(4))
        m=Q@L
        if x.get('name') in R:
            c=m[:3,3].copy();T=np.eye(4);T[:3,:3]=R[x['name']];T[:3,3]=c-R[x['name']]@c;m=T@m
        M[i]=m;return m
    for k in range(len(NN)):g(k)
    return M
def skin(R,t=(0,0,0)):
    M=world(R);A=np.stack([M[k]@IB[a] for a,k in enumerate(S['joints'])]);X=np.c_[P,np.ones(len(P))];o=np.zeros((len(P),3));n=np.zeros((len(P),3))
    for k in range(4):
        a=A[J[:,k]];o+=W[:,k:k+1]*np.einsum('nij,nj->ni',a,X)[:,:3];n+=W[:,k:k+1]*np.einsum('nij,nj->ni',a[:,:3,:3],N0)
    return o,n/np.linalg.norm(n,axis=1,keepdims=True)
def dump(o,n):
    # r 用高模座標：y 置中、單位
    s=2.0776;c=o/s;c[:,1]-=.457;np.c_[c,n,UV].astype('<f4').tofile('v.bin');I.astype('<u4').tofile('i.bin')
X=[1,0,0];Y=[0,1,0];Z=[0,0,1]
poses={
'跑':{'Bone_025':rot(X,-45),'Bone_023':rot(X,-50),'Bone_029':rot(X,35),'Bone_027':rot(X,-15),'Bone_008':rot(X,40),'Bone_006':rot(X,35),'Bone_012':rot(X,-45),'Bone_010':rot(X,60),'Bone_004':rot(X,12),'Bone_020':rot(X,-15),'Bone_016':rot(X,-20)},
'咬':{'Bone_032':rot(X,-15),'Bone_030':rot(X,-10),'Bone_074':rot(X,28),'Bone_025':rot(X,-25)},
'抓':{'Bone_004':rot(X,-28),'Bone_002':rot(X,-22),'Bone_025':rot(X,-40),'Bone_023':rot(X,-60),'Bone_029':rot(X,-15),'Bone_027':rot(X,-80),'Bone_032':rot(X,30),**{f'Bone_0{k}':rot(X,45) for k in(54,56,58,60,62,64,66,68,70,72)},'Bone_019':rot(X,30),'Bone_016':rot(X,30)},
'轉頭':{'Bone_032':rot(Y,30),'Bone_030':rot(Y,30),'Bone_020':rot(Y,30),'Bone_017':rot(Y,40),'Bone_015':rot(Y,40)}}
if __name__=='__main__':
    k=sys.argv[1];o,n=skin(poses.get(k,{}));dump(o,n);print(k,o.min(0).round(2),o.max(0).round(2),'原位差',np.abs(skin({})[0]-P).max())
