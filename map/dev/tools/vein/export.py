import numpy as np,json,cv2,sys
M=np.load('mesh.npz');OUT='/dev/shm/vein/out/';import os;os.makedirs(OUT,exist_ok=True)
MAP={'rock0':('VN1n',92),'rock1':('VN1',90),'rock2':('VN1f',88),'ore0':('VN1on',92),'ore1':('VN1o',90),'ore2':('VN1of',88)}
for k in sys.argv[1:]:
    n,q=MAP[k];V,N,UV,F=[M[f'{k}_{i}'] for i in range(4)]
    pos=np.round(V*1e4).astype(np.int16);p4=np.zeros((len(V),4),np.int16);p4[:,:3]=pos;n4=np.zeros((len(V),4),np.int8);n4[:,:3]=np.round(N*127);uv=np.round(np.clip(UV,0,1)*65535).astype(np.uint16);ix=F.reshape(-1).astype(np.uint16);ip=ix.tobytes()+b'\0'*(-len(ix)*2%4)
    B=[p4.tobytes(),n4.tobytes(),uv.tobytes(),ip];off=np.cumsum([0]+[len(b) for b in B]);open(OUT+n+'.bin','wb').write(b''.join(B))
    bv=[{'buffer':0,'byteOffset':int(off[i]),'byteLength':len(B[i]),**({'byteStride':s,'target':34962} if s else {'target':34963})} for i,s in enumerate((8,4,4,0))]
    j={'asset':{'version':'2.0'},'extensionsUsed':['KHR_mesh_quantization'],'extensionsRequired':['KHR_mesh_quantization'],'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':n,'scale':[1e-4]*3}],'meshes':[{'primitives':[{'attributes':{'POSITION':0,'NORMAL':1,'TEXCOORD_0':2},'indices':3,'material':0}]}],
     'materials':[{'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':.9},'normalTexture':{'index':1}}],'textures':[{'source':0},{'source':1}],'images':[{'uri':n+'_0.jpg'},{'uri':n+'_n.jpg'}],
     'accessors':[{'bufferView':0,'componentType':5122,'count':len(V),'type':'VEC3','min':pos.min(0).tolist(),'max':pos.max(0).tolist()},{'bufferView':1,'componentType':5120,'normalized':True,'count':len(V),'type':'VEC3'},{'bufferView':2,'componentType':5123,'normalized':True,'count':len(V),'type':'VEC2'},{'bufferView':3,'componentType':5123,'count':len(ix),'type':'SCALAR'}],'bufferViews':bv,'buffers':[{'uri':n+'.bin','byteLength':int(off[-1])}]}
    json.dump(j,open(OUT+n+'.json','w'),separators=(',',':'))
    cv2.imwrite(OUT+n+'_0.jpg',cv2.imread(f'{k}_c.png'),[1,q,cv2.IMWRITE_JPEG_OPTIMIZE,1]);cv2.imwrite(OUT+n+'_n.jpg',cv2.imread(f'{k}_n.png'),[1,q,cv2.IMWRITE_JPEG_OPTIMIZE,1])
    print(n,len(ix)//3,sum(os.path.getsize(OUT+n+e) for e in('.bin','_0.jpg','_n.jpg')))
