// Blender rest meshes. Local XY = radius, Z = axial fraction (hitches use radii).
// Transport a frame along the *rendered* centrelines, including both post leads.
export function route(T, points, radius, knots = [], closed = false) {
  const p = points.filter((v,i) => !i || v.distanceToSquared(points[i-1]) > 1e-12)
  if (p.length < 2) return null
  const last = p.length-1, run = [0], X = [], Y = [], Z = []
  for (let i=0;i<=last;i++) {
    if (i) run.push(run[i-1]+p[i].distanceTo(p[i-1]))
    const t = p[Math.min(last,i+1)].clone().sub(p[Math.max(0,i-1)]).normalize()
    if (closed && (!i || i===last)) t.subVectors(p[1],p[last-1]).normalize()
    let a = i ? X[i-1].clone() : new T.Vector3(1,0,0)
    if (Math.abs(a.dot(t))>.999) a.set(0,1,0)
    if (Math.abs(a.dot(t))>.999) a.set(0,0,1)
    const b = new T.Vector3().crossVectors(t,a).normalize()
    X.push(a.crossVectors(b,t)); Y.push(b); Z.push(t)
  }
  if (closed) { X[last]=X[0]; Y[last]=Y[0] }
  const length = run[last]
  function frame(s, v, a, b) {
    let l=0,h=last
    while (h-l>1) { const m=(l+h)>>1; if(run[m]<s) l=m; else h=m }
    const u=(s-run[l])/(run[h]-run[l])
    v.lerpVectors(p[l],p[h],u)
    a.lerpVectors(X[l],X[h],u).normalize()
    b.lerpVectors(Y[l],Y[h],u).normalize()
  }
  return {p,frame,length,radius,knots,Z,closed}
}

// TubeGeometry duplicates the first vertex at the UV seam. Opposite pairs
// recover the shaft centre even while a2RopeTo is rewriting the rings.
export function cablePath(T, mesh) {
  const g=mesh.geometry, {tubularSegments:n,radialSegments:k,radius,closed}=g.parameters
  const p=g.attributes.position, tmp=new T.Vector3()
  const points=Array.from({length:n+1},(_,i)=>{
    const j=i*(k+1)
    return new T.Vector3().fromBufferAttribute(p,j).lerp(tmp.fromBufferAttribute(p,j+k/2),.5)
  })
  const r=route(T,points,radius,[],closed)
  if (r && !closed && r.length>6*radius) r.knots.push(2.6*radius,r.length-2.6*radius)
  return r
}

export function tier(distance, was=-1) {
  if (distance < (was===0?5:4)) return 0
  return distance < (was===1?18:16) ? 1 : 2
}

