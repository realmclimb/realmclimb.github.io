"""Iron vein in metres. Pattern coordinates correspond to a 650px wide study."""
from pathlib import Path
import numpy as np,fast_simplification as fs
from scipy.ndimage import distance_transform_edt as edt,gaussian_filter as blur,map_coordinates
from scipy.spatial import ConvexHull
from PIL import Image,ImageDraw
out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/iron_vein'
cache=Path('/tmp/vn1');cache.mkdir(exist_ok=True)
def masks(paths,shape=(540,660),width=0):
    im=Image.new('L',shape[::-1])
    for pts in paths:
        if width:ImageDraw.Draw(im).line(pts,fill=1,width=width)
        else:ImageDraw.Draw(im).polygon(pts,fill=1)
    return np.asarray(im)>0
def sample(a,x,y):
    return map_coordinates(a,[y,x],order=1,mode='nearest')
def sat(a):return np.clip(a,0,1)
def noise(s,seed=1):
    n=blur(np.random.default_rng(seed).normal(size=(540,660)),s)
    return n/n.std()
# Upper arris, side clefts, and cuts traced from the empty state.
outline=[(15,344),(21,288),(45,232),(59,218),(64,195),(112,162),(146,154),(180,131),(207,137),(229,111),(270,57),(296,45),(323,43),(352,27),(401,16),(471,65),(497,105),(539,111),(561,142),(590,162),(612,211),(618,249),(635,278),(645,344)]
channel=[(91,184),(134,171),(175,146),(212,149),(227,190),(251,211),(279,210),(317,184),(354,174),(374,146),(390,87),(423,67),(464,70),(489,99),(533,118),(535,135),(477,150),(429,156),(392,176),(363,224),(378,252),(409,278),(447,314),(382,332),(305,337),(269,314),(240,277),(224,243),(197,228),(168,224),(132,216)]
# Recess depth is specified against the uncut inclined face.
Y,X=np.indices((540,660))
inside=masks([channel])
sd=edt(inside)-edt(~inside)
N=noise(8)*.68+.23*noise(2,6)
edge=sd+1.62*N
pit=sat((edge+6)/18)
seams=[[(48,215),(99,192),(164,213)],[(222,134),(225,184),(241,210)],[(241,260),(217,282),(171,301),(136,351)],[(215,285),(251,297),(282,341)],[(542,119),(512,139),(479,151)],[(592,169),(567,193),(549,257),(517,281),(490,344)],[(635,312),(573,292),(530,311),(511,351)],[(350,355),(383,324),(444,316),(486,348)],[(86,349),(103,325),(145,328)]]
rear=[[(37,251),(129,236),(187,180),(207,131)],[(128,236),(162,279),(137,381)],[(179,189),(254,204),(337,131),(356,38)],[(252,204),(288,280),(389,262),(461,189),(526,159),(562,128)],[(290,275),(253,349)],[(462,191),(521,286),(612,257)],[(524,287),(477,361)],[(386,265),(403,336),(470,382)]]
def joints(lines):
    d=edt(~masks(lines,width=2))
    return np.maximum(0,d+1.1*N)
D=joints(seams);B=joints(rear)
def datum(y):return .69+.00186*(np.minimum(y,345)-345)
def relief(x,y,back):
    d=sample(B if back else D,x,y)
    n=sample(N,x,y)
    cut=.155*sat(1-d/12)+.027*sat(1-d/37)
    facets=.010*n+.028*np.abs(np.sin(.016*x+.023*y))-.04*sat((y-420)/95)
    if back:
        return -.82+.00177*(345-np.minimum(y,345))+cut-facets
    s=sample(pit,x,y)
    # The broad arris to the left of the upper deposit remains forward
    # of the ore, so the side silhouette belongs to the permanent rock.
    arris=.146*sat(1-abs(x-308)/83)*sat((255-y)/57)
    return datum(y)+(.056+facets-cut+arris)*(1-s)-s*(.211-.009*n)
