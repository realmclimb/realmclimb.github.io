"""不開瀏覽器看技能特效：模組在 node 裡真的跑，這裡用同一份著色器畫（EGL 軟體繪圖，一輪約 10 秒、記憶體約 300 MB）。
需要 pip install moderngl、專案的 three@0.128、石塊模型。模型目錄請用 mfarm.py 做出來的（只含本分支的檔），不要直接指共用資料夾，不然缺檔看不出來。用法：
SK=工作目錄 MODELS=模型目錄 [TIER=0～4 畫質] draw.py 招名 秒,秒 視角JSON 輸出.jpg 欄數 [寬x高] [grass|dirt|cobble] [night]
視角＝[[繞主角角度（0＝正前方，弧度）, 俯角, 距離, 看的高度, 往前幾公尺, 視角], …]。影子是壓平的，只看構圖；正式結果以遊戲畫面為準"""
import sys, json, base64, subprocess, math, os, numpy as np
from pathlib import Path; import moderngl; HERE=Path(__file__).resolve().parent; K,MODELS=os.environ['SK'],os.environ['MODELS']
from PIL import Image, ImageDraw
_have=set(subprocess.run(['git','ls-files','map/m'],capture_output=True,text=True,cwd=HERE.parents[3]).stdout.split()); _miss=[f'map/m/RK{k}{e}' for k in (1,2,3) for e in ('.json','.bin','_0.jpg') if f'map/m/RK{k}{e}' not in _have]
if _miss: sys.exit('本分支沒有這些模型，遊戲裡不會出現，不畫：'+' '.join(_miss))
name,ts,views,out,cols=sys.argv[1:6]; WH=sys.argv[6] if len(sys.argv)>6 else '480x300'; W,H=map(int,WH.split('x')); gnd=sys.argv[7] if len(sys.argv)>7 else 'grass'; night='night' in sys.argv; views=json.loads(views); cols=int(cols)
subprocess.run(['node',str(HERE/'dump.mjs'),name,ts,K+'/d.json'],check=True,env={**os.environ,**({'NIGHT':'1'} if night else {})}); D=json.load(open(K+'/d.json'))
ctx=moderngl.create_standalone_context(backend='egl'); SS=2; ms=ctx.simple_framebuffer((W*SS,H*SS),samples=4); fb=ctx.simple_framebuffer((W*SS,H*SS))
VH='#version 330\n#define attribute in\n#define varying out\nuniform mat4 projectionMatrix,modelViewMatrix,viewMatrix,modelMatrix;uniform vec3 cameraPosition;in vec3 position;in vec2 uv;in vec3 normal;\n'
FH='#version 330\n#define varying in\n#define texture2D texture\nout vec4 _o;\n#define gl_FragColor _o\nuniform mat4 viewMatrix;uniform vec3 cameraPosition;\n'
SUN=np.array((-9,15,7.)); SUN/=np.linalg.norm(SUN); hemiS,hemiG=(np.array((.87,.93,1.))*.6,np.array((.35,.29,.20))*.6) if not night else (np.array((.43,.52,.75))*.22,np.array((.35,.29,.2))*.22); sunC=np.array((1,.94,.84))*.9 if not night else np.array((.62,.70,1.))*.18
LIT='uniform vec3 sunD,sunC,hS,hG;vec3 lit(vec3 n,float s){return mix(hG,hS,.5+.5*n.y)+sunC*max(0.,dot(n,sunD))*s;}'
solid=ctx.program(vertex_shader='#version 330\nuniform mat4 VP,M;in vec3 p,n;in vec3 c;in vec2 t;out vec3 N,Cc;out vec2 U;void main(){N=mat3(M)*n;Cc=c;U=t;gl_Position=VP*M*vec4(p,1.);}',fragment_shader='#version 330\n'+LIT+'uniform sampler2D tex;uniform float tx,sh;in vec3 N,Cc;in vec2 U;out vec4 o;void main(){vec3 a=tx>.5?texture(tex,U).rgb:Cc;if(tx>.5)a=pow(a,vec3(1.));o=vec4(a*lit(normalize(N),sh),1.);}')
def tex(p,mip=True): im=Image.open(p).convert('RGB'); t=ctx.texture(im.size,3,im.tobytes()); t.build_mipmaps(); t.filter=(moderngl.LINEAR_MIPMAP_LINEAR,moderngl.LINEAR); t.anisotropy=8; return t
def vao(p,n,c,t,i):
    A=np.concatenate([p,n,c,t],1).astype('f4'); return ctx.vertex_array(solid,[(ctx.buffer(A.tobytes()),'3f 3f 3f 2f','p','n','c','t')],ctx.buffer(np.asarray(i,'u4').tobytes()),skip_errors=True)
