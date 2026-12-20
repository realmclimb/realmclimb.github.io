// 只在超高以上運作。雨滴接觸點按世界格分幀更新，頂點階段播放落下、反彈、濺霧。
// 同一組種子跨格維持週期，不需要追蹤每顆粒子或每幀從 GPU 讀回深度。
const vs = `
attribute vec4 anchor;
attribute vec2 seed;
uniform float wxTime, wxRain, wxTier, wxFlash, wxAmbient;
uniform vec2 wxWind;
varying vec3 bead;
varying float lum;
void main(){
 vec3 p=anchor.xyz;
 float h=anchor.w;
 float k=seed.x;
 float a=fract(wxTime*(1.25+.95*k)+seed.y);
 float fade=(1.-smoothstep(7.,11.,distance(cameraPosition,p)))*wxRain;
 vec2 size;
 float fog=0.;
 if(h>0.){
  // 簷與葉。沿重力方向加速，風只略帶走水滴。
  float fall=a*a;
  p.y-=fall*h;
  p.xz+=wxWind*.055*fall;
  size=vec2(.009+.006*k,.016+min(.093,h*.042)*a);
  fade*=smoothstep(0.,.09,a)*.84;
 }else if(h< -1.){
  // 石面濺起的低層霧。動態光只改變霧色。
  p.y+=.09+.25*a;
  p.xz+=wxWind*.67*a;
  size=vec2(.48+.24*a,.11+.125*a);
  fade*=sin(a*3.14159)*.142;
  fog=1.;
 }else{
  float t=min(1.,a*2.48);
  float phi=seed.y*31.4+h*2.57;
  p.y+=(.045+.095*k)*4.*t*(1.-t);
  p.xz+=vec2(cos(phi),sin(phi))*t*(.055+.11*k);
  size=vec2(.014+.008*k,.013+.025*(1.-t));
  fade*=(1.-t);
 }
 vec4 mv=viewMatrix*vec4(p,1.);
 mv.xy+=position.xy*size;
 gl_Position=projectionMatrix*mv;
 bead=vec3(position.xy,fade);
 lum=wxAmbient*(1.03-.22*fog)+wxFlash;
}`
const fs = `
varying vec3 bead;
varying float lum;
void main(){
 float r=max(0.,1.-dot(bead.xy,bead.xy));
 gl_FragColor=vec4(vec3(.57,.71,.83)*lum,r*r*bead.z);
 #include <encodings_fragment>
}`

const n=36, spacing=.6, capacity=n*n*4+320
function hash(x,y){
 let k=Math.imul(x,73856093)^Math.imul(y,19349663)
 k=Math.imul(k^(k>>>16),0x45d9f3b)
 return ((k^(k>>>16))>>>0)/4294967296
}
export function contactRain(T,scene,u,env){
 const geo=new T.InstancedBufferGeometry()
 geo.setIndex([0,1,2,0,2,3])
 geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
 const anchors=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4)
 const seeds=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2)
 geo.setAttribute('anchor',anchors)
 geo.setAttribute('seed',seeds)
 const m=new T.Mesh(geo,new T.ShaderMaterial({uniforms:u,vertexShader:vs,fragmentShader:fs,
   transparent:true,depthWrite:false,toneMapped:false}))
 m.frustumCulled=false
 m.visible=false
 m.name='雨水濺霧與簷滴'
 m.renderOrder=3
 scene.add(m)
 const data=new Float32Array(capacity*6)
 let x0=Infinity,y0=Infinity,row=n,count=0,clock=0,tier=0
 function add(x,y,z,h,k,r){
   if(count>=capacity)return
   let i=count++*6
   data[i++]=x;data[i++]=y;data[i++]=z;data[i++]=h;data[i++]=k;data[i]=r
 }
 // 取本檔畫面中近景樹的枝葉頂點。跳過樹幹、枯樹與遠景看板。
 const a=new T.Vector3(),matrix=new T.Matrix4()
 function leaves(roof){
   for(const key in env.trees){
     const group=env.trees[key],im=group.h?.count?group.h:group.n
     if(!im?.count)continue
     const p=im.geometry.attributes.position
     for(let i=0;i<im.count;i++){
       im.getMatrixAt(i,matrix)
       if(Math.abs(matrix.elements[12]-x0)>15||Math.abs(matrix.elements[14]-y0)>15)continue
       for(let j=0;j<32;j++){
         const k=hash(j,31),idx=Math.floor(k*p.count)
         a.fromBufferAttribute(p,idx)
         if(p.normalized)a.multiplyScalar(1/(p.array instanceof Int16Array?32767:65535))
         if(a.y<.16||a.y>.68||a.x*a.x+a.z*a.z<.006)continue
         a.applyMatrix4(matrix)
         const x=a.x+600,y=550-a.z
         const floor=Math.max(env.grid(x,y),roof.top(x,y))
         if(a.y>floor+.35)add(a.x,a.y,a.z,Math.min(a.y-floor,3.6),k,hash(j,Math.round(x)))
       }
     }
   }
 }
 function update(dt,cam,roof){
   if(!roof||u.wxTier.value<3||!u.wxRain.value){m.visible=false;tier=0;return}
   clock+=dt
   const cx=cam.x,cy=cam.z
   const delta=Math.max(Math.abs(x0-cx),Math.abs(y0-cy))
   if(tier!==u.wxTier.value||delta>7||(row===n&&(delta>1.6||clock>2))){
     if(delta>7||tier!==u.wxTier.value)m.visible=false
     tier=u.wxTier.value
     row=count=clock=0
     x0=Math.round(cx/spacing)*spacing
     y0=Math.round(cy/spacing)*spacing
   }
   if(row===n)return
   const until=Math.min(n,row+4)
   for(;row<until;row++){
    for(let j=0;j<n;j++){
     const ix=Math.round(x0/spacing)+j-18,iy=Math.round(y0/spacing)+row-18
     const k=hash(ix,iy),r=hash(iy+117,ix)
     const px=(ix+k)*spacing,pz=(iy+r)*spacing
     const x=px+600,y=550-pz
     const top=roof.top(x,y),land=env.grid(x,y)
     if(top>land+1.4){
       // 沿高度斷崖外緣垂落，不能在屋頂中央穿進室內。
       const dx=k>.5?.19:-.19,dy=r>.5?.19:-.19
       if(roof.top(x+dx,y+dy)<top-1.2)add(px+dx,top,pz-dy,Math.min(3.,top-land),k,r)
     }
     // 空中橋板要從上方取最高表面。不可用站在河床的步行高度判定橋面。
     const floor=Math.max(top,env.walk(x,y,land+1.1))
     const water=env.water(x,y)
     if(water>floor+.04){
       add(px,water+.014,pz,0,k,r)
       continue
     }
     const base=floor+.018
     add(px,base,pz,0,k,r)
     add(px,base,pz,-1,k,r)
     if(tier===4&&k>.55)add(px,base,pz,-.5,k,r)
     if(r<(tier===4?.27:.13))add(px,base,pz,-2,k,r)
    }
   }
   if(row!==n)return
   leaves(roof)
   for(let i=0,j=0;i<count;i++,j+=6){
     anchors.setXYZW(i,data[j],data[j+1],data[j+2],data[j+3])
     seeds.setXY(i,data[j+4],data[j+5])
   }
   geo.instanceCount=count
   anchors.needsUpdate=seeds.needsUpdate=true
   m.visible=count>0
 }
 return update
}
