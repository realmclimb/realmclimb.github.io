// 霜華綻放，超高與極致。四段：霜紋畫開 → 冰瓣從地面長出 → 整朵冰蓮盛開定格 → 碎成冰晶、留下霜花。
import {inkAtlas,inkGLSL,inkBurst} from './fx_ink020.mjs'
import {NOISE,groundV,rayV,dustV} from './fx_gs_sky020.mjs'
const sat=x=>Math.min(1,Math.max(0,x)), ease=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t)}
export const BLOOM={full:.22,crack:.72,gone:1.12,end:2.1}
// 花瓣：u 橫向 -1～1、v 由根到尖；彎曲在頂點算，靠鏡頭那側的壓低，不擋住怪
const petalV=`
attribute vec4 leaf,look; uniform float t,cam,fall; varying vec2 st; varying float sd,wide,k; varying vec3 vp;
void main(){ float v=uv.y,u=uv.x*2.-1.,ang=leaf.x; sd=look.x; st=vec2(u,v);
  float g=clamp((t-look.y)/look.z,0.,1.); g=1.-pow(1.-g,3.); g*=1.+.10*sin(min(1.,g)*3.1416); k=g;
  float near=.5+.5*cos(ang-cam), low=mix(1.,look.w,smoothstep(.45,.95,near));
  float L=leaf.y*g*mix(1.,.86,1.-low), lean=mix(leaf.z,1.36,1.-low); 
  wide=pow(max(0.,sin(3.1416*pow(v,.80))),.72)*(1.-.22*v);
  float a=lean*pow(v,.62)*1.05-.30*v*v; // 先往外、尖端再往上收
  float r=.22+L*v*sin(a), h=L*v*cos(a)*.98-.10;
  float cup=u*u*wide*.34*leaf.w;
  vec3 out_=vec3(sin(ang),0.,cos(ang)), side=vec3(cos(ang),0.,-sin(ang));
  vec3 p=out_*(r-cup*cos(a))+vec3(0.,h+cup*sin(a)*.7,0.)+side*u*wide*leaf.w*g;
  p.y-=fall*fall*(.5+.8*sd); vec4 q=modelViewMatrix*vec4(p,1.); vp=q.xyz; gl_Position=projectionMatrix*q; }`
const petalF=NOISE+`
varying vec2 st; varying float sd,wide,k; varying vec3 vp; uniform float t,crack,day,flare;
vec3 facet(vec2 p){ vec2 c=floor(p),f=fract(p); float a=9.,b=9.,id=0.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j),r=g+vec2(h2(c+g),h2(c+g+19.))-f; float d=dot(r,r); if(d<a){b=a;a=d;id=h2(c+g+5.);}else if(d<b)b=d; } return vec3(sqrt(b)-sqrt(a),id,sqrt(a)); }
void main(){ if(k<.01)discard; float u=st.x,v=st.y,e=abs(u); vec3 n=normalize(cross(dFdx(vp),dFdy(vp))); if(n.z<0.)n=-n;
  vec3 f=facet(vec2(u*1.7+sd*13.,v*4.2+sd*7.)); float fres=pow(1.-clamp(n.z,0.,1.),1.6), key=max(0.,dot(n,normalize(vec3(-.35,.75,.55))));
  vec3 deep=vec3(.07,.22,.80),mid=vec3(.24,.55,1.),pale=vec3(.74,.93,1.);
  vec3 c=mix(deep,mid,smoothstep(.05,.95,.45*f.y+.35*key+.35*v)); c=mix(c,pale,smoothstep(.45,1.,v*.62+.35*f.y*key+.30*fres));
  float rim=smoothstep(.80,.92,e)*(1.-smoothstep(.0,.05,.05-wide)), vein=(1.-smoothstep(.0,.035,e))*(1.-v)*.8, edge=1.-smoothstep(.0,.045,f.x);
  c=mix(c,vec3(.80,.95,1.),edge*.42); c=mix(c,vec3(1.02,1.06,1.10),clamp(rim+vein,0.,1.)); c+=vec3(.55,.80,1.)*smoothstep(.72,1.,n2(vec2(u*9.+sd*5.,v*26.)))*smoothstep(.45,1.,v)*.45;
  c+=vec3(.30,.55,.95)*flare*(.25+.5*fres); c*=mix(.86,1.,day);
  float al=mix(.60,.96,clamp(.45*fres+.4*f.y+rim+vein+.35*v,0.,1.));
  // 碎裂：一片片切面消失
  float gone=smoothstep(f.y*.75,f.y*.75+.12,crack); if(gone>.98)discard; c=mix(c,vec3(1.05,1.1,1.15),smoothstep(0.,.5,crack)*(1.-gone)*edge); al*=1.-gone;
  al*=smoothstep(0.,.05,v); gl_FragColor=vec4(c,al); }`