def cloth(cols=190,rows=156):
    # A closed folded envelope. The two sides have independent ridge networks.
    u,v=np.meshgrid(np.linspace(0,1,cols),np.linspace(0,1,rows))
    x=15+630*u
    top=np.interp(x,*zip(*outline))
    y=top+(514-top)*v
    x+=.72*np.sin(y*.067+x*.15)*np.sin(u*np.pi)
    def strip(b):
        z=relief(x,y,b)
        fromtop=(y-top)*.0047
        border=np.minimum.reduce([(x-15)*.005,(645-x)*.005,fromtop])
        outer=.65+.35*sat(border/.15)
        z=z*outer if b else z*outer-.083*sat(1-border/.07)
        z+=(-.103 if b else .14*(1-sample(pit,x,y)))*sat((y-250)/102)*np.maximum(0,np.cos((x-261)*.019))
        return np.stack([(x-330)*3.2/630,(345-y)*1.55/329,z],2).reshape(-1,3)
    front,back=strip(False),strip(True)
    # The crest is narrow. Tuck both sides toward the summit.
    back[:,2]=np.minimum(back[:,2],front[:,2]-.17)
    n=len(front)
    i=np.arange(n).reshape(u.shape)
    a,b,c,d=[r.ravel() for r in [i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]]]
    F=np.vstack([np.stack([a,b,c],1),np.stack([c,d,a],1)])
    loop=np.r_[i[0],i[1:,-1],i[-1,-2::-1],i[-2:0:-1,0]]
    j=np.roll(loop,-1)
    faces=np.vstack([F,n+F[:,::-1],np.stack([loop,j,j+n],1),np.stack([j+n,loop+n,loop],1)])
    # Broken shoulders span the depth, including the buried return.
    points=[front,back];faces=[F,n+F[:,::-1]]
    last=loop
    for k in range(1,10):
        t=k/10;row=front[loop]*(1-t)+back[loop]*t
        w=np.sin(np.pi*t)
        ix=np.arange(len(row))
        row[:,0]+=w*(.090*row[:,0]+.019*np.sin(ix*.14+k*.46)+.012*np.cos(ix*.37-k*.36))
        row[:,1]+=w*(.065*np.sign(row[:,1]+.12)+.032*np.sin(ix*.22+k*.39))
        row[:,2]+=.014*np.sin(ix*.31+k)
        # Sharp incisions continuing around both exposed sides.
        lateral=np.abs(row[:,0])>1.25
        gap=np.minimum(abs(row[:,1]-.38+.24*row[:,2]),abs(row[:,2]+.15-.47*row[:,1]))
        row[lateral,0]-=np.sign(row[lateral,0])*.125*sat(1-gap[lateral]/.12)
        new=sum(map(len,points))+ix;points.append(row)
        faces.extend([np.stack([last,np.roll(last,-1),np.roll(new,-1)],1),np.stack([np.roll(new,-1),new,last],1)])
        last=new
    faces.extend([np.stack([last,np.roll(last,-1),j+n],1),np.stack([j+n,loop+n,last],1)])
    return np.vstack(points),np.vstack(faces)
sites=[(180,196),(322,277),(340,194),(434,118),(501,117),(391,149),(264,239),(136,187),(388,292)]
def nodules():
    # Polygonal hulls with a broad silver face and a ring of iron oxide.
    rocks=[(180,196,53,23,.085),(322,277,73,51,.108),(340,194,38,19,.077),
           (434,118,63,48,.098),(501,117,26,19,.074),(391,149,31,25,.081),
           (264,239,40,22,.073),(136,187,29,15,.064),(388,292,27,17,.075)]
    blocks=[]
    for i,(x,y,w,h,peak) in enumerate(rocks):
        rng=np.random.default_rng(172+i)
        pts=[]
        for radius,z in [(1.,-.11),(.97,-.018),(.82,.042),(.57,peak*.84),(.24,peak)]:
            for a in np.arange(16)*np.pi/8+rng.uniform(-.17,.17):
                R=radius*rng.uniform(.93,1.035)
                u,v=R*np.cos(a)*w,R*np.sin(a)*h
                t=[.2,.61,-.42,-.37,.47,-.3,.5,.07,.46][i]
                U=x+u*np.cos(t)-v*np.sin(t);V=y+u*np.sin(t)+v*np.cos(t)
                pts.append([(U-330)*3.2/630,(345-V)*1.55/329,datum(V)+z+rng.uniform(-.008,.004)])
        p=np.array(pts);hull=ConvexHull(p)
        f=hull.simplices.copy();a,b,c=p[f].transpose(1,0,2)
        flip=(np.cross(b-a,c-a)*hull.equations[:,:3]).sum(1)<0
        f[flip]=f[flip,::-1]
        blocks.append((p,f))
    return blocks
def ore():
    # Closed seam plug sampled independently from the surrounding rock.
    x,y=np.meshgrid(np.arange(75,550,3),np.arange(60,346,3))
    s=sample(edge,x,y)
    idx=np.arange(x.size).reshape(x.shape)
    a,b,c,d=[r.ravel() for r in [idx[:-1,:-1],idx[1:,:-1],idx[1:,1:],idx[:-1,1:]]]
    f=np.vstack([np.stack([a,b,c],1),np.stack([c,d,a],1)])
    f=f[s.ravel()[f].min(1)>-3]
    xy=np.stack([(x-330)*3.2/630,(345-y)*1.55/329],2).reshape(-1,2)
    z=datum(y)+.013*sample(N,x,y)+.019*sat(s/14)
    p=np.vstack([np.c_[xy,z.ravel()],np.c_[xy,z.ravel()-.27]])
    edges=np.vstack([f[:,[j,(j+1)%3]] for j in range(3)])
    _,ix,num=np.unique(np.sort(edges,1),axis=0,return_index=True,return_counts=True)
    a,b=edges[ix[num==1]].T;n=x.size
    f=np.vstack([f,n+f[:,::-1],np.stack([b,a,a+n],1),np.stack([a+n,b+n,b],1)])
    used,k=np.unique(f,return_inverse=True)
    return [(p[used],k.reshape(-1,3))]+nodules()
