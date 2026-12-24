// Keep one instanced draw per distance, even where the four outlines meet.
// The pond shader uses .8/.6 flow and a .07 speed for still water. Sample
// its two longest travelling waves in the same world space and time.
function padMaterial(T,time,noise){
 const m=new T.MeshLambertMaterial({vertexColors:true})
 m.onBeforeCompile=sh=>{
  sh.uniforms.padClock=time
  sh.vertexShader=`
   uniform float padClock;
   attribute float form;
   attribute vec3 pos1,pos2,pos3,nor1,nor2,nor3;
   ${noise}
   float heave(vec2 p) {
    vec2 uv=vec2(dot(p,vec2(-.6,.8)),dot(p,vec2(.8,.6))*.951);
    vec2 drift=vec2(.8,.6)*padClock*.39;
    return .014*noised((uv-drift)*.32).x+
           .00672*noised((mat2(.8,.6,-.6,.8)*uv-drift*1.4)*.6816+7.3).x;
   }
  `+sh.vertexShader
    .replace('#include <color_vertex>',`
      #include <color_vertex>
      // Stable clump tint, independent of batch order, tide and camera.
      float hue=fract(dot(instanceMatrix[3].xz,vec2(.417,.731)));
      vColor.rgb*=.87*mix(vec3(.93,.94,1.02),vec3(1.16,1.11,.95),hue);
    `)
    .replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      if(form>.5)objectNormal=form<1.5?nor1:form<2.5?nor2:nor3;
      // Let the thin upper blade gather sky light across the curled lip.
      if(objectNormal.y>0.)objectNormal=normalize(mix(objectNormal,vec3(0.,1.,0.),.36));
    `)
    .replace('#include <begin_vertex>',`
      #include <begin_vertex>
      if(form>.5)transformed=form<1.5?pos1:form<2.5?pos2:pos3;
      transformed.y-=.03; // instance origins retain the original 3 cm offset
      transformed.y+=heave((instanceMatrix*vec4(transformed,1.)).xz);
    `)
 }
 return m
}

export function tier(d,was){
 if(d<(was===0?4.4:3.8))return 0
 return d<(was===1?14:12)?1:2
}

// waterAt is the gameplay height. The triangulated river can be several cm
// higher at a bend. Find each supporting face once in XZ, then recompute its
// plane from the current tide's three heights. Water meshes only translate in Y.
export function support(x,z,waters){
 const layers=[]
 for(const {m} of waters){
  const g=m.geometry,idx=g.index,p=g.attributes.position
  if(!idx || !g.attributes.bank)continue
  for(let i=0;i<idx.count;i+=3){
   const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2)
   const ax=p.getX(a),az=p.getZ(a)
   const bx=p.getX(b)-ax,bz=p.getZ(b)-az,cx=p.getX(c)-ax,cz=p.getZ(c)-az
   const det=bx*cz-bz*cx
   if(Math.abs(det)<1e-8)continue
   const u=((x-ax)*cz-(z-az)*cx)/det,v=((z-az)*bx-(x-ax)*bz)/det
   if(u<0||v<0||u+v>1)continue
   layers.push(()=>{
    const h=p.getY(a),by=p.getY(b)-h,cy=p.getY(c)-h
    return [m.position.y+h+by*u+cy*v,(by*cz-cy*bz)/det,(cy*bx-by*cx)/det]
   })
  }
 }
 if(!layers.length)return
 // A river may cross beneath the lake. Select again after each tide change.
 return ()=>layers.reduce((top,read)=>{
  const plane=read()
  return !top||plane[0]>top[0]?plane:top
 },null)
}

export function pads(T,scene,rows,data,waterAt,time,noise,waters=[]){
 const mat=padMaterial(T,time,noise),tmp=new T.Object3D()
 const levels=data.map(({index,color,forms},i)=>{
  const g=new T.BufferGeometry()
  g.setIndex(index)
  g.setAttribute('color',new T.Uint8BufferAttribute(color,3,true))
  forms.forEach((v,j)=>{
   const buf=new T.InterleavedBuffer(new Float32Array(v),6)
   g.setAttribute(j?'pos'+j:'position',new T.InterleavedBufferAttribute(buf,3,0))
   g.setAttribute(j?'nor'+j:'normal',new T.InterleavedBufferAttribute(buf,3,3))
  })
  const form=new T.InstancedBufferAttribute(new Float32Array(rows.length),1)
  g.setAttribute('form',form)
  const mesh=new T.InstancedMesh(g,mat,rows.length)
  mesh.name='貝洛池浮葉'+i
  mesh.receiveShadow=true
  mesh.frustumCulled=false
  mesh.count=0
  scene.add(mesh)
  return {mesh,form}
 })
 const read=rows.map(([x,y])=>support(x-600,550-y,waters)||(()=>[waterAt(x,y),0,0]))
 const planes=[]
 let lastTide
 const lod=new Int8Array(rows.length).fill(-1)
 return (eye,tide)=>{
  let dirty=lastTide!==tide
  rows.forEach(([x,y],i)=>{
   if(lastTide!==tide)planes[i]=read[i]()
   const d=Math.hypot(x-600-eye.x,550-y-eye.z,eye.y-planes[i][0])
   const next=tier(d,lod[i])
   if(lod[i]!==next){lod[i]=next;dirty=true}
  })
  if(!dirty)return
  lastTide=tide
  for(const {mesh} of levels)mesh.count=0
  rows.forEach(([x,y,size,angle],i)=>{
   const {mesh,form}=levels[lod[i]],j=mesh.count++
   const [h,sx,sz]=planes[i]
   tmp.position.set(x-600,h+.03,550-y)
   tmp.rotation.set(0,angle,0)
   tmp.scale.set(size,1,size)
   tmp.updateMatrix()
   const e=tmp.matrix.elements
   e[1]=e[0]*sx+e[2]*sz
   e[9]=e[8]*sx+e[10]*sz
   mesh.setMatrixAt(j,tmp.matrix)
   form.setX(j,i%4)
  })
  for(const {mesh,form} of levels){
   mesh.visible=mesh.count>0
   mesh.instanceMatrix.needsUpdate=form.needsUpdate=true
  }
 }
}
