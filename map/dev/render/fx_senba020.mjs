// 千羽迴信，超高與極致的畫法。位置、時間、命中都由 fx_senba.mjs 給，這裡只畫。
// 紙鶴、巨鶴、信封＝CC2 的模型，動作預先烘成位置貼圖（senba_model.bin），每種一批實例。
import {inkAtlas,inkGLSL,inkBurst} from './fx_ink020.mjs'
import {NOISE,groundV,rayV} from './fx_gs_sky020.mjs'
const sat=x=>Math.min(1,Math.max(0,x)),ease=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t)}
let kit,wait
export const senbaKit=T=>{
  if(!wait)wait=fetch(new URL('./senba_model.bin?v=5a382b70a9',import.meta.url)).then(r=>r.ok?r.arrayBuffer():Promise.reject(r.status)).then(buf=>{
    const n=new DataView(buf).getUint32(0,true),head=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n))),at=4+n,cut=(A,[o,k])=>new A(buf.slice(at+o,at+o+k*A.BYTES_PER_ELEMENT)),sets={}
    for(const [name,q] of Object.entries(head.sets)){
      const p=cut(Int16Array,q.p),d=new Float32Array(q.n*q.frames*4);for(let i=0,j=0;i<p.length;i+=3,j+=4){d[j]=p[i]/32767*q.s+q.c[0];d[j+1]=p[i+1]/32767*q.s+q.c[1];d[j+2]=p[i+2]/32767*q.s+q.c[2];d[j+3]=1}
      const tex=new T.DataTexture(d,q.n,q.frames,T.RGBAFormat,T.FloatType);tex.minFilter=tex.magFilter=T.NearestFilter;tex.generateMipmaps=false;tex.needsUpdate=true
      sets[name]={tex,n:q.n,frames:q.frames,clips:q.clips,uv:cut(Uint16Array,q.u),index:cut(Uint16Array,q.i)}
    }
    const map=new T.TextureLoader().load(new URL('./senba_paper.webp?v=244c61bf46',import.meta.url).href);map.flipY=false;map.anisotropy=8
    kit={sets,map}
  }).catch(e=>{console.warn('千羽模型沒載到，改用舊畫法',e)})
  return kit
}
const paperV=`
attribute float vid; attribute vec4 spot,turn,play; uniform sampler2D anim; uniform vec2 grid; varying vec2 st; varying vec3 wp; varying vec2 fx;
vec3 spin(vec3 v,vec4 q){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
vec3 at(float f){ return texture2D(anim,vec2((vid+.5)/grid.x,(f+.5)/grid.y)).xyz; }
void main(){ st=uv; fx=vec2(play.w,spot.w); vec3 p=mix(at(play.x),at(play.y),play.z); p=spin(p*spot.w,turn)+spot.xyz; wp=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`
const paperF=NOISE+`
uniform sampler2D map; uniform float day; varying vec2 st; varying vec3 wp; varying vec2 fx;
void main(){ if(fx.y<.002)discard; vec3 e=normalize(cameraPosition-wp),n=normalize(cross(dFdx(wp),dFdy(wp))); if(dot(n,e)<0.)n=-n;
  float gone=1.-fx.x, g=n2(st*46.)*.7+n2(st*17.)*.3; if(gone>0.&&g<gone*1.08)discard;
  float key=max(0.,dot(n,normalize(vec3(.42,.80,.36)))),rim=pow(1.-max(0.,dot(n,e)),1.8); vec3 c=texture2D(map,st).rgb; c=mix(c,c*c,.30);
  c*=mix(.80,.70,day)+.36*key; c=mix(c,c*vec3(1.,.86,.60),(1.-key)*.55); c+=vec3(1.,.66,.18)*rim*mix(.50,.22,day); c=mix(c,vec3(.66,.34,.05),smoothstep(.55,.95,rim)*day*.85); if(gone>0.)c=mix(c,vec3(1.2,.85,.35),smoothstep(gone*1.08+.12,gone*1.08,g));
  gl_FragColor=vec4(c,1.); }`
