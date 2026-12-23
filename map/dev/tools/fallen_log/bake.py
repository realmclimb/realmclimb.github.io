from crown import *
import subprocess,ctypes as C
subprocess.run(['cc','-O3','-fPIC','-shared',str(Path(__file__).with_name('project.c')),'-o',str(tmp/'project.so')],check=True)
draw=C.CDLL(str(tmp/'project.so')).project
ptr=lambda a:C.c_void_p(a.ctypes.data)
data=np.load(tmp/'high.npz')
P,F,H,V,G=[data[k] for k in ['p','f','n','value','grain']]
from transition import shape
from surfaces import cambium,skin,read,fit,moss,gradients
def transport(curve):
    tangent=normalize(np.gradient(curve,axis=0))
    first=np.eye(3)[np.argmin(abs(tangent[0]))]
    frame=[first]
    for n in tangent:
        frame.append(normalize(frame[-1]-n*np.dot(frame[-1],n)))
    return tangent,np.array(frame[1:])

def wood(points,normals):
    # Assign a longitudinal coordinate and a circumferential coordinate to
    # every sample. Preserve the UV flow through turns by parallel transport.
    x,y,z=points.T
    color=np.zeros_like(points)
    best=np.full(len(x),np.inf)
    curves=[]
    for i,(path,radius) in enumerate(skeleton()):
        line=shape(path*[-1,1,1]+[-22,-1.9,0])
        dist,k=cKDTree(line).query(points,workers=3)
        score=abs(dist-radius[k])+.06*dist
        ok=score<best
        best[ok]=score[ok]
        curves.append(line)
        if not i:ids=np.zeros(len(x),int)
        ids[ok]=i
    for i,line in enumerate(curves):
        use=ids==i
        if not use.any():continue
        D,U=transport(line);V=np.cross(D,U)
        arc=np.r_[0,np.cumsum(np.linalg.norm(np.diff(line,axis=0),axis=1))]
        _,k=cKDTree(line).query(points[use])
        rel=points[use]-line[k]
        dot=lambda v:(rel*v[k]).sum(1)
        s=arc[k]+dot(D)
        theta=np.arctan2(dot(V),dot(U))
        # Project the tangent plane around the root, keeping knots unmirrored.
        v=(theta+np.pi)*58+37*i
        u=s*133+193*i
        color[use]=read(cambium(),u,v,True)
    # Match the body coordinates on the receding buttress instead of adding a tint.
    r=1.725-.175*x/22
    a=np.arctan2(z,y+r)%(2*np.pi)
    model=np.arctan2([1.30,.887*1.75,.997*1.75,.94*1.75,.61*1.75,0.],[1.75,1.19,.07,-.91,-1.49,-1.75])
    band=np.interp(np.minimum(a,2*np.pi-a),model,np.arange(6))
    row=10+42*np.where(a<np.pi,band,10-band)
    bark=read(skin(),24+(x+22)*2000/44,row)
    fade=np.clip((x+22.85+.33*np.sin(5*a))/5.2,0,1)[:,None]
    color=color*(1-fade)+bark*fade
    growth=np.clip((y+.46)*.83+.32*np.cos(3.7*x+z)+.22*np.sin(z*5)-.25,0,1)*np.clip(normals[:,1]*1.5,0,1)
    leafy=read(fit(moss,259,259),x*100,z*100,True)
    # Tangent projection at the ends of the skeletal curves can leave a
    # rectangular streak in the recess. Wrap that wall around the bore.
    radius=np.hypot(y+1.9,z)
    cavity=np.clip((2.06-radius)/.84,0,1)*np.clip((x+25.62)/1.44,0,1)*np.clip((-x-17)/2,0,1)
    wall=read(cambium(),(x+28)*139,372+np.arctan2(z,y+1.9)*103,True)
    color+=cavity[:,None]*(wall-color)
    return (color*(1-growth[:,None])+leafy*growth[:,None])*(1-.69*cavity[:,None])

