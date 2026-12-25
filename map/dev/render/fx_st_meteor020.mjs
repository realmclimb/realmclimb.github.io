// 隕火，超高與極致。四段：雲渦與火圈 → 隕石拖火墜落 → 砸地爆開 → 焦坑、餘火與濃煙。
// 只管畫面；落點、延遲與半徑用規則的 s.target、S.delay、S.shape.r。
import {inkAtlas,inkGLSL,inkBurst} from './fx_ink020.mjs'
import {flatV,NOISE,groundV,rayV,dustV} from './fx_gs_sky020.mjs'
const sat=x=>Math.min(1,Math.max(0,x)), ease=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t)}
export const METEOR={size:1.2,high:8.6,back:.95,end:2.3}
const FIRE=`
vec3 fireTone(float h){ // 0 暗紅 → 1 白黃
  vec3 c=mix(vec3(.30,.02,.01),vec3(.95,.20,.02),smoothstep(0.,.35,h)); c=mix(c,vec3(1.,.55,.08),smoothstep(.30,.62,h)); return mix(c,vec3(1.12,1.02,.66),smoothstep(.62,1.,h)); }
float fb(vec2 p){ return .52*n2(p)+.30*n2(p*2.1+7.)+.18*n2(p*4.3+3.); }`
// 岩石：切面深灰、裂縫透出熔岩光。heat 1 滾燙 → 0 冷掉
const rockV=`
#ifdef ROCKS
attribute vec4 spot,turn;
#endif
varying vec3 op,wp; varying float seed;
vec3 spin(vec3 v,vec4 q){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ vec3 p=position; op=p; seed=0.;
  #ifdef ROCKS
  seed=float(gl_InstanceID)*3.7; p=spin(p*spot.w,turn)+spot.xyz;
  #endif
  vec4 w=modelMatrix*vec4(p,1.); wp=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`
const rockF=NOISE+FIRE+`
varying vec3 op,wp; varying float seed; uniform float heat,day,t,vein;
vec3 h3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
void main(){
  vec3 n=normalize(cross(dFdx(wp),dFdy(wp))), q=op*vein+seed, c=floor(q), f=fract(q); if(dot(n,cameraPosition-wp)<0.)n=-n;
  float a=9.,b=9.; for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec3 g=vec3(i,j,k), r=g+h3(c+g)-f; float d=dot(r,r); if(d<a){b=a;a=d;}else if(d<b)b=d; }
  float gap=sqrt(b)-sqrt(a), crack=1.-smoothstep(.015,.060+.035*heat,gap+.05*(n2(op.xy*9.+op.z*7.)-.4)), glow=exp(-gap*9.);
  float key=max(0.,dot(n,normalize(vec3(.45,.75,.40)))), rim=pow(1.-max(0.,dot(n,normalize(cameraPosition-wp))),2.2);
  vec3 stone=mix(vec3(.13,.095,.10),vec3(.27,.20,.19),n2(op.xy*5.+op.z*3.))*(.42+.85*key)*mix(.45,1.,day);
  float pulse=.85+.15*sin(t*9.+op.x*5.);
  vec3 col=stone+vec3(.80,.13,.01)*glow*heat*.55*pulse; col=mix(col,fireTone(.36+.36*heat*pulse),crack*smoothstep(.02,.25,heat));
  col=mix(col,vec3(.05,.03,.03),crack*(1.-smoothstep(.02,.25,heat))*.7); col+=vec3(1.,.30,.05)*rim*heat*.42;
  gl_FragColor=vec4(col,1.); }`
const cloudF=NOISE+FIRE+`
varying vec2 st; uniform float t,open;
void main(){ vec2 p=(st-.5)*2.; float r=length(p); if(r>1.)discard; float a=atan(p.y,p.x), s=a+2.6/(r+.3)-t*1.5;
  float f=.5*loopN(s,r*2.,2.1)+.32*loopN(s,r*5.,4.4)+.18*loopN(s,r*9.,9.);
  float body=smoothstep(1.,.40,r+.55*(f-.35)); float vein=smoothstep(.58,.76,f)*(1.-smoothstep(.40,.85,r))*.72+exp(-r*r*34.)*1.2;
  vec3 c=mix(vec3(.10,.05,.07),vec3(.34,.13,.12),smoothstep(.3,.75,f)); c=mix(c,fireTone(clamp(vein*.8,0.,1.)),clamp(vein,0.,1.));
  gl_FragColor=vec4(c,body*open*.94); }`