const glowV='attribute vec4 spot,look; varying vec2 st; varying vec4 tone; void main(){ st=uv*2.-1.; tone=look; vec4 e=viewMatrix*vec4(spot.xyz,1.); e.xy+=st*spot.w*vec2(1.,look.w); gl_Position=projectionMatrix*e; }'
const glowF='varying vec2 st; varying vec4 tone; void main(){ float r=dot(st,st); if(r>1.)discard; float a=(1.-r); a*=a; gl_FragColor=vec4(tone.rgb*a,1.); }'
// 金色筆觸：a→b 一段拋物線（arc 高度），或繞著中心的弧（mode 1）
const penV=`attribute vec4 from,to,look; varying vec2 st; varying float row,al,hot; uniform float t;
vec3 at(float u){ if(look.x<.5){ float r=mix(to.w,from.w,u); return mix(from.xyz,to.xyz,r)+vec3(0.,sin(3.1416*r)*.81,0.); } float a=to.x-u*to.y; return from.xyz+vec3(sin(a)*to.z,to.w+.10*sin(a*2.+from.w),cos(a)*to.z); }
void main(){ st=uv; row=mod(look.w,4.); al=look.y; hot=look.x; vec4 p=viewMatrix*vec4(at(uv.x),1.),q=viewMatrix*vec4(at(min(1.,uv.x+.02)),1.),r=viewMatrix*vec4(at(max(0.,uv.x-.02)),1.); vec2 d=q.xy-r.xy; float n=length(d); d=n<1e-5?vec2(1.,0.):d/n; p.xy+=vec2(-d.y,d.x)*(uv.y-.5)*look.z; gl_Position=projectionMatrix*p; }`
const penF=inkGLSL+`varying vec2 st; varying float row,al,hot; uniform float day; void main(){ if(al<=0.)discard; vec4 s=inkLong(vec2(st.x,st.y),row); vec4 c=inkTone(s,vec3(1.15,1.08,.80),vec3(1.05,.78,.24),mix(vec3(.95,.52,.10),vec3(.72,.36,.05),day)); gl_FragColor=vec4(c.rgb,c.a*al); }`
// 地面金環：撕裂的筆刷火紋、內側迴紋；burst 時換成往外的衝擊環
const ringF=NOISE+`
varying vec2 st; uniform float t,k,R,span,day,write,burst; float band(float r,float c,float w){ return exp(-pow((r-c)/w,2.)); }
void over(inout vec3 c,inout float al,vec3 q,float a){ a=clamp(a,0.,1.); float o=a+al*(1.-a); c=(q*a+c*al*(1.-a))/max(.001,o); al=o; }
vec3 gold(float h){ return mix(mix(vec3(.62,.30,.04),vec3(1.05,.72,.20),smoothstep(0.,.55,h)),vec3(1.16,1.10,.86),smoothstep(.55,1.,h)); }
float flame(float a,float r,float c,float w,float s,float dir){ float x=a*dir+t*.55, f=.62*loopN(x,s,3.2)+.38*loopN(x+r*1.3*dir,s+3.,9.); float q=(r-c)/w+(f-.5)*2.3; float body=1.-smoothstep(.10,1.05,abs(q)); return body*smoothstep(.30,.62,.5*f+.5*loopN(x*1.-r*2.2*dir,s+7.,6.5)+.18*body); }
void main(){ vec2 p=(st-.5)*span; float r=length(p),a=atan(p.y,p.x); if(r>span*.5)discard; vec3 c=vec3(0.); float al=0.;
  if(burst<.5){ float on=step(mod(a+3.1416+.4,6.2832),write*6.2832);
    over(c,al,vec3(.10,.06,.04),(1.-smoothstep(R*.55,R*1.12,r))*mix(.30,.50,day)); over(c,al,vec3(.98,.62,.16),exp(-r*r*.55)*.42);
    float m=flame(a,r,R*.93,.34,1.,1.), n=flame(a,r,R*.80,.20,5.,-1.), q=flame(a,r,R*.50,.22,9.,1.)*.85;
    over(c,al,vec3(.95,.55,.12),band(r,R*.92,.48)*.42*on); float f=max(max(m,n*.9),q)*on; over(c,al,gold(f*1.05),smoothstep(.06,.42,f)); over(c,al,vec3(1.15,1.08,.82),band(r+(loopN(a+t*.5,2.,14.)-.5)*.10,R*.985,.035)*on*.95);
  } else { float x=clamp(t/.40,0.,1.),front=R*(1.-pow(1.-x,3.)),fade=1.-smoothstep(.45,1.15,t); over(c,al,vec3(.09,.055,.05),(1.-smoothstep(R*.6,R*1.2,r))*.72*fade*mix(.75,1.,day)); over(c,al,vec3(1.,.60,.14),(1.-smoothstep(front*.2,front+.1,r))*.50*fade);
    float ray=smoothstep(.52,.80,loopN(a,.3,13.)); over(c,al,gold(.75),ray*smoothstep(front+.1,front*.3,r)*step(r,front)*.75*fade); float f=flame(a,r,front*.95,.36,3.,1.); over(c,al,gold(f*1.1),smoothstep(.05,.4,f)*fade); over(c,al,vec3(1.18,1.12,.90),band(r+(loopN(a,1.,16.)-.5)*.16,front,.06+.05*x)*fade); over(c,al,vec3(1.2,1.14,.92),exp(-r*r*.55)*(1.-smoothstep(.05,.7,t))); }
  if(al<.004)discard; gl_FragColor=vec4(c,al*k*smoothstep(span*.5,span*.42,r)); }`
