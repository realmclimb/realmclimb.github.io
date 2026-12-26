// 超高、極致共用的乾筆筆刷。圖集 ink020.webp：RGB＝白芯／本體／深邊權重，A＝覆蓋。
// 上半 4 條長筆觸（u 從筆頭到筆尾），下半 8 片碎光。顏色由各招給三色：芯、本體、深邊。
let atlas
export const inkAtlas=T=>{
  if(!atlas){
    atlas=new T.TextureLoader().load(new URL('./ink020.webp?v=5110ec7054',import.meta.url).href)
    atlas.anisotropy=8; atlas.generateMipmaps=true; atlas.premultiplyAlpha=false
  }
  return atlas
}
export const inkGLSL=`
uniform sampler2D ink;
// q.x 筆頭到筆尾，q.y 跨筆寬，row 0–3 長筆觸
vec4 inkLong(vec2 q,float row){ return texture2D(ink,vec2(q.x,1.-(row+clamp(q.y,.01,.99))*.125)); }
vec4 inkChip(vec2 q,float id){ float r=floor(id*.5),c=id-2.*r; return texture2D(ink,vec2((c+clamp(q.x,.004,.996))*.5,.5-(r+clamp(q.y,.01,.99))*.125)); }
vec4 inkTone(vec4 s,vec3 hot,vec3 dye,vec3 deep){ return vec4(hot*s.r*1.25+dye*s.g+deep*s.b,s.a); }`
const quadV=`
varying vec2 st; varying float id; varying float k;
attribute vec4 chip; attribute vec4 pose; attribute vec4 path;
uniform float t;
void main(){
  st=uv; id=chip.x; k=clamp((t-chip.w)/chip.y,0.,1.);
  float out1=1.-pow(1.-k,3.);
  vec3 c=path.xyz*path.w*(.18+out1);
  c.y-=1.6*k*k*chip.z;
  // 朝鏡頭攤開，長軸沿飛行方向
  vec4 a=modelViewMatrix*vec4(c,1.), b=modelViewMatrix*vec4(c+path.xyz*.1,1.);
  vec2 d=b.xy-a.xy; d=length(d)<1e-4?vec2(1.,0.):normalize(d);
  vec2 n=vec2(-d.y,d.x), q=(uv-.5)*pose.xy*(1.-.55*k)*vec2(1.,1.);
  a.xy+=-d*q.x+n*q.y;
  gl_Position=projectionMatrix*a;
}`
const quadF=inkGLSL+`
varying vec2 st; varying float id; varying float k;
uniform vec3 hot,dye,deep;
void main(){ if(k<=0.||k>=1.)discard; vec4 s=inkTone(inkChip(st,id),hot,dye,deep); 
  // 兩端都收尖、越飛越薄，不能像木棍
  float thin=1.-abs(st.y-.5)*2.; float slim=smoothstep(.0,.35,thin-.55*st.x-.45*k);
  s.rgb=mix(s.rgb,dye,.35*k); gl_FragColor=vec4(s.rgb,s.a*slim*(1.-smoothstep(.25,1.,k))*.92); }`
const crossV=`varying vec2 st; void main(){ st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`
const crossF=inkGLSL+`
varying vec2 st; uniform vec3 hot,dye,deep; uniform float t,row,delay,hold,life;
void main(){
  float a=t-delay; if(a<0.)discard;
  float cut=smoothstep(0.,.075,a), age=smoothstep(hold,life,a);
  vec2 q=vec2(pow(1.-st.x,1.45),st.y);   // 最厚的地方移到筆畫中央
  if(st.x>cut)discard;
  q.y=.5+(q.y-.5)*(1.+age*.9);           // 收尾時往中線收細
  if(q.y<0.||q.y>1.)discard;
  vec4 s=inkLong(q,row);
  vec4 c=inkTone(s,hot,dye,deep);
  float frontier=exp(-14.*abs(cut-st.x))*(1.-smoothstep(.0,.13,a));
  c.rgb+=hot*frontier*s.a;
  c.rgb=mix(c.rgb,dye*.85+hot*.15,age*.6);
  float dry=smoothstep(age*1.05-.12,age*1.05+.10,s.a*(.55+.45*s.r)+.02);
  gl_FragColor=vec4(c.rgb,s.a*dry*(1.-smoothstep(.8,1.,age)));
}`
const poolV=`varying vec2 st; void main(){ st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`
const poolF=`varying vec2 st; uniform vec3 dark,glow; uniform float k,g; void main(){ float r=length(st-.5)*2.; float m=1.-smoothstep(.25,1.,r); float h=exp(-r*r*5.)*g; float a=m*k; gl_FragColor=vec4(mix(dark,glow,h/max(.001,h+a)),clamp(a+h*.55,0.,.82)); }`
const v3=(T,c)=>new T.Vector3(...c)

