// 60 Hz offline QA. Uses the actual r128 mesh and inverse bind matrices; textures are
// unnecessary for geometry. Call from repository root, node map/dev/test/perf/marsh_contact.mjs
import T from 'three'
import {readFileSync} from 'node:fs'
import {MARSH_STEP,pivotFeet,calibratedClip,fitMarsh,marshFloor,seatMarsh} from '../../game/marsh_rig.mjs'
import {emergePose,movesFor} from '../../game/marsh_motion.mjs'
import assert from 'node:assert/strict'
globalThis.THREE=T
globalThis.window=globalThis.self=globalThis
await import('three/examples/js/loaders/GLTFLoader.js')
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)))
const raw=read('../../../g/marsh_moves.json')
const terrain=read('./marsh_ground.json')
const grid=(x,y)=>{
  const bank=x<690
  const a=bank?terrain.banks:terrain.arena
  const i=(x-(bank?665:700))/2.5,j=(y-(bank?662.5:672.5))/2.5
  const u=Math.floor(i),v=Math.floor(j),s=i-u,t=j-v
  if(s===0&&t===0)return a[v][u]
  return (1-t)*((1-s)*a[v][u]+s*a[v][u+1])+t*((1-s)*a[v+1][u]+s*a[v+1][u+1])
}
async function model(fix){
  const src=read('../../../g/marsh.json')
  delete src.images;delete src.textures;src.materials=[{}]
  const {scene}=await new Promise((ok,fail)=>new T.GLTFLoader().parse(JSON.stringify(src),'',ok,fail))
  const g=new T.Group(),box=new T.Box3().setFromObject(scene),size=box.getSize(new T.Vector3())
  const k=2.55*1.45/Math.max(size.x,size.z)
  scene.position.y=-box.min.y;g.scale.setScalar(k);g.add(scene)
  const source=g.getObjectByProperty('isSkinnedMesh',true).geometry.attributes
  if(fix)fitMarsh(T,g,k)
  const mesh=g.getObjectByProperty('isSkinnedMesh',true)
  const {position,skinWeight}=mesh.geometry.attributes
  if(skinWeight.normalized)mesh.geometry.setAttribute("skinWeight",new T.Float32BufferAttribute(Float32Array.from(skinWeight.array,v=>v/255),4))
  let edited=0
  if(fix)for(let i=0;i<source.position.count;i++){
    const {skinIndex,skinWeight}=mesh.geometry.attributes
    let changed=false
    for(let n=4*i;n<4*i+4;n++){
      if(source.skinIndex.array[n]!==skinIndex.array[n]||
        Math.abs(source.skinWeight.array[n]/(source.skinWeight.normalized?255:1)-skinWeight.array[n])>1e-6)changed=true
    }
    if(changed){
      edited++
      const z=source.position.getZ(i)*k,y=(source.position.getY(i)+scene.position.y)*k
      assert.ok(y>.22&&z<1.3&&z>-.6,'unexpected weight change '+i+' '+[y,z])
    }
  }
  const weld=new Map(),ids=[],alias=[]
  for(let i=0;i<position.count;i++){
    const key=[position.getX(i),position.getY(i),position.getZ(i)].join(',')
    if(!weld.has(key)){weld.set(key,ids.length);ids.push(i)}
    const src=ids[weld.get(key)]
    if(i!==src)for(const name of ['skinIndex','skinWeight']){
      const a=mesh.geometry.attributes[name].array
      for(let j=0;j<4;j++)assert.equal(a[4*i+j],a[4*src+j])
    }
    alias.push(weld.get(key))
  }
  const vertices=ids.map(()=>new T.Vector3())
  const front=vertices.filter((_,j)=>position.getZ(ids[j])*k>.55&&
    Math.abs(position.getX(ids[j]))*k>.32&&(position.getY(ids[j])+scene.position.y)*k<.12)
  const faces=[],index=mesh.geometry.index.array
  for(let i=0;i<index.length;i+=3){
    const a=alias[index[i]],b=alias[index[i+1]],c=alias[index[i+2]]
    if(a!==b&&b!==c&&a!==c)faces.push({a,b,c,points:[vertices[a],vertices[b],vertices[c]],last:-1})
  }
  if(fix){
    const edges=new Map()
    for(const {a,b,c} of faces){
      for(const [x,y] of [[a,b],[b,c],[c,a]]){
        const key=Math.min(x,y)*vertices.length+Math.max(x,y)
        const value=edges.get(key)??[0,0]
        value[0]++;value[1]+=Math.sign(y-x)
        edges.set(key,value)
      }
    }
    assert.equal(faces.length,10516)
    for(const [count,winding] of edges.values()){
      assert.equal(count,2)
      assert.equal(winding,0)
    }
  }
  // r128 boneTransform reads only the base attribute. Apply the relative
  // corrective before skinning, as in the vertex shader, then restore it.
  const base=position.array.slice(),delta=mesh.geometry.morphAttributes.position?.[0].array
  function skin(){
    g.updateMatrixWorld(true)
    if(delta)for(let i=0;i<base.length;i++)position.array[i]=base[i]+mesh.morphTargetInfluences[0]*delta[i]
    for(let j=0;j<ids.length;j++)mesh.boneTransform(ids[j],vertices[j]).applyMatrix4(mesh.matrixWorld)
    position.array.set(base)
  }
  // Match the two lip rings nearest the forward centre of the muzzle.
  function tip(side){
    let best=-Infinity,n
    ids.forEach((i,j)=>{
      const x=position.getX(i)*k,y=(position.getY(i)+scene.position.y)*k,z=position.getZ(i)*k
      if(Math.abs(y-.348-.085*(z-1.58)-side*.016)>.00001)return
      if(z-Math.abs(x)>best){best=z-Math.abs(x);n=j}
    })
    return vertices[n]
  }
  const lips=[tip(1),tip(-1)]
  return {mesh,ids,edited,lips,mix:new T.AnimationMixer(scene),g,skin,vertices,faces,front}
}