def normals(V,I):
    n=np.zeros_like(V); f=np.cross(V[I[:,1]]-V[I[:,0]],V[I[:,2]]-V[I[:,0]]); [np.add.at(n,I[:,j],f) for j in range(3)]; return n/np.maximum(1e-12,np.linalg.norm(n,axis=1))[:,None]
gt=tex(HERE.parents[2]/f'tex/{gnd}.jpg'); q=20.; ground=vao(np.array([[-q,0,-q],[q,0,-q],[q,0,q],[-q,0,q]]),np.tile((0,1,0),(4,1)),np.ones((4,3)),np.array([[0,0],[9,0],[9,9],[0,9]]),[0,2,1,0,3,2])
rocks=[]
for k in(1,2,3):
    j=json.load(open(f'{MODELS}/RK{k}.json')); b=open(f'{MODELS}/RK{k}.bin','rb').read(); n=j['accessors'][0]['count']
    p=np.frombuffer(b,'<i2',n*4,0).reshape(-1,4)[:,:3]*1e-4; N=np.frombuffer(b,'i1',n*4,j['bufferViews'][1]['byteOffset']).reshape(-1,4)[:,:3]/127.; U=np.frombuffer(b,'<u2',n*2,j['bufferViews'][2]['byteOffset']).reshape(-1,2)/65535.; I=np.frombuffer(b,'<u2',j['accessors'][3]['count'],j['bufferViews'][3]['byteOffset'])
    c=(p.max(0)+p.min(0))/2; p=(p-c)/(p.max(0)-p.min(0)).max(); rocks.append((vao(p,N,np.ones_like(p),U,I),tex(f'{MODELS}/RK{k}_0.jpg')))
