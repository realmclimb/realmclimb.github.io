from form import *
import json
def small(k,l):
    return (l==2 and k[0] in 'PS') or (l==1 and k[0]=='P')
def kind(k):
    return 'body' if k in rocks else 'ore' if k[0] in 'NP' or k=='drop' else 'sand'
def group(k):
    if k[0] in 'PS':return k[0]
    return k
def layout(parts):
    # One cuboid projection per rock; give the front faces more texels.
    rects=[]
    for k,ts in parts.items():
        if group(k)!=k:continue
        dim=np.ptp(ts[0],axis=(0,1))
        for face in range(6):
            i=face%3
            factor=(1.26 if face==2 else .90 if face==1 else .78)
            if k[0] in 'NR' or k=='drop':factor*=1.96 if k!='drop' else 3.9
            rects.append((k,face,dim[(i+1)%3]*factor,dim[(i+2)%3]*factor))
    for k in ('P','S'):rects.append((k,0,.41,.41))
    for scale in range(120,40,-2):
        skyline=np.zeros(1024,int);locations={}
        for k,face,u,v in sorted(rects,key=lambda r:-r[3]):
            w,h=max(14,int(u*scale))+8,max(14,int(v*scale))+8
            heights=np.lib.stride_tricks.sliding_window_view(skyline,w).max(1)
            x=heights.argmin();y=heights[x]
            if y+h>1024:break
            skyline[x:x+w]=y+h
            locations[k,face]=np.array([x+4,y+4,w-8,h-8])
        else:return locations
    raise RuntimeError('atlas overflow')
def project(t,k,charts,box):
    a,b,c=t.transpose(1,0,2)
    raw=np.cross(b-a,c-a)
    norm=unit(raw)
    axis=abs(norm).argmax(1)
    j=np.arange(len(t))
    face=axis+(norm[j,axis]<0)*3
    if k[0] in 'SP':face[:]=0
    r=np.array([charts[group(k),i] for i in face])
    q=np.clip((t-box[0])/(box[1]-box[0]),0,1)
    uv=np.stack([q[j,:,(axis+1)%3],1-q[j,:,(axis+2)%3]],2)
    uv=(r[:,None,:2]+uv*r[:,None,2:])/1024
    # Area-weighted corner normals across the two bevel bands only.
    n=np.repeat(norm[:,None,:],3,axis=1)
    if k in rocks and len(t)>120:
        points,ids=np.unique(t.reshape(-1,3),axis=0,return_inverse=True)
        total=np.zeros_like(points)
        np.add.at(total,ids,np.repeat(raw/np.maximum(np.linalg.norm(raw,axis=1,keepdims=True),1e-10)**.28,3,axis=0))
        n=unit(.14*n+.86*unit(total)[ids].reshape(t.shape))
    return uv,n
def make():
    parts=assemble()
    charts=layout(parts)
    for l,suffix in enumerate(('','m','f')):
        for name,keys in [('VN1',list(rocks)),('VN1o',[k for k in parts if k not in rocks and k!='drop']),('VN1p',['drop'])]:
            if suffix and name=='VN1p':continue
            geom=[];st=[];ns=[];spans={}
            for k in keys:
                if small(k,l):continue
                t=parts[k][l];base=parts[k][0]
                uv,n=project(t,k,charts,[base.min((0,1)),base.max((0,1))])
                spans[k]=[sum(map(len,geom)),len(t)]
                geom.append(t);st.append(uv);ns.append(n)
            p=np.rint(np.vstack(geom)*10000).astype('<i2')
            print(name+suffix,len(p))
            np.savez(cache/(name+suffix+'.npz'),p=p,uv=np.vstack(st),norm=np.vstack(ns),spans=json.dumps(spans))
    return parts
if __name__=='__main__':make()
