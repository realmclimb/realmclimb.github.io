import json,struct,io,ctypes,os,numpy as np
from PIL import Image,ImageDraw,ImageFont
D='/dev/shm/ape/'
class Glb:
    def __init__(s,f):
        b=open(f,'rb').read();n=struct.unpack('<I',b[12:16])[0];s.j=json.loads(b[20:20+n]);s.B=b[28+n:];p=s.j['meshes'][0]['primitives'][0];a=p['attributes']
        s.P=s.acc(a['POSITION']).astype(float);s.N=s.acc(a['NORMAL']).astype(float);s.U=s.acc(a['TEXCOORD_0']).astype('f4').copy();s.J=s.acc(a['JOINTS_0']).astype(int);s.W=s.acc(a['WEIGHTS_0']).astype(float);s.W/=s.W.sum(1,keepdims=True);s.I=s.acc(p['indices']).reshape(-1,3).astype('u4').copy()
        s.nodes=s.j['nodes'];S=s.j['skins'][0];s.joints=S['joints'];s.IB=s.acc(S['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype(float)
        im=s.j['images'][0];v=s.j['bufferViews'][im['bufferView']];s.tex=np.asarray(Image.open(io.BytesIO(s.B[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])).convert('RGB')).copy()
        s.names=[s.nodes[k]['name'].replace('Bone_','') for k in s.joints];s.id={n:i for i,n in enumerate(s.names)}
        par={c:i for i,x in enumerate(s.nodes) for c in x.get('children',[])};s.up=[s.joints.index(par[k]) if par.get(k) in s.joints else -1 for k in s.joints]
        s.bind=np.linalg.inv(s.IB);s.head=s.bind[:,:3,3]
        s.order=sorted(range(len(s.joints)),key=lambda i:s.depth(i))
    def depth(s,i):
        d=0
        while s.up[i]>=0:i=s.up[i];d+=1
        return d
    def acc(s,i):
        a=s.j['accessors'][i];v=s.j['bufferViews'][a['bufferView']];T={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[a['componentType']];c={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']];o=v.get('byteOffset',0)+a.get('byteOffset',0);st=v.get('byteStride');z=np.dtype(T).itemsize*c
        if st and st!=z:return np.stack([np.frombuffer(s.B,T,c,o+k*st) for k in range(a['count'])])
        return np.frombuffer(s.B,T,a['count']*c,o).reshape(-1,c)
_L=ctypes.CDLL(D+'ren.so');_p=np.ctypeslib.ndpointer
_L.ren.argtypes=[_p('f4'),_p('f4'),_p('f4'),_p('u4'),ctypes.c_int,ctypes.c_int,_p('u1'),ctypes.c_int,ctypes.c_int,_p('f4'),ctypes.c_int,ctypes.c_int,_p('u1'),ctypes.c_int,ctypes.c_float,ctypes.c_float,ctypes.c_float,ctypes.c_int,ctypes.c_int]
def camera(target,yaw,pitch,dist,W,fov=24,ortho=0):
    y,p=np.radians([yaw,pitch]);d=-np.array([np.sin(y)*np.cos(p),np.sin(p),np.cos(y)*np.cos(p)]);r=np.array([np.cos(y),0,-np.sin(y)]);u=np.cross(r,d)
    return np.r_[np.array(target)-d*dist,r,u,d,W/2/np.tan(np.radians(fov/2)),ortho].astype('f4')
def render(P,N,U,I,tex,cam,W,H,ground=True,slope=(0,0),flat=0,ss=2,cull=0,gy=0):
    o=np.zeros((H*ss,W*ss,3),'u1');c=cam.copy();c[12]*=ss;c[13]*=ss
    A=lambda x,t:np.ascontiguousarray(x,dtype=t)
    _L.ren(A(P,'f4'),A(N,'f4'),A(U,'f4'),A(I,'u4'),len(P),len(I),A(tex,'u1'),tex.shape[1],tex.shape[0],c,W*ss,H*ss,o,int(ground),gy,slope[0],slope[1],flat,cull)
    im=Image.fromarray(o);return im.resize((W,H),Image.BOX) if ss>1 else im
FT=ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc',18,index=3)