Jh=json.load(open(K+f'/{name}.json')); hero=np.fromfile(K+f'/{name}.bin','<i2').reshape(Jh['frames'],-1,3)/8000.; hc=np.fromfile(K+f'/{name}.col','u1').reshape(-1,3)/255.; hc=hc**(1/2.0); hi=np.fromfile(K+f'/{name}.idx','<u4').reshape(-1,3)
# 草：和遊戲差不多高（0.3～0.55 公尺）、差不多密。沒有草時看不出特效被蓋住多少。命中後裂縫兩側照遊戲的規則壓平
_r=np.random.default_rng(5); GN=52000; gp=_r.uniform((-6,-5),(6,9),(GN,2)); gh=_r.uniform(.28,.55,GN); ga=_r.uniform(0,2*np.pi,GN); gl_=_r.normal(0,.10,(GN,2)); gc=np.stack((_r.uniform(.42,.72,GN),_r.uniform(.66,.86,GN),_r.uniform(.10,.20,GN)),1)*(1. if not night else .42)
def _hash(p): a=np.stack((p[...,0],p[...,1],p[...,0]),-1)*np.array((.1031,.1030,.0973)); a-=np.floor(a); a=a+(a*(a[...,[1,2,0]]+33.33)).sum(-1)[...,None]; v=(a[...,0]+a[...,1])*a[...,2]; return v-np.floor(v)
def _rough(p): i=np.floor(p); f=p-i; f=f*f*(3-2*f); h=lambda x,y:_hash(i+np.array((x,y))); m=lambda a,b,t:a+(b-a)*t; return m(m(h(0,0),h(1,0),f[:,0]),m(h(0,1),h(1,1),f[:,0]),f[:,1])
_ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
gr=_r.uniform(0,1,(GN,2))
def grass(t,hit=.52,life=4 if int(os.environ.get('TIER',1))>=4 else 3,spin=()):      # 和 meadow.mjs 的 turfTorn 同一套算法
    h=gh.copy(); lean=gl_.copy(); col=gc.copy()
    if name=='GS_CRAG' and t>hit:
        k=min(1,(t-hit)*9)*max(0,1-max(0,t-hit-life)*.75); to=gp-np.array((0,1.55)); a=np.clip(to[:,1]/3.65,0,1); to[:,1]-=a*3.65; far=np.hypot(*to.T); d=to/np.maximum(far,.05)[:,None]*.35+np.stack((np.sign(to[:,0])*.65,0*far),1); rd=np.stack((np.cos(ga),np.sin(ga)),1)
        e=.42+.95*(.62*_rough(gp*1.9+7)+.38*_rough(gp*5.3)); inner=(1-_ss(e-.12,e+.10,far))*k; outer=(1-_ss(e+.05,e+.62,far))*k; left=1+inner*((gr[:,0]<.32)*(.45+.45*gr[:,1])-1); press=np.minimum(1.6,np.maximum(outer*1.05,inner*1.55))
        lean=lean+(d*(1.35*outer+.5*inner)[:,None]+rd*(.45*outer+1.2*inner)[:,None])*h[:,None]; lean*=(1+inner*(left-1))[:,None]; h=h*left*(1-.55*press); col=col*(1-.62*inner[:,None])+np.array((.50,.38,.20))*.62*inner[:,None]
    for cx,cz,start,arc,k in spin:      # 迴身橫掃：劍掃到哪、草倒到哪
        d=gp-np.array((cx,cz)); far=np.hypot(*d.T); lag=arc-np.mod(np.arctan2(d[:,0],d[:,1])-start,2*np.pi); rim=3.05+.55*(_rough(gp*1.7+3)-.4)
        a=_ss(0,.45,lag)*(1-_ss(5.5,13,lag+2*_rough(gp*2.3)))*_ss(.45,.95,far)*(1-_ss(rim-.45,rim+.12,far))*k; a=a*(1+.22*np.sin(lag*2.6)*np.exp(-np.maximum(lag,0)*.45))
        lean=lean+(d*.86+np.stack((d[:,1],-d[:,0]),1)*.5)/np.maximum(far,.05)[:,None]*(1.35*a*h)[:,None]; h=h*(1-.55*np.minimum(1.6,a*1.05))
    w=np.where(h<.02,0,.016); x,z=gp.T; c,s=np.cos(ga)*w,np.sin(ga)*w; P=np.zeros((GN,3,3)); P[:,0]=np.stack((x-c,0*x,z-s),1); P[:,1]=np.stack((x+c,0*x,z+s),1); P[:,2]=np.stack((x+lean[:,0],h,z+lean[:,1]),1); C=np.repeat(col[:,None],3,1); C[:,:2]*=.42
    put(vao(P.reshape(-1,3),np.tile((0,1.,0),(GN*3,1)),C.reshape(-1,3),np.zeros((GN*3,2)),np.arange(GN*3)),np.eye(4))
