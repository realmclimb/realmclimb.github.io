// 裂天劍，超高與極致。四段：天空開環露出劍尖 → 巨劍墜下 → 插地爆開 → 碎成晶片往上飄。
// 只管畫面；落點與時間沿用規則傳來的 s.target、c.time.at。模型＝CC2 的巨劍（sky020.bin／sky020.webp）。
import {inkAtlas,inkGLSL,inkBurst} from './fx_ink020.mjs'
const sat=x=>Math.min(1,Math.max(0,x)), ease=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t)}
export const SKY={ring:4.45,long:4.1,back:.75,stand:.50,rise:1.35,end:2.05}
let kit,wait
// 模型只下載一次，所有施法者共用；還沒到就先畫舊版
export const skyKit=T=>{
  if(!wait)wait=fetch(new URL('./sky020.bin?v=6608969888',import.meta.url)).then(r=>r.ok?r.arrayBuffer():Promise.reject(r.status)).then(buf=>{
    const n=new DataView(buf).getUint32(0,true), head=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n))), at=4+n
    const cut=(A,[o,k])=>new A(buf.slice(at+o,at+o+k*A.BYTES_PER_ELEMENT)), geo={}
    for(const [name,q] of Object.entries(head.sets)){
      const g=geo[name]=new T.BufferGeometry()
      g.setAttribute('position',new T.BufferAttribute(cut(Int16Array,q.p),3,true));g.setAttribute('normal',new T.BufferAttribute(cut(Int8Array,q.n),3,true))
      g.setAttribute('uv',new T.BufferAttribute(cut(Uint16Array,q.u),2,true));g.setAttribute('kind',new T.BufferAttribute(cut(Uint8Array,q.m),1));g.setAttribute('sid',new T.BufferAttribute(cut(Uint8Array,q.s),1))
      g.setIndex(new T.BufferAttribute(cut(Uint16Array,q.i),1));g.userData.scale=q.scale
    }
    const map=new T.TextureLoader().load(new URL('./sky020.webp?v=be38038e3c',import.meta.url).href);map.flipY=false;map.encoding=T.sRGBEncoding;map.anisotropy=8
    kit={geo,map,head,motion:cut(Int16Array,head.motion)}
  }).catch(e=>{console.warn('裂天劍模型沒載到，改用舊畫法',e)})
  return kit
}
const OUT='\n#include <encodings_fragment>\n'
const modelV=`
attribute float kind,sid; uniform float size;
#ifdef SHARDS
uniform vec3 off[SHARDS]; uniform vec4 rot[SHARDS]; uniform float shrink;
#endif
#ifdef ROCKS
attribute vec4 spot,turn;
#endif
varying vec2 st; varying vec3 nw,eyeW; varying float mat,wy;
vec3 spin(vec3 v,vec4 q){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){
  st=uv; mat=kind; vec3 p=position*size,n=normal;
  #ifdef SHARDS
  int i=int(sid+.5); p=spin(p*shrink,rot[i])+off[i]; n=spin(n,rot[i]);
  #endif
  #ifdef ROCKS
  p=spin(p*spot.w,turn)+spot.xyz; n=spin(n,turn);
  #endif
  vec4 w=modelMatrix*vec4(p,1.); wy=w.y; nw=normalize(mat3(modelMatrix)*n); eyeW=normalize(cameraPosition-w.xyz);
  gl_Position=projectionMatrix*viewMatrix*w;
}`
const modelF=`
uniform sampler2D map; uniform float flare,gone,clipY,day; varying vec2 st; varying vec3 nw,eyeW; varying float mat,wy;
void main(){
  if(wy>clipY||gone>=1.)discard;
  vec3 c=texture2D(map,st).rgb, n=normalize(nw); if(mat<2.5)c=pow(c,vec3(mat<.5?1.75:1.45)); if(!gl_FrontFacing)n=-n;
  float key=max(0.,dot(n,normalize(vec3(.45,.75,.40)))), rim=pow(1.-max(0.,dot(n,normalize(eyeW))),2.4);
  if(mat>2.5){ c*=vec3(.60,.50,.42)*(.16+.80*key)*mix(.42,1.,day); c+=vec3(.30,.75,.58)*rim*flare*.35; gl_FragColor=vec4(c,1.-gone); ${OUT} return; }
  float jewel=1.-step(.5,mat);
  vec3 body=c*(.34+.62*key)*mix(.72,1.,day);
  vec3 lit=mix(vec3(1.,.62,.16),vec3(.20,.85,.78),jewel);
  c=body+c*mix(.04,.20,jewel)+lit*rim*(.20+.55*flare)+c*flare*mix(.18,.40,jewel);
  // 冒出雲環的那一截帶一條亮邊
  c+=vec3(1.,.80,.36)*exp(-11.*max(0.,clipY-wy))*.8;
  gl_FragColor=vec4(c,1.-gone); ${OUT}
}`
export const flatV='varying vec2 st; void main(){ st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }'
export const NOISE=`
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
// 角度方向首尾相接的雜訊
float loopN(float a,float r,float k){ return n2(vec2(cos(a),sin(a))*k+vec2(r*3.1,r*1.7)); }`
// 雲環：外圈捲雲、金白環邊、中央開口透光
const cloudF=NOISE+`
varying vec2 st; uniform float t,open; 
void main(){
  vec2 p=(st-.5)*2.; float r=length(p); if(r>1.)discard; float a=atan(p.y,p.x), s=a+2.2/(r+.35)-t*1.7;
  float fluff=.5*loopN(s,r*2.,2.2)+.32*loopN(s,r*5.,4.6)+.18*loopN(s,r*9.,9.5);
  float hole=.44*open, ring=smoothstep(hole-.02,hole+.10,r)*(1.-smoothstep(.56,1.,r+.42*(1.-fluff)-.16));
  float puff=smoothstep(.30,.68,fluff)*ring;
  float w1=exp(-pow((r-hole-.055+.03*(fluff-.5))*30.,2.)), w2=exp(-pow((r-hole-.17+.05*(fluff-.5))*22.,2.))*smoothstep(.35,.7,loopN(s,1.,3.));
  float inner=exp(-pow(r/max(.05,hole)*1.5,2.))*.55;
  vec3 c=mix(vec3(.62,.74,.86),vec3(1.,.99,.94),smoothstep(.35,.8,fluff));
  float glow=clamp(w1+.75*w2,0.,1.); c=mix(c,vec3(1.35,1.18,.72),glow);
  c=mix(c,vec3(.72,1.15,1.08),inner*(1.-ring));
  float al=max(max(puff*.88,glow),inner)*open; gl_FragColor=vec4(c,al);
}`
// 廣場石板比地形高幾公分：只把深度往鏡頭拉近，位置不動
export const groundV='varying vec2 st; void main(){ st=uv; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; vec4 n=projectionMatrix*vec4(p.xy,min(p.z+.42,-.3),1.); gl_Position.z=n.z/n.w*gl_Position.w; }'
// 地面一張圖畫完：預告雙圈與四芒星、壓暗、衝擊環、裂紋、餘光
const groundF=NOISE+`
varying vec2 st; uniform float t,wind,R,span,day,seed;
float band(float r,float c,float w){ return exp(-pow((r-c)/w,2.)); }
float crack(vec2 p,out float along){
  float r=length(p),a=atan(p.y,p.x); along=r; float best=9.;
  for(int i=0;i<9;i++){ float k=float(i), b=6.2832*(k+.55*h2(vec2(k,seed)))/9., len=R*(.62+.38*h2(vec2(k,seed+4.)));
    float d=mod(a-b+3.14159,6.2832)-3.14159; if(abs(d)>1.2)continue;
    float jag=(n2(vec2(r*2.6+k*7.,seed))-.5)*.62+(n2(vec2(r*8.+k*3.,seed+2.))-.5)*.20;
    float w=(.105*(1.-r/len)+.012)*step(r,len); if(w<=0.)continue; float q=abs(d*r-jag*min(1.,r*.8))/w; best=min(best,q);
    float s0=len*(.32+.25*h2(vec2(k,9.))), g=k-2.*floor(k*.5)<.5?1.:-1.; float u=(d*r-jag)*g, run=r-s0; // 岔出去的細縫
    if(run>0.&&run<len*.42) best=min(best,abs(u-run*.62-(n2(vec2(run*6.,k))-.5)*.16)/(.030*(1.-run/(len*.42))+.004));
  } return best; }
void main(){
  vec2 p=(st-.5)*span; float r=length(p),a=atan(p.y,p.x); if(r>span*.5)discard;
  vec3 c=vec3(0.); float al=0.;
  if(t<.12){ // 預告：雙圈、刻線、四芒星
    float k=smoothstep(0.,.3,wind)*(1.-smoothstep(0.,.12,t)), grow=mix(.55,1.,smoothstep(0.,.45,wind));
    float edge=band(r,R*.97*grow,.045)+.8*band(r,R*.84*grow,.026), haze=band(r,R*.92*grow,.30)*.34;
    float tick=step(.86,fract((a/6.2832)*24.+.5+t*.2))*smoothstep(R*.84,R*.86,r/grow)*(1.-smoothstep(R*.95,R*.97,r/grow))*.7;
    vec2 q=abs(p-vec2(0.,0.)); float star=0.; for(int i=0;i<4;i++){ float b=float(i)*1.5708; vec2 z=p-vec2(cos(b),sin(b))*R*.905*grow; vec2 y=abs(vec2(dot(z,vec2(cos(b),sin(b))),dot(z,vec2(-sin(b),cos(b))))); star=max(star,1.-smoothstep(.55,1.,pow(y.x/.42,.55)+pow(y.y/.24,.55))); }
    float mid=exp(-r*r*.55)*.32*wind; float m=clamp(edge+tick+star+haze+mid,0.,1.);
    c=mix(vec3(.45,.95,.80),vec3(1.30,1.22,.86),clamp(edge+star+tick,0.,1.)); al=m*k;
  }
  if(t>=0.){
    float dark=(1.-smoothstep(R*.55,R*1.22,r))*(1.-smoothstep(.35,1.0,t))*mix(.46,.74,day);
    float x=clamp(t/.34,0.,1.), front=R*1.02*(1.-pow(1.-x,3.)), rag=(loopN(a,1.,7.)-.5)*.26+(loopN(a,2.,19.)-.5)*.10;
    float fade=1.-smoothstep(.30,.95,t);
    float lip=band(r+rag*.35,front,.075+.05*x), wake=smoothstep(front-1.5,front,r+rag)*(1.-smoothstep(front-.02,front+.06,r+rag*.35))*(.35+.65*smoothstep(.35,.75,loopN(a,r*.35,16.)));
    float shock=clamp(lip+wake*.62,0.,1.)*fade;
    float hot=exp(-r*r*.62)*(1.-smoothstep(.05,.55,t));
    float al0; float q=crack(p,al0), reach=smoothstep(r-.3,r+.05,front*1.05), cool=1.-smoothstep(.55,1.75,t);
    float line=(1.-smoothstep(.75,1.15,q))*reach*(1.-smoothstep(.95,1.95,t+.35*n2(p*2.7))), halo=exp(-max(0.,q-1.)*.50)*reach*cool*.62;
    vec3 heat=mix(vec3(.13,.16,.15),mix(vec3(.24,.80,.62),vec3(1.35,1.30,.95),smoothstep(.25,.9,cool*(1.15-r/R*.7))),smoothstep(.10,.62,cool));
    c=vec3(.05,.07,.10); al=dark;
    float g=clamp(halo,0.,1.); c=mix(c,vec3(.34,1.,.80),g/max(.001,g+al*(1.-g))); al=g+al*(1.-g);
    c=mix(c,mix(vec3(.30,.98,.78),vec3(1.15,1.25,1.05),lip),shock/max(.001,shock+al*(1.-shock))); al=shock+al*(1.-shock);
    c=mix(c,heat,line/max(.001,line+al*(1.-line))); al=line+al*(1.-line);
    c=mix(c,vec3(1.5,1.42,1.05),hot); al=max(al,hot);
  }
  if(al<.004)discard; gl_FragColor=vec4(c,al*smoothstep(span*.5,span*.42,r));
}`
// 光芒：每條是一筆乾筆觸，根部在落點，面向鏡頭展開。mode 0 往外爆、1 從天直落
export const rayV=`
attribute vec4 ray,look; uniform float t,mode,power; varying vec2 st; varying float row,al,tint;
void main(){
  st=uv; row=look.x; tint=look.y; float age=t-look.z, life=look.w, k=clamp(age/life,0.,1.);
  al=step(0.,age)*step(age,life)*(1.-smoothstep(.45,1.,k))*power;
  vec4 e=viewMatrix*modelMatrix*vec4(0.,0.,0.,1.); vec2 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xy+vec2(0.,1e-4)), sd=vec2(up.y,-up.x);
  if(mode<.5){ float g=1.-pow(1.-min(1.,k*3.2),3.); vec2 d=up*cos(ray.x)+sd*sin(ray.x), n=vec2(-d.y,d.x);
    e.xy+=d*(ray.w+uv.x*ray.y*g+k*.35)+n*(uv.y-.5)*ray.z*(1.-.5*k); }
  else { float y=mix(ray.y,-ray.y*.15,k); e=viewMatrix*modelMatrix*vec4(ray.x,0.,ray.w,1.); e.xy+=up*(y+uv.x*2.6)+sd*(uv.y-.5)*ray.z; }
  gl_Position=projectionMatrix*e;
}`
const rayF=inkGLSL+`
varying vec2 st; varying float row,al,tint; uniform float mode;
void main(){ if(al<=0.)discard; vec4 s=inkLong(vec2(mix(.10,1.,st.x),st.y),row);
  vec3 dye=mix(vec3(.22,.92,.76),vec3(1.05,.80,.26),tint), deep=mix(vec3(.05,.42,.44),vec3(.80,.46,.08),tint);
  vec4 c=inkTone(s,vec3(1.18,1.18,1.05),dye,deep); float soft=mode<.5?smoothstep(0.,.10,st.x):1.;
  gl_FragColor=vec4(c.rgb,c.a*al*soft); }`