// All three levels live in one immutable buffer. Level-major order lets
// neighbouring spans of the same tier share a draw (including shadow passes).
function bake(T,scene,data,material,name,paths,fish=false) {
  const g=new T.BufferGeometry(), mesh=new T.Mesh(g,paths.length===1?material:[material])
  mesh.name=name
  if(fish)mesh.renderOrder=3
  mesh.castShadow=mesh.receiveShadow=!fish
  mesh.visible=false
  const v=new T.Vector3(),a=v.clone(),b=v.clone(),point=v.clone()
  const joins=[],spans=paths.map(path=>({path,ranges:[],level:-1}))
  let nv=0,ni=0
  for(let level=0;level<3;level++)for(const span of spans){
    const r=span.path,lay=fish&&level===0?data.silk:data['lay'+level],hitch=data['hitch'+level]
    const pitch=fish ? .14 : r.radius*8.6
    const n=fish&&level>0?0:Math.max(r.closed&&level===2?12:1,Math.round(r.length/pitch))
    span.ranges.push({start:ni,base:nv,n,lay,hitch})
    nv+=(lay[0].length*n+hitch[0].length*r.knots.length)/6
    ni+=lay[1].length*n+hitch[1].length*r.knots.length
    if(fish){nv+=2*r.p.length;ni+=6*(r.p.length-1)}
  }
  function alloc(key,k){
    const attr=new T.BufferAttribute(new Float32Array(nv*k),k)
    g.setAttribute(key,attr)
    return attr
  }
  const pos=alloc('position',3),uv=alloc('uv',2),color=alloc('color',3)
  const tangent=fish?alloc('strand',4):null
  const index=new T.BufferAttribute(nv>65535?new Uint32Array(ni):new Uint16Array(ni),1)
  g.setIndex(index)
  let count=0,size=0
  function stamp(r,[verts,idx],s,span,mirror=false) {
    const base=count
    let prev=NaN
    for(let j=0;j<verts.length;j+=6) {
      const z=verts[j+2]
      if(z!==prev) r.frame(s+z*span,v,a,b)
      prev=z
      point.copy(v).addScaledVector(a,verts[j]*r.radius).addScaledVector(b,verts[j+1]*r.radius)
      pos.setXYZ(count,point.x,point.y,point.z)
      uv.setXY(count,verts[j+3],mirror ? .93-verts[j+4] : verts[j+4])
      const c=verts[j+5]
      color.setXYZ(count,1.22*c,1.26*c,1.35*c)
      if(fish) tangent.setXYZW(count,0,0,0,0)
      count++
    }
    for(const i of idx) index.array[size++]=base+i
  }
  for(let level=0;level<3;level++)for(const span of spans){
    const r=span.path,range=span.ranges[level]
    const {n,lay,hitch}=range
    const step=lay[0].length/6
    for(let i=0;i<n;i++) {
      // Smooth both copies of the seam, keeping UVs separate.
      if(i && !fish) for(const [lo,hi] of data.seams[level]) joins.push(count+lo,count-step+hi)
      stamp(r,lay,i*r.length/n,r.length/n,i%2===1)
    }
    for(const s of r.knots) stamp(r,hitch,s,r.radius)
    if(fish) r.p.forEach((p,i)=>{
      const t=r.Z[i], k=count
      for(const side of [-1,1]) {
        pos.setXYZ(count,p.x,p.y,p.z)
        tangent.setXYZW(count,t.x,t.y,t.z,side)
        uv.setXY(count,.5,.5)
        color.setXYZ(count++,1,1,1)
      }
      if(i) for(const x of [-2,-1,0,0,-1,1]) index.array[size++]=k+x
    })
    range.count=size-range.start
  }
  if(!fish){
    g.computeVertexNormals()
    const normal=g.attributes.normal
    for(let i=0;i<joins.length;i+=2){
      const l=joins[i],h=joins[i+1]
      a.fromBufferAttribute(normal,l).add(b.fromBufferAttribute(normal,h)).normalize()
      normal.setXYZ(l,a.x,a.y,a.z)
      normal.setXYZ(h,a.x,a.y,a.z)
    }
  }
  g.boundingSphere=new T.Sphere().setFromPoints(paths.flatMap(r=>r.p))
  g.boundingSphere.radius+=.35
  scene.add(mesh)
  function select(){
    if(spans.length===1){
      const {start,count}=spans[0].ranges[spans[0].level]
      g.setDrawRange(start,count)
      return
    }
    let used=0,last
    for(const s of spans){
      const {start,count}=s.ranges[s.level]
      if(last && last.start+last.count===start) last.count+=count
      else{
        last=g.groups[used++]||{materialIndex:0}
        last.start=start;last.count=count
        g.groups[used-1]=last
      }
    }
    g.groups.length=used
  }
  let ready=false
  function show(on,eye,budget){
    mesh.visible=on
    if(!on || (ready&&!budget))return budget
    for(const span of spans){
      let d=Infinity
      for(const p of span.path.p)d=Math.min(d,p.distanceToSquared(eye))
      const next=tier(Math.sqrt(d),span.level)
      if(span.level===next)continue
      span.level=next
      if(ready){select();return false}
    }
    if(!ready){select();ready=true}
    return budget
  }
  return {mesh,spans,show,dispose(){scene.remove(mesh);g.dispose()}}
}