// Strict interior segment / triangle intersections in both directions.
// Report deepest inward projection of a crossing edge onto the opposite face normal.
// Coplanar touches and edges sharing a welded vertex are not interior crossings.
const ab=new T.Vector3(),ac=ab.clone(),normal=ab.clone(),s=ab.clone(),d=ab.clone(),q=ab.clone()
function depth(p,[a,b,c]){
  ab.subVectors(b,a);ac.subVectors(c,a);normal.crossVectors(ab,ac)
  let max=0
  for(let k=0;k<3;k++){
    s.subVectors(p[k],a);d.subVectors(p[(k+1)%3],a)
    const x=s.dot(normal),y=d.dot(normal)
    if(x*y>=0)continue
    q.crossVectors(d,s)
    const u=q.dot(ac)/(y-x),v=-q.dot(ab)/(y-x)
    if(u>0&&v>0&&u+v<1)max=Math.max(max,-Math.min(x,y)/normal.length())
  }
  return max
}
const bins=new Map()
function selfDepth(faces){
  let result=0
  bins.clear()
  for(const f of faces){
    const [a,b,c]=f.points
    f.x=Math.min(a.x,b.x,c.x);f.X=Math.max(a.x,b.x,c.x)
    f.y=Math.min(a.y,b.y,c.y);f.Y=Math.max(a.y,b.y,c.y)
    f.z=Math.min(a.z,b.z,c.z);f.Z=Math.max(a.z,b.z,c.z)
    f.last=null
    for(let i=Math.floor(f.x*9);i<=f.X*9;i++)for(let j=Math.floor(f.y*9);j<=f.Y*9;j++)
      for(let k=Math.floor(f.z*9);k<=f.Z*9;k++){
        const cell=i*65536+j*256+k
        let bucket=bins.get(cell)
        if(!bucket)bins.set(cell,bucket=[])
        for(const t of bucket){
          if(t.last===f)continue
          t.last=f
          if(f.X<t.x||f.x>t.X||f.Y<t.y||f.y>t.Y||f.Z<t.z||f.z>t.Z)continue
          if(f.a===t.a||f.a===t.b||f.a===t.c||f.b===t.a||f.b===t.b||f.b===t.c||
             f.c===t.a||f.c===t.b||f.c===t.c)continue
          const hit=Math.max(depth(f.points,t.points),depth(t.points,f.points))
          result=Math.max(result,hit)
        }
        bucket.push(f)
      }
  }
  return result
}

