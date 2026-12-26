// 共用原本極致檔每格解析的深度與亮部。依實際世界距離補光，不另鋪發光平面。
const lighting=`
 vec3 p=(gsView*vec4((gsInv*vec4(coord*2.-1.,1.,1.)).xyz*z,1.)).xyz;
 // 磚縫的深度斷層會讓相鄰像素的叉積翻向。鋪地層用地面法線。
 vec3 dn=cross(dFdx(p),dFdy(p));
 vec3 n=dn*inversesqrt(max(1e-16,dot(dn,dn)));
 float grass=smoothstep(.02,.22,scene.g-scene.b)*smoothstep(-.06,.12,scene.g-scene.r);
 vec3 rel=p-gsFoot;
 float paving=gsNight*(1.-smoothstep(.09,.24,abs(rel.y)));
 n=mix(n,vec3(0.,1.,0.),paving);
 float foot=exp(-dot(rel.xz,rel.xz)*2.1)*exp(-abs(rel.y)*3.);
 vec3 prey=rel-vec3(gsForward.x,0.,gsForward.y)*2.5;
 float hoof=exp(-dot(prey.xz,prey.xz)*1.3)*exp(-abs(prey.y)*3.);
 float rim=smoothstep(.25,1.,dot(n,normalize(vec3(-.62,.56,-.35))));
 vec3 grade=scene;
 if(gsNight<.5){
   // 暖側光與冷色陰影。從草葉背面透出低角度的日光。
   float shade=smoothstep(-.7,1.,cos(rel.x*.98+rel.z*.64)+.55*sin(rel.z*2.6-rel.x*.82));
   float cover=shade*(.29+.31*grass);
   grade*=mix(vec3(1.02,.97,.91),vec3(.36,.64,.83),cover);
   grade*=mix(vec3(1.),vec3(.72,.91,1.36),grass);
   grade+=vec3(.19,.14,.04)*(1.-cover)*grass*(.3+rim)*(.3+smoothstep(.04,.57,rel.y));
   grade+=vec3(.12,.065,.022)*rim*(1.-grass);
 }else{
   grade*=vec3(.77,.98,1.28);
   grade+=vec3(.026,.057,.11)*rim;
   vec3 flame=gsFire-p;
   grade+=vec3(.95,.425,.085)*(.12+.95*max(0.,dot(n,normalize(flame))))*exp(-.028*dot(flame,flame));
 }
 grade*=1.-.44*min(1.,foot+hoof)-min(.18,.035*occ)*(1.-paving);
 float air=smoothstep(8.,42.,z);
 grade=mix(grade,mix(vec3(.35,.60,.72),vec3(.10,.17,.34),gsNight),air*.32);
 vec3 dLight=gsImpact-p;
 // 受擊面才吃到冷光，腳下保留短距離反射。
 float face=max(0.,dot(n,normalize(dLight)));
 float low=1.-smoothstep(.08,.45,rel.y);
 float wrap=mix(.35*face*face,.2+.8*face,low);
 float flash=gsPower*exp(-1.22*dot(dLight,dLight))*wrap;
 vec3 blade=gsEdge-p;
 float gleam=gsSwing*exp(-1.15*dot(blade,blade))*(.15*low+.58*max(0.,dot(n,normalize(blade))));

 grade+=(1.-min(grade,vec3(.98))*.88)*vec3(.11,.76,1.18)*(flash*1.26+gleam*.18)+vec3(.35,.18,.052)*flash*flash;
 vec2 side=coord-.5;
 grade*=1.-.64*dot(side,side);
 grade+=bloom*.52;
 vec3 shoulder=max(grade-.78,0.);
 grade=min(grade,vec3(.78))+.22*(1.-exp(-shoulder*4.55));
 // 在鎖定圈平面上求交，只有橘色弧段沿用原始後製結果。
 vec3 ray=p-gsView[3].xyz;
 vec3 plane=p+ray*((gsRing.y-p.y)/min(-.0001,ray.y));
 float dist=length(plane.xz-gsRing.xz)/max(.01,gsRing.w);
 float keep=step(.88,dist)*step(dist,1.07)*smoothstep(.06,.16,scene.r-scene.g);
 scene=mix(scene,grade,geometry*(1.-keep));
`
export function lightPass(T,renderer,hero,night,scene){
 const u={}
 for(const k of ['gsImpact','gsFoot','gsEdge','gsFire'])u[k]={value:new T.Vector3()}
 for(const k of ['gsView','gsInv'])u[k]={value:new T.Matrix4()}
 u.gsForward={value:new T.Vector2(0,-1)}
 u.gsNight={value:+night};u.gsPower={value:0};u.gsSwing={value:0}
 // 開啟展示時找最近一個真實燈池。每盞燈的地面網格由 daynight.groundPools 建立。
 const fire=u.gsFire.value.set(1e4,0,0)
 if(night){
  const pool=scene.children.find(o=>o.geometry?.attributes?.radial&&o.material?.uniforms?.lit)
  const {position,radial}=pool?.geometry.attributes||{}
  const p=new T.Vector3()
  for(let i=24;i<(position?.count||0);i+=49){
   p.fromBufferAttribute(position,i)
   p.y+=radial.getZ(i)<.34?1.1:3.3
   if(p.distanceToSquared(hero.position)<fire.distanceToSquared(hero.position))fire.copy(p)
  }
 }
 const ring=scene.children.find(o=>o.geometry?.parameters?.innerRadius===.9&&o.material?.color?.getHex()===0xff7a50)
 u.gsRing={value:new T.Vector4()}
 // 縮小既有命中白芯，讓額外的受光仍看得到鼻口。只切換展示場景的材質。
 const core=[]
 const focus={gsHit:u.gsImpact,gsOn:{value:0}}
 scene.traverse(o=>{
  const base=o.material
  const sprite=o.geometry?.attributes?.centerFX&&base?.uniforms?.finishTier&&base.defines?.SPRITE
  const shard=o.geometry?.attributes?.tint&&base?.vertexShader?.includes('v=tint;')
  if(!sprite&&!shard)return
  const sample=new T.ShaderMaterial({
   transparent:true,depthWrite:false,blending:base.blending,side:base.side,
   uniforms:{...base.uniforms,...focus},defines:base.defines,
   vertexShader:'uniform vec3 gsHit;uniform float gsOn;\n'+(sprite?
    base.vertexShader.replace('gl_Position=projectionMatrix*p;',`
     if(pose.w<1.5&&distance(centerFX,gsHit)<1.25){
      p.xy=mix(p.xy,(viewMatrix*vec4(centerFX,1.)).xy,gsOn*.52);
      colorFX.a*=1.-gsOn*.74;
     }
     gl_Position=projectionMatrix*p;`):
    base.vertexShader.replace('v=tint;', 'v=tint; if(distance(position,gsHit)<1.25)v.a*=1.-gsOn*.78;')),
   fragmentShader:base.fragmentShader
  })
  core.push({o,base,sample})
 })
 const world=scene,orig=renderer.render
 let mat,source,enabled=true
 function draw(scene,cam){
  if(enabled&&cam.isPerspectiveCamera&&scene.isScene){
   u.gsView.value.copy(cam.matrixWorld)
   u.gsInv.value.copy(cam.projectionMatrixInverse)
  }
  if(enabled&&scene===world&&focus.gsOn.value){
   for(const c of core)c.o.material=c.sample
   try{return orig.apply(this,arguments)}finally{for(const c of core)c.o.material=c.base}
  }
  const mesh=scene.children[0],base=mesh?.material
  if(!enabled||!base?.uniforms?.glowNear||!base.uniforms.vistaZ)return orig.apply(this,arguments)
  if(source!==base){
   source=base;mat?.dispose()
   mat=new T.ShaderMaterial({uniforms:{...base.uniforms,...u},vertexShader:base.vertexShader,
    toneMapped:false,depthTest:false,depthWrite:false,defines:base.defines,
    fragmentShader:'uniform vec4 gsRing;uniform mat4 gsView,gsInv; uniform vec3 gsFoot,gsImpact,gsEdge,gsFire;uniform vec2 gsForward;uniform float gsPower,gsNight,gsSwing;\n'+base.fragmentShader.replace('gl_FragColor=vec4(clamp(scene',lighting+'gl_FragColor=vec4(clamp(scene')})
  }
  mesh.material=mat
  try{return orig.apply(this,arguments)}finally{mesh.material=base}
 }
 renderer.render=draw
 const dir=new T.Vector3()
 return {set(on){enabled=on},update(edge,hit,burst,power){
  if(ring?.visible)u.gsRing.value.copy(ring.position).w=ring.scale.x
  else u.gsRing.value.w=0
  u.gsFoot.value.copy(hero.position);u.gsImpact.value.copy(hit);u.gsEdge.value.copy(edge)
  dir.set(0,0,1).applyQuaternion(hero.quaternion)
  u.gsForward.value.set(dir.x,dir.z)
  focus.gsOn.value=burst>0?Math.min(1,burst*16):0
  u.gsPower.value=burst;u.gsSwing.value=power

 },dispose(){if(renderer.render===draw)renderer.render=orig;mat?.dispose();for(const c of core)c.sample.dispose()}}
}