const rayF=inkGLSL+`varying vec2 st; varying float row,al,tint; void main(){ if(al<=0.)discard; vec4 s=inkLong(vec2(mix(.10,1.,st.x),st.y),row); vec4 c=inkTone(s,vec3(1.18,1.12,.90),mix(vec3(1.08,.80,.26),vec3(1.1,.95,.55),tint),vec3(.82,.44,.06)); gl_FragColor=vec4(c.rgb,c.a*al*.92*smoothstep(0.,.12,st.x)); }`
// 細雨般的光絲
const rainV='attribute vec4 seat; uniform float t,k; uniform vec3 mid; varying float v,al; void main(){ v=uv.y; float u=fract(seat.w+t*.55); al=k*sin(3.1416*u); vec3 p=mid+vec3(seat.x,(1.-u)*3.8+.1,seat.z); vec4 e=viewMatrix*vec4(p,1.); vec2 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xy+vec2(0.,1e-4)); e.xy+=up*uv.y*seat.y+vec2(up.y,-up.x)*(uv.x-.5)*.022; gl_Position=projectionMatrix*e; }'
const rainF='varying float v,al; void main(){ gl_FragColor=vec4(mix(vec3(.55,.80,1.),vec3(1.),v*v),al*v*.80); }'

export function createSenba(T,scene,{tier=4,camera=()=>null,height=null}={}){
  const hi=tier>3,g=new T.Group();g.name='SENBA_INK';g.visible=false;scene.add(g)
  const K=kit,day={value:1},t={value:0},rnd=(s=>()=>((s=s*16807%2147483647)/2147483647))(57)
  const add=(geo,m,o)=>{const q=new T.Mesh(geo,m);q.frustumCulled=false;q.renderOrder=o;g.add(q);return q}
  const attr=n=>new T.InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage)
  const flock=(name,cap)=>{const s=K.sets[name],q=new T.InstancedBufferGeometry(),uv=new Float32Array(s.uv.length),id=new Float32Array(s.n);for(let i=0;i<uv.length;i++)uv[i]=s.uv[i]/65535;for(let i=0;i<s.n;i++)id[i]=i
    q.setAttribute('position',new T.BufferAttribute(new Float32Array(s.n*3),3));q.setAttribute('uv',new T.BufferAttribute(uv,2));q.setAttribute('vid',new T.BufferAttribute(id,1));q.setIndex(new T.BufferAttribute(s.index,1))
    const a={spot:attr(cap),turn:attr(cap),play:attr(cap)};for(const k in a)q.setAttribute(k,a[k]);q.instanceCount=0
    const m=add(q,new T.ShaderMaterial({vertexShader:paperV,fragmentShader:paperF,uniforms:{anim:{value:s.tex},grid:{value:new T.Vector2(s.n,s.frames)},map:{value:K.map},day},side:T.DoubleSide,extensions:{derivatives:true}}),9);return {s,q,m,a,cap,n:0}}
  const F={crane:flock('crane',60),giant:flock('giant',3),mail:flock('mail',52),open:flock('open',2),scraps:flock('scraps',14)}
  const inst=(base,cap,names)=>{const q=new T.InstancedBufferGeometry().copy(base),a={};for(const k of names)q.setAttribute(k,a[k]=attr(cap));q.instanceCount=0;return {q,a,cap,n:0}}
  const glow=inst(new T.PlaneGeometry(1,1),96,['spot','look']);add(glow.q,new T.ShaderMaterial({vertexShader:glowV,fragmentShader:glowF,transparent:true,depthWrite:false,blending:T.AdditiveBlending}),10)
  const pen=inst(new T.PlaneGeometry(1,1,28,1),64,['from','to','look']);add(pen.q,new T.ShaderMaterial({vertexShader:penV,fragmentShader:penF,uniforms:{ink:{value:inkAtlas(T)},t,day},transparent:true,depthWrite:false,side:T.DoubleSide}),8)
  const flat=(b)=>{const u={t:{value:0},k:{value:0},R:{value:3.84},span:{value:b?11:10},day,write:{value:1},burst:{value:b}},geo=new T.PlaneGeometry(1,1,16,16).rotateX(-Math.PI/2),m=add(geo,new T.ShaderMaterial({vertexShader:groundV,fragmentShader:ringF,uniforms:u,transparent:true,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}),b?5:4);m.visible=false;return {u,geo,m,at:null}}
  const lay=(f,p)=>{if(f.at&&f.at.distanceToSquared(p)<.06){f.m.position.copy(p);return}f.at=(f.at||new T.Vector3()).copy(p);f.m.position.copy(p);const a=f.geo.attributes,w=f.u.span.value;for(let i=0;i<a.position.count;i++){const x=(a.uv.getX(i)-.5)*w,z=(.5-a.uv.getY(i))*w,y=height?.(p.x+x,p.z+z);a.position.setXYZ(i,x,(Number.isFinite(y)&&Math.abs(y-p.y)<1.6?y-p.y:0)+.06,z)}a.position.needsUpdate=true}
  const home=flat(0),nr=hi?48:26,rainG=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));rainG.instanceCount=nr;{const a=new Float32Array(nr*4);for(let i=0;i<nr;i++){const q=rnd()*6.283,d=.7+3.1*Math.sqrt(rnd());a.set([Math.sin(q)*d,.35+.6*rnd(),Math.cos(q)*d,rnd()],i*4)}rainG.setAttribute('seat',new T.InstancedBufferAttribute(a,4))}
  const rain={t,k:{value:0},mid:{value:new T.Vector3()}},drops=add(rainG,new T.ShaderMaterial({vertexShader:rainV,fragmentShader:rainF,uniforms:rain,transparent:true,depthWrite:false}),8)
  // 三組爆裂輪流用：同一時間可能有兩隻先後爆
  const GOLD=[[1.18,1.12,.88],[1.05,.76,.22],[.80,.42,.06]],waves=Array.from({length:3},(_,j)=>{const f=flat(1),n=hi?26:16,q=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1)),ray=new Float32Array(n*4),look=new Float32Array(n*4);q.instanceCount=n
    for(let i=0;i<n;i++){const e=(i+.5)/n*2-1;ray.set([e*1.36+(rnd()-.5)*.16,(2.6+2.8*rnd())*(1-.35*Math.abs(e)),.36+.5*rnd(),.2+.3*rnd()],i*4);look.set([Math.floor(rnd()*4),rnd(),.04*rnd(),.55+.35*rnd()],i*4)}
    q.setAttribute('ray',new T.InstancedBufferAttribute(ray,4));q.setAttribute('look',new T.InstancedBufferAttribute(look,4))
    const rays=add(q,new T.ShaderMaterial({vertexShader:rayV,fragmentShader:rayF,uniforms:{ink:{value:inkAtlas(T)},t:f.u.t,mode:{value:0},power:{value:1}},transparent:true,depthWrite:false,side:T.DoubleSide}),7);rays.visible=false
    return {f,rays,key:null,seen:0,chips:inkBurst(T,scene,GOLD,{n:hi?22:12,size:[.8,.15],speed:4.2,life:.6,seed:19+j*30,order:11})}})
  const taps=Array.from({length:4},(_,j)=>({key:null,b:inkBurst(T,scene,GOLD,{n:hi?14:9,size:[.62,.12],speed:2.6,life:.34,seed:7+j*22,order:11})}))
  const q0=new T.Quaternion(),e0=new T.Euler(),v=new T.Vector3(),w=new T.Vector3();let step=0,cam=0,ix=0
  const push=(f,p,s,q,f0,f1,mix,k)=>{if(f.n>=f.cap||s<=.002)return;const i=f.n++;f.a.spot.setXYZW(i,p.x,p.y,p.z,s);f.a.turn.setXYZW(i,q.x,q.y,q.z,q.w);f.a.play.setXYZW(i,f0,f1,mix,k)}
  const clip=(f,name,x,loop)=>{const [o,n]=f.s.clips[name];if(loop){x=(x%1+1)%1*n;const a=Math.floor(x);return [o+a,o+(a+1)%n,x-a]}x=sat(x)*(n-1);const a=Math.min(n-2,Math.floor(x));return n<2?[o,o,0]:[o+a,o+a+1,x-a]}
  const turn=(y,p,r)=>q0.setFromEuler(e0.set(p,y,r,'YXZ'))
  const api={
    begin(p,time,dt,isDay){t.value=time;step=dt;day.value=isDay;for(const k in F)F[k].n=0;glow.n=pen.n=0;const c=camera();cam=c?Math.atan2(c.position.x-p.x,c.position.z-p.z):0;g.visible=true;home.m.visible=false;rain.k.value=0;ix=0
      for(const o of waves){o.on=false}for(const o of taps)o.on=false},
    rite(p,time,dur){const a=ease(-.22,.1,time)*(1-ease(dur-.5,dur,time));home.m.visible=a>.004;if(a>.004){lay(home,p);home.u.t.value=time;home.u.k.value=a;home.u.write.value=ease(-.24,.42,time)}rain.k.value=a*.9;rain.mid.value.copy(p)
      if(a>.01)for(let i=0;i<4;i++)api.arc(p,(i%2?-1:1)*time*1.7+i*1.57,i%2?-1:1,1.86+.08*i,i%2?2.02:1.0,a*.92,.34-.03*i)},
    arc(p,a,dir,r,y,k,wide){if(pen.n>=pen.cap)return;const i=pen.n++;pen.a.from.setXYZW(i,p.x,p.y,p.z,i);pen.a.to.setXYZW(i,a,dir*1.35,r,y);pen.a.look.setXYZW(i,1,k,wide,i)},
    trail(a,b,u,k,wide=.42){if(pen.n>=pen.cap||u<=0)return;const i=pen.n++;pen.a.from.setXYZW(i,a.x,a.y,a.z,Math.max(0,u-.78));pen.a.to.setXYZW(i,b.x,b.y,b.z,u);pen.a.look.setXYZW(i,0,k,wide,i)},
    halo(p,s,k,sq=1){if(glow.n>=glow.cap||k<=.003)return;const i=glow.n++;const d=day.value>.5?.62:1;glow.a.spot.setXYZW(i,p.x,p.y,p.z,s);glow.a.look.setXYZW(i,1.*k*d,.62*k*d,.20*k*d,sq)},
    crane(p,s,yaw,pitch,roll,beat,mode='flap',k=1){turn(yaw,pitch,roll);push(F.crane,p,s,q0,...clip(F.crane,mode,beat,mode==='flap'),k);if(k>.5)api.halo(p,s*1.35,.30)},
    letter(p,s,yaw,pitch,roll,open){turn(yaw,pitch,roll);const f=open?F.open:F.mail;push(f,p,s,q0,0,0,0,1)},
    hit(key,p,time){let o=taps.find(x=>x.key===key);if(!o&&time<.1){o=taps.reduce((a,b)=>(a.at||0)<=(b.at||0)?a:b);o.key=key;o.at=performance.now();o.b.fire(p,cam)}if(o)o.on=true;const f=1-ease(0,.26,time);api.halo(p,1.5*f+.3,1.1*f);api.halo(p,.62*f+.1,1.5*f)},
    burst(key,p,ground,time,R){
      let o=waves.find(x=>x.key===key);if(!o){if(time>1.6)return;o=waves.reduce((a,b)=>a.seen<=b.seen?a:b);o.key=key;o.seen=performance.now();o.yaw=cam;if(time<.2)o.chips.fire(p,cam)}o.on=true
      const cs=Math.sin(o.yaw),cc=Math.cos(o.yaw);lay(o.f,ground);o.f.m.visible=time<1.2;o.f.u.t.value=time;o.f.u.k.value=1;o.f.u.R.value=R;o.rays.visible=time<1.1;o.rays.position.set(ground.x-cs*.7,ground.y+.05,ground.z-cc*.7)
      const f=1-ease(.05,.9,time);v.set(ground.x-cs*.7,ground.y+.9,ground.z-cc*.7);api.halo(v,3.0,.55*f);api.halo(v,1.3,1.2*(1-ease(.02,.4,time)))
      const out=ease(1.02,1.42,time);v.set(ground.x-cs*.9,ground.y+2.15+.35*ease(0,.9,time)+out*.9,ground.z-cc*.9);turn(o.yaw+.32,-.10,0);push(F.giant,v,1.62*(1+.10*out),q0,...clip(F.giant,'appear',time/1.),1-out);api.halo(v,3.1,.42*(1-out)*ease(0,.2,time))
      const n=hi?15:9,far=1-ease(1.15,1.62,time);if(far>.01)for(let i=0;i<n;i++){const a=i*2.4+.3,u=ease(0,.62,time-.02*(i%4)),d=(1.1+1.05*(i*.618%1)+.9*u)*u+.8*time*.3,h=.9+2.5*u*(.45+.55*((i*.382)%1))-1.25*Math.max(0,time-.55)**2;v.set(ground.x+Math.sin(a)*d,ground.y+Math.max(.05,h),ground.z+Math.cos(a)*d);turn(a+time*(2.2+i%3),time*(1.6+i%4*.7)+i,i);push(F.mail,v,(.42+.12*(i%3))*Math.min(1,u*3),q0,0,0,0,far)}
      const m=hi?8:5,live=1-ease(1.05,1.5,time);if(live>.01)for(let i=0;i<m;i++){const a=i*6.2832/m+time*2.3,u=ease(0,.5,time-.03*i),d=.5+1.75*u;v.set(ground.x+Math.sin(a)*d,ground.y+.7+1.9*u*(.55+.45*Math.sin(i*2.4)**2)+.5*time,ground.z+Math.cos(a)*d);api.crane(v,.50*Math.min(1,u*4),a+Math.PI/2,-.25,-.25,time*2.1+i*.31,'flap',live)}
      for(let i=0;i<3;i++)api.arc(ground,time*3.4+i*2.1,1,1.2+1.5*ease(0,.6,time)+.35*i,.7+i*.75+time*.5,(1-ease(.5,1.15,time))*.95,.5)},
    end(k=1){for(const n in F){const f=F[n];f.q.instanceCount=f.n;f.m.visible=f.n>0;if(f.n)for(const a in f.a)f.a[a].needsUpdate=true}for(const f of [glow,pen]){f.q.instanceCount=f.n;for(const a in f.a)f.a[a].needsUpdate=true}
      for(const o of waves){if(!o.on){o.key=null;o.f.m.visible=o.rays.visible=false}o.chips.step(step)}for(const o of taps){if(!o.on)o.key=null;o.b.step(step)}},
    hide(){if(!g.visible)return;g.visible=false;for(const o of waves){o.key=null;o.f.m.visible=o.rays.visible=false;o.chips.clear()}for(const o of taps){o.key=null;o.b.clear()}},
    dispose(){api.hide();scene.remove(g);g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});for(const o of waves)o.chips.dispose();for(const o of taps)o.b.dispose()}
  }
  return api
}