// 螺旋風：沿劍身往上繞的兩道筆觸
const windV='varying vec2 st; void main(){ st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }'
const windF=inkGLSL+`
varying vec2 st; uniform float k,power,row; void main(){ float u=(k-st.x)/.42; if(u<0.||u>1.||power<=0.)discard; vec4 s=inkLong(vec2(u,st.y),row);
  vec4 c=inkTone(s,vec3(1.15,1.2,1.08),vec3(.42,.98,.86),vec3(.10,.55,.52)); gl_FragColor=vec4(c.rgb,c.a*power*smoothstep(0.,.06,st.x)*smoothstep(1.,.90,st.x)); }`
// 塵霧：柔邊、會散
export const dustV=`
attribute vec4 puff,look; uniform float t; varying vec2 st; varying float k,sd;
void main(){ st=uv; sd=look.x; k=clamp((t-look.y)/look.z,0.,1.); float o=1.-pow(1.-k,2.6);
  vec4 e=viewMatrix*modelMatrix*vec4(sin(puff.x)*mix(.5,puff.y,o),puff.z*o+.12,cos(puff.x)*mix(.5,puff.y,o),1.);
  e.xy+=(uv-.5)*look.w*(.45+.9*o)*vec2(1.55,1.); gl_Position=projectionMatrix*e; }`