// The rod and the moving shaft both supply 13 rings. Bind a straight rest
// mesh once. Only the 13 centres and transported axes move after binding.
function moving(T,scene,data,mat,fish,meshes){
  const length=fish?8.2:11.7,radius=fish ? .0017 : .05,end=fish ? .009 : .13
  const points=Array.from({length:13},(_,i)=>new T.Vector3(0,0,i*length/12))
  const rest=route(T,points,radius,[end,length-end])
  const batch=bake(T,scene,data,mat,fish?'釣線':'纜繩',[rest],fish)
  const mesh=batch.mesh,g=mesh.geometry, span=batch.spans[0]
  meshes.push(mesh)
  // Knots stay at a fixed distance from each end during take-up.
  const pin=new T.BufferAttribute(new Float32Array(g.attributes.position.count),1)
  for(const r of span.ranges){
    const begin=r.base+r.n*r.lay[0].length/6,n=r.hitch[0].length/6
    pin.array.fill(-1,begin,begin+n)
    pin.array.fill(1,begin+n,begin+2*n)
  }
  g.setAttribute('pin',pin)
  const frames={value:new Float32Array(13*9)},run={value:length}
  function bind(m){
    const hook=m.onBeforeCompile,key=m.customProgramCacheKey()
    m.customProgramCacheKey=()=>key+'|rig'+fish
    m.onBeforeCompile=function(s,r){
      hook.call(this,s,r)
      Object.assign(s.uniforms,{ropeFrame:frames,ropeLength:run})
      s.vertexShader='uniform vec3 ropeFrame[39]; uniform float ropeLength; attribute float pin;\n'+s.vertexShader
        .replace('void main() {',`void main() {
          float t=position.z/${length};
          if(pin!=0.) {
            float off=pin<0.?position.z:position.z-${length};
            t=step(0.,pin)+off/max(ropeLength,${end*2.6});
          }
          float row=clamp(t,0.,1.)*12.;
          int k=int(min(floor(row),11.))*3;
          float u=row-float(k/3);
          vec3 centre=mix(ropeFrame[k],ropeFrame[k+3],u);
          vec3 X=normalize(mix(ropeFrame[k+1],ropeFrame[k+4],u));
          vec3 Y=normalize(mix(ropeFrame[k+2],ropeFrame[k+5],u));
          mat3 axes=mat3(X,Y,cross(X,Y));
        `)
        .replace('#include <begin_vertex>','vec3 transformed=centre+X*position.x+Y*position.y;')
        .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n objectNormal=axes*objectNormal;')
      if(fish)s.vertexShader=s.vertexShader.replace('*strand.xyz','*axes[2]')
    }
  }
  bind(mat)
  if(!fish){
    mesh.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
    bind(mesh.customDepthMaterial)
  }
  const a=new T.Vector3(),b=a.clone(),v=a.clone()
  let source,version
  return (m,eye,budget)=>{
    if(!m?.visible){mesh.visible=false;return budget}
    m.layers.mask=0
    const attr=m.geometry.attributes.position
    if(attr!==source || attr.version!==version){
      source=attr;version=attr.version
      const r=fish?route(T,points.map((_,i)=>new T.Vector3().fromBufferAttribute(attr,i)),radius):cablePath(T,m)
      run.value=r?.length||0
      if(r){
        span.path=r
        for(let i=0;i<=12;i++){
          r.frame(r.length*i/12,v,a,b)
          v.toArray(frames.value,i*9);a.toArray(frames.value,i*9+3);b.toArray(frames.value,i*9+6)
        }
        g.boundingSphere.setFromPoints(r.p);g.boundingSphere.radius+=.35
      }
    }
    return batch.show(run.value>0,eye,budget)
  }
}

// Subpixel filament: feather a camera-facing strip around the centreline.
// Its width is in framebuffer pixels, independent of FOV and distance.
function filament(T,renderer,map) {
  const mat=new T.MeshBasicMaterial({map,vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide})
  const resolution=new T.Vector2()
  mat.onBeforeCompile=s=>{
    s.uniforms.pixels={value:resolution}
    s.vertexShader='attribute vec4 strand; uniform vec2 pixels; varying float edge,strip;\n'+s.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      edge=strand.w;strip=abs(edge);
      if(edge!=0.0){
        vec3 t=mat3(modelViewMatrix)*strand.xyz;
        vec2 d=(t.xy*(-mvPosition.z)+mvPosition.xy*t.z)*vec2(projectionMatrix[0][0],projectionMatrix[1][1])*pixels;
        gl_Position.xy+=vec2(-d.y,d.x)/max(length(d),.00001)*edge*2.45*gl_Position.w/pixels;
      }`)
    s.fragmentShader='varying float edge,strip;\n'+s.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      if(strip>.5) diffuseColor=vec4(.91,.86,.72,.88*(1.-smoothstep(.06,1.,abs(edge))));
      else diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.83,.63),.52);`)
  }
  return {mat,resize:()=>renderer.getDrawingBufferSize(resolution)}
}

