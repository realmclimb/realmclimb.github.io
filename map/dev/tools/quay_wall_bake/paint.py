import numpy as np,cv2
import importlib.util as iu
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
_Q=np.load('/dev/shm/quay/strokes.npz');DRY=_Q['dry'].astype(np.float32);WET=_Q['wet'].astype(np.float32);SALT=-5.1
src=open('/dev/shm/vein/paint.py').read();exec(src[src.index('def noise('):src.index('def color(')]);exec(src[src.index('def ramp('):src.index('L.vn=None')]);exec(src[src.index('def refl('):src.index('def strokes(')])
h1=lambda x,s:np.abs(np.sin(x*12.9898+s*4.1)*43758.5453)%1
def samp(P,on,rid,lib,px):   # 依面的朝向取平面座標；每顆石頭位移、翻轉不同
    top=np.abs(on[:,1])>.8;side=np.abs(on[:,0])>.8;u=np.where(side,P[:,2],P[:,0])/px;v=np.where(top,P[:,2],-P[:,1])/px;fl=np.where(h1(rid,6)>.5,-1,1);u=u*fl
    h,W=lib.shape[:2];x=refl(u+h1(rid,8)*2931,W);y=refl(v*np.where(h1(rid,9)>.5,-1,1)+h1(rid,10)*2199,h);q=len(x);z=-(-q//4096)*4096;fx=np.zeros(z,np.float32);fy=np.zeros(z,np.float32);fx[:q]=x;fy[:q]=y
    return np.concatenate([cv2.remap(lib,fx[i:i+4096*2048].reshape(-1,4096),fy[i:i+4096*2048].reshape(-1,4096),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT_101).reshape(-1,3) for i in range(0,z,4096*2048)])[:q]
def color(p,on,cv,ao,inf):
    rid,ry,gap,mo,cell,ce,kd,nb=inf.T;ry=np.clip(ry,0,1);up=on[:,1];brk=noise(p,.045,3)*.5+noise(p,.017,4)*.5;big=noise(p,.5,5);cv0,cv1=cv.T;y=p[:,1]
    sl=SALT+.035*noise(p,.30,61)+.022*noise(p,.09,62)+.012*noise(p,.03,63);wet=ss(.02,-.05,y-sl)
    fac=rid*31;st=samp(p,on,rid,DRY,.0026);sw=samp(p,on,rid+.5,WET,.0026)
    v=.50+.13*(h1(rid,1)-.5)+.13*(h1(cell,3)-.5)+.62*up-.36*on[:,0]+.20*(ry-.45)+.07*big+.05*brk
    dry=ramp(v,[(46,70,103),(62,91,131),(75,109,155),(89,127,178),(109,154,210)]);dry*=1+.08*(h1(rid,7)-.5)[:,None]*np.array([-1.3,-.2,1.]);dry*=1+(st-1)*1.15
    w=ramp(v-.04,[(28,55,71),(42,71,92),(52,84,110),(63,98,128),(78,120,156)]);w*=1+(sw-1)*1.15
    col=dry*(1-wet[:,None])+w*wet[:,None]
    # 磨亮的稜：1～2 公分、斷續，朝上朝左較亮
    lit=.22+.78*ss(.15,.80,ry+.35*up-.2*on[:,0]+.12*brk);e=ss(.05,.19,-cv0+brk*.05)*.75+ss(.05,.16,-cv1+brk*.04)*.35
    gg=gap+brk*.02+noise(p,.10,9)*.030;e=np.maximum(e,ss(.034,.0,np.abs(gg-.082))*1.25*ss(-.45,.15,noise(p,.15,11)+.25));e=np.maximum(e,ss(.13,.02,gg)*.45);e=np.maximum(e,ss(.0075,.001,ce+brk*.003)*ss(-.15,.35,noise(p,.13,31)+.5*up+.3*(ry-.5))*.6*ss(.02,.07,-cv1));e=np.clip(e*lit,0,1)
    ec=np.array([118,180,240])*(1-wet[:,None])+np.array([92,138,178])*wet[:,None];col=col*(1-e[:,None]*.90)+ec*(1+(st-1)*.7)*e[:,None]*.90
    c=np.clip(ss(.05,.22,cv0+brk*.04)*.55+ss(.04,.2,cv1+brk*.04)*.6,0,1);col*=(1-.50*c)[:,None]*np.array([.90,.96,1.])
    # 鹽漬線
    s=ss(.075,.0,np.abs(y-sl+.012))*(.35+.65*ss(-.25,.25,brk+noise(p,.08,64)));s=np.maximum(s,ss(.16,.0,y-sl)*(y>sl)*ss(.15,.55,noise(p,.05,65)+.3*brk)*.55)*(kd<.5);col=col*(1-s[:,None]*.82)+np.array([176,206,228])*(.88+.35*brk[:,None])*s[:,None]*.82
    # 水下的綠
    low=ss(SALT-.1,SALT-2.6,y);g=ss(.10,.62,noise(p,.62,71)*.55+noise(p,.2,72)*.30+brk*.22+low*.34-.18*(ry-.3)-.16*ss(.02,.25,gap)+.22*ss(.5,-.3,up))*wet*.78
    gc=ramp(.5+.6*brk+.25*up+.15*noise(p,.06,73),[(12,48,56),(18,66,78),(24,90,100),(38,120,132)])*(1+(sw-1)*.9);col=col*(1-g[:,None])+gc*g[:,None]
    # 縫
    jj=ss(.012,-.004,gap)[:,None]*((kd<2)&(y<-.07))[:,None];jj=np.maximum(jj,(kd==1)[:,None]*1.);col=col*(1-jj)+np.array([26,50,74])*(1+.5*brk[:,None])*jj
    col*=(.24+.76*ss(.05,.92,ao))[:,None]*np.array([.94,.97,1.])
    m=kd==2;mc=ramp(.45+.55*brk+.35*up+.25*noise(p,.09,74)-.35*ss(.0,.10,cv0),[(10,34,38),(14,54,62),(20,76,90),(32,104,122),(58,140,156)]);col[m]=(mc*(.45+.55*ao)[:,None])[m]
    b=kd==3;bc=ramp(.55+.4*brk+.35*up-.9*ss(.03,.2,cv0)+.5*ss(.03,.2,-cv0),[(74,92,102),(124,146,158),(166,186,198),(196,214,224)]);col[b]=(bc*(.6+.4*ao)[:,None])[b]
    return col