// 地面：火圈預告、焦黑、衝擊火環、熔岩板塊冷卻
const groundF=NOISE+FIRE+`
varying vec2 st; uniform float t,wind,R,span,day,seed;
float band(float r,float c,float w){ return exp(-pow((r-c)/w,2.)); }
vec2 cells(vec2 p){ vec2 c=floor(p),f=fract(p); float a=9.,b=9.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j),r=g+vec2(h2(c+g),h2(c+g+17.3))-f; float d=dot(r,r); if(d<a){b=a;a=d;}else if(d<b)b=d; } return vec2(sqrt(a),sqrt(b)); }
void over(inout vec3 c,inout float al,vec3 k,float a){ a=clamp(a,0.,1.); float o=a+al*(1.-a); c=(k*a+c*al*(1.-a))/max(.001,o); al=o; }
void main(){ vec2 p=(st-.5)*span; float r=length(p),a=atan(p.y,p.x); if(r>span*.5)discard; vec3 c=vec3(0.); float al=0.;
  float wob=(loopN(a,1.,6.)-.5)*.20+(loopN(a+t*.6,2.,17.)-.5)*.13;
  if(t<.10){ float k=smoothstep(0.,.35,wind)*(1.-smoothstep(0.,.10,t)), g=mix(.6,1.,smoothstep(0.,.5,wind));
    float lip=band(r+wob*.6,R*.95*g,.10), soft=band(r+wob,R*.93*g,.42);
    vec2 v=cells(p*1.5+seed); float net=(1.-smoothstep(.03,.12,v.y-v.x))*smoothstep(.15,1.,wind)*(1.-smoothstep(R*.35,R*.9,r))*smoothstep(.35,.7,n2(p*.9+seed));
    over(c,al,vec3(.10,.03,.02),(1.-smoothstep(R*.6,R*1.05,r))*.38*k*wind); over(c,al,vec3(.95,.24,.03),soft*.55*k); over(c,al,fireTone(.62),net*.75*k); over(c,al,fireTone(.86+.2*wob),lip*k); }
  if(t>=0.){ float x=clamp(t/.36,0.,1.),front=R*1.06*(1.-pow(1.-x,3.)), f=n2(p*1.7+seed);
    over(c,al,vec3(.07,.045,.04),(1.-smoothstep(R*.50,R*1.04,r+(f-.5)*1.5))*(1.-smoothstep(1.35,2.2,t))*mix(.80,.92,day));
    vec2 v=cells(p*1.15+seed+(vec2(n2(p*2.),n2(p*2.+9.))-.5)*.5); float gap=v.y-v.x, cool=1.-smoothstep(.45,1.95,t+r*.13), area=smoothstep(front,front-.4,r)*(1.-smoothstep(R*.42,R*.80,r+(f-.5)*1.2));
    over(c,al,vec3(.95,.25,.04),exp(-gap*6.)*area*cool*.75); over(c,al,fireTone(.35+.65*cool*(1.12-r/R)),(1.-smoothstep(.05,.05+.13*cool+.01,gap))*area*smoothstep(0.,.25,cool));
    float fade=1.-smoothstep(.25,.85,t); float lip=band(r+wob*.8,front,.12+.08*x), wake=smoothstep(front-1.8,front,r+wob)*(1.-smoothstep(front-.02,front+.08,r+wob*.8))*smoothstep(.30,.75,loopN(a,r*.4,13.));
    over(c,al,fireTone(.52),wake*.8*fade); over(c,al,fireTone(.95),lip*fade); over(c,al,vec3(1.15,1.05,.74),exp(-r*r*.42)*(1.-smoothstep(.04,.45,t))); }
  if(al<.004)discard; gl_FragColor=vec4(c,al*smoothstep(span*.5,span*.42,r)); }`
