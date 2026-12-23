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
def bake():
    make()
    rgb=np.zeros((1024,1024,3));mr=np.zeros_like(rgb);height=np.zeros((1024,1024))
    for name,tex,base,amp,props in [
      ('body',stone,[118,100,84],9,[255,210,0]),
      ('ore',metal,[160,159,161],13,[255,85,123]),
      ('sand',earth,[118,68,41],16,[255,234,0])]:
        x,y,w=regions[name]
        window=np.s_[y-5:y+w+5,x-5:x+w+5]
        a,b=np.mgrid[:w+10,:w+10]
        s=map_coordinates(tex,[a,b],order=1,mode='grid-wrap')
        s+=.55*map_coordinates(tex,[a*.51-b*.46,b*.51+a*.46],order=1,mode='grid-wrap')
        s+=.42*(s-blur(s,1.3))
        h=base+amp*s[:,:,None]
        if name=='ore':h+=18*np.clip(s[:,:,None]-.64,0,1)
        rgb[window]=h*1.75**(1/2.2)
        mr[window]=props;height[window]=s
    dy,dx=np.gradient(blur(height,.72))
    normal=127.5+127*unit(np.stack([-dx,dy,np.full_like(dx,6)],2))
    for name,image in [('0',rgb),('n',normal),('mr',mr)]:
        Image.fromarray(np.uint8(np.clip(image,0,255))).save(out/f'VN1_{name}.jpg',quality=94,optimize=True,subsampling=0)
if __name__=='__main__':bake()
