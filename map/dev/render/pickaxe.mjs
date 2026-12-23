// 既有鎬尖是圓錐沿軸伸出的 15 公分。所有階共用同一握點和剛體方向。
const oldY = .6 - .15 * Math.sin(.2), oldZ = .17 + .15 * Math.cos(.2)
const tipY = (488 - (129.4 + 130.85) / 2) * .8 / 587.5, tipZ = (354 - 129.5) * .6 / 394
export function alignPick(mesh) {
  mesh.scale.setScalar(Math.hypot(oldY, oldZ) / Math.hypot(tipY, tipZ))
  mesh.rotation.x = Math.atan2(oldZ, oldY) - Math.atan2(tipZ, tipY)
  mesh.userData.tipY = .66
  mesh.userData.baseY = .5
  return mesh
}
export function pickLevel(d, old = -1) {
  if (d < (old === 0 ? 9 : old < 0 ? 8 : 7)) return 0
  if (d > (old === 2 ? 23 : old < 0 ? 25 : 27)) return 2
  return 1
}

// 右手由張掌的綁定姿勢沿彎柄捲入。只改本機副本，手腕本身仍由原片段控制。
export function makeGrip(T, body, handCorrection, female) {
  const base = body.geometry, sk = body.skeleton
  if (!sk || !base?.attributes?.skinIndex || !base.index) return null
  const hand = sk.bones.findIndex(b => b.name === 'mixamorigRightHand')
  if (hand < 0) return null
  const inverse = handCorrection.clone().invert()
  const holder = new T.Group(), tool = alignPick(new T.Group())
  holder.position.set(0, .08, .02)
  holder.rotation.x = Math.PI / 2
  holder.quaternion.premultiply(inverse)
  holder.scale.copy(sk.bones[hand].getWorldScale(new T.Vector3()))
  holder.position.divide(holder.scale).applyQuaternion(inverse)
  holder.scale.set(1/holder.scale.x,1/holder.scale.y,1/holder.scale.z)
  holder.add(tool)
  holder.updateMatrixWorld(true)
  const local = tool.matrixWorld.clone().invert().multiply(sk.boneInverses[hand]).multiply(body.bindMatrix)
  const world = local.clone().invert(), point = new T.Vector3(), tmp = new T.Vector3()
  const pose = base.clone(), pos = pose.attributes.position, idx = base.attributes.skinIndex
  const ids = []
  for (let i=0;i<pos.count;i++) {
    if (!sk.bones[idx.getX(i)].name.includes('RightHand')) continue
    point.fromBufferAttribute(pos,i).applyMatrix4(local)
    const {x,y,z}=point, z0=-.04*y-.54*y*y
    const thumb=Math.min(1,Math.max(0,(y-.012)/.027))*Math.min(1,Math.max(0,(-x-.004)/.029))
    const angle=Math.max(-2.98,Math.min(2.95,(z+.004)*20+thumb*(1.14-x*20-z*20)))
    const depth=x-(female?0:-.014)-z*.24
    // 小指側預留遠模六邊形截面的角。掌根平順接回手腕。
    const radius=.039+Math.max(0,-Math.sin(angle))**3*.008+.52*(depth+Math.hypot(depth,.015))+.012*thumb+(z>.017?.007*Math.min(1,(z-.017)/.02):0)
    const wrist=Math.min(1,Math.max(0,(z-.051)/.039))*(1-thumb)
    tmp.set((radius-.002)*Math.cos(angle),y,z0+radius*Math.sin(angle)).lerp(point,wrist).applyMatrix4(world)
    ids.push(i)
    pos.setXYZ(i,tmp.x,tmp.y,tmp.z)
  }
  // 依原蒙皮的邊長鬆弛，縫線兩側同一點一起動；固定腕部邊界。
  const p = new T.Vector3(), u = new T.Vector3()
  const verts = new Map(), points = [], byId = new Int32Array(pos.count).fill(-1)
  const key = i => {
    if(byId[i]>=0)return byId[i]
    p.fromBufferAttribute(base.attributes.position,i)
    const tag = [p.x,p.y,p.z].map(n=>Math.round(n*1e6)).join('/')
    if(!verts.has(tag)){
      const v = new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(local)
      verts.set(tag,points.length)
      points.push({v,rest:p.clone().applyMatrix4(local),pin:true})
    }
    return byId[i]=verts.get(tag)
  }
  for(const id of ids)points[key(id)].pin=false
  const touched=new Set(ids),edges=[], index=base.index.array
  for(let j=0;j<index.length;j+=3){
    if(!touched.has(index[j])&&!touched.has(index[j+1])&&!touched.has(index[j+2]))continue
    for(let k=0;k<3;k++){
      const a=points[key(index[j+k])],b=points[key(index[j+(k+1)%3])]
      if(a===b||a.pin&&b.pin)continue
      edges.push([a,b,a.rest.distanceTo(b.rest)])
    }
  }
  for(let iter=0;iter<16;iter++){
    for(const [a,b,d] of edges){
      u.subVectors(a.v,b.v)
      const len=u.length()
      if(len<1e-6)continue
      const f=(len-d)/len*.39
      if(!a.pin)a.v.addScaledVector(u,-f)
      if(!b.pin)b.v.addScaledVector(u,f)
    }
    for(const {v,pin} of points){
      if(pin)continue
      const z0=-.04*v.y-.54*v.y*v.y, z=v.z-z0
      const r=Math.max(1e-7,Math.hypot(v.x,z)),limit=.0445+.004*Math.pow(Math.max(0,-z/r),3)
      if(r<limit){v.x*=limit/r;v.z=z0+z*limit/r}
    }
  }
  for(const i of ids){
    tmp.copy(points[byId[i]].v).applyMatrix4(world)
    pos.setXYZ(i,tmp.x,tmp.y,tmp.z)
  }
  pose.computeVertexNormals()
  const bent = pos.array.slice(), normals = pose.attributes.normal.array.slice()
  pose.attributes.normal.copy(base.attributes.normal)
  let last = -1
  return function bend(w) {
    if (w === last) return
    last = w
    if (w === 0) {
      if (body.geometry === pose) body.geometry = base
      return
    }
    if (body.geometry !== base && body.geometry !== pose) return
    body.geometry = pose
    const a=base.attributes.position.array,b=base.attributes.normal.array
    for (const i of ids) for (let j=3*i;j<3*i+3;j++) {
      pos.array[j] = a[j] + (bent[j]-a[j])*w
      pose.attributes.normal.array[j] = b[j] + (normals[j]-b[j])*w
    }
    pos.needsUpdate = pose.attributes.normal.needsUpdate = true
  }
}

