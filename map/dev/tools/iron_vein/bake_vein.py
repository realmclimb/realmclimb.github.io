from form import *
from scipy.spatial import cKDTree
art=np.asarray(Image.open(out/'ref.jpg').resize((650*2,867),Image.Resampling.LANCZOS)).astype(float)
stone=np.asarray(Image.open(out/'stone.jpg').resize((1300,867),Image.Resampling.LANCZOS)).astype(float)
def patches(a,w,h,seed):
    # Translate the grain of a clean facet, overlapping perimeter samples.
    from scipy.ndimage import gaussian_filter
    y,x=np.indices((h,w));u,v=a.shape[:2]
    rng=np.random.default_rng(seed)
    channels=[]
    for c in a.transpose(2,0,1):
        channels.append(c-gaussian_filter(c,6))
    base=np.stack(channels,2)
    crop=np.zeros((h,w,3))
    for k in range(3):
        i=x+3*np.sin(y*.13)+rng.integers(v)
        j=y+2*np.cos(x*.067)+rng.integers(u)
        crop+=np.stack([map_coordinates(c,[j,i],order=1,mode='grid-wrap') for c in base.transpose(2,0,1)],2)*.54
    a0=a.mean((0,1))
    return crop+a0+blur(rng.normal(size=(h,w)),14)[:,:,None]*350
rock=patches(art[207:260,431:520],1024,1024,23)
ash=patches(art[478:532,275:349],650,530,3)
front=art[388:746,:650].copy()
# Keep only exposed stone, extending the veins down into the buried skirt.
yt,xt=np.indices(front.shape[:2])
bad=(yt>np.interp(xt,[0,40,110,156,205,259,284,366,427,464,495,532,609,650],[274,259,297,326,333,322,317,328,321,266,255,308,324,240]))
bad|=(front[:,:,1]>=front[:,:,0]-6)|(yt<np.interp(xt,*zip(*outline))+3)
bad=blur(bad.astype(float),2.5)[:,:,None]
front=front*(1-bad)+bad*rock[:358,:650]
front*=1-.11*sat((yt-281)/51)[:,:,None]
rock[:358,:650]=front
# Rear cliffs: a second grain source, rim wear and shadow in actual grooves.
rearbase=patches(stone[235:266,296:369],650,530,14)
rearbase=.55*rearbase+.45*ash
for i in range(4):
    q=patches(art[198:253,427:511],650,530,i*17)
    a=sat(noise(27,32+i)[:530,:650]-.55)
    rearbase+=a[:,:,None]*(q-rearbase)*.57
def wear(d):
    return 1-.46*sat(1-d/11)+.30*np.exp(-((d-14)/2)**2)
rearbase*=wear(B[:530,:650])[:,:,None]
crack=abs(B[:530,:650]-10-.8*N[:530,:650])
rearbase+=np.maximum(0,1-crack/1.6)[:,:,None]*[31,24,19]
rearbase*=1+.058*N[:530,:650,None]
rock[480:1010,:650]=rearbase
# Nodes and iron earth from the unmined study.
oretex=art[49:345,77:553].copy()
yy,xx=np.indices(oretex.shape[:2]);grey=oretex[:,:,0]-oretex[:,:,2]
metal=sat((37-grey)/19)*sat((oretex[:,:,1]-53)/31)
rust=patches(art[562:605,1067:1124],476,296,33)*[1.05,.78,.61]
s=sat((sample(sd,xx+77,yy+49)+3)/12)
oretex=oretex*s[:,:,None]+(1-s[:,:,None])*rust
block=np.asarray(Image.fromarray(np.uint8(np.clip(oretex,0,255))).resize((352,247)))
rock[:247,672:]=block
rough=np.zeros_like(rock);rough[:]=[255,214,2]
rough[:247,672:,1]=np.asarray(Image.fromarray(np.uint8(184-metal*76)).resize((352,247)))
rough[:247,672:,2]=np.asarray(Image.fromarray(np.uint8(35+metal*102)).resize((352,247)))
# Silver facets alternate with weathered iron on the pickup.
silver=patches(art[526:560,1112:1165],352,330,6)
rock[672:1002,672:]=silver
rough[672:1002,672:]=[255,104,152]
sideChart=rock[268:628,672:]
sideChart[:]=.6*sideChart+.4*patches(stone[238:267,293:372],352,360,11)
sideChart*=np.array([.90,.87,.84])
sideChart+=4*N[:360,:352,None]
# Weathered rusty edges and a silver-grey main facet on the loose chunk.
yy,xx=np.indices((330,352))
w=sat((np.hypot((xx-199)/154,(yy-108)/117)+.144*N[:330,:352]-.58)*3)
rock[672:1002,672:]=silver*(1-w[:,:,None])+patches(art[562:605,1067:1124],352,330,4)*[1.05,.83,.76]*w[:,:,None]
rough[672:1002,672:,1]+=w*91
rough[672:1002,672:,2]-=w*100
rock[371:459,:650]=patches(art[215:250,440:497],650,88,6)
rgb=np.uint8(np.clip(rock,0,255))
gy,gx=np.gradient(blur(rgb.astype(float)@np.array([.21,.72,.07]),.86))
n=np.stack([-gx,gy,np.full_like(gy,45)],2)
normal=np.uint8(127.5+127*n/np.linalg.norm(n,axis=2,keepdims=True))
for name,im in [('0',rgb),('n',normal),('mr',np.uint8(rough))]:
    Image.fromarray(im).save(out/f'VN1_{name}.jpg',quality=91,optimize=True)
