"""西門南段樣品。沿用乾牆的每塊石紋，細節全部由 Blender 烘入網格。"""
from math import sin,cos,tau
from random import Random


def block(a,b,top,seed,tile,add,face,uv,ground):
    r=Random(seed)
    tone=r.uniform(.68,.94)
    flip=r.choice([0,1])
    depth=r.uniform(1.301,1.352)
    width=b-a
    # 切口沿磚邊分布，連續向內削去一小片，讓剪影和受光都改變。
    cuts=[(r.uniform(.12,.88),r.uniform(.038,.094),r.uniform(.022,.069)) for _ in range(4)]
    corners=[r.uniform(.045,.105) for _ in range(4)]
    crack=r.choice([.29,.48,.67])
    start=r.choice([0,1])
    length=r.uniform(.25,.78)
    slant=r.uniform(-.15,.15)
    # 裂口折線兩側共用取樣列，裂底下凹，單側留手繪亮邊。
    xs=[0,.012,.033,.063]+[i/19 for i in range(2,18) if abs(i/19-crack)>.062]+[.937,.967,.988,1]
    xs=sorted(xs+[crack-.012,crack-.003,crack,crack+.004,crack+.012])
    ys=[0,.026,.065,.113,.18,.26,.34,.43,.52,.6,.68,.76,.84,.90,.95,.978,1]
    old=None
    for j,v in enumerate(ys):
        line=[]
        turn=slant*abs(v-start)+r.uniform(-.027,.027)
        strength=max(0,min(1,(length-abs(v-start))*9))
        for i,u in enumerate(xs):
            dx=min(u,1-u)*width
            dz=min(v,1-v)*.607
            edge=min(dx,dz)
            w=max(0,1-edge/.074)
            seam=max(0,1-edge/.023)
            corner=corners[(v>.5)*2+(u>.5)]
            c=max(0,corner-dx-dz)
            chip=0
            for (pos,size,amount),t,q in zip(cuts,(u,v,u,v),(v*.607,(1-u)*width,(1-v)*.607,u*width)):
                chip+=amount*max(0,1-abs(t-pos)/size-q/.09)
            delta=abs(u-crack)
            s=u+turn*max(0,1-delta/.24)
            x=a+s*width+(1 if u<.5 else -1)*(.006+.43*c+chip*.48)*max(0,1-dx/.07)
            z=top-.607+.607*v+(1 if v<.5 else -1)*(.009+.46*c+chip*.52)*max(0,1-dz/.075)
            if top>0:z+=.14*max(0,v-.5)
            relief=.004*sin(13*x+3*z)+.003*cos(21*z-6*x)+r.uniform(-.0018,.0018)
            if edge>.07 and delta>.035:
                x+=r.uniform(-.012,.012)
                z+=r.uniform(-.011,.011)
            pit=r.random()<.059 and edge>.075 and delta>.03
            incise=strength if delta==0 else 0
            d=depth+relief-.057*w*w-.68*chip-.021*pit-.013*incise
            d+=(1.196-d)*seam
            if top>0:d-=max(0,z+.17)*.64
            d-=max(0,min(.045,(.18-z+ground(x,-1))*.18))
            light=.99+.07*relief/.016+.33*max(0,1-abs(edge-.038)/.033)-.49*seam-3.8*chip
            light*=1-.64*incise-.27*pit
            if 0<u-crack<.005:light+=.19*strength
            line.append(add(x,-min(1.368,d),z,uv(tile,1-s if flip else s,v),(min(1,tone*light),)*3))
        if old:
            for i in range(len(line)-1):
                face([old[i],old[i+1],line[i+1],line[i]])
        old=line
    # 砂漿退至倒角後方，碎砂粒只在露出的橫縫和豎縫生成。
    for vertical in (False,True):
        n=10 if vertical else 23
        prev=None
        for i in range(n+1):
            f=i/n
            x=a if vertical else a+width*f
            h=top-.607*(1-f) if vertical else top-.598
            d=1.239+r.uniform(-.008,.009)
            pair=[]
            for sign in [-1,1]:
                pair.append(add(x+(.026*sign if vertical else 0),-d,h+(0 if vertical else .027*sign),
                                uv(tile,.2+.4*f,.45+sign*.02),(.36,.36,.36)))
            if prev:
                ids=prev+pair[::-1]
                face(ids if vertical else ids[::-1])
            prev=pair
            if h-ground(x,-1)>.01 and h<-.1 and r.random()<.31:
                for _ in range(r.randint(2,5)):
                    u=x+r.uniform(-.022,.022)
                    z=h+r.uniform(-.021,.021)
                    t=r.uniform(.28,.45)
                    pebble(add,face,uv,r,u,d+.002,z,r.uniform(.003,.010),(t,t,t),5)


