// 連鎖閃電，超高與極致。四段：杖頭聚電 → 主電擊中 → 一隻接一隻跳出弧形電流 → 地面與身上殘電。
// 命中順序與位置用規則傳來的 s.path；這裡只畫，不選目標。
import {crest} from './staff_height.mjs'
import {inkBurst} from './fx_ink020.mjs'
import {NOISE,groundV,dustV} from './fx_gs_sky020.mjs'
const sat=x=>Math.min(1,Math.max(0,x)), ease=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t)}
export const CHAIN={hop:.05,hold:.42,end:1.65}, MAX=4
const HASH=`float h1(float x){ return fract(sin(x*127.1)*43758.5453); }
float jag(float x,float s){ float i=floor(x),f=x-i; return mix(h1(i+s),h1(i+1.+s),f)*2.-1.; }`
// 每股電：一條朝鏡頭的折線。kind 0 主幹、1 伴隨細電、2 分岔、3 身上亂竄、4 杖頭環繞
const boltV=HASH+`
attribute vec4 strand; uniform vec3 A[4],B[4]; uniform float on[4],arch[4]; uniform float t,wind; uniform vec3 tip;
varying vec2 st; varying float pw,kd;
vec3 trunk(int l,float u,float s,float amp){ vec3 a=A[l],b=B[l],d=b-a; float L=length(d); vec3 f=d/max(L,.001), sd=normalize(cross(f,vec3(0.,1.,.001))), up=cross(sd,f); float w=sin(3.1416*u);
  float fr=max(3.,L*1.7); vec2 j=vec2(jag(u*fr,s),jag(u*fr,s+31.))*.62+vec2(jag(u*fr*2.7,s+7.),jag(u*fr*2.7,s+53.))*.30+vec2(jag(u*fr*6.,s+11.),jag(u*fr*6.,s+71.))*.13;
  return a+d*u+vec3(0.,arch[l]*w,0.)+(sd*j.x+up*j.y)*amp*min(1.,w*2.6)*min(1.,L*.35); }
vec3 dirOf(float s){ float a=h1(s)*6.2832,z=h1(s+3.)*1.7-.55; return normalize(vec3(sin(a),z,cos(a))); }
vec3 at(float u,int l,float id,float s){
  if(kd<.5)return trunk(l,u,s,.30); if(kd<1.5)return trunk(l,u,s+id*17.,.50);
  if(kd<2.5){ float u0=.12+.76*h1(id*3.1+float(l)); vec3 o=trunk(l,u0,s,.30), e=dirOf(id*5.3+s)*(.7+.9*h1(id+s)); float w=sin(3.1416*min(1.,u*.9+.05)); return o+e*u+vec3(jag(u*5.,s+id),jag(u*5.,s+id+9.),jag(u*5.,s+id+19.))*.16*w; }
  if(kd<3.5){ vec3 a=dirOf(id*7.7+s)*vec3(.62,.50,.62),b=dirOf(id*7.7+s+40.)*vec3(1.05,.75,1.05); vec3 q=mix(a,b,u); q=normalize(q)*mix(length(a),length(b),u); return B[l]+vec3(0.,-.12,0.)+q+vec3(jag(u*6.,s+id),jag(u*6.,s+id+9.),jag(u*6.,s+id+19.))*.15; }
  float an=id*2.4+u*2.7+t*7., r=mix(.62,.16,wind)*(1.+.3*jag(u*6.,s+id)); return tip+vec3(sin(an)*r,(h1(id)-.5)*.9+.35*jag(u*5.,s+id+5.)*.5+(u-.5)*.3,cos(an)*r); }
void main(){ float id=strand.x; kd=strand.y; int l=int(strand.z+.5); st=vec2(uv.x,uv.y*2.-1.); float beat=floor(t*(kd<.5?26.:20.)+id*.37), s=beat*1.7+id*2.3+float(l)*13.;
  float age=kd>3.5?1.:t-on[l]; pw=0.;
  if(kd<2.5){ float grow=clamp(age/.05,0.,1.); pw=step(0.,age)*(1.-smoothstep(.20,.42,age))*step(uv.x,grow+.02); if(kd>.5)pw*=step(.28,h1(s+3.)); }
  else if(kd<3.5){ pw=step(.03,age)*(1.-smoothstep(.35,1.45,age))*step(mix(.15,.78,smoothstep(.3,1.2,age)),h1(s+8.)); }
  else pw=step(t,0.)*smoothstep(0.,.25,wind)*step(.25,h1(s+4.));
  if(on[l]>90.&&kd<3.5)pw=0.; if(pw<=0.){ gl_Position=vec4(0.,0.,9.,1.); return; }
  float u=uv.x,e=.012; vec4 p=viewMatrix*vec4(at(u,l,id,s),1.), q=viewMatrix*vec4(at(min(1.,u+e),l,id,s),1.), r=viewMatrix*vec4(at(max(0.,u-e),l,id,s),1.); vec2 d=q.xy-r.xy; float n=length(d); d=n<1e-5?vec2(1.,0.):d/n;
  float w=strand.w*(kd<1.5?1.:1.-.8*u)*(.75+.5*h1(s+1.))*(kd<.5?1.-.55*smoothstep(.12,.42,age):1.); p.xy+=vec2(-d.y,d.x)*st.y*w; p.z+=.25; gl_Position=projectionMatrix*p; }`