// 一個物件只畫一階。三階都可用才切換，載入途中或缺圖讓原本的礦鎬接手。
export async function pickModels(load) {
  try {
    const roots = await Promise.all(['PK1n','PK1','PK1f'].map(name => load(name)))
    const meshes = roots.map(root => {
      let mesh
      root.traverse(o => { if (o.isMesh) mesh = o })
      if (!mesh?.geometry?.index || !mesh.material.map || !mesh.material.normalMap) throw Error('礦鎬缺少幾何或貼圖')
      return mesh
    })
    return meshes
  } catch (error) {
    console.warn('礦鎬載入失敗，沿用原本的礦鎬', error)
    return null
  }
}

export function createPicks(T, models) {
  const point = new T.Vector3(), displays = [], hands = new WeakMap()
  function make(held) {
    // 發光材質只能由本機手持那把使用。
    const m = new T.Mesh(models[0].geometry,held ? models[0].material.clone() : models[0].material)
    m.name = 'PK1'
    m.castShadow = m.receiveShadow = true
    m.userData.pickLevel = -1
    if (held) alignPick(m)
    else displays.push(m)
    return m
  }
  const held = make(true)
  let bend = null
  function release() {
    if (bend) bend(0)
    bend = null
  }
  function prepare(root, correction, female) {
    let body = root?.getObjectByName('Mesh_0')
    if (!body?.isSkinnedMesh) root?.traverse(o=>{if(o.isSkinnedMesh && !o.name.endsWith('_far') && o.skeleton?.bones.some(b=>b.name==='mixamorigRightHand') && !body?.isSkinnedMesh) body=o})
    if (!body?.isSkinnedMesh) return null
    if (!hands.has(body)) hands.set(body,makeGrip(T,body,correction,female))
    return hands.get(body)
  }
  function hold(root, correction, female) {
    release()
    bend = prepare(root,correction,female)
    return held
  }
  function level(m,eye) {
    const d = eye.distanceTo(m.getWorldPosition(point)), i = pickLevel(d,m.userData.pickLevel)
    if (m.userData.pickLevel === i) return
    m.geometry = models[i].geometry
    m.userData.pickLevel = i
  }
  function tick(eye) {
    if (held.parent) level(held,eye)
    for (const m of displays) {
      m.visible = eye.distanceToSquared(m.position) < 85*85
      if (m.visible) level(m,eye)
    }
  }
  function grip(w) {
    if (!bend || !held.parent) return false
    bend(w)
    return true
  }
  return {held,hold,release,grip,tick,prepare,display:()=>make(false)}
}