def pebble(add,face,uv,r,x,d,z,size,rgb,n=6):
    # 鋪石、砂粒與葉團共用不規則輪廓，變化腰線與頂色。
    phase=r.random()*tau
    wide=r.uniform(.68,1.12)
    height=r.uniform(.62,1.21)
    if n==5:
        # 砂粒背面沉進灰縫，只保留迎光的五面。
        center=add(x,-d-size*.73,z,uv(0,.53,.52),rgb)
        base=[]
        for k in range(n):
            t=phase+tau*k/n
            base.append(add(x+size*wide*cos(t),-d+.004,z+size*height*sin(t),uv(0,.5,.52),tuple(.72*c for c in rgb)))
        for k in range(n):face([base[k-1],base[k],center])
        return
    base=[]
    for k in range(n):
        t=phase+tau*k/n
        l=size*r.uniform(.8,1.18)
        base.append((cos(t)*l,sin(t)*l*wide))
    rings=[]
    for f,h,tone in [(1,-.37,.53),(.89,.21,.85),(.57,.65,1)]:
        ring=[]
        for u,v in base:
            ring.append(add(x+f*u,-d+f*v,z+size*height*(h+r.uniform(-.12,.12)),
                            uv(0,.52+u,.5+v),tuple(c*tone for c in rgb)))
        if rings:
            for k in range(n):
                j=(k+1)%n
                face([rings[-1][k],rings[-1][j],ring[j],ring[k]])
        rings.append(ring)
    face(ring)
    face(rings[0][::-1])

# 正式地表格點，起點 (487.5, 212.5)，間距 2.5 m。
def surface(x,d):
    i=(2.5-d)/2.5
    f=(x+223.4583333333-212.5)/2.5
    k=int(f)
    j=f-k
    a,b=[2.94131,3.67305,4.35487,4.95087,5.42265][k:k+2]
    c,e=[4.09841,4.78057,5.33750,5.72114,5.88150][k:k+2]
    h=a*(1-i-j)+c*i+b*j if i+j<=1 else e*(i+j-1)+c*(1-j)+b*(1-i)
    return h-6.11


def foot(add,face,uv,ground):
    r=Random(715)
    for x in [-8,-7.68,-6.78,-6.32,-5.06,-4.93,-4.17,-3.15]:
        for k in range(6):
            t=x+r.uniform(-.13,.13)
            d=r.uniform(1.29,1.49)
            h=surface(t,d)
            s=r.uniform(.04,.105)
            pebble(add,face,uv,r,t,d,h+.013,s,(.22,.46,.06) if k%3 else (.31,.53,.074))
        for k in range(4):
            t=x+r.uniform(-.32,.32)
            d=r.uniform(1.42,1.84)
            size=r.uniform(.022,.073) if k else r.uniform(.087,.128)
            light=r.uniform(.57,.9)
            pebble(add,face,uv,r,t,d,surface(t,d)-.014,size,(light,light*.95,light*.89))
        # 短葉根部扎入土層，沿牆疏密交替。
        for k in range(9):
            t=x+r.uniform(-.08,.08)
            d=r.uniform(1.39,1.54)
            h=surface(t,d)-.044
            tilt=r.uniform(-.086,.086)
            length=r.uniform(.119,.223)
            v=[]
            for f,width,c in [(0,.012,(.09,.18,.013)),(.63,.008,(.35,.79,.07)),(1,0,(.73,.99,.11))]:
                for sign in ([-1,1] if width else [0]):
                    v.append(add(t+tilt*f*f+width*sign,-d-.046*f*f,h+length*f,uv(0,.5,.44+f*.13),c))
            for ids in ([v[0],v[1],v[3],v[2]],[v[2],v[3],v[4]]):
                face(ids)
