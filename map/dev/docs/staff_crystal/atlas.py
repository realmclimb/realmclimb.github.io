"""Bake the painted reference into continuous circumferential strips. Python 3 + NumPy/SciPy/Pillow."""
from pathlib import Path
import sys
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from PIL import Image
out=Path(__file__).resolve().parents[3]/'m'
boxes=dict(wood=(12,12,228,1012),gem=(250,12,1012,204),
 gold=(250,224,1012,294),brass=(250,314,1012,370),wrap=(250,390,556,674),
 blue=(580,390,730,1012),cord=(752,390,1012,534),stud=(752,558,1012,636),
 vane=(752,660,1012,1012),socket=(250,696,556,820),tie=(250,842,556,910),
 quill=(250,932,556,1012))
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
            # Three visible planes from the illustration. The remaining cuts reuse
            # the same family of strokes with different offsets and light values.
            face=(u*6).astype(int);f=u*6-face
            left=np.array([1111,1132,1158,1135,1114,1159])[face]
            right=np.array([1128,1154,1172,1151,1126,1172])[face]
            taper=np.clip((v-.41)/.59,0,1)
            x=left+(right-left)*f
            x=x+(1141-x)*taper*.23
            y=109+taper*80
            col=pick(x,y)
            col=col*rgb(np.array([1.07,1.,.91,1.05,.87,1.2])[face])
            crown=np.minimum(1,v/.405)
            top=pick(1142+(np.where(face%3==0,1119+18*f,1147+16*f)-1142)*crown,34+53*crown)
            top=np.where(rgb(face%3==1),np.where(rgb(f<.5),pick(1138-5*crown,40+44*crown),top),top)
            top=top*[.82,.87,.89]
            shoulder=np.where(face%3==1,.405-.054*(1-abs(2*f-1)),.405)
            col=np.where(rgb(v<shoulder),top,col)
            # Side crystals pick up a little reflected brass near the socket.
            rim=bump(np.minimum(f,1-f)/.028)
            col+=rgb(46*rim+36*bump((v-shoulder)/.008)+1.4*grain)
            col=col*(1-rgb(.26*taper**3))+rgb(taper**3)*[58,46,26]
            rel=0*u
        elif name=='blue':
            # Rectify the actual blue pennant and its wave. Exclude the dark border.
            y=307+v*130
            l=np.interp(y,[307,320,350,380,400,420,437],[1129,1127,1117,1108,1104,1101,1101])
            r=np.interp(y,[307,320,350,380,400,420,437],[1150,1150,1146,1143,1141,1140,1139])
            x=l+(r-l)*u
            col=pick(x,np.minimum(y,407))
            col=np.where(rgb((col[...,2]-col[...,0]<4)&(col[...,0]<116)),[54,77,103],col)
            # Keep the wave, extend dark local cloth colour under the cut hem.
            hem=pick(1120+u*9,338+u*10)
            col=np.where(rgb((u<.065)&(col[...,0]>198)&(abs(col[...,2]-col[...,0])<10)),hem,col)
            mix=rgb(np.clip((y-405)/5,0,1))
            col=col*(1-mix)+(hem+[4,6,11])*mix
            col+=rgb(2*fleck+3*grain-28*bump((v-1)/.065))
            rel=.08*grain+.04*fleck
        elif name=='vane':
            # Ivory vanes, swept barbs and an ochre tip.
            a=2*u-1
            streak=19*v-2.9*abs(a)**1.2+.51*np.sin(23*v)+.2*a
            base=pick(1182+6*np.sin(3*v+2*a),352+8*a)
            col=.45*base+.55*np.array([238,226,209])
            col+=rgb(7*np.sin(tau*streak)+1.8*grain-38*abs(a)**3-28*bump(a/.12)-20*bump(np.sin(np.pi*streak)/.26))
            col-=rgb(v**3)*[64,81,85]
            rel=.12*np.sin(tau*streak)+.035*grain
        elif name=='cord':
            twist=4*t+v*14*tau
            level=(.5+.5*np.cos(twist))**.53
            col=rgb(level)*[98,87,68]+[94,68,41]+rgb(3*grain+4*fleck+4*np.sin(4*twist))
            rel=.69*level+.03*grain
        elif name=='quill':
            col=np.array([230,207,175])+rgb(12*np.cos(t)-26*v)
            rel=u*0
        elif name=='tie':
            col=np.array([45,64,88])+rgb(8*np.sin(4*t+v*6)+3*grain-15*bump((v-.85)/.07))
            rel=.055*grain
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
                        level*=.83
                        level-=.27*band(np.sin(t*3+np.pi/2),.115)
                        shine+=20*bump((v-.18)/.13)
                col=palette(gold,level)+rgb(shine)
                # Only a few short hairline nicks on each piece.
                for a,b in [(.94,.39),(.18,.59),(.6,.32),(.43,.68)]:
                    mark=band((u-a)*5+.4*(v-b),.009)*band(v-b,.078)
                    col-=rgb(34*mark);rel-=.2*mark
        gy,gx=np.gradient(rel);gx[:,0]=gx[:,-1]=(gx[:,0]+gx[:,-1])/2
        n=np.stack([-gx,gy,np.ones_like(gx)],-1)
        n=127.5+127.5*n/np.linalg.norm(n,axis=-1,keepdims=True)
        for dest,data in [(tex,col),(normal,n)]:
            fill=np.pad(np.pad(data,((0,0),(9,9),(0,0)),mode='wrap'),((9,9),(0,0),(0,0)),mode='edge')
            dest[y0-9:y1+9,x0-9:x1+9]=fill
    for k,im in enumerate([tex,normal]):
        image=Image.fromarray(np.clip(im,0,255).astype('uint8'))
        for key,size in [('ST3',1024),('ST3f',512)]:
            image.resize((size,size),Image.Resampling.LANCZOS).save(out/f'{key}_{k}.jpg',quality=96,subsampling=0)