// 每個礦區只陳列一把。選最外側礦點的乾燥平地，讓出正前方敲礦的位置。
export function displayPicks(T, picks, post, {scene,veins,E,gridH,waterAt,blocked,colBox}) {
  const temp = new T.Vector3()
  for (const [id,sign] of [['L1',-1],['H4',-1]]) {
    const v = veins.find(q=>q.id===id)
    if (!v) continue
    const c=Math.cos(v.face), s=Math.sin(v.face)
    let best=null, slope=.14
    for (const side of [2.25,2.65,3.05,3.5,4].flatMap(d=>[sign*d,-sign*d])) for (const back of [1.1,1.6,2.1,2.6,3.1]) {
      const X=v.X+c*side-s*back, Y=v.Y-s*side-c*back, g=gridH(X,Y)
      if (!Number.isFinite(g) || veins.some(q=>Math.hypot(q.X-X,q.Y-Y)<2.25)) continue
      let delta=0
      for(const x of [-.46,0,.46]) for(const y of [-.46,0,.46]){
        const z=gridH(X+x,Y+y)
        delta=(z<=waterAt(X+x,Y+y)+.04||blocked(X+x,Y+y,z,true))?Infinity:Math.max(delta,Math.abs(z-g))
      }
      if (delta<slope) { best={X,Y,g}; slope=delta }
    }
    if (!best) continue
    const {X,Y,g}=best
    const m = picks.display()
    m.position.copy(E(X,Y,g))
    if (id==='L1' && post) {
      // 兩根現有 P26 支住鎬頭。沿本地 Z 軸掛放，支柱底部埋入坡面。
      m.rotation.y=Math.PI/2-v.face
      m.position.y+=.29
      const b=new T.Box3().setFromObject(post), size=b.getSize(temp)
      for (const dz of [-.145,.145]) {
        const o=post.clone(),h=.29+(dz>0?.546:.544)
        o.scale.set(.105/size.x,(h+.24)/size.y,.105/size.z)
        o.position.copy(E(X+c*dz,Y-s*dz,g-.24-b.min.y*o.scale.y))
        o.position.x-=(b.min.x+b.max.x)*o.scale.x*.5
        o.position.z-=(b.min.z+b.max.z)*o.scale.z*.5
        scene.add(o)
      }
      colBox(X,Y,-v.face,.32,.065,g+.92,g-.24,true)
    } else {
      m.rotation.z=-Math.PI/2
      m.updateMatrixWorld(true)
      const p=m.geometry.attributes.position
      let dy=-Infinity
      for(let i=0;i<p.count;i++){
        temp.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld)
        dy=Math.max(dy,gridH(X+temp.x-m.position.x,Y-temp.z+m.position.z)-temp.y)
      }
      m.position.y+=dy+.002
    }
    scene.add(m)
  }
}