def persp(f,a,n=.05,r=300): t=1/math.tan(math.radians(f)/2); return np.array([[t/a,0,0,0],[0,t,0,0],[0,0,(r+n)/(n-r),2*r*n/(n-r)],[0,0,-1,0.]])
def look(e,t): z=e-t; z/=np.linalg.norm(z); x=np.cross((0,1,0),z); x/=np.linalg.norm(x); y=np.cross(z,x); M=np.eye(4); M[0,:3],M[1,:3],M[2,:3]=x,y,z; M[:3,3]=-M[:3,:3]@e; return M
m4=lambda M:np.asarray(M,'f4').T.tobytes(); SH=np.eye(4); SH[0,1]=-SUN[0]/SUN[1]; SH[2,1]=-SUN[2]/SUN[1]; SH[1,1]=0; SH[1,3]=.004
cells=[]; cache={}
for fr in D:
    V=hero[min(fr['f'],Jh['frames']-1)]; z0=fr.get('z',0); V=V+np.array((0,0,z0)); hv=vao(V,normals(V,hi),hc,np.zeros((len(V),2)),hi)
    for v in views:
        yaw,up,dist,ly,az=v[:5]; fov=v[5] if len(v)>5 else 45; t=np.array((0,ly,az+z0)); e=t+dist*np.array((math.sin(yaw)*math.cos(up),math.sin(up),math.cos(yaw)*math.cos(up))); P,Vw=persp(fov,W/H),look(e,t)
        ms.use(); ctx.clear(*((.62,.76,.88) if not night else (.05,.07,.14)),1.); ctx.enable(moderngl.DEPTH_TEST); ctx.disable(moderngl.BLEND|moderngl.CULL_FACE); ctx.depth_mask=True if hasattr(ctx,'depth_mask') else None
        for k,x in(('sunD',SUN),('sunC',sunC),('hS',hemiS),('hG',hemiG)): solid[k]=tuple(x)
        solid['VP'].write(m4(P@Vw)); solid['sh']=1.
        def put(va,M,tx=0,tt=None): solid['M'].write(m4(M)); solid['tx']=tx; tt and tt.use(0); va.render()
        put(ground,np.eye(4),1,gt)
        R=[(rocks[x['rock']],np.frombuffer(base64.b64decode(x['m']),'<f4').reshape(-1,4,4)) for x in fr['L'] if 'rock' in x]
        # 平面影子：把物件壓到地上，用暗色
        shc=vao(V,np.tile((0,1.,0),(len(V),1)),np.tile((.16,.2,.08),(len(V),1)),np.zeros((len(V),2)),hi); solid['sh']=.0; put(shc,SH)
        for (va,tt),Ms in R:
            for M in Ms: solid['hS']=(.10,.13,.06); solid['hG']=(.10,.13,.06); put(va,SH@M.T,0)
        solid['hS']=tuple(hemiS); solid['hG']=tuple(hemiG); solid['sh']=1.
        put(hv,np.eye(4))
        for (va,tt),Ms in R:
            for M in Ms: put(va,M.T,1,tt)
        if gnd=='grass': grass(fr['t'],spin=fr.get('spin',()))
        ctx.enable(moderngl.BLEND); ctx.blend_func=(moderngl.ONE,moderngl.ONE_MINUS_SRC_ALPHA); ms.depth_mask=False
        for x in sorted([x for x in fr['L'] if 'vs' in x],key=lambda x:x['order']):
            df=''.join(f'#define {k} {v}\n' for k,v in x['def'].items()); key=df+x['vs']+x['fs']; pr=cache.get(key) or cache.setdefault(key,ctx.program(vertex_shader=VH+df+'\n'.join(l for l in x['vs'].split('\n') if '#include' not in l),fragment_shader=FH+df+x['fs']))
            for k,M in(('projectionMatrix',P),('modelViewMatrix',Vw),('viewMatrix',Vw),('modelMatrix',np.array(x.get('mw') or np.eye(4)).reshape(4,4).T)):
                if k in pr: pr[k].write(m4(M))
            if 'cameraPosition' in pr: pr['cameraPosition']=tuple(e)
            if 'sunView' in x['u']: x['u']['sunView']=(Vw[:3,:3]@SUN).tolist()
            for k,u in x['u'].items():
                if k in pr: pr[k]=tuple(u) if isinstance(u,list) else float(u)
            B=[]
            for k,a in x['at'].items():
                if k in pr: B.append((ctx.buffer(base64.b64decode(a['d'])),f"{a['s']}f"+('/i' if a['inst'] else ''),k))
            va=ctx.vertex_array(pr,B,ctx.buffer(base64.b64decode(x['idx'])))
            if x['off']: ctx.polygon_offset=(-3,-6)
            ms.depth_mask=bool(x.get('dw')); (ctx.enable if x.get('cull') else ctx.disable)(moderngl.CULL_FACE)
            va.render(vertices=int(x['count']),instances=x['inst'] if x['inst'] else 1) if x['count']>0 else None; ctx.polygon_offset=(0,0)
        ms.depth_mask=True; ctx.disable(moderngl.CULL_FACE); ctx.copy_framebuffer(fb,ms); im=Image.frombytes('RGB',(W*SS,H*SS),fb.read(components=3)).transpose(Image.FLIP_TOP_BOTTOM).resize((W,H),Image.LANCZOS); ImageDraw.Draw(im).text((6,4),f"{fr['t']:.2f}s",fill='white',stroke_width=2,stroke_fill='black',font_size=18); cells.append(im)
S=Image.new('RGB',(W*cols,H*((len(cells)+cols-1)//cols)))
for i,c in enumerate(cells): S.paste(c,(W*(i%cols),H*(i//cols)))
S.save(out,quality=91); print(out,len(cells))