// The height difference is linear within each clipped triangle. Test the
// other possible extrema too: terrain seams crossing animal edges and
// terrain vertices strictly inside an animal triangle in plan view.
function clearance(faces,vertices){
  let max=0
  function check(x,y,z){max=Math.max(max,marshFloor(grid,x,z)-y)}
  for(const p of vertices)check(p.x,p.y,p.z)
  function cut(a,b,x,y){
    if(Math.floor(x/2.5)===Math.floor(y/2.5))return
    const t=(Math.ceil(Math.min(x,y)/2.5)*2.5-x)/(y-x)
    check(a.x+t*(b.x-a.x),a.y+t*(b.y-a.y),a.z+t*(b.z-a.z))
  }
  for(const f of faces){
    const [a,b,c]=f.points
    for(let k=0;k<3;k++){
      const p=f.points[k],q=f.points[(k+1)%3]
      cut(p,q,p.x,q.x);cut(p,q,p.z,q.z);cut(p,q,p.x-p.z,q.x-q.z)
    }
    const x=Math.ceil(Math.min(a.x,b.x,c.x)/2.5)*2.5
    if(x>=Math.max(a.x,b.x,c.x))continue
    const z=Math.ceil(Math.min(a.z,b.z,c.z)/2.5)*2.5
    if(z>=Math.max(a.z,b.z,c.z))continue
    const det=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)
    const u=((x-a.x)*(c.z-a.z)-(z-a.z)*(c.x-a.x))/det
    const v=((z-a.z)*(b.x-a.x)-(x-a.x)*(b.z-a.z))/det
    if(u>0&&v>0&&u+v<1)check(x,a.y+(b.y-a.y)*u+(c.y-a.y)*v,z)
  }
  return max
}

