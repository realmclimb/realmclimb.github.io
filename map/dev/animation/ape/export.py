# 輸出遊戲用檔：模型 map/g/ape.json＋bin（meshopt、webp），片段 map/c/ape.json。python3 export.py [model|clips]
import sys,json,base64,subprocess,io
from look import *
from scipy.spatial.transform import Rotation as Rot
OUT='/dev/shm/wt-ape/map/';BN=['Bone_'+n for n in NAMES]
def model():
    n=len(V0);buf=b'';acc=[];bv=[]
    def add(a,typ,ct,target=None,mm=False,stride=None):
        nonlocal buf
        while len(buf)%4:buf+=b'\0'
        b=a.tobytes();v=dict(buffer=0,byteOffset=len(buf),byteLength=len(b))
        if target:v['target']=target
        if stride:v['byteStride']=stride
        bv.append(v);buf+=b;d=dict(bufferView=len(bv)-1,componentType=ct,count=len(a) if typ!='SCALAR' else a.size,type=typ)
        if mm:d['min']=a.min(0).tolist();d['max']=a.max(0).tolist()
        acc.append(d);return len(acc)-1
    # 網格最佳化：依使用順序重排頂點
    I=TRI.astype(int);u,first=np.unique(I.ravel(),return_index=True);o=u[np.argsort(first)];mp=np.full(n,-1);mp[o]=np.arange(len(o));I=mp[I]
    W=np.round(JW[o]*255).astype(int);W[np.arange(len(o)),W.argmax(1)]+=255-W.sum(1);J=JI[o].copy();J[W==0]=0
    N=N0[o]/np.linalg.norm(N0[o],axis=1,keepdims=True)
    at=dict(POSITION=add(V0[o].astype('<f4'),'VEC3',5126,34962,True),NORMAL=add(N.astype('<f4'),'VEC3',5126,34962),TEXCOORD_0=add(UV[o].astype('<f4'),'VEC2',5126,34962),JOINTS_0=add(J.astype('u1'),'VEC4',5121,34962),WEIGHTS_0=add(W.astype('u1'),'VEC4',5121,34962));acc[at['WEIGHTS_0']]['normalized']=True
    ii=add(I.astype('<u2').ravel(),'SCALAR',5123,34963);ib=np.tile(np.eye(4),(NJ,1,1));ib[:,:3,3]=-HEAD;im=add(ib.transpose(0,2,1).reshape(NJ,16).astype('<f4'),'MAT4',5126)
    nodes=[dict(name='ape',mesh=0,skin=0)]
    for i in range(NJ):
        p=UP[i];d=dict(name=BN[i],translation=(HEAD[i]-(HEAD[p] if p>=0 else 0)).round(6).tolist());c=[k+1 for k in range(NJ) if UP[k]==i]
        if c:d['children']=c
        nodes.append(d)
    roots=[i+1 for i in range(NJ) if UP[i]<0]
    g_=Glb('/home/claude/fixwork/keep/ape_tool/ape_rig.glb');v=g_.j['bufferViews'][g_.j['images'][1]['bufferView']];nm=np.asarray(Image.open(io.BytesIO(g_.B[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])).convert('RGB')).copy()
    for x,y,S in np.load(D+'ape_lid.npz')['paint']:nm[y:y+S,x:x+S]=(128,128,255)
    def webp(a,**k):b=io.BytesIO();Image.fromarray(a).save(b,'WEBP',method=6,**k);return b.getvalue()
    c=webp(TEX,quality=92);q=np.asarray(Image.open(io.BytesIO(c)).convert('RGB')).astype(int)-TEX;print('底色 webp',len(c),'平均差',abs(q).mean().round(2),'平均偏色',q.mean((0,1)).round(2))
    nb=webp(np.asarray(Image.fromarray(nm).resize((1024,1024),Image.BOX)),quality=92);print('法線 webp',len(nb))
    j=dict(asset=dict(version='2.0',generator='realmclimb ape export'),accessors=acc,bufferViews=bv,samplers=[dict(magFilter=9729,minFilter=9987,wrapS=10497,wrapT=10497)],textures=[dict(sampler=0,extensions=dict(EXT_texture_webp=dict(source=0))),dict(sampler=0,extensions=dict(EXT_texture_webp=dict(source=1)))],
      images=[dict(name='ape_base',mimeType='image/webp',uri='ape_0.bin'),dict(name='ape_normal',mimeType='image/webp',uri='ape_1.bin')],
      materials=[dict(name='ape',pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicFactor=0,roughnessFactor=.85),normalTexture=dict(index=1))],meshes=[dict(name='ape',primitives=[dict(attributes=at,indices=ii,material=0,mode=4)])],
      nodes=nodes,skins=[dict(inverseBindMatrices=im,joints=list(range(1,NJ+1)))],scenes=[dict(nodes=[0]+roots)],scene=0,extensionsUsed=['EXT_texture_webp'],buffers=[dict(byteLength=len(buf),uri='data:application/octet-stream;base64,'+base64.b64encode(buf).decode())])
    open(D+'ape_raw.json','w').write(json.dumps(j));print(subprocess.run(['node','/home/claude/work/slim/pack.mjs',D+'ape_raw.json',D+'ape_pack.json'],capture_output=True,text=True))
    j=json.load(open(D+'ape_pack.json'));u=j['buffers'][0]['uri'];open(OUT+'g/ape.bin','wb').write(base64.b64decode(u[u.index(',')+1:]));j['buffers'][0]['uri']='ape.bin';open(OUT+'g/ape.json','w').write(json.dumps(j,separators=(',',':')));open(OUT+'g/ape_0.bin','wb').write(c);open(OUT+'g/ape_1.bin','wb').write(nb)
    subprocess.run(['rm','-f',D+'ape_raw.json',D+'ape_pack.json'])
