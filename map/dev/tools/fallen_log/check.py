from pathlib import Path
import numpy as np,json
from PIL import Image
import ctypes as C, subprocess, tempfile
lib=Path(tempfile.mkdtemp())/'raster.so'
subprocess.run(['cc','-O3','-fPIC','-shared',str(Path(__file__).with_name("raster.c")),'-lm','-o',str(lib)],check=True)
draw=C.CDLL(str(lib)).raster
ptr=lambda a:C.c_void_p(a.ctypes.data)
tex={}
from scipy.spatial import cKDTree
from scipy.ndimage import binary_erosion
out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/fallen_log'
def load(name):
    m=json.loads((out/(name+'.json')).read_text());raw=(out/(name+'.bin')).read_bytes()
    def data(i):
        a=m['accessors'][i];v=m['bufferViews'][a['bufferView']]
        return np.frombuffer(raw,'<i2' if a['componentType']==5122 else '<u2',v['byteLength']//2,v['byteOffset']).reshape(a['count'],-1)
    tri=[]
    for k,M in enumerate(m['meshes']):
        p=M['primitives'][0]
        xyz=data(p['attributes']['POSITION'])[:,:3]*m['nodes'][k]['scale']
        tri.append(xyz[data(p['indices']).reshape(-1,3)])
    full=np.concatenate(tri)
    parts={key:tri[0][a:b] for key,(a,b) in m['meshes'][0]['extras']['parts'].items()}
    uv=np.full((len(full),3,2),-1.)
    uv[len(tri[0]):]=data(p['attributes']['TEXCOORD_0'])[data(p['indices']).reshape(-1,3)]*(512/65535)
    tex[id(full)]=uv
    return full,parts
def section(tri,x):
    a=tri.reshape(-1,3);b=np.roll(tri,1,axis=1).reshape(-1,3)
    k=(a[:,0]<=x)&(b[:,0]>=x)&(a[:,0]!=b[:,0])
    return a[k]+(b[k]-a[k])*((x-a[k,0])/(b[k,0]-a[k,0]))[:,None]
def rnd(v):return np.round(v,4).tolist()
def walk(t):
    # Exact clipping to the playable rectangle in XZ.
    q=t[(t[:,:,1].max(1)>-.06)&(t[:,:,2].min(1)<1.301)&(t[:,:,2].max(1)>-1.301)]
    heights=[]
    for tri in q:
        loop=list(tri)
        for j,limit in [(0,22),(2,1.30)]:
            for s in (-1,1):
                L=[]
                for a,b in zip(loop,loop[1:]+loop[:1]):
                    if s*a[j]<=limit:L.append(a)
                    if (s*a[j]<=limit)!=(s*b[j]<=limit):
                        L.append(a+(b-a)*((s*limit-a[j])/(b[j]-a[j])))
                loop=L
        heights+=loop
    p=np.array(heights)
    return rnd(p[p[:,1].argmax()])
def boundary(t,d):
    a,b=np.deg2rad(d)
    axes=np.array([[np.cos(a),0,-np.sin(a)],[-np.sin(a)*np.sin(b),np.cos(b),-np.cos(a)*np.sin(b)]])
    v=t@axes.T*100+3000
    lo=np.floor(v.min((0,1))).astype(int)-3
    hi=np.ceil(v.max((0,1))).astype(int)+3
    M=np.zeros(tuple((hi-lo)[::-1]),np.uint8)
    coords=np.ascontiguousarray(v-lo)
    draw(ptr(coords),len(v),M.shape[1],M.shape[0],ptr(M),ptr(tex[id(t)]),ptr(alpha))
    return np.argwhere(M&~binary_erosion(M))[:,::-1]+lo
alpha=np.ascontiguousarray(np.array(Image.open(out/'LOG1_1.png'))[:,:,3])
def split_metrics(tri,name):
    # Cross section fan, six trail boards, fifteen shards, returned bark.
    fan,cuts={'LOG1':(29,11),'LOG1m':(17,3),'LOG1f':(13,1)}[name]
    pieces=tri[fan:-50].reshape(21,6*cuts+4,3,3)
    lengths=np.ptp(pieces[:,:,:,0],axis=(1,2))
    assert .3 <= np.ptp(lengths[:6]) <= .9
    assert lengths[6:].min()>=1.2 and lengths[6:].max()<=3.001
    assert np.argmax(lengths)>=16
    sizes=[]; intervals=[]
    for p in pieces[6:]:
        vertices=p.reshape(-1,3)
        heel=vertices[vertices[:,0]==vertices[:,0].min()]
        width=np.ptp(heel[:,2])
        H=np.ptp(heel[heel[:,2]==heel[:,2].min(),1])
        assert .45<=width<=.70 and .12<=H<=.20
        sizes.append((width,H))
        intervals.append((heel[:,1].min(),heel[:,1].max()))
    I=np.array(intervals)
    gaps=I[:-5,0]-I[5:,1]
    assert gaps.min()>=.25 and gaps.max()<=.4
    return dict(boardLengths=rnd(lengths[:6]),shardLengths=rnd(lengths[6:].reshape(3,5)),widthThickness=rnd(sizes),heelClearance=rnd(gaps))

def run():
    record={};cache=[]
    images=[out/i for i in ('LOG1_0.jpg','LOG1_n.jpg','LOG1_1.png')]
    record['textures']={i.name:[*Image.open(i).size,i.stat().st_size] for i in images}
    assert sum(i.stat().st_size for i in images)<2500000
    for name in ['LOG1','LOG1m','LOG1f']:
        t,p=load(name);cache.append(t)
        barrel=p['body']
        path=barrel[((abs(barrel[:,:,1])<.05)&(abs(barrel[:,:,2])<1.301)).all(axis=1)]
        assert len(path)==dict(LOG1=1400,LOG1m=224,LOG1f=14)[name]
        assert np.ptp(path[:,:,1])<=.06 and np.ptp(path[:,:,2])>=2.60
        assert len(t)<=dict(LOG1=60000,LOG1m=14000,LOG1f=2000)[name]
        assert (np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1)>0).all()
        assert walk(t)[1]<=.03 and abs(p['stubs'][:,:,2]).min()>=1.1
        assert abs(p['stubs'][:,:,0]).max()<20 and abs(t[-24:,:,0]).max()<20
        print(name,len(t),rnd(t.min((0,1))),rnd(t.max((0,1))),walk(t),flush=True)
        for k,v in p.items():
            if v[:,:,1].max()>.06 and abs(v[:,:,2]).min()<1.31:
                try:print(k,walk(v))
                except (IndexError,ValueError):pass
        record[name]=dict(triangles=len(t),bounds=[rnd(t.min((0,1))),rnd(t.max((0,1)))],highestInLane=walk(t),trailMinMax=rnd([path[:,:,1].min(),path[:,:,1].max()]),stubMinZ=float(abs(p['stubs'][:,:,2]).min()))
        record[name]['split']=split_metrics(p['split'],name)
        r=p['root'].reshape(-1,3)
        extension=float(r[:,0].max()+22)
        assert 5<=extension<=8
        lip=barrel.reshape(-1,3)
        lip=lip[(np.abs(lip[:,2])>1.303)&(lip[:,1]>.03)]
        peaks=[lip[lip[:,0]==x,1].max() for x in np.unique(lip[:,0])]
        assert max(peaks)<=.121
        if name=='LOG1':assert min(peaks)>=.049
        record[name].update(rootExtentFromEnd=round(extension,4),rimPeakRange=rnd([min(peaks),max(peaks)]),splitLaneMax=None if p['split'][:,:,0].min()>22 else walk(p['split']))
        if name=='LOG1':
            boxes=[]
            # Split above-path sectors at the end of the playable slab.
            R=p['root']
            sector=np.floor((np.arctan2(R[:,:,2].mean(1),R[:,:,1].mean(1)+1.9)%(2*np.pi))*7/(2*np.pi)).astype(int)
            shoulder=R[:,:,0].max(1)>-22
            sector[shoulder & (R[:,:,1].max(1)>-.12)]=7+(R[shoulder & (R[:,:,1].max(1)>-.12),0,2]>0)
            sector[shoulder & (R[:,:,1].max(1)<=-.12)]=9
            for i in range(10):
                root=R[sector==i].reshape(-1,3)
                if len(root):boxes.append(dict(min=rnd(root.min(0)),max=rnd(root.max(0))))
            assert 6<=len(boxes)<=10
            slices=[]
            for x in range(-22,23,2):
                q=section(barrel,np.clip(x,barrel[:,:,0].min()+.0001,barrel[:,:,0].max()-.0001))
                slices.append(dict(x=x,left=round(q[:,2].min(),4),right=round(q[:,2].max(),4),top=round(section(path,np.clip(x,path[:,:,0].min()+.0001,path[:,:,0].max()-.0001))[:,1].max(),4),rimTop=round(q[:,1].max(),4),bottom=round(q[:,1].min(),4)))
            (out/'collision.json').write_text(json.dumps(dict(unit='m',axis='X',up='Y',leftAxis='-Z',lane=[-1.3,1.3],barrel=slices,rootAABB=boxes),indent=2))
    def distance(a,b):return max(cKDTree(a).query(b)[0].max(),cKDTree(b).query(a)[0].max())
    results={}
    for d in [(a,b) for a in range(0,180,30) for b in (0,30,-30)]+[(0,90)]:
        B=[boundary(t,d) for t in cache]
        results[str(d)]=[round(float(distance(B[0],v)),3) for v in B[1:]]
    print(results)
    assert (np.max(list(results.values()),axis=0)<=[15,30]).all()
    record['boundaryCm']=results
    (out/'check.json').write_text(json.dumps(record,indent=2))
if __name__=='__main__':run()