const quick=process.argv.includes('--quick'),movie=process.argv.includes('--movie')
if (process.argv.includes('--turn')) {
  const { mix, g } = await model(true)
  const bones = ['frontFootL', 'frontFootR', 'rearFootL', 'rearFootR'].map((n) => g.getObjectByName(n))
  const v = (b) => b.getWorldPosition(new T.Vector3())
  // 連轉兩秒，包含跨 ±π、連續換腳與 20 Hz 單格跨越一整步。
  // -1 保留第九串原始錄影的 0.2319 秒。另等分完整週期，不能只驗同一個起步姿勢。
  const starts = [-1, ...Array.from({ length: 20 }, (_, i) => i)]
  const walk = calibratedClip(T, 'walk', raw.walk)
  for (const fps of [20, 24, 30, 60])
    for (const start of starts) for (const sign of [1, -1]) {
      const a = mix.clipAction(walk).reset().play(),
        turn = pivotFeet(T, g)
      let prev,
        max = [0, 0, 0, 0],
        peak = 0,
        stance = 0,
        swing = 0,
        entry = 0
      for (let i = 0; i <= fps * 2; i++) {
        g.position.y = 0
        const yaw = (i * 7 * sign) / fps
        g.rotation.y = Math.atan2(Math.sin(yaw), Math.cos(yaw))
        a.time = ((start < 0 ? 0.2319 : (start * a.getClip().duration) / 20) + (((i * 7) / fps) * 0.76 * a.getClip().duration) / MARSH_STEP.walk) % a.getClip().duration
        mix.update(0)
        const u = turn(g.rotation.y, i > 0, 1 / fps)
        assert.ok(u >= 0 && u < 1, fps + ' Hz phase ' + u)
        seatMarsh(g, () => 0, 0)
        const pts = bones.map(v)
        if (prev) {
          const d = pts.map((p, j) => Math.round(p.distanceTo(prev[j]) * 1000))

          // 取指定支撐掌的世界位移，不以四掌最小值替代，第一格也算。
          const v = pts.map((p, j) => p.distanceTo(prev[j]) * fps)
          assert.ok(turn.support >= 0 && v[turn.support] <= 0.5, fps + ' Hz ' + start+' /20 方向 '+sign+' 支撐 ' + i + ' ' + v)
          stance = Math.max(stance, v[turn.support])
          if (i === 1) entry = stance
          swing = Math.max(swing, ...v.filter((_, j) => j !== turn.support))
          d.forEach((s, j) => {
            if (s > Math.max(...max)) peak = i
            max[j] = Math.max(s, max[j])
          })
        }
        prev = pts
      }
      console.log(fps, start, sign, peak, Math.max(...max), stance, swing, entry)
      for (const mm of max) assert.ok(mm > 50 && mm <= Math.min(440, 10000 / fps), fps + ' Hz ' + mm + ' mm')
      // 特別補一個跨兩界的卡格，下一格相位須等於完整餘數。
      turn(0, false)
      turn(0.31, true, 0.05)
      const u = turn(0.71, true, 0.05)
      assert.ok(Math.abs(u - (0.71 / 0.349 - 2)) < 1e-8)
      mix.stopAllAction()
    }
  // 轉身銜接急停、5.9 m/s 追擊和衝撞預備，保留實際骨架的混合與貼地。
  const clips = movesFor(T, raw, {
    boar_charge: { clip: 'boar_charge', wind: 0.78, strike: 0.6, recover: 1.05, off: 0.2 },
  })
  for (const fps of [20, 24, 30, 60])
    for (const mode of ['stop', 'chase', 'attack']) {
      let peak = 0,
        swing = 0,
        first = 0,
        end = 0,
        speed = 0
      for (const start of starts) for (const sign of [1, -1]) {
        const a = mix.clipAction(clips.boar_walk).reset().play(),
          turn = pivotFeet(T, g)
        const b = mix.clipAction(clips[mode === 'stop' ? 'boar_idle' : mode === 'attack' ? 'boar_charge' : 'boar_trot'])
        let prev
        const n = Math.floor(fps * 0.45)
        for (let i = 0; i <= n + Math.ceil(fps * 0.2); i++) {
          const t = Math.max(0, i - n) / fps,
            d = mode === 'chase' ? t * 5.9 : 0
          const yaw = (sign * Math.min(i, n) * 7) / fps
          g.position.set(d * Math.sin(yaw), 0, d * Math.cos(yaw))
          g.rotation.y = yaw
          if (!t) {
            a.time = ((start < 0 ? 0.2319 : (start * a.getClip().duration) / 20) + (((i * 7) / fps) * 0.76 * a.getClip().duration) / MARSH_STEP.walk) % a.getClip().duration
            mix.update(0)
          } else {
            if (i === n + 1) {
              b.reset().play()
              b.crossFadeFrom(a, 0.12, false)
            }
            mix.update(1 / fps)
          }
          turn(yaw, i > 0 && !t, 1 / fps, mode !== 'attack' || !t)
          seatMarsh(g, () => 0, 0)
          const pts = bones.map((b) => b.getWorldPosition(new T.Vector3()))
          if (prev) {
            const v = pts.map((p, j) => p.distanceTo(prev[j]) * fps)
            if (turn.support >= 0) {
              peak = Math.max(peak, v[turn.support])
              if (i === 1) first = Math.max(first, v[turn.support])
              swing = Math.max(...v, swing)
            }
            if (i <= n + 1)
              assert.ok(turn.support >= 0 && v[turn.support] <= 0.5, mode + ' ' + fps + ' 起相 '+start+' 方向 '+sign+' 第 ' + i + ' 格 ' + v)
            if (i === n + 1) end = Math.max(end, v[turn.support])
            if (t) speed = Math.max(...v, speed)
          }
          prev = pts
        }
        mix.stopAllAction()
      }
      // 支撐、第一格、擺動、交棒、交棒起 0.2 秒內所有足端最大速度（m/s）。
      console.log(fps, mode, ...[peak, first, swing, end, speed].map((x) => x.toFixed(3)))
    }
  process.exit(0)
}
// 每個週期取 120 等分。只有相鄰兩次都進入地表 12 mm 內的腳底點才計滑移。
if(process.argv.includes('--gait')){
  const {mesh,ids,mix,g,skin,vertices,lips}=await model(true)
  const a=mesh.geometry.attributes
  const sole=ids.map((v,i)=>({v,i})).filter(({v})=>
    /Toe|Foot/.test(mesh.skeleton.bones[a.skinIndex.getX(v)].name)&&
    (a.position.getY(v)+g.children[0].position.y)*g.scale.y<.085)
  for(const id of ['walk','run','lunge']){
    const run=id==='run',key=run?'walk':id
    const clip=calibratedClip(T,key,raw[key],run)
    const action=mix.clipAction(clip).setLoop(T.LoopOnce,1)
    action.clampWhenFinished=true;action.play()
    const speed=run?5.9:2.4,step=MARSH_STEP[id]
    let slip=0,count=0,prev,min=Infinity,max=-Infinity
    for(let i=0;i<=120;i++){
      g.position.set(0,0,0);mix.setTime(clip.duration*i/120);seatMarsh(g,()=>0,0);skin()
      min=Math.min(min,lips[0].z);max=Math.max(max,lips[0].z)
      if(!step)continue
      const q=sole.map(({i})=>vertices[i].clone())
      if(prev)for(let j=0;j<q.length;j++)if(q[j].y<.012&&prev[j].y<.012){
        slip+=Math.abs(q[j].z-prev[j].z+step/120)*120*speed/step
        count++
      }
      prev=q
    }
    if(step){
      console.log({id,speed,step,count,slip:slip/count})
      assert.ok(count>0&&slip/count<(run?1:.55))
    }else{
      console.log({id,muzzleRange:max-min})
      assert.ok(max-min>.4)
    }
    mix.stopAllAction()
  }
  // 受擊後 9 格轉 60 度，四個足骨各自記錄水平位移，不能靠整隻凍住通過。
  const feet=['frontFootL','frontFootR','rearFootL','rearFootR'].map(n=>g.getObjectByName(n))
  const points=()=>feet.map(b=>b.getWorldPosition(new T.Vector3()))
  for(const sign of [1,-1]){
    const action=mix.clipAction(calibratedClip(T,'walk',raw.walk)).play()
    const pivot=pivotFeet(T,g),ranges=feet.map(()=>[Infinity,0])
    let prev
    for(let i=0;i<=9;i++){
      g.position.y=0
      g.rotation.y=i*Math.PI/27*sign
      action.time=(.2319+i*Math.PI/27*.76*action.getClip().duration/MARSH_STEP.walk)%action.getClip().duration
      mix.update(0)
      pivot(g.rotation.y,i>0)
      seatMarsh(g,()=>0,0)
      const next=points()
      if(prev){
        const delta=next.map((p,j)=>Math.hypot(p.x-prev[j].x,p.z-prev[j].z))
        delta.forEach((d,j)=>{
          ranges[j][0]=Math.min(ranges[j][0],d)
          ranges[j][1]=Math.max(ranges[j][1],d)
        })
        console.log('pivot mm',sign,i,delta.map(d=>Math.round(d*1000)))
      }
      prev=next
    }
    for(const [support,step] of ranges)assert.ok(support<.005&&step>.1)
    mix.stopAllAction()
  }
  const {kick}=movesFor(T,raw,{boar_kick:{clip:'kick',off:.2,wind:.4,strike:.2,recover:.5,at:.08}})
  mix.clipAction(kick).play()
  g.rotation.y=0
  const sample=t=>{g.position.y=0;mix.setTime(t);seatMarsh(g,()=>0,0);return points()}
  const rest=sample(.2),prep=sample(.55),hit=sample(.68)
  const tail=g.getObjectByName('tail6').getWorldPosition(new T.Vector3())
  assert.ok(tail.y>1&&Math.abs(tail.x)>.22,'尾端沒有抬起側讓')
  console.log('kick',prep[2].z,hit[2].z,tail.toArray())
  for(const j of [2,3]){
    const foot=hit[j]
    assert.ok(prep[j].z>rest[j].z+.12&&prep[j].z-foot.z>.29)
    assert.ok(foot.y>.25&&foot.z<prep[j].z-.17)
    assert.ok(Math.abs(Math.atan2(foot.x,-foot.z))<.8+.12)
    assert.ok(hit[j-2].y<.15)
  }
  process.exit(0)
}
const rows=[]
let failed=false
for(const fix of quick||movie||process.argv.includes('--fixed')?[true]:[false,true]){
  const {mesh,ids,edited,lips,mix,g,skin,vertices,faces,front}=await model(fix)
  const clips=Object.entries(raw).map(([id,data])=>[id,fix?calibratedClip(T,id,data):T.AnimationClip.parse(data)])
  if(fix&&!movie){
    const combat=movesFor(T,raw,{
      boar_charge:{clip:'charge',off:.2,wind:.78,strike:.6,recover:1.05},
      boar_spin:{clip:'spin',off:.2,wind:.5,strike:.3,recover:.6,at:.14},
      boar_kick:{clip:'kick',off:.2,wind:.4,strike:.2,recover:.5,at:.08}})
    clips.push(['run',combat.boar_trot])
    for(const id of ['charge','spin','kick'])clips.push([id,combat[id]])
    // Every line sweep frame can be sampled either before or after contact.
    clips.push(['chargeContact',combat.charge.clone()])
  }
  for(const [id,clip] of clips){
    if(process.argv.includes('--rise')&&id!=='emerge')continue
    const act=mix.clipAction(clip).setLoop(T.LoopOnce,1)
    act.clampWhenFinished=true;act.play()
    const frames=movie?Math.round(raw[id].duration*24)+1:Math.ceil(clip.duration*60-1e-4)+1
    const row={id,fix,frames}
    const joints={spine:/spine_0/,shoulder:/clavicle/,chest:/^chest$/,knee:/Lwr/,ankle:/Horselink/,foot:/Foot/,toe:/Toe\d[RL]/,head:/^head$/,snout:/snout_01/,tip:/snout_02/}
    const identity=new T.Quaternion(),initial=new Map()
    const groups=Object.entries(joints).map(([key,re])=>[key,mesh.skeleton.bones.filter(b=>re.test(b.name))])
    if(fix){
      row.changedWeights=edited
      row.peakDeg={}
      row.excursionDeg={}
      row.faces=faces.length
      row.gapeMm=[Infinity,0]
      row.supportShiftMm=[Infinity,-Infinity]
    }
    const record=(name,y,i)=>{
      const stat=row[name]??={mm:0,frame:0,over5:0}
      if(!Number.isFinite(y))throw Error('invalid '+name)
      if(y*1000>stat.mm){stat.mm=y*1000;stat.frame=i}
      if(y>.005){stat.over5++;failed||=fix}
    }
    for(let i=0;i<frames;i++){
      if(quick&&i!==0&&i!==Math.floor(frames/4)&&i!==Math.floor(frames/2)&&i!==frames-1&&
        !(id==='lunge'&&i===58))continue
      const t=movie?raw[id].duration*i/(frames-1):Math.min(i/60,clip.duration)
      g.position.set(0,0,0);g.rotation.set(0,0,0)
      mix.setTime(t)
      if(id==='chargeContact'&&t>=.98)mesh.morphTargetInfluences[0]=0
      if(fix)seatMarsh(g,()=>0,0)
      skin()
      if(fix){
        for(const [key,bones] of groups)for(const b of bones){
          if(i===0)initial.set(b,b.quaternion.clone())
          row.excursionDeg[key]=Math.max(row.excursionDeg[key]||0,b.quaternion.angleTo(initial.get(b))*180/Math.PI)
          row.peakDeg[key]=Math.max(row.peakDeg[key]||0,b.quaternion.angleTo(identity)*180/Math.PI)
        }
        row.peakDeg.jaw=Math.max(row.peakDeg.jaw||0,mesh.morphTargetInfluences[0]*.54*180/Math.PI)
        for(const [range,val] of [[row.gapeMm,lips[0].distanceTo(lips[1])*1000],[row.supportShiftMm,g.position.y*1000]]){
          range[0]=Math.min(range[0],val);range[1]=Math.max(range[1],val)
        }
        if(id==='lunge'&&!movie&&(i===58||i===69)){
          row[i===58?'openMm':'closeMm']=+(lips[0].distanceTo(lips[1])*1000).toFixed(2)
        }
        if(id==='death'&&i===frames-1){
          let head=Infinity,tail=Infinity
          for(let j=0;j<ids.length;j++){
            const z=mesh.geometry.attributes.position.getZ(ids[j])*g.scale.x
            if(z>1.4)head=Math.min(head,vertices[j].y)
            if(z< -1.1)tail=Math.min(tail,vertices[j].y)
          }
          row.restMm=[head*1000,tail*1000]
        }
      }
      record('self',selfDepth(faces),i)
      let flat=0
      for(const p of vertices)flat=Math.max(flat,-p.y)
      record('flat',flat,i)
      const rise=id==='emerge'
      for(const [j,[x,w]] of (rise?terrain.site:[[705,0]]).entries()){
        if(!rise){
          g.position.set(105,grid(705,678),-128);g.rotation.set(0,Math.PI/2,0,'YXZ')
          if(fix)seatMarsh(g,grid,g.position.y)
        }else if(fix)emergePose(g,{x,w,y:668},t,grid)
        else{
          const h=Math.min(t/.85,1),b=Math.max(0,Math.min(1,(t-.55)/1.45))
          const step=b*b*(3-2*b),X=x-2.35+1.94*step
          g.position.set(X-600,Math.max(grid(X,668)-.04,w-1.25+h*h*(3-2*h)*.82-step*.14+step**6*.34),-118)
          g.rotation.set(-.18-.36*step,Math.PI/2,0,'YXZ')
        }
        skin()
        const ground=clearance(faces,vertices)
        if(rise&&i===frames-1){
          const gap=Math.min(...front.map(p=>p.y-marshFloor(grid,p.x,p.z)))
          row.landingMm??=[]
          row.landingMm.push(+(gap*1000).toFixed(3))
          if(fix)assert.ok(Math.abs(gap)<=.005,'front foot landing '+gap)
        }
        record(rise?['low','mid','high'][j]:'arena',ground,i)
      }
    }
    for(const x of Object.values(row))if(x?.mm!=null)x.mm=+x.mm.toFixed(4)
    if(fix)for(const values of [row.peakDeg,row.excursionDeg,row.gapeMm,row.supportShiftMm,row.restMm||[]]){
      for(const k in values)values[k]=+values[k].toFixed(2)
    }
    console.error(JSON.stringify(row))
    rows.push(row);mix.stopAllAction()
  }
}
console.log(JSON.stringify(rows,null,2))
assert.ok(!failed,'marsh clearance exceeds 5 mm')
