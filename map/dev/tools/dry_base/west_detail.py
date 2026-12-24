"""西門南側五段。四塊獨立高模烘焙面，與原牆共用外段接縫。"""
from math import sin,cos,tau,sqrt
from random import Random


def uv(tile,u,v):
    return ((tile%2+.016+.968*u)/2,1-(tile//2+.016+.968*(1-v))/2)


# 各段石面順序、深淺起點與破角位置。沿用近模的整磚邊界和錯縫。
patterns=((2,1,3,0),(1,3,0,2),(3,2,0,1),(0,1,2,3),(2,0,3,1))
tones=(.62,.39,.78,.50,.72,.55,.36,.79,.45,.69,.48,.67)


def joint(x,z):
    # 起伏收在每段內部，外側半磚接回原高程。
    offset=(x+65/24)%(65/12)
    taper=min(1,max(0,(min(offset,65/12-offset)-.94)/.61))
    return z+(.011*sin(3.3*x)+.005*cos(7*x)+.003*sin(17*x))*taper


def block(index,a,b,top,seed,original_tile,add,face,ground,tint,part):
    k=(index+part*5+7)%len(tones)
    tile=patterns[part][(index+round((.092-top)/.59))%4]
    r=Random(seed)
    # 將舊色階幅度減半，暗部朝曬暖的粉褐收斂。
    tone=.65+(tones[k]-.575)*.5
    warm=(.42,-.84,.18,-.61,.73,-.33,-.90,.68,-.45,.37,-.64,.25)[k]
    flip=r.choice([0,1])
    depth=r.uniform(1.31,1.354)
    chipped=index%13==(4,6,1,3,2)[part]
    width=b-a
    # 切口沿磚邊分布，連續向內削去一小片，讓剪影和受光都改變。
    cuts=[(r.uniform(.12,.88),r.uniform(.038,.094),r.uniform(.022,.069)) for _ in range(3 if chipped else 0)]
    corners=[r.uniform(.136,.187) for _ in range(4)]
    crack=r.choice([.29,.48,.67])
    start=r.choice([0,1])
    length=r.uniform(.25,.78)
    slant=r.uniform(-.15,.15)
    # 裂口折線兩側共用取樣列，裂底下凹，單側留手繪亮邊。
    xs=[0,.012,.033,.063]+[i/19 for i in range(2,18) if abs(i/19-crack)>.062]+[.937,.967,.988,1]
    xs=sorted(xs+[crack-.012,crack-.003,crack,crack+.004,crack+.012])
    ys=[0,.026,.065,.113,.18,.26,.34,.43,.52,.6,.68,.76,.84,.90,.95,.978,1]
    bounds=[]
    old=None
    for j,v in enumerate(ys):
        line=[]
        turn=slant*abs(v-start)+r.uniform(-.027,.027)
        strength=max(0,min(1,(length-abs(v-start))*9))
        for i,u in enumerate(xs):
            dx=min(u,1-u)*width
            dz=min(v,1-v)*.607
            edge=min(dx,dz)
            w=max(0,1-edge/.099)
            seam=max(0,1-edge/.023)
            corner=corners[(v>.5)*2+(u>.5)]
            # 方格映至四分之一圓，等高線和烘焙筆觸一起彎向側面。
            px,pz=max(0,corner-dx),max(0,corner-dz)
            cx=px*(1-sqrt(1-.5*(pz/corner)**2))
            cz=pz*(1-sqrt(1-.5*(px/corner)**2))
            chip=0
            for (pos,size,amount),t,q in zip(cuts,(u,v,u,v),(v*.607,(1-u)*width,(1-v)*.607,u*width)):
                chip+=amount*max(0,1-abs(t-pos)/size-q/.09)
            delta=abs(u-crack)
            s=u+turn*max(0,1-delta/.24)
            x=a+s*width+(1 if u<.5 else -1)*(cx+(.006+chip*.48)*max(0,1-dx/.07))
            z=top-.607+.607*v+(1 if v<.5 else -1)*(cz+(.009+chip*.52)*max(0,1-dz/.075))
            # 少數石塊削角，斷面內傾，斷口唇沿留淺色。
            loss=0
            if chipped:
                distance=u*width*.61+(v if index%2 else 1-v)*.607
                loss=max(0,.147-distance+.031*sin(u*43+v*19))
                z+=loss*(.76 if index%2 else -.76)
                x+=loss*.36
            z=joint(x,z)
            if top>0:z+=.14*max(0,v-.5)
            relief=.004*sin(13*x+3*z)+.003*cos(21*z-6*x)+r.uniform(-.0018,.0018)
            if edge>.07 and delta>.035:
                x+=r.uniform(-.012,.012)
                z+=r.uniform(-.011,.011)
            pit=r.random()<.059 and edge>.075 and delta>.03
            incise=strength if delta==0 else 0
            d=depth+relief-.29*loss-.068*w*w-.68*chip-.021*pit-.013*incise
            d+=(1.195-d)*seam
            if top>0:d-=max(0,z+.115)*.53
            d-=max(0,min(.045,(.18-z+ground(x,-1))*.18))
            light=.99+.07*relief/.016+.33*max(0,1-abs(edge-.038)/.033)-.49*seam-3.8*chip
            light*=1-.64*incise-.27*pit
            if loss>0:light*=1.38 if loss<.038 else .72
            if 0<u-crack<.005:light+=.19*strength
            bounds.append((x,z))
            contact=min(1,edge/.066)
            shade=tone*light*(.39+.61*contact)
            # 灰縫兩側壓暗，倒角朝上的一筆保留暖亮邊。
            lip=max(0,1-abs(v-.938)/(.052+.008*sin(8*x)))*min(1,dx/.046)
            shade+=lip*(.336+.05*sin(8*x))*(1-min(1,loss*12))
            hue=warm+.20*sin(x*6+z*5)
            rgb=tint(x,z,-1,shade)
            gains=(1+.036*hue,1-.018*hue,.985-.041*hue)
            color=tuple(min(1,max(.014,value*gain)) for value,gain in zip(rgb,gains))
            line.append(add(x,-min(1.368,d),z,uv(tile,1-s if flip else s,v),color))
        if old:
            for i in range(len(line)-1):
                face([old[i],old[i+1],line[i+1],line[i]])
        old=line
    # 按磚面投影外框檢查有效紋素密度，扣去圖集留邊。
    w,h=(max(axis)-min(axis) for axis in zip(*bounds))
    density=min(2048*.968/w,1024*.968/h)
    assert density>=1024,(index,density)
    print('磚',index+1,'紋素/公尺',int(density))
    # 砂漿退至倒角後方，碎砂粒只在露出的橫縫和豎縫生成。
    for vertical in (False,True):
        n=21 if vertical else 42
        prev=None
        for i in range(n+1):
            f=i/n
            x=a if vertical else a+width*f
            h=top-.607*(1-f) if vertical else top-.598
            h=joint(x,h)
            d=1.227+r.uniform(-.011,.012)
            pair=[]
            for sign in [-1,1]:
                pair.append(add(x+(r.uniform(.019,.048)*sign if vertical else 0),-d,h+(0 if vertical else r.uniform(.016,.039)*sign),
                                uv(tile,.12+.75*f,.51+sign*.018),(.057,.062,.075)))
            if prev:
                ids=prev+pair[::-1]
                face(ids if vertical else ids[::-1])
            prev=pair
            if h-ground(x,-1)>.01 and h<-.1 and r.random()<.55:
                for _ in range(r.randint(1,4)):
                    u=x+r.uniform(-.022,.022)
                    z=h+r.uniform(-.021,.021)
                    t=r.uniform(.084,.208)
                    pebble(add,face,uv,r,u,d+.006,z,r.uniform(.005,.015),(t,t,t),5)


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
    # 貼圖暫存環向座標及高度。每個側面各自展 UV，頂部用水平投影。
    rings=[]
    for f,h,tone in [(1,-.37,.53),(.89,.21,.85),(.57,.65,1)]:
        ring=[]
        for k,(u,v) in enumerate(base):
            lift=size*height*(h+r.uniform(-.18,.18))
            # 以負值標記小石，側面用弧長近似，保留直向高度。
            # 每個底圈頂點各自貼合正式地表三角形，底圈及側腰不能露底。
            local=surface(x+f*u,d-f*v)
            if not rings:
                bottom=local-max(.033,.29*size)
                lift=min(lift,bottom-z)
            else:
                lift+=.57*(local-surface(x,d))
            ring.append(add(x+f*u,-d+f*v,z+lift,(-1-k/n,lift),tuple(c*tone for c in rgb)))
        if rings:
            for k in range(n):
                j=(k+1)%n
                face([rings[-1][k],rings[-1][j],ring[j],ring[k]])
        rings.append(ring)
    face(ring)
    face(rings[0][::-1])

# 正式地表格點，起點 (487.5, 207.5)，間距 2.5 m。
def surface(x,d):
    i=(2.5-d)/2.5
    f=(x+223.4583333333-207.5)/2.5
    k=int(f)
    j=f-k
    a,b=[1.51079,2.20225,2.94131,3.67305,4.35487,4.95087,5.42265,5.72162,5.80585,5.82571,5.81784,5.77277,5.69012,5.57975][k:k+2]
    c,e=[2.55668,3.33977,4.09841,4.78057,5.33750,5.72114,5.88150,5.89785,5.90827,5.90681,5.88839,5.85083,5.79591,5.72969][k:k+2]
    h=a*(1-i-j)+c*i+b*j if i+j<=1 else e*(i+j-1)+c*(1-j)+b*(1-i)
    return h-6.11


def foot(add,face,uv,ground,part):
    r=Random(714+part)
    count=(21,24,17,14,12)[part]
    for index in range(count):
        x=(part-2.5+(index+.5)/count)*65/12+r.uniform(-.073,.073)
        # 塔身遮住的區域不再堆石，南端勿跨入岸牆。
        if x+223.4583333333>229.1 or x+223.4583333333<210.32:continue
        # 半埋的基腳碎石從掌大到膝下，留間隙給草和苔團。
        if index%5!=2:
            size=r.uniform(.12,.213) if index%4 else r.uniform(.235,.312)
            d=1.46+r.uniform(-.04,.14)
            h=surface(x,d)
            v=r.uniform(.52,.89)
            pebble(add,face,uv,r,x,d,h-.09*size,size,(v*.74,v*.69,v*.57),8)
            for _ in range(3):
                t=x+r.uniform(-.13,.13)
                front=d+size*.67
                pebble(add,face,uv,r,t,front,surface(t,front),r.uniform(.05,.089),(.21,.47,.052),6)
        for k in range(6):
            t=x+r.uniform(-.13,.13)
            d=r.uniform(1.31,1.65)
            h=surface(t,d)
            s=r.uniform(.052,.127)
            pebble(add,face,uv,r,t,d,h-.01,s,(.17,.36,.043) if k%3 else (.26,.46,.06))
        for k in range(4):
            t=x+r.uniform(-.2,.2)
            d=r.uniform(1.42,1.77)
            size=r.uniform(.022,.073) if k else r.uniform(.087,.128)
            light=r.uniform(.57,.9)
            pebble(add,face,uv,r,t,d,surface(t,d)-.014,size,(light,light*.95,light*.89))
        # 短葉根部扎入土層，沿牆疏密交替。
        for k in range(5):
            t=x+r.uniform(-.08,.08)
            d=r.uniform(1.39,1.54)
            h=surface(t,d)-.044
            tilt=r.uniform(-.086,.086)
            length=r.uniform(.119,.223)
            v=[]
            for f,width,c in [(0,.012,(.09,.18,.013)),(.63,.008,(.35,.79,.07)),(1,0,(.73,.99,.11))]:
                for sign in ([-1,1] if width else [0]):
                    a=t+tilt*f*f+width*sign
                    z=h+length*f if f else surface(a,d)-.044
                    v.append(add(a,-d-.046*f*f,z,uv(0,.5,.44+f*.13),c))
            for ids in ([v[0],v[1],v[3],v[2]],[v[2],v[3],v[4]]):
                face(ids)

def rock_uv(mesh,layer,tex):
    for poly in mesh.polygons:
        loops=poly.loop_indices
        if tex[mesh.loops[loops[0]].vertex_index][0]>=0:continue
        side=len(loops)==4
        start=-tex[mesh.loops[loops[0]].vertex_index][0]-1
        for j in loops:
            idx=mesh.loops[j].vertex_index
            u,h=tex[idx]
            if side:
                t=(-u-1-start)%1
                a=.29+t*1.15
                b=.48+h*1.43
            else:
                x,y,z=mesh.vertices[idx].co-poly.center
                a=.5+y*.69
                b=.5+x*1.3
            layer.data[j].uv=uv(1,a,b)