def thin(t,v,tol,quat):
    """拿掉內插得回來的關鍵格"""
    keep=[0];n=len(t);i=0
    while i<n-1:
        j=i+1
        while j+1<n and j+1-i<=12:
            k=np.arange(i+1,j+1);u=((t[k]-t[i])/(t[j+1]-t[i]))[:,None]
            if quat:q=v[i]*(1-u)+v[j+1]*u;q/=np.linalg.norm(q,axis=1,keepdims=True);e=2*np.arccos(np.clip(abs((q*v[k]).sum(1)),0,1)).max()
            else:e=np.linalg.norm(v[i]*(1-u)+v[j+1]*u-v[k],axis=1).max()
            if e>tol:break
            j+=1
        keep.append(j);i=j
    return np.array(keep)
CORE={'000','001','002','003','004'}|{b for v in LIMB.values() for b in v[:3]}|set(MID.values())
def clips(names):
    try:out=json.load(open(OUT+'c/ape.json'))
    except FileNotFoundError:out={}
    for nm in names:
        fr,v,lp=get(nm);np.savez_compressed(D+'fr_'+nm+'.npz',M=np.array([o['M'] for o in fr],'f4'),t=[o['t'] for o in fr],st=[[o['limb'][k][5] for k in PAD] for o in fr],info=[[(o['info'][k]['flex'],o['info'][k]['short']) for k in PAD] for o in fr],v=v,lp=lp)
        if lp:fr=fr+[dict(fr[0],t=len(fr)/FPS)]
        t=np.array([o['t'] for o in fr]);tr=[]
        for i in ORD:
            b=NAMES[i];Rm=np.array([o['R'].get(b,E3) for o in fr]);q=Rot.from_matrix(Rm).as_quat()
            for a in range(1,len(q)):
                if q[a]@q[a-1]<0:q[a]*=-1
            tol=.0006 if b in CORE else .0015 if b not in('013','014','015') else .004   # 身體到掌的骨收緊，踩著的掌才不會抖
            if (2*np.arccos(np.clip(abs(q@np.array([0,0,0,1.])),0,1))).max()>5e-4:k=thin(t,q,tol,True);tr.append(dict(name=BN[i]+'.quaternion',times=t[k].round(4).tolist(),values=q[k].round(5).ravel().tolist(),type='quaternion'))
            p=np.array([o['T'].get(b,np.zeros(3)) for o in fr])+(np.array([o['root'] for o in fr]) if UP[i]<0 else 0)
            if abs(p).max()>1e-5 or UP[i]<0:p=p+HEAD[i]-(HEAD[UP[i]] if UP[i]>=0 else 0);k=thin(t,p,.0003 if UP[i]<0 else .0006,False);tr.append(dict(name=BN[i]+'.position',times=t[k].round(4).tolist(),values=p[k].round(5).ravel().tolist(),type='vector'))
        out['ape_'+nm.replace('monkey_','')]=dict(name='ape_'+nm.replace('monkey_',''),duration=round(float(t[-1]),4),tracks=tr);json.dump(out,open(OUT+'c/ape.json','w'),separators=(',',':'));print(nm,len(tr),'軌',flush=True)
if __name__=='__main__':
    a=sys.argv[1:]
    if 'model' in a:model()
    else:clips(a or ['idle_look','idle_scratch','walk','run','threat','monkey_bite','monkey_tug','monkey_steal','hit','death'])
