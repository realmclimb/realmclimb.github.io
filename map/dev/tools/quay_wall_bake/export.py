import numpy as np,json,cv2,sys,os
OUT='/dev/shm/quay/out/';os.makedirs(OUT,exist_ok=True);SC=3e-4
NAME={'A':'QW1','B':'QW1b','T':'QW2'}
def grade(im):   # 對齊上方城牆的明度與色調（城牆平均 130,106,74）
    x=(im.astype(np.float32)/255)**.88*np.array([1.36,1.19,1.21],np.float32);x=np.where(x>.8,.8+(x-.8)*.45,x);return (np.clip(x,0,1)*255).astype(np.uint8)
for kind in sys.argv[1:]:
    M=np.load(f'/dev/shm/quay/mesh_{kind}.npz')
    for lv,(suf,q) in enumerate((('',92),('m',90),('f',88))):
        n=NAME[kind]+suf;V,N,UV,F=[M[f'{lv}_{i}'] for i in range(4)];V=V.copy()
        if kind!='T':V[:,0]-=2.75
        else:   # 四面：同一片轉四次
            vs,ns,us,fs=[],[],[],[]
            for k in range(4):
                c,s=[(1,0),(0,1),(-1,0),(0,-1)][k];R=np.array([[c,0,s],[0,1,0],[-s,0,c]],np.float32);vs.append(V@R.T);ns.append(N@R.T);us.append(UV);fs.append(F+k*len(V))
            V,N,UV,F=[np.concatenate(x) for x in(vs,ns,us,fs)]
        assert len(V)<65536 and np.abs(V).max()/SC<32767
        pos=np.round(V/SC).astype(np.int16);p4=np.zeros((len(V),4),np.int16);p4[:,:3]=pos;n4=np.zeros((len(V),4),np.int8);n4[:,:3]=np.round(N*127);uv=np.round(np.clip(UV,0,1)*65535).astype(np.uint16);ix=F.reshape(-1).astype(np.uint16)
        t=pos.astype(np.int64)[F];bad=(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])**2).sum(1)==0;ix=F[~bad].reshape(-1).astype(np.uint16);ib=ix.tobytes()+b'\0'*(-len(ix)*2%4)
        B=[p4.tobytes(),n4.tobytes(),uv.tobytes(),ib];off=np.cumsum([0]+[len(b) for b in B]);open(OUT+n+'.bin','wb').write(b''.join(B))
        bv=[{'buffer':0,'byteOffset':int(off[i]),'byteLength':len(B[i]),**({'byteStride':s,'target':34962} if s else {'target':34963})} for i,s in enumerate((8,4,4,0))]
        j={'asset':{'version':'2.0'},'extensionsUsed':['KHR_mesh_quantization'],'extensionsRequired':['KHR_mesh_quantization'],'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':n,'scale':[SC]*3}],'meshes':[{'primitives':[{'attributes':{'POSITION':0,'NORMAL':1,'TEXCOORD_0':2},'indices':3,'material':0}]}],
         'materials':[{'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':.9},'normalTexture':{'index':1}}],'textures':[{'source':0},{'source':1}],'images':[{'uri':n+'_0.jpg'},{'uri':n+'_n.jpg'}],
         'accessors':[{'bufferView':0,'componentType':5122,'count':len(V),'type':'VEC3','min':pos.min(0).tolist(),'max':pos.max(0).tolist()},{'bufferView':1,'componentType':5120,'normalized':True,'count':len(V),'type':'VEC3'},{'bufferView':2,'componentType':5123,'normalized':True,'count':len(V),'type':'VEC2'},{'bufferView':3,'componentType':5123,'count':len(ix),'type':'SCALAR'}],'bufferViews':bv,'buffers':[{'uri':n+'.bin','byteLength':int(off[-1])}]}
        json.dump(j,open(OUT+n+'.json','w'),separators=(',',':'))
        for e in '0n':
            i_=cv2.imread(f"/dev/shm/quay/{kind}{lv}_{'c' if e=='0' else 'n'}.png");cv2.imwrite(OUT+n+f'_{e}.jpg',grade(i_) if e=='0' else i_,[1,q,cv2.IMWRITE_JPEG_OPTIMIZE,1])
        print(n,len(ix)//3,V.min(0).round(2),V.max(0).round(2),sum(os.path.getsize(OUT+n+e) for e in('.bin','_0.jpg','_n.jpg')))