const dustF=NOISE+`
varying vec2 st; varying float k,sd; uniform float day; void main(){ if(k<=0.||k>=1.)discard; vec2 p=(st-.5)*2.; float r=length(p);
  float f=.6*n2(p*2.3+sd*9.+k)+.4*n2(p*5.1-sd*5.); float a=smoothstep(1.,.15,r+.75*(f-.45))*smoothstep(0.,.12,k)*(1.-smoothstep(.25,1.,k))*.46;
  vec3 c=mix(vec3(.55,.47,.40),vec3(.95,.90,.80),smoothstep(-.6,.7,p.y+f-.5))*mix(.34,1.,day); gl_FragColor=vec4(c,a); }`

export function createSky(T,scene,{tier=3,camera=null,height=null}={}){
  let g=null,live=null,parts
  const seed=n=>{let s=n;return()=>((s=s*16807%2147483647)/2147483647)}
  const mat=(v,f,u,o={})=>new T.ShaderMaterial({vertexShader:v,fragmentShader:f,uniforms:u,transparent:true,depthWrite:false,side:T.DoubleSide,...o})
  const inst=(n,fill,names)=>{const q=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));q.instanceCount=n;const a=names.map(()=>new Float32Array(n*4));for(let i=0;i<n;i++)fill(i).forEach((v,j)=>a[j].set(v,i*4));names.forEach((k,j)=>q.setAttribute(k,new T.InstancedBufferAttribute(a[j],4)));return q}
  function build(){
    const K=kit; g=new T.Group();g.name='GS_SKY_INK';g.visible=false;scene.add(g)
    const add=(geo,m,o,where=g)=>{const q=new T.Mesh(geo,m);q.frustumCulled=false;q.renderOrder=o;where.add(q);return q}
    const model=(x={},d={})=>({map:{value:K.map},size:{value:1},flare:{value:0},gone:{value:0},clipY:{value:1e6},day:{value:1},...x})
    const top=new T.Group();g.add(top)
    const mu=model({size:{value:K.geo.sword.userData.scale}}), sword=add(K.geo.sword,mat(modelV,modelF,mu,{depthWrite:true}),8,top)
    const N=K.head.n, su=model({size:{value:K.geo.shards.userData.scale},shrink:{value:1},off:{value:Array.from({length:N},()=>new T.Vector3())},rot:{value:Array.from({length:N},()=>new T.Vector4(0,0,0,1))}})
    const shards=add(K.geo.shards,mat(modelV,modelF,su,{depthWrite:true,defines:{SHARDS:N}}),8,top)
    // 石塊：六種外形各複製幾塊，拋物線在 CPU 算（每格二十來筆）
    const R0=seed(77), rocks=tier>3?24:15, rg=K.geo.rubble, rm=[]
    const ru=model({size:{value:rg.userData.scale}}), rmat=mat(modelV,modelF,ru,{depthWrite:true,defines:{ROCKS:1}})
    const pos=rg.attributes.sid.array, idx=rg.index.array, pick=Array.from({length:6},()=>[]); for(let i=0;i<idx.length;i+=3)pick[pos[idx[i]]].push(idx[i],idx[i+1],idx[i+2])
    for(let k=0;k<6;k++){ const n=Math.ceil((rocks-k)/6), q=new T.InstancedBufferGeometry(); for(const a of ['position','normal','uv','kind','sid'])q.setAttribute(a,rg.attributes[a]); q.setIndex(pick[k]); q.instanceCount=n
      const spot=new T.InstancedBufferAttribute(new Float32Array(n*4),4), turn=new T.InstancedBufferAttribute(new Float32Array(n*4),4); q.setAttribute('spot',spot);q.setAttribute('turn',turn)
      const fly=Array.from({length:n},()=>({a:R0()*6.283,v:1.8+2.9*R0(),up:3.6+4.2*R0(),s:.18+.36*R0()**2.2,ax:new T.Vector3(R0()-.5,R0()-.5,R0()-.5).normalize(),w:4+8*R0()}))
      rm.push({m:add(q,rmat,8),spot,turn,fly}) }
    const cu={t:{value:0},open:{value:0}}, cloud=add(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),mat(flatV,cloudF,cu),7); cloud.scale.setScalar(6.8)
    const gu={t:{value:-1},wind:{value:0},R:{value:4},span:{value:10.8},day:{value:1},seed:{value:3}}, gg=new T.PlaneGeometry(1,1,28,28).rotateX(-Math.PI/2)
    const ground=add(gg,mat(groundV,groundF,gu,{polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}),4)
    const r1=seed(5), nr=tier>3?26:16
    const burst=inst(nr,i=>{const e=(i+.5)/nr*2-1,a=e*1.42+(r1()-.5)*.16;return [[a,(3.0+3.0*r1())*(1.-.38*Math.abs(e)),.46+.62*r1(),.20+.30*r1()],[Math.floor(r1()*4),i%3===1?1:0,.0+.05*r1(),.42+.26*r1()]]},['ray','look'])
    const bu={ink:{value:inkAtlas(T)},t:{value:-1},mode:{value:0},power:{value:1}}, rays=add(burst,mat(rayV,rayF,bu),7)
    const nf=tier>3?20:12, fall=inst(nf,i=>{const a=r1()*6.283,d=.35+1.9*Math.sqrt(r1());return [[Math.sin(a)*d,5.2+1.2*r1(),.08+.17*r1(),Math.cos(a)*d],[Math.floor(r1()*4),i%4===0?1:0,-.40+.34*r1(),.20+.14*r1()]]},['ray','look'])
    const fu={ink:bu.ink,t:bu.t,mode:{value:1},power:{value:.85}}, drops=add(fall,mat(rayV,rayF,fu),9)
    const helix=(rad,h,turns,wide,ph)=>{const n=72,q=new T.PlaneGeometry(1,1,n,1),p=q.attributes.position;for(let i=0;i<p.count;i++){const u=q.attributes.uv.getX(i),v=q.attributes.uv.getY(i),a=ph+u*turns*6.283,r=rad*(.72+.5*u);p.setXYZ(i,Math.sin(a)*r,u*h+(v-.5)*wide,Math.cos(a)*r)}return q}
    const winds=[[1.35,3.4,1.15,.62,0,0],[1.05,3.0,1.25,.46,2.6,1]].map(([a,h,n,w,ph,row])=>{const u={ink:bu.ink,k:{value:0},power:{value:0},row:{value:row}};return {u,m:add(helix(a,h,n,w,ph),mat(windV,windF,u),9)}})
    const self=[[.34,1.25,1.5,.17,0,2],[.30,1.1,1.4,.13,3.1,3]].map(([a,h,n,w,ph,row])=>{const u={ink:bu.ink,k:{value:0},power:{value:0},row:{value:row}};return {u,m:add(helix(a,h,n,w,ph),mat(windV,windF,u),9)}})
    const nd=tier>3?22:14, du={t:bu.t,day:gu.day}, dust=add(inst(nd,i=>[[i*2.4+r1(),2.5+2.1*r1(),.25+.75*r1(),0],[r1(),.02+.10*r1(),.75+.85*r1(),1.0+1.0*r1()]],['puff','look']),mat(dustV,dustF,du),6)
    const GOLD=[[1.2,1.15,.95],[1.05,.78,.22],[.82,.46,.08]],MINT=[[1.1,1.2,1.1],[.35,.98,.80],[.06,.45,.42]]
    const chips=[inkBurst(T,scene,GOLD,{n:tier>3?24:14,size:[.85,.16],speed:4.3,life:.62,seed:19,order:11}),inkBurst(T,scene,MINT,{n:tier>3?18:10,size:[.95,.18],speed:3.6,life:.55,seed:41,order:11})]
    parts={top,sword,mu,shards,su,rm,ru,cloud,cu,ground,gg,gu,rays,bu,drops,winds,self,dust,chips}
  }
  const hit=new T.Vector3(),q0=new T.Quaternion(),q1=new T.Quaternion(),axis=new T.Vector3(0,0,1)
  function pose(t){ // 晶片動作：每秒 25 格，之間補間；放大到劍長
    const K=kit,{su}=parts,H=K.head,M=K.motion,L=SKY.long,f=Math.min(H.frames-1.001,Math.max(0,t*H.fps)),a=Math.floor(f),u=f-a,s=H.far/32767
    su.shrink.value=1
    for(let i=0;i<H.n;i++){ const o=(i*H.frames+a)*7,p=o+7,r=H.rest[i],w=su.off.value[i]
      w.set(r[0]+(M[o]*(1-u)+M[p]*u)*s,r[1]+(M[o+1]*(1-u)+M[p+1]*u)*s,r[2]+(M[o+2]*(1-u)+M[p+2]*u)*s)
      const x=[0,0,0,0];let n=0;for(let j=0;j<4;j++){x[j]=M[o+3+j]*(1-u)+M[p+3+j]*u;n+=x[j]*x[j]} n=1/Math.sqrt(n);su.rot.value[i].set(x[0]*n,x[1]*n,x[2]*n,x[3]*n) }
  }
  function lay(p){ // 地面圖貼著地形；換落點才重算
    const {gg,ground,gu}=parts,a=gg.attributes,w=gu.span.value;ground.position.copy(p)
    for(let i=0;i<a.position.count;i++){const x=(a.uv.getX(i)-.5)*w,z=(.5-a.uv.getY(i))*w,y=height?.(p.x+x,p.z+z);a.position.setXYZ(i,x,(Number.isFinite(y)&&Math.abs(y-p.y)<1.6?y-p.y:0)+.06,z)} a.position.needsUpdate=true
  }
  const hide=s=>{if(s&&live!==s)return;live=null;if(g){g.visible=false;for(const c of parts.chips)c.clear()}}
  return {
    ready:()=>!!kit, load:()=>skyKit(T), hide,
    warm(){ if(kit){if(!g)build();g.visible=true;for(const c of parts.chips)c.warm()} },
    // t：對落地的秒數（負＝還沒落地）
    paint(s,p,t,wind,R,dt,day){
      if(t>=SKY.end){if(live===s)hide();return false}
      if(!g)build()
      const P=parts,{mu,su,ru,cu,gu,bu}=P,cam=camera?.()
      if(live!==s){hide();live=s;s.laid=null;s.boom=false;s.cam=cam?Math.atan2(cam.position.x-p.x,cam.position.z-p.z):s.yaw+1.6;gu.seed.value=1+(Math.abs(p.x*7.3+p.z*3.1)%50);for(const q of P.rm)for(const f of q.fly)f.a+=1.7}
      g.visible=true
      if(!s.laid||s.laid.distanceToSquared(p)>.0025){s.laid=(s.laid||new T.Vector3()).copy(p);lay(p)}
      // 劍插在怪的後方一步，不擋住怪
      hit.set(p.x-Math.sin(s.cam)*SKY.back,p.y,p.z-Math.cos(s.cam)*SKY.back)
      const L=SKY.long,top=p.y+SKY.ring,peek=ease(.18,.62,wind),drop=sat((t+.20)/.20)**2.1
      P.top.position.copy(hit);P.top.position.y=t<0?(top-.95*peek+.1)*(1-drop)+(p.y-.10*L)*drop:p.y-.10*L
      q0.setFromAxisAngle(axis.set(0,1,0),s.cam);q1.setFromAxisAngle(axis.set(0,0,1),-.085);P.top.quaternion.copy(q0).multiply(q1);P.top.scale.setScalar(L)
      const cr=t-SKY.stand,shake=t>=0&&t<.16?Math.sin(t*95)*.035*(1-t/.16):0;P.top.rotateZ(shake)
      P.sword.visible=cr<0;P.shards.visible=cr>=0
      mu.clipY.value=t<-.02?top:1e6;mu.flare.value=t<0?.25+.35*drop:.35+1.0*Math.exp(-t*7)+.9*ease(-.12,0,cr);mu.gone.value=0
      if(cr>=0){pose(cr*1.2/SKY.rise);su.flare.value=.35+.9*Math.exp(-cr*6);su.gone.value=0;su.shrink.value=1-ease(.55,1.,cr/SKY.rise)*.98;P.shards.visible=cr<SKY.rise}
      for(const m of [mu,su,ru])m.day.value=day; gu.day.value=day
      P.cloud.position.set(hit.x,top,hit.z);P.cloud.rotation.set(.42,s.cam,0,'YXZ');cu.t.value=t+2;cu.open.value=ease(0,.42,wind)*(1-ease(.10,.55,t));P.cloud.visible=cu.open.value>.004
      gu.t.value=t;gu.wind.value=wind;gu.R.value=R
      P.rays.position.set(hit.x,p.y+.05,hit.z);P.drops.position.set(hit.x,p.y,hit.z);bu.t.value=t;P.rays.visible=t>=0&&t<.75;P.drops.visible=t<.25
      P.winds.forEach((w,i)=>{w.m.position.set(hit.x,p.y+.1,hit.z);w.u.k.value=(t+.30-i*.07)/.62*1.42;w.u.power.value=t>-.30&&t<.40?.95:0;w.m.visible=w.u.power.value>0;w.m.rotation.y=-t*5})
      P.self.forEach((w,i)=>{const k=t+.70;w.m.position.set(s.tip.x,s.tip.y-1.15,s.tip.z);w.u.k.value=((k*1.25+i*.5)%1)*1.42;w.u.power.value=t<-.06?.9*ease(.05,.25,wind):0;w.m.visible=w.u.power.value>0})
      P.dust.position.copy(p);P.dust.visible=t>=0
      if(t>=0&&!s.boom){s.boom=true;axis.set(hit.x,p.y+.75,hit.z);for(const c of P.chips)c.fire(axis,s.cam)}
      for(const c of P.chips)c.step(dt)
      for(const q of P.rm){ q.m.visible=t>=0&&t<1.25;q.m.position.copy(p)
        if(q.m.visible){q.fly.forEach((f,i)=>{const air=2*f.up/11,h=Math.min(t,air),k=t<air?1:1-ease(air,air+.35,t),y=f.up*h-5.5*h*h;q.spot.setXYZW(i,Math.sin(f.a)*(.6+f.v*h),y+.05,Math.cos(f.a)*(.6+f.v*h),f.s*k*Math.min(1,t*14+.2));q0.setFromAxisAngle(f.ax,f.w*h);q.turn.setXYZW(i,q0.x,q0.y,q0.z,q0.w)});q.spot.needsUpdate=q.turn.needsUpdate=true} }
      ru.flare.value=Math.exp(-t*4)
      return true
    },
    dispose(){hide();if(!g)return;scene.remove(g);g.traverse(o=>{if(o.isMesh){if(!Object.values(kit.geo).includes(o.geometry))o.geometry.dispose();o.material.dispose()}});for(const c of parts.chips)c.dispose();g=null}
  }
}