// 隕石尾焰：一片朝鏡頭、沿飛行方向的火；u=0 在石頭前緣
const tailV=`uniform vec3 head,vel; uniform float len,wide; varying vec2 st; void main(){ st=vec2(uv.x,uv.y*2.-1.);
  vec4 a=viewMatrix*vec4(head,1.), b=viewMatrix*vec4(head+vel,1.); vec2 d=b.xy-a.xy; float l=length(d); d=l<1e-4?vec2(0.,1.):d/l; vec2 n=vec2(-d.y,d.x);
  vec3 q=mix(a.xyz,(viewMatrix*vec4(head+vel*len,1.)).xyz,uv.x); q.xy-=d*wide*.52*(1.-uv.x); q.xy+=n*(uv.y-.5)*2.*wide; gl_Position=projectionMatrix*vec4(q,1.); }`
const tailF=NOISE+FIRE+`
varying vec2 st; uniform float t,k,smoke; void main(){ float u=st.x,v=st.y;
  float w=mix(.60,1.,smoothstep(0.,.35,u))*sqrt(clamp(u*7.,0.,1.))*(1.-.45*u);
  float n=fb(vec2(u*4.2-t*7.,v*2.6+u*1.3)), m=fb(vec2(u*9.-t*13.,v*5.6+3.)); float d=abs(v+(n-.5)*.55*u)/max(.02,w);
  if(smoke>.5){ float a=(1.-smoothstep(.45,1.,d+.8*(n-.42)))*smoothstep(.22,.55,u)*(1.-smoothstep(.62,1.,u+.25*(m-.5))); vec3 c=mix(vec3(.11,.08,.08),vec3(.38,.30,.28),smoothstep(.35,.75,n)); c+=vec3(.75,.20,.04)*(1.-smoothstep(.25,.60,u))*.7; gl_FragColor=vec4(c,a*.74*k); return; }
  float h=1.18-d*.78-u*.92+(m-.5)*(.35+.9*u)+(n-.5)*.5; float a=smoothstep(.02,.26,h)*(1.-smoothstep(.86,1.,u)); gl_FragColor=vec4(fireTone(h*.92),a*k); }`
// 直立火舌（火圈、焦坑）
const tongueV=`attribute vec4 seat,look; uniform float t,grow; varying vec2 st; varying float sd,al; void main(){ st=vec2(uv.x*2.-1.,uv.y); sd=look.x; float age=t-look.y; al=smoothstep(0.,.12,age)*(1.-smoothstep(look.z*.6,look.z,age))*grow;
  vec4 e=viewMatrix*modelMatrix*vec4(seat.xyz,1.); float h=seat.w*(.55+.45*al)*(.85+.3*sin(t*9.+sd*40.)); vec2 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xy+vec2(0.,1e-4)); e.xy+=vec2(up.y,-up.x)*(uv.x-.5)*look.w+up*uv.y*h; gl_Position=projectionMatrix*e; }`
