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
 stud=(752,558,1012,636),rib2=(752,660,900,1012))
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
        elif name.startswith('rib'):
            y=71+150*v
            r=np.interp(y,[71,82,95,110,125,140,155,170,185,200,214,221],[11,20,36,54,65,71,73,71,64,53,46,44])
            # Interior of a forged bow. Keep the longitudinal marks, clear the contour.
            x=769.5-r+2.35*np.sin(t)
            base=pick(x,y)
            ok=(base.mean(2)>42)&(base.mean(2)<173)
            col=np.where(rgb(ok),base,[89,82,76])
            col=gaussian_filter(col,(1.4,1,0))
            light=12*np.cos(2*t)+8*np.cos(t+.6)+3*brush+4*grain+2*fleck
            col=.5*col+.5*np.array([93,86,82])+rgb(light+16*bump((v-.31)/.23))
            col+=rgb(np.maximum(0,-np.cos(t))**3*bump((v-.70)/.27))*[49,24,3]
            # Forge bevels. Long, interrupted glints sit along the rolled edges.
            edge=np.minimum.reduce([abs(u-z) for z in [.02,.11,.38,.62,.87,.98]])
            col=col*.77+rgb(52*bump(edge/.023)*(1+.13*brush)+6*brush-19*bump((v-.95)/.06))
            rel=grain*.065+brush*.1
        else:
            # Reference strips chosen inside the painted face of each material.
            x,y,dx,dy=dict(iron=(751,235,8,6),neck=(761,266,4,9),gold=(767,502,13,5),
                brass=(771,973,16,8),stud=(769,234,3,3),tip=(769,44,8,3))[name]
            a=t*(5 if name!='tip' else 4)+.35*np.sin(3*t)+v*.42
            col=pick(x+dx*np.sin(a),y+(v*2-1)*dy)
            col=.54*col+.46*col.mean((0,1))
            shine=6*brush+4*grain+3*fleck+10*np.cos(t*4+v*.55)
            if name=='neck':
                col*=.91
                motif=np.abs((u*10+.5)%1-.5)*4+abs(v-.61)*5
                col+=rgb(bump(motif**2)*.68)*[118,79,38]
            if name=='stud':col*=.89
            if name in ('iron','tip'):col*=.71
            if name=='tip':col+=rgb(32*bump(np.sin(4*t)/.16))
            if name=='iron':
                col+=rgb(40*bump((v-.824)/.041)-23*bump((v-.255)/.048)-16*bump((v-.71)/.03))
            if name=='stud':col+=rgb(34*bump((v-.72)/.22)-31*bump((v-.35)/.09))
            if name in ('brass','gold'):
                col=.23*col+.77*col.mean((0,1))
                shine+=17*np.sin(t*2+np.sin(t*3)+.6*v)-10*np.cos(t*4+v*.55)
                shine+=12*noise(9,4)-23*bump((v-.84)/.065)
                if name=='brass':shine+=19*bump((v-.34)/.055)-28*bump((v-.24)/.035)
                else:shine+=27*bump((v-.19)/.08)
            shine+=30*bump((v-.12)/.066)-24*bump((v-.94)/.094)
            col+=rgb(shine)
            rel=grain*.09+brush*.17+fleck*.038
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
