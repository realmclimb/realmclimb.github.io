"""Bake the painted reference into continuous circumferential strips. Python 3 + NumPy/SciPy/Pillow."""
from pathlib import Path
import sys
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from PIL import Image
out=Path(__file__).resolve().parents[3]/'m'
boxes=dict(wood=(12,12,228,1012),iron=(250,12,1012,104),neck=(250,124,1012,204),
 gold=(250,224,1012,294),brass=(250,314,1012,370),wrap=(250,390,556,674),
 gem=(250,696,556,1012),rib=(580,390,730,1012),tip=(752,390,1012,534),
 stud=(752,558,1012,636),rib2=(752,660,900,1012),socket=(922,660,1012,784))
if __name__=='__main__':
    src=np.asarray(Image.open(sys.argv[1]).convert('RGB'),float)
    tex=np.full((1024,1024,3),95.)
    normal=np.full_like(tex,[128,128,255])
    rng=np.random.default_rng(45)
    tau=np.pi*2
    def pick(x,y):
        return np.stack([map_coordinates(c,np.broadcast_arrays(y,x),order=1) for c in src.transpose(2,0,1)],-1)
    def noise(a,b):
        z=gaussian_filter(rng.normal(size=u.shape),(b,a),mode=('reflect','wrap'))
        return z/z.std()
    def bump(z):
        return np.exp(-z*z)
    def rgb(x):return np.asarray(x)[...,None]
    for name,(x0,y0,x1,y1) in boxes.items():
        h,w=y1-y0,x1-x0
        v,u=np.mgrid[0:h,0:w]/np.array([h,w])[:,None,None]
        t=tau*u
        grain=noise(.6,1.4);brush=noise(2.8,6);fleck=noise(.42,.42)
        if name=='wood':
            # Different lengths of grain meet in a feathered overlap. No flipped copies.
            y=np.where(v<.4,305+v*456,642+np.maximum(0,v-.415)*516)
            col=np.zeros((*u.shape,3));weight=np.zeros_like(u)
            for i,offset in enumerate([0,38,-32,68,-12]):
                s=((u-i/5+.5)%1-.5)*5
                x=770+np.clip(s*18+1.3*np.sin(y/23+i),-13,13)
                a=np.clip((.68-abs(s))/.36,0,1)
                yy=y+offset*.4*np.sin(np.pi*np.clip((v-.415)/.585,0,1))**2
                yy+=np.where(v<.4,offset*.38*np.sin(np.pi*v/.4)**2,0)
                c=pick(x,np.clip(yy,305,945))
                col+=c*rgb(a);weight+=a
            col/=rgb(weight)
            ridges=noise(1.5,22)*6+noise(.6,8)*4+grain*1.7
            col+=rgb(ridges+4*brush-24*(bump(v/.024)+bump((v-1)/.018)))
            col=col*.89+rgb(4*noise(.7,18))
            # Elliptical knots at the two local swells in the turned timber.
            for knot,at in [(.11,.389*87/202),(.914,.415+.585*118/325),(.47,.415+.585*236/325)]:
                du=(u-knot+.5)%1-.5
                dv=v-at
                rr=np.hypot((du+.19*dv)/.05,dv/.026)
                col+=rgb(12*bump((rr-1.35)/.18)-22*bump((rr-1)/.135)-43*bump(rr/.53))
            rel=(col.mean(2)-gaussian_filter(col.mean(2),4))*.022
        elif name=='gem':
            # Map the six facets individually, including their point, without importing the ink border.
            face=(u*6).astype(int);a=u*6-face
            centers=np.array([753.5,769,785,769,753.5,769])[face]
            half=np.array([3,8,3,8,3,8])[face]
            taper=np.minimum(1,v/.3)
            x=769+(centers+(2*a-1)*half-769)*taper
            y=118+94*v+2*np.sin(face*2)*np.sin(np.pi*v)
            col=pick(x,y)
            edge=bump(np.minimum(a,1-a)/.04)
            col=col*rgb(np.array([1.03,1.04,.95,1,.98,1.07])[face])+rgb(32*edge+grain*2)
            # Retain the long diagonal internal planes of cut amber at game scale.
            vein=a-.14-(.98-v)*.65
            tint=8*np.sin(16*vein)+16*(vein>0)+23*bump(vein/.029)
            col=col*[1.03,.91,.76]+rgb(tint-10)*[.41,.88,.62]
            col+=rgb(44*bump((v-.307-.042*abs(a-.5))/.012)+35*bump(np.minimum(a,1-a)/.026))
            rel=0*u
        elif name=='wrap':
            s=2*u
            p,q=(s+v*4.22)%1,(s-v*4.22)%1
            d=np.minimum.reduce([p,1-p,q,1-q])
            fold=1-bump(d/.085)
            base=pick(769+6*np.sin(t*2+v*2),518+90*v)
            col=rgb(.92+.12*np.cos(t*2+v*12))*gaussian_filter(base,(3,3,0))
            col+=rgb(3*grain+2*fleck+4*brush-32*(1-fold)+10*bump((p-.085)/.045)+8*bump((q-.08)/.047))
            rel=fold*1.7+.084*grain+.055*fleck
        else:
            # Sample broad regions only. No paint from the dark contour or neighboring parts.
            def swatch(x,y):
                return np.median(src[y-1:y+2,x-1:x+2],axis=(0,1))
            def palette(coords,light):
                table=np.array([swatch(*xy) for xy in coords])
                return np.stack([np.interp(light,np.linspace(0,1,len(c)),c) for c in table.T],-1)
            def band(f,width):return np.clip(1-abs(f)/width,0,1)
            def spot(a,width):
                return bump(2*np.sin((t-a)/2)/width)
            rel=0*u
            if name in ('brass','gold','socket','stud'):
                gold=[(782,985),(782,954),(758,502),(770,502),(770,968)]
                # Broad sky reflection, a warm return from below and a soft horizon.
                lit=.21+.18*np.cos(2*t+.68)+.28*spot(-.31,.53)+.19*spot(2.7,.58)
                if name=='brass':
                    level=.21+.43*lit+.15*np.cos(t-.14)
                    level+=.46*spot(-.16,.58)*bump((v-.436+.048*np.sin(t))/.175)
                    level+=.30*spot(2.9,.72)*bump((v-.49)/.18)
                    level-=.26*np.clip((v-.52-.047*np.cos(4*t))/.19,0,1)
                    level+=.28*bump((v-.84)/.073)*spot(1.08,.49)
                    level=np.where(v<.27,lit+.16,level)
                    shine=62*band(v-.075,.026)+59*band(v-.323,.035)-47*bump((v-.253)/.036)
                    shine+=43*spot(-.14,.30)*band(v-.442+.043*np.sin(t),.095)
                elif name=='stud':
                    level=.065+.36*v+.17*np.cos(t-.83)
                    shine=55*spot(.86,.71)*bump((v-.76)/.15)-54*bump((v-.34)/.15)
                else:
                    level=lit+.13+.12*np.cos(v*3.1)
                    level+=.14*spot(-.25,.3)*np.clip((.7-v)*5,0,1)
                    shine=59*band(v-.158,.062)+35*band(v-.825,.048)-24*bump((v-.95)/.059)
                    if name=='socket':
                        level*=.78
                        shine+=20*bump((v-.18)/.13)
                col=palette(gold,level)+rgb(shine)
                # Only a few short hairline nicks on each piece.
                for a,b in [(.94,.39),(.18,.59),(.6,.32),(.43,.68)]:
                    mark=band((u-a)*5+.4*(v-b),.009)*band(v-b,.078)
                    col-=rgb(34*mark);rel-=.2*mark
            else:
                iron=[(786,265),(782,265),(758,265),(752,235),(758,235)]
                if name.startswith('rib'):
                    # Eight faces around the chamfered section. The two maps differ
                    # in the position of reflected light along the bow, not in the edges.
                    q=u*8
                    face=q.astype(int)
                    f=q-face
                    bright=bump((v-(.33 if name=='rib' else .39))/.23)
                    level=np.array([.48,.76,.23,.32,.26,.48,.42,.74])[face]
                    level+=.22*bright-.19*v+.06*(f-.5)
                    shine=45*band(np.minimum(f,1-f),.085)*(.45+.55*bright)
                    shine+=27*band(f-.51,.41)*np.isin(face,[1,7])*bright
                    # Long tapered strokes along the ridge catch the rim light.
                    stripe=band(f-.22-.35*v,.057)
                    shine+=stripe*(58*band(v-.32,.20)+35*band(v-.63,.095))
                    shine+=10*band(f-.66+.29*v,.14)*band(v-.52,.42)
                    shine-=30*(bump(v/.08)+bump((v-1)/.056))
                    col=palette(iron,level)+rgb(shine)
                    col+=rgb((face==4)*bump((v-.68)/.23))*[47,22,4]
                else:
                    level=.32+.18*np.cos(2*t+.95)+.27*spot(-.35,.36)+.19*spot(2.9,.52)
                    if name=='iron':
                        shine=55*band(v-.14,.07)+43*band(v-.84,.04)
                        shine-=21*band(v-.23,.053)+25*band(v-.93,.062)
                        level+=.06*np.cos(v*np.pi)
                    elif name=='neck':
                        level=.76*level+.15*v
                        shine=-36*bump((v-.17)/.18)-13*bump((v-.98)/.09)
                        motif=np.abs((u*10+.5)%1-.5)*6+abs(v-.61)*6
                        shine+=48*np.clip((1-motif)*3,0,1)
                    else:
                        level+=.15*np.cos(t*8)-.26*(v>.77)
                        shine=49*band(np.sin(4*t),.12)+38*band(v-.76,.032)
                    col=palette(iron,level)+rgb(shine)
                    if name=='iron':
                        col+=rgb(33*band(v-.21,.017)*spot(-.29,.83)+19*band(v-.77,.023)*spot(2.63,.65))
                    if name=='neck':
                        col+=rgb(np.clip((1-motif)*3,0,1))*[33,15,0]
        gy,gx=np.gradient(rel);gx[:,0]=gx[:,-1]=(gx[:,0]+gx[:,-1])/2
        n=np.stack([-gx,gy,np.ones_like(gx)],-1)
        n=127.5+127.5*n/np.linalg.norm(n,axis=-1,keepdims=True)
        for dest,data in [(tex,col),(normal,n)]:
            fill=np.pad(np.pad(data,((0,0),(9,9),(0,0)),mode='wrap'),((9,9),(0,0),(0,0)),mode='edge')
            dest[y0-9:y1+9,x0-9:x1+9]=fill
    for k,im in enumerate([tex,normal]):
        image=Image.fromarray(np.clip(im,0,255).astype('uint8'))
        for key,size in [('ST2',1024),('ST2f',512)]:
            image.resize((size,size),Image.Resampling.LANCZOS).save(out/f'{key}_{k}.jpg',quality=96,subsampling=0)