const groundF=NOISE+`
varying vec2 st; uniform float t,wind,R,span,day,seed;
float band(float r,float c,float w){ return exp(-pow((r-c)/w,2.)); }
void over(inout vec3 c,inout float al,vec3 k,float a){ a=clamp(a,0.,1.); float o=a+al*(1.-a); c=(k*a+c*al*(1.-a))/max(.001,o); al=o; }
float seg(vec2 p,vec2 a,vec2 b,float w0,float w1){ vec2 d=b-a; float h=clamp(dot(p-a,d)/dot(d,d),0.,1.); return 1.-smoothstep(.55,1.35,length(p-a-d*h)/mix(w0,w1,h)); }
float fern(vec2 p,float L,float w){ float m=0.; m=max(m,seg(p,vec2(0.),vec2(L,0.),w,.012)); float y=abs(p.y); for(int i=0;i<6;i++){ float x=L*(.24+.125*float(i)), l=L*(.30-.040*float(i)); vec2 a=vec2(x,0.),b=a+vec2(.62,.78)*l; m=max(m,seg(vec2(p.x,y),a,b,w*.62,.010)); vec2 c=mix(a,b,.55); m=max(m,seg(vec2(p.x,y),c,c+vec2(.96,.20)*l*.42,w*.42,.008)); } return m; }
void main(){ vec2 p=(st-.5)*span; float r=length(p),a=atan(p.y,p.x); if(r>span*.5)discard; vec3 c=vec3(0.); float al=0.;
  float draw=t<0.?smoothstep(.05,1.,wind)*.72:1., out_=1.-smoothstep(1.35,2.1,t+.3*n2(p*2.));
  float n=8., s=6.2832/n, q=mod(a+s*.5,s)-s*.5; vec2 z=vec2(cos(q),sin(q))*r, q2=vec2(0.); float qb=mod(a,s)-s*.5; vec2 zb=vec2(cos(qb),sin(qb))*r;
  // 霜花瓣：兩層葉形外框
  float L1=R*.72*draw,L2=R*.50*draw; float w1=.62*sqrt(max(0.,sin(3.1416*pow(clamp(z.x/max(.01,L1),0.,1.),.75)))), w2=.50*sqrt(max(0.,sin(3.1416*pow(clamp(zb.x/max(.01,L2),0.,1.),.75))));
  float in1=step(z.x,L1)*(1.-smoothstep(w1-.03,w1+.03,abs(z.y))), in2=step(zb.x,L2)*(1.-smoothstep(w2-.03,w2+.03,abs(zb.y)));
  float ln1=step(z.x,L1)*band(abs(z.y),w1,.030)*step(.02,w1), ln2=step(zb.x,L2)*band(abs(zb.y),w2,.026)*step(.02,w2);
  float arms=fern(z,R*.98*draw,.050)*step(z.x,R*draw), arms2=fern(zb,R*.74*draw,.038);
  float cold=(1.-smoothstep(R*.45*draw,R*1.02*draw+.01,r+(n2(p*1.6+seed)-.5)*1.3));
  over(c,al,vec3(.05,.10,.26),(t<0.?.34*wind:.66*(1.-smoothstep(.55,1.4,t)))*(1.-smoothstep(R*.55,R*1.18,r))*mix(.75,1.,day));
  over(c,al,vec3(.34,.62,.98),cold*(.16+.26*n2(p*5.))*out_); over(c,al,mix(vec3(.20,.45,.95),vec3(.52,.80,1.),r/R),max(in1*.24,in2*.36)*out_);
  over(c,al,vec3(.72,.92,1.),max(arms*.95,arms2*.80)*out_); over(c,al,vec3(.90,.99,1.06),max(ln1,ln2)*.95*out_);
  if(t>=0.){ float x=clamp(t/.32,0.,1.),front=R*1.04*(1.-pow(1.-x,3.)),rag=(loopN(a,1.,8.)-.5)*.24+(loopN(a,2.,24.)-.5)*.16,fade=1.-smoothstep(.22,.80,t);
    over(c,al,vec3(.50,.80,1.),smoothstep(front-1.3,front,r+rag)*(1.-smoothstep(front-.02,front+.06,r+rag*.5))*smoothstep(.34,.72,loopN(a,r*.3,20.))*.75*fade); over(c,al,vec3(1.,1.06,1.12),band(r+rag*.4,front,.075)*fade); over(c,al,vec3(.80,.95,1.1),exp(-r*r*.5)*.8*(1.-smoothstep(.02,.5,t))); }
  if(al<.004)discard; gl_FragColor=vec4(c,al*smoothstep(span*.5,span*.43,r)); }`
