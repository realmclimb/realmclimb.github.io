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

// One indexed draw per family. Reuse the dynamic buffers while hauling/casting.
function batch(T,scene,data,material,name,fish=false) {
  const mesh=new T.Mesh(new T.BufferGeometry(),material)
  mesh.name=name
  if(fish) mesh.renderOrder=3 // after the transparent water and its mask (2, 2.01)
  mesh.castShadow=mesh.receiveShadow=!fish
  mesh.visible=false
  scene.add(mesh)
  const v=new T.Vector3(), a=v.clone(), b=v.clone(), point=v.clone()
  let count=0, size=0, pos, uv, color, index, tangent
  function build(paths,levels) {
    mesh.visible=!!paths.length
    if (!paths.length) return
    const joins=[]
    let nv=0,ni=0
    const reps=paths.map((r,j)=>{
      const level=levels[j]
      const lay=fish && level===0 ? data.silk : data['lay'+level], hitch=data['hitch'+level]
      const pitch=fish ? .14 : r.radius*8.6
      const n=fish && level>0 ? 0 : Math.max(r.closed && level===2 ? 12 : 1,Math.round(r.length/pitch))
      nv+=(lay[0].length*n+hitch[0].length*r.knots.length)/6
      ni+=lay[1].length*n+hitch[1].length*r.knots.length
      if (fish) { nv+=2*r.p.length; ni+=6*(r.p.length-1) }
      return {n,lay,hitch}
    })
    if (!pos || nv>pos.count || ni>index.count) {
      mesh.geometry.dispose()
      const g=mesh.geometry=new T.BufferGeometry()
      const alloc=(key,k)=>{
        const attr=new T.BufferAttribute(new Float32Array(Math.ceil(nv*1.2)*k),k)
        g.setAttribute(key,attr)
        return attr
      }
      pos=alloc('position',3); uv=alloc('uv',2); color=alloc('color',3)
      if (fish) tangent=alloc('strand',4)
      index=new T.BufferAttribute(new Uint32Array(Math.ceil(ni*1.2)),1)
      g.setIndex(index)
    }
    size=count=0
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
    paths.forEach((r,j)=>{
      const {n,lay,hitch}=reps[j]
      const step=lay[0].length/6
      for(let i=0;i<n;i++) {
        // Smooth both copies of the seam, keeping UVs separate.
        if(i && !fish) for(const [lo,hi] of data.seams[levels[j]]) joins.push(count+lo,count-step+hi)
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
    })
    const g=mesh.geometry
    g.setDrawRange(0,size)
    if(!fish) {
      index.array.fill(0,size)
      g.computeVertexNormals()
      const normal=g.attributes.normal
      for(let i=0;i<joins.length;i+=2) {
        const l=joins[i],h=joins[i+1]
        a.fromBufferAttribute(normal,l).add(b.fromBufferAttribute(normal,h)).normalize()
        normal.setXYZ(l,a.x,a.y,a.z)
        normal.setXYZ(h,a.x,a.y,a.z)
      }
    }
    for(const attr of [index,pos,color,uv,tangent]) if(attr) attr.needsUpdate=true
    g.boundingSphere=new T.Sphere().setFromPoints(paths.flatMap(r=>r.p))
    g.boundingSphere.radius+=.35
  }
  let old=[], levels=[]
  return (paths,eye)=>{
    let changed=paths.length!==old.length
    for(let i=0;i<paths.length;i++) {
      let d=Infinity
      for(const p of paths[i].p) d=Math.min(d,p.distanceToSquared(eye))
      const next=tier(Math.sqrt(d),levels[i])
      if(levels[i]!==next || paths[i]!==old[i]) changed=true
      levels[i]=next
    }
    if(!changed) return
    build(paths,levels)
    old=paths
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

export async function rigging(T,scene,renderer,asset,material) {
  const [data,image]=await Promise.all([asset('m/Rigging.json').then(r=>r.json()),
    asset('m/P19n_c.jpg').then(r=>r.blob()).then(blob=>createImageBitmap(blob))])
  const map=new T.Texture(image), hemp=material({map})
  map.needsUpdate=true
  hemp.vertexColors=true
  const line=filament(T,renderer,map)
  const cliff=batch(T,scene,data,hemp,'攀繩'), lamp=batch(T,scene,data,hemp,'纜繩')
  const rod=batch(T,scene,data,line.mat,'釣線',true)
  const fixed=[],cache=new WeakMap()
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
  function update(eye,p,f) {
    cliff(fixed,eye)
    const paths=[]
    function read(m) {
      if(!m?.visible) return
      const version=m.geometry.attributes.position.version
      let c=cache.get(m)
      if(c?.version!==version) {
        cache.set(m,c={version,r:cablePath(T,m)})
        m.material.visible=false
      }
      if(c.r) paths.push(c.r)
    }
    read(p.rope);read(p.slack)
    if(p.tie?.visible) p.tie.children.forEach(read)
    lamp(paths,eye)
    let r
    if(f?.visible) {
      f.material.visible=false
      line.resize()
      const a=f.geometry.attributes.position
      r=route(T,Array.from({length:a.count},(_,i)=>new T.Vector3().fromBufferAttribute(a,i)),.0017)
      if(r && r.length>.035) r.knots.push(.009,r.length-.009)
    }
    rod(r?[r]:[],eye)
  }
  return {climb,update}
}
