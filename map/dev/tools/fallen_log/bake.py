from crown import *
import subprocess,ctypes as C
subprocess.run(['cc','-O3','-fPIC','-shared',str(Path(__file__).with_name('project.c')),'-o',str(tmp/'project.so')],check=True)
draw=C.CDLL(str(tmp/'project.so')).project
ptr=lambda a:C.c_void_p(a.ctypes.data)
data=np.load(tmp/'high.npz')
P,F,H,V,G=[data[k] for k in ['p','f','n','value','grain']]
tree=cKDTree(P)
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
    val=(weight*V[k]).sum(1)
    grain=np.angle((weight*np.exp(1j*G[k])).sum(1))
    x,y,z=xyz.T
    val+=4*np.sin(grain*3+.7*x)+3*np.cos(grain*4+y)+3*np.sin(41*x+33*y+46*z)
    # narrow grain checks aligned to the high-poly skeleton
    phase=grain*2+.71*np.sin(grain+x*.51)
    val+=10*np.cos(phase)-19*np.exp(-np.abs(np.sin(phase*.5))*7)+6*np.sin(phase*4)
    val+=np.clip((-x-24)*.56,0,1)*np.clip((z+1)*.4,0,1)*15
    col=val[:,None]*[1.03,.703,.49]+[0,1,3]
    moss=np.clip((y+.58)*.62+.34*np.sin(4*x+z)+.18*np.cos(8*z)-.28,0,1)*np.clip(nh[:,1]*1.6,0,1)
    col=col*(1-moss[:,None])+val[:,None]*[.81,.92,.19]*moss[:,None]
    dilate=distance_transform_edt(~valid,return_indices=True,return_distances=False)
    for key,values in [('albedo',col),('normal',127.5+127*normalize(local))]:
        dst=np.zeros((1024,1024,3),np.uint8)
        dst[valid]=np.clip(values,0,255)
        Image.fromarray(dst[tuple(dilate)]).save(tmp/f'{key}{level}.png')
if __name__=='__main__':
    import sys
    for l in map(int,sys.argv[1:] or [0,1,2]):bake(l,[1026,7720,30700][l])
