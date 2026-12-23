"""Bake continuous box-sampled swatches, contact occlusion and edge wear."""
from mesh import *
from scipy.ndimage import gaussian_filter as blur,map_coordinates,distance_transform_edt
from PIL import Image
def tile(patch):
    lum=np.asarray(patch,float)@np.array([.2126,.7152,.0722])
    # Remove the large-scale value gradient before periodic blending.
    q=lum-blur(lum,11)
    for i in range(2):
        f=np.linspace(0,1,12)[None,:]
        q=np.hstack([q[:,-12:]*(1-f)+q[:,:12]*f,q[:,12:-12]]).T
    return np.clip(q/q.std(),-3,3)
art=Image.open(out/'ref.jpg')
stone=tile(art.crop((548,271,682,342)))
metal=tile(art.crop((1277,620,1376,675)))
earth=tile(art.crop((1256,677,1330,726)))
def texture(tex,p,n,scale):
    weight=abs(n)**4
    weight/=np.maximum(1e-8,weight.sum(1,keepdims=True))
    value=np.zeros(len(p))
    for i in range(3):
        a,b=p[:,(i+1)%3]*scale,p[:,(i+2)%3]*scale
        value+=weight[:,i]*(map_coordinates(tex,[b,a],order=1,mode='grid-wrap')+.47*map_coordinates(tex,[.43*a-.6*b,.6*a+.43*b],order=1,mode='grid-wrap'))
    return value
def raster(t,uv,norm):
    # Return pixel centres and their 3D samples, independent of UV orientation.
    indices=[];weights=[];ids=[]
    for i,v in enumerate(uv*1024-.5):
        a,b,c=v;u=b-a;w=c-a;det=u[0]*w[1]-u[1]*w[0]
        if abs(det)<1e-8:continue
        l,m=np.ceil(v.min(0)).astype(int);r,s=np.floor(v.max(0)).astype(int)
        if r<l or s<m:continue
        y,x=np.mgrid[m:s+1,l:r+1];p=x-a[0];q=y-a[1]
        e=(p*w[1]-q*w[0])/det;f=(q*u[0]-p*u[1])/det
        ok=(e>=0)&(f>=0)&(e+f<=1)
        if not ok.any():continue
        indices.append((1024*y+x)[ok]);weights.append(np.stack([1-e-f,e,f],2)[ok]);ids.extend([i]*ok.sum())
    B=np.vstack(weights)[:,:,None]
    return np.hstack(indices),np.sum(t[ids]*B,axis=1),unit(np.sum(norm[ids]*B,axis=1)),np.array(ids)
def near(q,p):
    return np.max(q@p[:,:3].T+p[:,3],axis=1)
def sat(x):return np.clip(x,0,1)
def bake():
    parts=make()
    charts=layout(parts)
    rgb=np.zeros((1024*1024,3));mr=np.zeros_like(rgb);h=np.zeros(len(rgb));used=np.zeros(len(rgb),bool)
    planes0={k:planes(v[2]) for k,v in parts.items() if k[0] not in 'SP'}
    for i,(k,levels) in enumerate(parts.items()):
        if k[0] in 'SP' and k not in ('P0_0','S0_0'):continue
        t=levels[0];uv,n=project(t,k,charts,[t.min((0,1)),t.max((0,1))])
        idx,pos,N,faces=raster(t,uv,n)
        used[idx]=True
        q=pos+np.random.default_rng(233+i).random(3)
        if kind(k)=='body':
            sample=texture(stone,q,N,157)
            other=np.full(len(pos),1.);oxidation=other.copy()
            for key,eq in planes0.items():
                if key==k or key=='drop':continue
                lo,hi=parts[key][0].min((0,1)),parts[key][0].max((0,1))
                ok=((pos>lo-.16)&(pos<hi+.16)).all(1)
                if not ok.any():continue
                v=other if key in rocks else oxidation
                v[ok]=np.minimum(v[ok],near(pos[ok],eq))
            # Continuous convex bevel mask from the two nearest supporting planes.
            tri=levels[1]
            a,b,c=tri.transpose(1,0,2);raw=np.cross(b-a,c-a)
            ids=np.argsort(np.linalg.norm(raw,axis=1))[-52:]
            support=unit(raw[ids]);d=np.max(t.reshape(-1,3)@support.T,axis=0)
            unique=np.unique(np.round(support,2),axis=0)
            d=np.max(t.reshape(-1,3)@unique.T,axis=0)
            depth=np.partition(d-pos@unique.T,1,axis=1)[:,1]
            wear=sat((.022-depth)*52)*sat(.74+sample*.24)
            base=np.array([118.,100.,84.])+(i%3-1)*3
            if k=='I':base*=.59
            color=base+sample[:,None]*[6.8,6.4,6.1]+wear[:,None]*[46,40,32]
            oxide=sat((.045-abs(oxidation)+.005*sample)/.027)[:,None]
            color=color*(1-.49*oxide)+oxide*.49*([143,72,37]+sample[:,None]*11)
            color*=1-.56*sat((.102-other)/.115)[:,None]
            rgb[idx]=color;mr[idx]=[255,209,0];h[idx]=sample*2.7+wear*4
        elif kind(k)=='ore':
            s=texture(metal,q,N,112)
            # Silver facet values are authored, with no incident-light vector.
            a,b,c=t.transpose(1,0,2)
            normal=unit(np.cross(b-a,c-a))
            index=np.round(normal*17)@np.array([3.,17.,31.])
            silver=23*np.cos(index[faces]) + 27*sat((s-.12)*.96)
            iron=sat(.095-s*.09+.06*np.sin(pos[:,0]*42+pos[:,1]*16))[:,None]
            color=np.array([127,126,129])+silver[:,None]+s[:,None]*8
            rgb[idx]=color*(1-iron)+iron*([129,75,46]+s[:,None]*9)
            mr[idx]=np.array([255,92,107])+iron*[0,97,-87];h[idx]=s*2
        else:
            s=texture(earth,q,N,281)
            rgb[idx]=np.array([119,72,46])+s[:,None]*[18,13,9]
            mr[idx]=[255,222,0];h[idx]=s*8
    # Extend each projected face only inside its own guard band.
    for x,y,w,v in charts.values():
        gy,gx=np.mgrid[y-4:y+v+4,x-4:x+w+4];id0=gy*1024+gx
        if not used[id0].any():continue
        J=id0[tuple(distance_transform_edt(~used[id0],return_distances=False,return_indices=True))]
        rgb[id0]=rgb[J];mr[id0]=mr[J];h[id0]=h[J]
    y,x=np.gradient(blur(h.reshape(1024,1024),.63))
    normal=127.5+127*unit(np.stack([-x,y,np.full_like(x,12)],2))
    for name,image in [('0',rgb),('n',normal),('mr',mr)]:
        Image.fromarray(np.uint8(np.clip(image.reshape((1024,1024,3)),0,255))).save(out/f'VN1_{name}.jpg',quality=92,optimize=True,subsampling=0)
if __name__=='__main__':bake()