const rayF=inkGLSL+`varying vec2 st; varying float row,al,tint; void main(){ if(al<=0.)discard; vec4 s=inkLong(vec2(mix(.10,1.,st.x),st.y),row); vec4 c=inkTone(s,vec3(1.,1.05,1.12),mix(vec3(.30,.62,1.),vec3(.62,.90,1.),tint),vec3(.08,.20,.62)); gl_FragColor=vec4(c.rgb,c.a*al*.85*smoothstep(0.,.15,st.x)); }`
const mistF=NOISE+`varying vec2 st; varying float k,sd; uniform float day; void main(){ if(k<=0.||k>=1.)discard; vec2 p=(st-.5)*2.; float r=length(p),f=.6*n2(p*2.1+sd*9.+k)+.4*n2(p*4.7-sd*5.); float a=smoothstep(1.,.12,r+.8*(f-.45))*smoothstep(0.,.12,k)*(1.-smoothstep(.3,1.,k))*.42; gl_FragColor=vec4(mix(vec3(.50,.70,.95),vec3(.92,.98,1.),f)*mix(.62,1.,day),a); }`
// 飄散的菱形冰晶與六角雪花
const flakeV=`attribute vec4 seat,look; uniform float t; varying vec2 st; varying float k,kind; void main(){ float age=t-look.y; k=clamp(age/look.z,0.,1.); kind=look.x; float o=1.-pow(1.-k,2.4), an=look.w+k*(3.+look.x*4.);
  vec4 e=viewMatrix*modelMatrix*vec4(seat.xyz*vec3(o,1.,o)*vec3(1.,.35+.85*o,1.)-vec3(0.,.9*k*k,0.),1.); vec2 q=(uv-.5)*seat.w*(1.-.35*k); st=uv*2.-1.; e.xy+=vec2(q.x*cos(an)-q.y*sin(an),q.x*sin(an)+q.y*cos(an)); if(age<0.)e.xyz=vec3(0.,0.,9.); gl_Position=projectionMatrix*e; }`