const boltF=`varying vec2 st; varying float pw,kd; void main(){ if(pw<=0.)discard; float d=abs(st.y), core=1.-smoothstep(.07,.17,d), mid=1.-smoothstep(.12,.40,d), glow=exp(-d*d*6.5)*(1.-smoothstep(.85,1.,d));
  vec3 c=mix(vec3(.36,.08,.92),vec3(.72,.40,1.),mid); c=mix(c,vec3(1.12,1.04,1.18),core); float a=max(core,max(mid*.92,glow*.52))*pw; gl_FragColor=vec4(c,a); }`
const zapV='attribute vec4 seat; uniform vec3 B[4]; uniform float on[4],low[4]; uniform vec3 foot; uniform float t; varying vec2 st; varying float age,sd,own; void main(){ int l=int(seat.x+.5); own=seat.y; st=uv; sd=seat.z; age=own>.5?-1.:t-on[l]; vec3 p=own>.5?foot:vec3(B[l].x,low[l],B[l].z); vec4 e=viewMatrix*vec4(p+position*seat.w,1.); gl_Position=projectionMatrix*e; vec4 n=projectionMatrix*vec4(e.xy,min(e.z+.42,-.3),1.); gl_Position.z=n.z/n.w*gl_Position.w; if(own<.5&&on[l]>90.)gl_Position=vec4(0.,0.,9.,1.); }'
const zapF=NOISE+`
varying vec2 st; varying float age,sd,own; uniform float t,wind,day; void over(inout vec3 c,inout float al,vec3 k,float a){ a=clamp(a,0.,1.); float o=a+al*(1.-a); c=(k*a+c*al*(1.-a))/max(.001,o); al=o; }
void main(){ vec2 p=(st-.5)*2.; float r=length(p); if(r>1.)discard; float a=atan(p.y,p.x), beat=floor(t*14.+sd*7.), live, reach;
  if(own>.5){ live=step(t,0.)*wind; reach=.25+.65*wind; } else { live=step(0.,age)*(1.-smoothstep(.75,1.6,age)); reach=clamp(age/.12,0.,1.)*.96; } if(live<=0.)discard;
  float best=9.,bw=9.; for(int i=0;i<8;i++){ float k=float(i),b=6.2832*(k+.6*h2(vec2(k,sd)))/8.,L=reach*(.60+.40*h2(vec2(k,sd+4.))); float d=mod(a-b+3.14159,6.2832)-3.14159; if(abs(d)>1.3||r>L)continue; float j=(n2(vec2(r*7.+k*5.,sd))-.5)*.34+(n2(vec2(r*19.+k*3.,sd+2.))-.5)*.13; float q=abs(d*r-j*min(1.,r*3.)); float w=.030*(1.-r/L)+.005; best=min(best,q/w);
    float s0=L*(.3+.3*h2(vec2(k,9.))),run=r-s0,g=mod(k,2.)<.5?1.:-1.; if(run>0.&&run<L*.45){ float u=(d*r-j*min(1.,r*3.))*g; best=min(best,abs(u-run*.7-(n2(vec2(run*20.,k))-.5)*.09)/(.013*(1.-run/(L*.45))+.003)); } }
  float flick=own>.5?.75+.25*step(.4,h1x(beat)):mix(1.,step(.45,h2(vec2(floor(a*2.),beat))),smoothstep(.25,.6,age)); vec3 c=vec3(0.); float al=0.;
  float early=own>.5?.55:1.-smoothstep(.10,.75,age);
  over(c,al,vec3(.07,.03,.15),(1.-smoothstep(.35,1.,r))*.62*early*mix(.7,1.,day)); over(c,al,vec3(.45,.16,.98),exp(-r*r*4.5)*.60*early); 
  over(c,al,vec3(.55,.24,1.),exp(-best*.55)*.75*live*flick); over(c,al,vec3(1.05,.96,1.14),(1.-smoothstep(.7,1.3,best))*live*flick);
  if(own<.5){ float x=clamp(age/.26,0.,1.),f=.98*(1.-pow(1.-x,3.)); over(c,al,vec3(.86,.66,1.1),exp(-pow((r-f+(n2(vec2(a*5.,sd))-.5)*.05)/.022,2.))*(1.-x)); over(c,al,vec3(1.1,1.02,1.16),exp(-r*r*26.)*(1.-smoothstep(.03,.28,age))); }
  if(al<.004)discard; gl_FragColor=vec4(c,al*smoothstep(1.,.86,r)); }`.replace('h1x(beat)','h2(vec2(beat,3.))')