export async function rigging(T,scene,renderer,asset,material,later=null) {
  const fibre=()=>asset('m/P19n_c.jpg').then(r=>r.blob()).then(blob=>createImageBitmap(blob))
  // later：進場時最近的繩子在霧外，先用一點麻色把材質與幾何備好，一兆的繩紋等揭幕後再補。
  const [data,image]=await Promise.all([asset('m/Rigging.json').then(r=>r.json()),
    later?createImageBitmap(new ImageData(new Uint8ClampedArray([152,121,84,255]),1,1)):fibre()])
  const map=new T.Texture(image), hemp=material({map})
  map.needsUpdate=true
  later?.then(fibre).then(full=>{map.image=full;map.needsUpdate=true}).catch(e=>console.warn('繩紋補載失敗',e))
  hemp.vertexColors=true
  const line=filament(T,renderer,map)
  const shaft=material({map})
  shaft.vertexColors=true
  const movingMeshes=[]
  const haul=moving(T,scene,data,shaft,false,movingMeshes),rod=moving(T,scene,data,line.mat,true,movingMeshes)
  const fixed=[]
  let cliff,slack,ties,source
  function climb(path,length,wrap=false) {
    const n=Math.ceil(length/.095), knots=[]
    if(!wrap) {
      knots.push(.13,length-.13)
      for(let q=1.6;q<length-1;q+=1.5) knots.push(q)
    }
    const r=route(T,Array.from({length:n+1},(_,i)=>{
      const [x,y,h]=path(i/n)
      return new T.Vector3(x-600,h,550-y)
    }),wrap ? .036 : .046,knots,wrap)
    if(!r) return
    if(wrap || length<7) { fixed.push(r); return }
    // Place level boundaries inside hitches. Only the nearby spans need
    // individual plies. Keep the continuous frame of the whole cable.
    let start=0
    for(const end of [...knots.filter((q,i)=>i%3===0 && q>3 && length-q>3),r.length]) {
      const offset=start
      const frame=(s,v,a,b)=>r.frame(offset+s,v,a,b)
      const p=r.p.slice(Math.floor(n*start/r.length),Math.ceil(n*end/r.length)+1)
      const local=knots.filter(q=>q>start && q<=end).map(q=>q-start)
      fixed.push({...r,p,frame,length:end-start,knots:local})
      start=end
    }
  }
  function prepare(p){
    if(!cliff && fixed.length)cliff=bake(T,scene,data,hemp,'攀繩',fixed)
    if(source===p.slack)return
    source=p.slack
    slack?.dispose();ties?.dispose()
    function take(m){
      m.layers.mask=0
      return cablePath(T,m)
    }
    slack=p.slack && bake(T,scene,data,hemp,'落地纜繩',[take(p.slack)])
    ties=p.tie?.children.length?bake(T,scene,data,hemp,'繫索',p.tie.children.map(take)):null
  }
  function update(eye,p,f){
    prepare(p)
    let budget=true
    if(cliff)budget=cliff.show(true,eye,budget)
    if(slack)budget=slack.show(p.slack.visible,eye,budget)
    if(ties)budget=ties.show(p.tie.visible,eye,budget)
    budget=haul(p.rope,eye,budget)
    if(f?.visible)line.resize()
    rod(f,eye,budget)
  }
  // 用正式幾何各畫一個三角形，讓 Three 在揭幕前配置全部頂點與索引。
  // 不借用主場景的可見性，避免視錐剔除遠處的攀繩。
  function warm(){
    const stage=new T.Scene(),cam=new T.Camera(),rt=new T.WebGLRenderTarget(1,1)
    const prev=renderer.getRenderTarget(),ranges=[]
    try{
      for(const mesh of [...movingMeshes,cliff?.mesh]){
        if(!mesh)continue
        const g=mesh.geometry,m=mesh.material
        ranges.push([g,g.drawRange.start,g.drawRange.count])
        g.setDrawRange(0,3)
        const copy=new T.Mesh(g,Array.isArray(m)?m[0]:m)
        copy.frustumCulled=false
        stage.add(copy)
      }
      renderer.setRenderTarget(rt)
      renderer.render(stage,cam)
    }finally{
      for(const [g,start,count] of ranges)g.setDrawRange(start,count)
      renderer.setRenderTarget(prev)
      rt.dispose()
    }
  }
  return {climb,prepare,update,warm}
}
