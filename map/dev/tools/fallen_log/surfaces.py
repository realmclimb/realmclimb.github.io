"""Patch quilting in the original sRGB values, without reflections."""
from pathlib import Path
from functools import lru_cache
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

out=Path(__file__).resolve().parents[2]/'docs/weapon_refs/fallen_log'
source=Image.open(out/'surface.jpg').convert('RGB')
assert source.size==(1254,1254)
def block(col,row):
    x,y=627*col,627*row
    return np.asarray(source.crop((x+6,y+6,x+621,y+621)))
bark,root,split,moss=[block(*p) for p in [(0,0),(1,0),(0,1),(1,1)]]
# The wood runs vertically in the source.
bark,root,split=[np.rot90(im,1) for im in (bark,root,split)]
moss=np.clip(np.rint(moss*1.25),0,255).astype(np.uint8)
def read(im,x,y,wrap=False):
    return np.stack([map_coordinates(c,[y,x],order=1,mode='grid-wrap' if wrap else 'nearest') for c in im.transpose(2,0,1)],-1)
def fit(im,w,h):
    return np.asarray(Image.fromarray(im).resize((w,h),Image.Resampling.LANCZOS))

def seam(left,right):
    """Find the minimum summed squared RGB error with a one-pixel step."""
    cost=((left.astype('f')-right)**2).sum(2)
    H,W=cost.shape
    back=np.zeros((H,W),np.int8)
    pad=np.empty(W+2);pad[0]=pad[-1]=np.inf
    for y in range(1,H):
        pad[1:-1]=cost[y-1]
        c=np.stack((pad[:-2],pad[1:-1],pad[2:]))
        back[y]=c.argmin(0)-1
        cost[y]+=c.min(0)
    path=np.empty(H,int);path[-1]=cost[-1].argmin()
    for y in range(H-1,0,-1):path[y-1]=path[y]+back[y,path[y]]
    return np.where((np.arange(W)<path[:,None])[:,:,None],left,right)
def loop(im,overlap):
    return np.concatenate([seam(im[:,-overlap:],im[:,:overlap]),im[:,overlap:-overlap]],1)
def quilt(im,W,H,sx,sy,seed):
    """sx,sy are pixels per metre. Independent, rotated-free texture samples."""
    rng=np.random.default_rng(seed)
    # Cyclic phase shifts let each swatch meet a different neighbouring patch.
    swatch=loop(loop(im,76).transpose(1,0,2),76).transpose(1,0,2)
    ox,oy=int(.42*sx),int(.42*sy)
    canvas=np.empty((H+3*int(sy),W+3*int(sx),3),np.uint8)
    y=0
    while y<H:
        h=round(rng.uniform(2.2,2.6)*sy)
        x=0
        while x<W:
            w=round(rng.uniform(2.2,2.6)*sx)
            patch=np.roll(swatch,rng.integers(0,swatch.shape[:2]),axis=(0,1))
            t=fit(patch,w,h).copy()
            if x:t[:,:ox]=seam(canvas[y:y+h,x:x+ox],t[:,:ox])
            if y:t[:oy]=seam(canvas[y:y+oy,x:x+w].transpose(1,0,2),t[:oy].transpose(1,0,2)).transpose(1,0,2)
            canvas[y:y+h,x:x+w]=t
            x+=w-ox
        y+=h-oy
    return canvas[:H,:W]
@lru_cache(None)
def skin():
    # Clean scales from below the scar, then reintroduce seven irregular
    # exfoliated islands from the original grey patch with feathered edges.
    clean=bark[237:].copy()
    clean[185:,:196]=bark[237:430,190:386]
    clean[185:225,:196]=seam(bark[422:462,:196].transpose(1,0,2),clean[185:225,:196].transpose(1,0,2)).transpose(1,0,2)
    clean[185:,152:196]=seam(clean[185:,152:196],bark[422:,152:196])
    base=quilt(clean,2048,448,2000/44*1.69,420/10.7*2.71,177)
    scar=bark[:236,270:]
    yy,xx=np.indices(scar.shape[:2])
    alpha=np.clip((height(scar)-66)/29,0,1)*np.clip((49-(scar[:,:,0].astype(float)-scar[:,:,1]))/10,0,1)
    alpha=gaussian_filter(alpha,3)*np.clip(np.minimum.reduce([xx,344-xx,yy,235-yy])/23,0,1)
    for x,y,w in [(183,39,142),(376,330,82),(728,65,109),(972,332,172),(1170,202,118),(1520,32,74),(1750,359,127)]:
        h=round(w*.55)
        a=fit(np.uint8(255*alpha),w,h)[:,:,None]/255
        patch=base[y:y+h,x:x+w]
        patch[:]=patch*(1-a)+fit(scar,w,h)*a
    return base
@lru_cache(None)
def cambium():return quilt(root,1536,768,134,134,62)
def height(rgb):
    return rgb.astype('f')@np.array([.2126,.7152,.0722],'f')
def gradients(rgb):
    y,x=np.gradient(gaussian_filter(height(rgb),.88))
    return np.stack((-x,y),-1)/48.