// 大十字或單筆：方向由 frame 決定，delay 讓兩筆先後出現
export function inkCross(T,scene,colors,strokes,{hold=.13,life=.72,order=9}={}){
  const g=new T.Group(); g.visible=false; scene.add(g)
  const ms=strokes.map(([w,h,ang,row,delay,bend=.35])=>{
    const geo=new T.PlaneGeometry(w,h,28,1), p=geo.attributes.position
    for(let i=0;i<p.count;i++){ const x=p.getX(i)/w*2; p.setY(i,p.getY(i)+bend*(1-x*x)-bend*.5); p.setZ(i,-.45*(1-x*x)+.225) }
    const m=new T.ShaderMaterial({vertexShader:crossV,fragmentShader:crossF,transparent:true,depthWrite:false,side:T.DoubleSide,
      uniforms:{ink:{value:inkAtlas(T)},hot:{value:v3(T,colors[0])},dye:{value:v3(T,colors[1])},deep:{value:v3(T,colors[2])},t:{value:0},row:{value:row},delay:{value:delay},hold:{value:hold},life:{value:life}}})
    const q=new T.Mesh(geo,m); q.rotation.z=ang; q.frustumCulled=false; q.renderOrder=order; g.add(q); return m })
  let t=9
  return {fire(pos,yaw){t=0;g.position.copy(pos);g.rotation.y=yaw;g.visible=true},
    step(dt){ if(!g.visible)return false; t+=dt; for(const m of ms)m.uniforms.t.value=t; if(t>life+.12)g.visible=false; return g.visible },
    warm(){g.visible=true;t=9}, clear(){g.visible=false;t=9}, dispose(){scene.remove(g);g.children.forEach(q=>q.geometry.dispose());ms.forEach(m=>m.dispose())}}
}
// 命中碎光：n 片，沿刀面散開
export function inkBurst(T,scene,colors,{n=12,size=[.9,.16],speed=1.5,life=.55,seed=7,spread=.55,order=10}={}){
  let s=seed; const rnd=()=>((s=s*16807%2147483647)/2147483647)
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1)); geo.instanceCount=n
  const chip=new Float32Array(n*4),pose=new Float32Array(n*4),path=new Float32Array(n*4)
  for(let i=0;i<n;i++){
    const a=(i+.75*rnd())/n*Math.PI*2, z=(rnd()-.5)*2*spread, k=1/Math.hypot(1,z), long=.55+.9*rnd()
    chip.set([Math.floor(rnd()*8),life*(.65+.5*rnd()),.25+.5*rnd(),.02*rnd()],i*4)
    pose.set([size[0]*long,size[1]*(.7+.6*rnd()),0,0],i*4)
    path.set([Math.cos(a)*k,Math.sin(a)*k,z*k,speed*(.55+.7*rnd())],i*4)
  }
  for(const [q,b] of [['chip',chip],['pose',pose],['path',path]])geo.setAttribute(q,new T.InstancedBufferAttribute(b,4))
  const m=new T.ShaderMaterial({vertexShader:quadV,fragmentShader:quadF,transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{ink:{value:inkAtlas(T)},hot:{value:v3(T,colors[0])},dye:{value:v3(T,colors[1])},deep:{value:v3(T,colors[2])},t:{value:9}}})
  const q=new T.Mesh(geo,m); q.frustumCulled=false; q.renderOrder=order; q.visible=false; scene.add(q)
  return {fire(pos,yaw){m.uniforms.t.value=0;q.position.copy(pos);q.rotation.y=yaw;q.visible=true},
    step(dt){ if(!q.visible)return false; m.uniforms.t.value+=dt; if(m.uniforms.t.value>life*1.2)q.visible=false; return q.visible },
    warm(){q.visible=true}, clear(){q.visible=false}, dispose(){scene.remove(q);geo.dispose();m.dispose()}}
}
// 腳下先暗，中央帶一點招式色的反光
export function inkPool(T,scene,dark,glow,r=3.2){
  const geo=new T.PlaneGeometry(r*2,r*2); geo.rotateX(-Math.PI/2)
  const m=new T.ShaderMaterial({vertexShader:poolV,fragmentShader:poolF,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
    uniforms:{dark:{value:v3(T,dark)},glow:{value:v3(T,glow)},k:{value:0},g:{value:0}}})
  const q=new T.Mesh(geo,m); q.renderOrder=3; q.visible=false; scene.add(q)
  return {set(pos,k,g){q.visible=k>.004||g>.004;q.position.copy(pos);q.position.y+=.045;m.uniforms.k.value=k;m.uniforms.g.value=g},
    warm(){q.visible=true}, clear(){q.visible=false}, dispose(){scene.remove(q);geo.dispose();m.dispose()}}
}
