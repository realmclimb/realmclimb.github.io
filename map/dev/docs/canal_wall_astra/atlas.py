"""在 Blender 中把四個立面投影到共用圖集，另烘焙縴道石板和切線法線。"""
from PIL import Image
from scipy import ndimage as nd
import numpy as np

# 由下往上為基石、兩層牆身、紋帶及壓頂
H = np.array([0,1.60,2.56,3.50,4.38,4.85])
Y = [[449,331,260,190,126,92],[449,331,256,183,126,92],
     [920,797,719,646,582,549],[920,797,719,646,582,549]]
X = [(39,736,27,747),(800,1496,789,1508),(325,518,311,531),(1015,1208,1002,1221)]
W = [9.4,9.4,2.62,2.62]
# 正、背、左、右。另留兩個小區塊給暗縫與苔蘚的側緣。
RECT = [(12,12,1430,704),(12,740,1430,704),(1466,12,555,704),(1466,740,555,704)]
TOP = (25,1469,1998,566)
def meters(f,x,cap=False):
    a,b=X[f][2:] if cap else X[f][:2]
    return ((x-a)/(b-a)-.5)*(W[f]+.26*cap)

def height(f,y):
    return np.interp(y,Y[f][::-1],H[::-1])

def tex(f,u,v):
    x,y,w,h=RECT[f]
    return x+w*(u/(W[f]+.26)+.5),y+h*(1-v/H[-1])

def paving(x,z):
    a,b,w,h=TOP
    return a+w*(x/9.66+.5),b+h*(z/2.88+.5)

def bake(path,out,stones):
    rng=np.random.default_rng(88)
    art=np.array(Image.open(path).convert('RGB'),dtype=np.float32)
    col=np.zeros((2048,2048,3),np.float32)+58
    def paste(rect,pix,pad):
        a,b,w,h=rect
        col[b-pad:b+h+pad,a-pad:a+w+pad]=np.pad(pix,((pad,pad),(pad,pad),(0,0)),mode='edge')
    # 清除轉折處圖外的底色，邊界補鄰近岩色，避免 mipmap 出現白線。
    for f,(a,b,w,h) in enumerate(RECT):
        y,x=np.mgrid[:h,:w]
        u=(x/w-.5)*(W[f]+.26)
        v=(1-y/h)*H[-1]
        sy=np.interp(v,H,Y[f])
        x0,x1,x2,x3=X[f]
        sx=np.where(v>=4.38,(x2+x3)/2+u*(x3-x2)/(W[f]+.26),
                    (x0+x1)/2+np.clip(u/W[f],-.494,.494)*(x1-x0))
        sx=np.clip(sx,x2+4,x3-4)
        sy=np.clip(sy,Y[f][-1]+1,Y[f][0]-3)
        pix=np.stack([nd.map_coordinates(c,[sy,sx],order=3) for c in art.transpose(2,0,1)],2)
        bg=(pix[:,:,2]>183)&(pix[:,:,0]>167)&(pix[:,:,2]-pix[:,:,0]>3)
        pix=pix[tuple(nd.distance_transform_edt(bg,return_distances=False,return_indices=True))]
        paste(RECT[f],pix,10)
    # 石板由正背面未雕刻的灰石取樣。片岩色斑、石英細脈、崩邊沿本塊石頭分布。
    _,_,w,h=TOP
    y,x=np.mgrid[:h,:w]
    def field(size):
        return nd.zoom(rng.standard_normal((int(h/size)+1,int(w/size)+1)),
                       (h/(int(h/size)+1),w/(int(w/size)+1)),order=3)
    co,mi,fi=field(53),field(14),field(3)
    top=np.zeros((h,w,3))
    relief=np.zeros((h,w))
    samples=[(315,204,122,38),(1145,202,148,36),(1076,272,121,41),
             (899,271,112,41),(1290,210,94,32),(251,277,89,36),(1250,147,104,24)]
    for i,(l,r,b,t) in enumerate(stones):
        l,b=paving(l,b);r,t=paving(r,t)
        xx=x+TOP[0]+mi*1.15+fi*.46; yy=y+TOP[1]+mi*.95+fi*.52
        mask=(xx>=l-2)&(xx<r+2)&(yy>=b-2)&(yy<t+2)
        d=np.minimum.reduce([xx-l,r-xx,yy-b,t-yy])
        sx,sy,sw,sh=samples[(i*3)%len(samples)]
        # 在石紋內鏡射取樣，加入平緩扭曲
        coords=[sy+sh/2+((yy[mask]+co[mask]*7)/2.8+i*11),
                sx+sw/2+((xx[mask]+co[mask]*15)/2.6+i*31)]
        sample=art[sy:sy+sh,sx:sx+sw]
        rgb=np.stack([nd.map_coordinates(c,coords,order=1,mode='reflect') for c in sample.transpose(2,0,1)],1)
        d=d[mask]
        shade=-9+co[mask]*5+mi[mask]*3+fi[mask]*2.6+rng.uniform(-3,11)
        vein=np.exp(-np.abs(co[mask]+.24*mi[mask]+.032*fi[mask]-.72)*30)
        shade+=vein*44+np.exp(-((d-5)/2.6)**2)*32-57*np.exp(-np.maximum(d,0)/2.1)
        rgb+=shade[:,None]
        moss=np.clip((mi[mask]+co[mask]*.4-.4)*np.exp(-np.maximum(d,0)/8),0,.85)
        top[mask]=rgb*(1-moss[:,None])+np.array([96,101,37])*moss[:,None]
        relief[mask]=.6*mi[mask]+.25*fi[mask]+.18*co[mask]-7*np.exp(-np.maximum(d,0)/3)
    paste(TOP,top,11)
    # 大輪廓由石塊和浮雕網格承擔，法線只補較細的片理與刀刻邊。
    lum=col.mean(axis=2)
    surface=(lum-nd.gaussian_filter(lum,10))*.042
    a,b,w,h=TOP
    surface[b:b+h,a:a+w]+=relief
    surface+=rng.normal(0,.14,surface.shape)
    surface=nd.gaussian_filter(surface,1.05)[::2,::2]
    gy,gx=np.gradient(surface)
    n=np.stack([-gx,gy,np.ones_like(gx)*1.9],axis=2)
    n/=np.linalg.norm(n,axis=2,keepdims=True)
    for suffix,im in [('c',col),('n',(n+1)*127.5)]:
        Image.fromarray(np.clip(im,0,255).astype('uint8')).save(out/('CWA_'+suffix+'.jpg'),quality=91 if suffix=="c" else 92,subsampling=2 if suffix=="c" else 0,optimize=True)
    return art