# Transform the high-poly normal field with the inverse transpose of the
# deformation. Large ridges are retained, no baked lighting in the albedo.
jac=np.stack([(shape(P+e*.001)-shape(P-e*.001))/.002 for e in np.eye(3)],axis=1)
H=normalize(np.linalg.solve(jac,H[...,None])[...,0])
Pworld=shape(P)
tree=cKDTree(Pworld)

def bake(level,count):
    # Weight projected error by axis before quadric decimation.
    scale=np.random.default_rng([14,29,0][level]).uniform(.86,1.16,3) if level<2 else np.ones(3)
    p,f=fs.simplify(P*scale,F.copy(),target_count=count,agg=[8,7,5][level])
    p=p/scale
    if not level:
        # Preserve the narrow negative space between two lower forks.
        for loc,delta in [((-26.466,-2.974,-.124),(-.045,.045,0)),
                          ((-25.55,-4.488,-1.297),(0,.099,-.026)),
                          ((-26.069,-3.004,.574),(-.03,-.063,0))]:
            idx=np.linalg.norm(p-loc,axis=1).argmin()
            assert np.linalg.norm(p[idx]-loc)<.01
            p[idx]+=delta
    q=np.rint(p[f]*32767/27.1)
    f=f[np.any(np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0])!=0,axis=1)]
    print(level,len(f),flush=True)
    atlas=xatlas.Atlas()
    atlas.add_mesh(p.astype('f'),f.astype('i'))
    opt=xatlas.PackOptions();opt.resolution=1024;opt.padding=4
    atlas.generate(pack_options=opt)
    vm,ix,st=atlas[0]
    a=np.ascontiguousarray(p[vm[ix]])
    uv=np.ascontiguousarray(st[ix],dtype=float)
    np.savez(tmp/f'root{level}.npz',p=a,uv=uv)
    a=shape(a);p=shape(p)
    ab=a[:,1]-a[:,0];ac=a[:,2]-a[:,0]
    norm=np.zeros_like(p)
    for j in range(3):np.add.at(norm,vm[ix[:,j]],np.cross(ab,ac))
    norm=normalize(norm)
    u=uv[:,1]-uv[:,0];v=uv[:,2]-uv[:,0]
    sign=np.sign(u[:,0]*v[:,1]-v[:,0]*u[:,1])
    tan=normalize(ab*v[:,1:]-ac*u[:,1:])*sign[:,None]
    ids=np.full((1024,1024),-1,np.int32);weights=np.zeros((1024,1024,3))
    draw(ptr(uv),len(f),ptr(ids),ptr(weights))
    valid=ids>=0
    I=ids[valid];b=weights[valid,:,None]
    xyz=(b*a[I]).sum(1)
    N=normalize((b*norm[vm[ix[I]]]).sum(1))
    T=normalize(tan[I]-N*(N*tan[I]).sum(1,keepdims=True));B=np.cross(N,T)*sign[I,None]
    dist,k=tree.query(xyz,4,workers=4)
    weight=1/(.00025+dist**2);weight/=weight.sum(1,keepdims=True)
    nh=normalize((weight[:,:,None]*H[k]).sum(1))
    local=np.stack([(nh*t).sum(1) for t in (T,B,N)],1)
    local[:,2]=np.maximum(local[:,2],.2)
    col=wood(xyz,nh)
    dilate=distance_transform_edt(~valid,return_indices=True,return_distances=False)
    rgb=np.zeros((1024,1024,3),np.uint8)
    rgb[valid]=np.clip(col,0,255)
    rgb=rgb[tuple(dilate)]
    local[:,:2]+=gradients(rgb)[valid]*.70
    normals=np.zeros_like(rgb)
    normals[valid]=127.5+127*normalize(local)
    for key,dst in [('albedo',rgb),('normal',normals[tuple(dilate)])]:
        Image.fromarray(dst).save(tmp/f'{key}{level}.png')
if __name__=='__main__':
    import sys
    for l in map(int,sys.argv[1:] or [0,1,2]):bake(l,[1026,7720,30700][l])