const tongueF=NOISE+FIRE+`varying vec2 st; varying float sd,al; uniform float t; void main(){ if(al<=0.)discard; float y=st.y,n=fb(vec2(st.x*1.5+sd*31.,y*2.3-t*4.2)); float x=st.x+(n-.5)*1.1*y; float w=(1.-y)*(.55+.45*sqrt(clamp(y*5.,0.,1.))); float h=1.05-abs(x)/max(.03,w)*.62-y*.62+(n-.5)*.7; float a=smoothstep(.18,.42,h)*smoothstep(0.,.06,y); gl_FragColor=vec4(fireTone(h*.95),a*al); }`
const rayF=inkGLSL+FIRE.replace(/float fb[^\n]*\n?/,'').replace(/`$/,'')+`
varying vec2 st; varying float row,al,tint; void main(){ if(al<=0.)discard; vec4 s=inkLong(vec2(mix(.10,1.,st.x),st.y),row); vec4 c=inkTone(s,vec3(1.15,1.05,.70),mix(vec3(1.,.50,.06),vec3(.96,.26,.03),tint),vec3(.55,.08,.02)); gl_FragColor=vec4(c.rgb,c.a*al*smoothstep(0.,.12,st.x)); }`
const smokeF=NOISE+`
varying vec2 st; varying float k,sd; uniform float day; void main(){ if(k<=0.||k>=1.)discard; vec2 p=(st-.5)*2.; float r=length(p), f=.55*n2(p*1.9+sd*9.+vec2(0.,-k*1.4))+.45*n2(p*4.6-sd*5.-vec2(0.,k*2.2));
  float a=smoothstep(1.,.18,r+.95*(f-.45))*smoothstep(0.,.10,k)*(1.-smoothstep(.40,1.,k))*.62; vec3 c=mix(vec3(.10,.085,.085),vec3(.46,.40,.38),smoothstep(-.5,.8,p.y*.7+f-.35))*mix(.55,1.,day); c=mix(c,vec3(1.,.36,.07),(1.-smoothstep(0.,.30,k))*smoothstep(.2,-.7,p.y)*.85); gl_FragColor=vec4(c,a); }`

export function createMeteor(T,scene,{tier=3,camera=null,height=null}={}){
  let g=null,live=null,P
  const seed=n=>{let s=n;return()=>((s=s*16807%2147483647)/2147483647)}
  const mat=(v,f,u,o={})=>new T.ShaderMaterial({vertexShader:v,fragmentShader:f,uniforms:u,transparent:true,depthWrite:false,side:T.DoubleSide,...o})
  const inst=(n,fill,names)=>{const q=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));q.instanceCount=n;const a=names.map(()=>new Float32Array(n*4));for(let i=0;i<n;i++)fill(i).forEach((v,j)=>a[j].set(v,i*4));names.forEach((k,j)=>q.setAttribute(k,new T.InstancedBufferAttribute(a[j],4)));return q}
  function chunk(detail,rough,s){ // 有稜角的石塊：每個頂點依方向內縮
    const q=new T.IcosahedronGeometry(1,detail),p=q.attributes.position,v=new T.Vector3(),h=(x,y,z)=>{const n=Math.sin(x*12.9898+y*78.233+z*37.719+s)*43758.5453;return n-Math.floor(n)}
    for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).normalize();const r=1-rough*h(Math.round(v.x*50)/50,Math.round(v.y*50)/50,Math.round(v.z*50)/50);p.setXYZ(i,v.x*r,v.y*r,v.z*r)}
    const o=new T.BufferGeometry();o.setAttribute('position',p.clone());q.dispose();return o }
  function build(){
    g=new T.Group();g.name='ST_METEOR_INK';g.visible=false;scene.add(g)
    const add=(geo,m,o)=>{const q=new T.Mesh(geo,m);q.frustumCulled=false;q.renderOrder=o;g.add(q);return q}, hi=tier>3, R1=seed(33)
    const time={value:0},day={value:1},solid={depthWrite:true,transparent:false,extensions:{derivatives:true}}
    const bu={heat:{value:1},day,t:time,vein:{value:1.55}}, ball=add(chunk(2,.24,1),mat(rockV,rockF,bu,solid),8)
    const flock=(n,make,vein)=>{const q=new T.InstancedBufferGeometry();q.setAttribute('position',chunk(1,.36,5).attributes.position);q.instanceCount=n;const spot=new T.InstancedBufferAttribute(new Float32Array(n*4),4),turn=new T.InstancedBufferAttribute(new Float32Array(n*4),4);q.setAttribute('spot',spot);q.setAttribute('turn',turn);const u={heat:{value:1},day,t:time,vein:{value:vein}};return {m:add(q,mat(rockV,rockF,u,{...solid,defines:{ROCKS:1}}),8),u,spot,turn,list:Array.from({length:n},(_,i)=>make(i))}}
    const ax=()=>new T.Vector3(R1()-.5,R1()-.5,R1()-.5).normalize()
    const fly=flock(hi?26:15,()=>({a:R1()*6.283,v:1.9+3.2*R1(),up:3.4+4.8*R1(),s:.10+.34*R1()**2.,ax:ax(),w:3+7*R1()}),1.3)
    const nest=flock(hi?13:9,i=>({a:i*6.283/(hi?13:9)+.35*R1(),d:.95+1.25*R1(),s:.30+.42*R1(),ax:ax(),w:R1()*6}),1.25)
    const cu={t:{value:0},open:{value:0}},cloud=add(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),mat(flatV,cloudF,cu),6);cloud.scale.setScalar(8.4)
    const gu={t:{value:-1},wind:{value:0},R:{value:4.5},span:{value:12},day,seed:{value:3}},gg=new T.PlaneGeometry(1,1,28,28).rotateX(-Math.PI/2),ground=add(gg,mat(groundV,groundF,gu,{polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}),4)
    const tu={head:{value:new T.Vector3()},vel:{value:new T.Vector3(0,1,0)},len:{value:5.6},wide:{value:1.75},t:time,k:{value:1}},tail=new T.PlaneGeometry(1,1,10,1)
    const smokeTail=add(tail,mat(tailV,tailF,{...tu,len:{value:8.5},wide:{value:2.3},smoke:{value:1}}),7),fireTail=add(tail,mat(tailV,tailF,{...tu,smoke:{value:0}}),9)
    const nr=hi?30:18,ru={ink:{value:inkAtlas(T)},t:gu.t,mode:{value:0},power:{value:1}},rays=add(inst(nr,i=>{const e=(i+.5)/nr*2-1;return [[e*1.45+(R1()-.5)*.18,(2.7+3.*R1())*(1.-.35*Math.abs(e)),.55+.75*R1(),.3+.5*R1()],[Math.floor(R1()*4),R1(),.05*R1(),.40+.30*R1()]]},['ray','look']),mat(rayV,rayF,ru),7)
    const nf=hi?34:20,edge={t:time,grow:{value:0}},ring=add(inst(nf,i=>{const a=(i+.6*R1())/nf*6.283;return [[Math.sin(a)*4.25,.03,Math.cos(a)*4.25,.22+.62*R1()**2],[R1(),0,99,.26+.24*R1()]]},['seat','look']),mat(tongueV,tongueF,edge),9)
    const nb=hi?22:13,bl={t:gu.t,grow:{value:1}},blaze=add(inst(nb,i=>{const a=R1()*6.283,d=.3+2.6*Math.sqrt(R1()),x=Math.sin(a)*d,z=Math.cos(a)*d;return [[x,.03,z>.15&&Math.abs(x)<1.7?-z*.8:z,(1.9-.45*d)*(.5+.6*R1())+.25],[R1(),.02+.10*R1(),1.0+1.1*R1(),.55+.6*R1()]]},['seat','look']),mat(tongueV,tongueF,bl),9)
    const ns=hi?20:12,smoke=add(inst(ns,i=>[[i*2.4+R1(),.7+1.5*R1(),1.8+2.9*R1(),0],[R1(),.12+.6*i/ns,1.1+.55*R1(),1.5+1.5*R1()]],['puff','look']),mat(dustV,smokeF,{t:gu.t,day}),6)
    const HOT=[[1.15,1.05,.72],[1.,.50,.06],[.70,.12,.02]],embers=[inkBurst(T,scene,HOT,{n:hi?26:16,size:[.75,.14],speed:4.6,life:.8,seed:23,order:11}),inkBurst(T,scene,HOT,{n:hi?18:10,size:[.34,.10],speed:3.2,life:1.3,seed:67,order:11})]
    P={ball,bu,fly,nest,cloud,cu,ground,gg,gu,tu,smokeTail,fireTail,rays,ring,edge,blaze,smoke,embers,time,day}
  }
  const hit=new T.Vector3(),pos=new T.Vector3(),q0=new T.Quaternion(),dir=new T.Vector3()
  function lay(p){const {gg,ground,gu}=P,a=gg.attributes,w=gu.span.value;ground.position.copy(p);for(let i=0;i<a.position.count;i++){const x=(a.uv.getX(i)-.5)*w,z=(.5-a.uv.getY(i))*w,y=height?.(p.x+x,p.z+z);a.position.setXYZ(i,x,(Number.isFinite(y)&&Math.abs(y-p.y)<1.6?y-p.y:0)+.06,z)}a.position.needsUpdate=true}
  const hide=s=>{if(s&&live!==s)return;live=null;if(g){g.visible=false;for(const c of P.embers)c.clear()}}
  return { hide,
    warm(){if(!g)build();g.visible=true;for(const c of P.embers)c.warm()},
    // t：離砸地的秒數；wind 0→1 施法進度；drop 0→1 隕石落下進度（未開始為 0）
    paint(s,p,t,wind,drop,R,dt,day){
      if(t>=METEOR.end){if(live===s)hide();return false}
      if(!g)build(); const cam=camera?.()
      if(live!==s){hide();live=s;s.laid=null;s.boom=false;s.cam=cam?Math.atan2(cam.position.x-p.x,cam.position.z-p.z):s.yaw+1.6;P.gu.seed.value=1+(Math.abs(p.x*5.1+p.z*2.3)%40)}
      g.visible=true; if(!s.laid||s.laid.distanceToSquared(p)>.0025){s.laid=(s.laid||new T.Vector3()).copy(p);lay(p)}
      const cs=Math.sin(s.cam),cc=Math.cos(s.cam),S=METEOR.size
      hit.set(p.x-cs*METEOR.back,p.y+.62,p.z-cc*METEOR.back); dir.set(cc*.62-cs*.30,1,-cs*.62-cc*.30).normalize()
      P.time.value+=dt; P.day.value=day; P.gu.t.value=t;P.gu.wind.value=wind;P.gu.R.value=R
      const far=METEOR.high*(1-drop**1.55), falling=drop>0&&t<0
      pos.copy(hit).addScaledVector(dir,far)
      P.ball.visible=drop>0&&t<1.15; P.ball.position.copy(pos); const sink=ease(.45,1.15,t); if(t>=0)P.ball.position.y-=sink*1.7
      P.ball.scale.setScalar(S*(falling?ease(0,.14,drop):1)); if(t<0)P.ball.rotation.set(P.time.value*2.1,P.time.value*3.2,.4); P.bu.heat.value=t<0?1:1-.75*ease(.15,1.,t)
      for(const m of [P.smokeTail,P.fireTail]){m.visible=drop>.02&&t<.22;const u=m.material.uniforms;u.head.value.copy(pos);u.vel.value.copy(dir);u.k.value=t<0?ease(.02,.22,drop):1-ease(0,.22,t)}
      P.cloud.position.copy(hit).addScaledVector(dir,METEOR.high*.62);P.cloud.position.y=p.y+4.9;P.cloud.rotation.set(.40,s.cam,0,'YXZ');P.cu.t.value=P.time.value+3;P.cu.open.value=ease(0,.5,wind)*(1-ease(.05,.8,t));P.cloud.visible=P.cu.open.value>.004
      const F=P.fly,N=P.nest
      P.ring.position.set(p.x,p.y,p.z);P.ring.scale.set(R/4.5,1,R/4.5);P.edge.grow.value=ease(.15,.6,wind)*(1-ease(0,.18,t));P.ring.visible=P.edge.grow.value>.004
      P.rays.position.set(hit.x,p.y+.05,hit.z);P.rays.visible=t>=0&&t<.8;P.blaze.position.set(hit.x,p.y,hit.z);P.blaze.rotation.y=N.m.rotation.y=s.cam;P.blaze.visible=P.smoke.visible=t>=0;P.smoke.position.set(hit.x-cs*.6,p.y+.2,hit.z-cc*.6)
      if(t>=0&&!s.boom){s.boom=true;pos.set(hit.x,p.y+.8,hit.z);for(const c of P.embers)c.fire(pos,s.cam)}
      for(const c of P.embers)c.step(dt)
      F.m.visible=t>=0&&t<1.5;N.m.visible=t>=0;F.m.position.copy(p);N.m.position.set(hit.x,p.y,hit.z)
      if(F.m.visible){F.list.forEach((f,i)=>{const air=2*f.up/11,h=Math.min(t,air),k=1-ease(air+.1,air+.55,t);F.spot.setXYZW(i,Math.sin(f.a)*(.7+f.v*h),f.up*h-5.5*h*h+.07,Math.cos(f.a)*(.7+f.v*h),f.s*k*Math.min(1,.3+t*12));q0.setFromAxisAngle(f.ax,f.w*h);F.turn.setXYZW(i,q0.x,q0.y,q0.z,q0.w)});F.spot.needsUpdate=F.turn.needsUpdate=true;F.u.heat.value=.85*(1-ease(.15,.9,t))}
      if(N.m.visible){N.list.forEach((f,i)=>{const up=ease(0,.16,t)*(1-ease(1.55,2.25,t));const X=Math.sin(f.a)*f.d,Z=Math.cos(f.a)*f.d;N.spot.setXYZW(i,X,f.s*(up*1.05-.75),Z>.1&&Math.abs(X)<1.5?-Z*.7:Z,f.s*(.4+.6*up));q0.setFromAxisAngle(f.ax,f.w);N.turn.setXYZW(i,q0.x,q0.y,q0.z,q0.w)});N.spot.needsUpdate=N.turn.needsUpdate=true;N.u.heat.value=.95-.8*ease(.3,1.6,t)}
      return true
    },
    dispose(){hide();if(!g)return;scene.remove(g);g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});for(const c of P.embers)c.dispose();g=null}
  }
}
