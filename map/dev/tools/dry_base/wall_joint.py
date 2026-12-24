"""在 map/ 執行。從原始 WL1n 正反面各烘出一道無亮邊的完整磚面。"""
import subprocess
import json
import numpy as np
from PIL import Image

# 沿用客戶端的解碼器。讀取 WL1n 量化網格、索引及其原始圖集 UV。
source = """
const md=require('./cc/meshopt_decoder.js'),fs=require('fs')
md.ready.then(()=>{
 const g=JSON.parse(fs.readFileSync('m/WL1n.json')),b=fs.readFileSync('m/WL1n.bin')
 const arrays=g.bufferViews.map(({extensions:{EXT_meshopt_compression:e}})=>{
  const out=new Uint8Array(e.count*e.byteStride)
  md.decodeGltfBuffer(out,e.count,e.byteStride,b.slice(e.byteOffset,e.byteOffset+e.byteLength),e.mode,e.filter)
  return out.buffer
 })
 const p=new Int16Array(arrays[0]),i=new Uint16Array(arrays[3]),{translation:t,scale:s}=g.nodes[0]
 const v=Array.from({length:p.length/4},(_,i)=>t.map((x,k)=>x+p[4*i+k]*s[k]))
 process.stdout.write(JSON.stringify([v,Array.from(i),Array.from(new Uint16Array(arrays[2]))]))
})
"""
p,i,coords=json.loads(subprocess.check_output(['node','-e',source]))
v=np.array(p)
uv=np.array(coords).reshape(-1,2)/65535
# 使用深度緩衝保留最外層三角形，以重心座標反查原圖。
tex=np.array(Image.open('m/WL1n_0.jpg'))
patch=[]
for sign in [-1,1]:
    z=np.zeros((2048,160))
    tile=np.zeros((2048,160,3),np.uint8)
    for ids in np.array(i).reshape(-1,3):
        t=v[ids].copy()
        t[:,0]=(t[:,0]-.286)*1024+80
        t[:,1]=(1-t[:,1])*1024
        t[:,2]*=sign
        l,b,_=np.maximum(0,np.floor(t.min(0)).astype(int))
        r,h,_=np.minimum([160,2048,1],np.ceil(t.max(0)).astype(int))
        if l>=r or b>=h or t[:,2].max()<.15:continue
        y,x=np.mgrid[b:h,l:r]+.5
        try:w=np.stack([x,y,x*0+1],axis=-1)@np.linalg.inv(np.c_[t[:,:2],np.ones(3)])
        except np.linalg.LinAlgError:continue
        d=w@t[:,2];mask=(w.min(2)>=-1e-6)&(d>z[b:h,l:r])
        z[b:h,l:r][mask]=d[mask]
        a,c=(w[mask]@uv[ids]*len(tex)).astype(int).T
        tile[b:h,l:r][mask]=tex[c,a]
    patch.append(tile)
im=Image.fromarray(np.hstack(patch))
im.save('m/WL1Joint.jpg',quality=97,subsampling=0)