const flakeF=`varying vec2 st; varying float k,kind; void main(){ float a=0.; vec3 c; if(kind<.62){ float d=abs(st.x)*2.1+abs(st.y); a=1.-smoothstep(.90,1.,d); float side=step(0.,st.x+st.y*.18); c=mix(vec3(.34,.62,1.),vec3(.88,.98,1.06),side*.75+smoothstep(.72,.95,d)*.5); }
  else { float r=length(st),an=mod(atan(st.y,st.x)+.5236,1.0472)-.5236; vec2 p=vec2(cos(an),abs(sin(an)))*r; float m=1.-smoothstep(.05,.10,p.y); m=max(m,(1.-smoothstep(.05,.10,abs((p.x-.52)*.86-p.y*.5)))*step(p.y,.26)*step(.45,p.x)); a=m*(1.-smoothstep(.86,.95,p.x)); c=vec3(.93,1.,1.08); }
  a*=1.-smoothstep(.55,1.,k); if(a<.01)discard; gl_FragColor=vec4(c,a); }`

export function createBloom(T,scene,{tier=3,camera=null,height=null}={}){
  let g=null,live=null,P
  const seed=n=>{let s=n;return()=>((s=s*16807%2147483647)/2147483647)}
  const mat=(v,f,u,o={})=>new T.ShaderMaterial({vertexShader:v,fragmentShader:f,uniforms:u,transparent:true,depthWrite:false,side:T.DoubleSide,...o})
  const inst=(base,n,fill,names)=>{const q=new T.InstancedBufferGeometry().copy(base);q.instanceCount=n;const a=names.map(()=>new Float32Array(n*4));for(let i=0;i<n;i++)fill(i).forEach((v,j)=>a[j].set(v,i*4));names.forEach((k,j)=>q.setAttribute(k,new T.InstancedBufferAttribute(a[j],4)));return q}
  function build(){
    g=new T.Group();g.name='ST_BLOOM_INK';g.visible=false;scene.add(g)
    const add=(geo,m,o)=>{const q=new T.Mesh(geo,m);q.frustumCulled=false;q.renderOrder=o;g.add(q);return q},hi=tier>3,R1=seed(71),quad=()=>new T.PlaneGeometry(1,1)
    const t={value:-1},day={value:1},cam={value:0}
    // [角度, 長, 外傾, 半寬] [種子, 起長, 長成時間, 近鏡頭壓低]
    const rows=[]; const lay=(n,len,lean,w,at,low,off)=>{for(let i=0;i<n;i++)rows.push([[i*6.2832/n+off+(R1()-.5)*.16,len*(.90+.20*R1()),lean*(.94+.12*R1()),w*(.92+.16*R1())],[R1(),at+.05*R1(),.16+.06*R1(),low]])}
    lay(7,3.1,1.04,1.02,.02,.10,.2); lay(6,3.05,.64,.98,.07,.06,.62); lay(3,2.9,.26,.86,.11,.04,.1); if(hi)lay(7,1.55,1.10,.52,.13,.25,.0)
    const pu={t,cam,day,fall:{value:0},crack:{value:0},flare:{value:0}},petals=add(inst(new T.PlaneGeometry(1,1,8,14),rows.length,i=>rows[i],['leaf','look']),mat(petalV,petalF,pu,{depthWrite:true,extensions:{derivatives:true}}),8)
    const gu={t,wind:{value:0},R:{value:4},span:{value:10.6},day,seed:{value:3}},gg=new T.PlaneGeometry(1,1,28,28).rotateX(-Math.PI/2),ground=add(gg,mat(groundV,groundF,gu,{polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}),4)
    const nr=hi?22:14,rays=add(inst(quad(),nr,i=>{const e=(i+.5)/nr*2-1;return [[e*1.4+(R1()-.5)*.2,(3.+2.6*R1())*(1.-.35*Math.abs(e)),.40+.5*R1(),.6+.6*R1()],[Math.floor(R1()*4),R1(),.14+.06*R1(),.40+.25*R1()]]},['ray','look']),mat(rayV,rayF,{ink:{value:inkAtlas(T)},t,mode:{value:0},power:{value:1}}),6)
    const nm=hi?20:12,mist=add(inst(quad(),nm,i=>[[i*2.4+R1(),2.+2.4*R1(),.25+.8*R1(),0],[R1(),.05+.9*R1()*i/nm,.9+.8*R1(),1.1+1.1*R1()]],['puff','look']),mat(dustV,mistF,{t,day}),6)
    const nk=hi?44:26,flakes=add(inst(quad(),nk,i=>{const a=R1()*6.283,d=.8+2.9*Math.sqrt(R1());return [[Math.sin(a)*d,.6+2.6*R1(),Math.cos(a)*d,.15+.30*R1()**2],[R1(),i<nk*.4?.16+.1*R1():BLOOM.crack+.25*R1(),.8+.75*R1(),R1()*6.283]]},['seat','look']),mat(flakeV,flakeF,{t}),10)
    const ICE=[[1.,1.05,1.12],[.45,.76,1.],[.08,.24,.72]],bits=[inkBurst(T,scene,ICE,{n:hi?20:12,size:[.55,.15],speed:3.4,life:.55,seed:29,order:11}),inkBurst(T,scene,ICE,{n:hi?26:16,size:[.80,.26],speed:4.0,life:.75,seed:83,order:11})]
    P={t,day,cam,pu,petals,gu,gg,ground,rays,mist,flakes,bits}
  }
  const hit=new T.Vector3()
  function lay(p){const {gg,ground,gu}=P,a=gg.attributes,w=gu.span.value;ground.position.copy(p);for(let i=0;i<a.position.count;i++){const x=(a.uv.getX(i)-.5)*w,z=(.5-a.uv.getY(i))*w,y=height?.(p.x+x,p.z+z);a.position.setXYZ(i,x,(Number.isFinite(y)&&Math.abs(y-p.y)<1.6?y-p.y:0)+.06,z)}a.position.needsUpdate=true}
  const hide=s=>{if(s&&live!==s)return;live=null;if(g){g.visible=false;for(const c of P.bits)c.clear()}}
  return { hide, warm(){if(!g)build();g.visible=true;for(const c of P.bits)c.warm()},
    paint(s,p,t,wind,R,dt,day){
      if(t>=BLOOM.end){if(live===s)hide();return false}
      if(!g)build(); const cam=camera?.()
      if(live!==s){hide();live=s;s.laid=null;s.boom=0;s.cam=cam?Math.atan2(cam.position.x-p.x,cam.position.z-p.z):s.yaw+1.6;P.gu.seed.value=1+(Math.abs(p.x*5.1+p.z*2.3)%40)}
      g.visible=true;if(!s.laid||s.laid.distanceToSquared(p)>.0025){s.laid=(s.laid||new T.Vector3()).copy(p);lay(p)}
      P.t.value=t;P.day.value=day;P.cam.value=s.cam;P.gu.wind.value=wind;P.gu.R.value=R
      for(const m of [P.petals,P.mist,P.flakes,P.rays])m.position.copy(p); P.petals.position.x-=Math.sin(s.cam)*.35;P.petals.position.z-=Math.cos(s.cam)*.35
      const c=ease(BLOOM.crack,BLOOM.gone,t);P.pu.crack.value=c;P.pu.fall.value=c*.5;P.pu.flare.value=Math.exp(-Math.max(0,t-.18)*5)*ease(0,.18,t);P.petals.visible=t>=0&&t<BLOOM.gone
      P.rays.visible=t>=.1&&t<1;P.mist.visible=P.flakes.visible=t>=0
      const at=t>=BLOOM.crack?2:t>=.12?1:0; if(at>s.boom){s.boom=at;hit.set(p.x,p.y+(at>1?1.5:.8),p.z);P.bits[at-1].fire(hit,s.cam)}
      for(const q of P.bits)q.step(dt)
      return true },
    dispose(){hide();if(!g)return;scene.remove(g);g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});for(const c of P.bits)c.dispose();g=null}
  }
}