const wispF=NOISE+`varying vec2 st; varying float k,sd; uniform float day; void main(){ if(k<=0.||k>=1.)discard; vec2 p=(st-.5)*2.; float r=length(p),f=.6*n2(p*2.2+sd*9.-vec2(0.,k*2.))+.4*n2(p*5.-sd*5.); float a=smoothstep(1.,.1,r+.9*(f-.42))*smoothstep(0.,.15,k)*(1.-smoothstep(.35,1.,k))*.34; gl_FragColor=vec4(mix(vec3(.34,.24,.50),vec3(.78,.68,.95),f)*mix(.7,1.,day),a); }`

export function createChain(T,scene,{tier=3,camera=null,height=null}={}){
  let g=null,live=null,P
  const rnd=n=>{let s=n;return()=>((s=s*16807%2147483647)/2147483647)}
  const mat=(v,f,u)=>new T.ShaderMaterial({vertexShader:v,fragmentShader:f,uniforms:u,transparent:true,depthWrite:false,side:T.DoubleSide})
  const inst=(base,rows,names)=>{const n=rows.length,q=new T.InstancedBufferGeometry().copy(base);q.instanceCount=n;names.forEach((k,j)=>q.setAttribute(k,new T.InstancedBufferAttribute(new Float32Array(rows.flatMap(r=>r[j])),4)));return q}
  function build(){
    g=new T.Group();g.name='ST_CHAIN_INK';g.visible=false;scene.add(g)
    const hi=tier>3,R=rnd(47),add=(geo,m,o)=>{const q=new T.Mesh(geo,m);q.frustumCulled=false;q.renderOrder=o;g.add(q);return q}
    const v3=()=>Array.from({length:MAX},()=>new T.Vector3()),u={A:{value:v3()},B:{value:v3()},on:{value:[99,99,99,99]},arch:{value:[0,0,0,0]},low:{value:[0,0,0,0]},t:{value:-1},wind:{value:0},tip:{value:new T.Vector3()},foot:{value:new T.Vector3()},day:{value:1}}
    const rows=[];for(let l=0;l<MAX;l++){rows.push([[0,0,l,.50-.04*l]]);for(let i=1;i<=(hi?3:2);i++)rows.push([[i,1,l,.15]]);for(let i=0;i<(hi?6:3);i++)rows.push([[i+4,2,l,.13]]);for(let i=0;i<(hi?9:5);i++)rows.push([[i+10,3,l,.12]])}
    for(let i=0;i<(hi?9:5);i++)rows.push([[i+20,4,0,.12]])
    const bolts=add(inst(new T.PlaneGeometry(1,1,40,1),rows,['strand']),mat(boltV,boltF,u),12)
    const plane=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),zaps=add(inst(plane,[...Array.from({length:MAX},(_,i)=>[[i,0,3.7+i*5.1,4.6-.3*i]]),[[0,1,2.3,4.4]]],['seat']),mat(zapV,zapF,u),4)
    const VIO=[[1.12,1.04,1.18],[.70,.36,1.],[.26,.05,.72]],bits=Array.from({length:MAX},(_,i)=>inkBurst(T,scene,VIO,{n:hi?16:9,size:[.62,.12],speed:2.9,life:.42,seed:31+i*12,order:11}))
    const wisps=Array.from({length:MAX},()=>{const w={t:{value:-1},day:u.day};const m=add(inst(new T.PlaneGeometry(1,1),Array.from({length:hi?6:3},(_,i)=>[[i*2.4+R(),.4+.5*R(),1.2+1.1*R(),0],[R(),.15+.12*i,.8+.4*R(),.7+.5*R()]]),['puff','look']),mat(dustV,wispF,w),6);m.userData.t=w.t;return m})
    P={u,bolts,zaps,bits,wisps}
  }
  const hide=s=>{if(s&&live!==s)return;live=null;if(g){g.visible=false;for(const b of P.bits)b.clear()}}
  return { hide, warm(){if(!g)build();g.visible=true;for(const b of P.bits)b.warm()},
    // t＜0 蓄電；path 到了以後 t＝離第一擊的秒數
    paint(s,foot,tip,path,t,wind,dt,day){
      if(t>=CHAIN.end+CHAIN.hop*MAX){if(live===s)hide();return false}
      if(!g)build();const {u}=P
      if(live!==s){hide();live=s;s.hits=0;s.cam=0;u.on.value.fill(99)}
      g.visible=true;u.t.value=t;u.wind.value=wind;u.day.value=day;u.tip.value.copy(tip);u.foot.value.copy(foot).y+=.06
      if(path&&t>=0){let a=tip;for(let i=0;i<Math.min(MAX,path.length);i++){const b=path[i];if(i||t<.06||u.on.value[i]>90)u.A.value[i].copy(a);u.B.value[i].copy(b);u.on.value[i]=i*CHAIN.hop;const start=u.A.value[i],L=start.distanceTo(b)
          const normal=i?Math.min(1.5,.35+.22*L):.12*L*.3
          u.arch.value[i]=Math.max(normal,crest(start,b,height))
          const y=height?.(b.x,b.z);u.low.value[i]=(Number.isFinite(y)?y:b.y-.94)+.07
          if(t>=i*CHAIN.hop&&s.hits<=i){s.hits=i+1;const c=camera?.();P.bits[i].fire(b,c?Math.atan2(c.position.x-b.x,c.position.z-b.z):0)}
          P.wisps[i].position.set(b.x,b.y-.2,b.z);P.wisps[i].userData.t.value=t-i*CHAIN.hop;P.wisps[i].visible=t>i*CHAIN.hop;a=b} for(let i=path.length;i<MAX;i++)P.wisps[i].visible=false}
      else for(const w of P.wisps)w.visible=false
      for(const b of P.bits)b.step(dt); return true },
    dispose(){hide();if(!g)return;scene.remove(g);g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});for(const b of P.bits)b.dispose();g=null}
  }
}
