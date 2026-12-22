// 60 Hz offline QA. Uses the actual r128 mesh and inverse bind matrices; textures are
// unnecessary for geometry. Call from repository root, node map/dev/test/perf/marsh_contact.mjs
import T from 'three'
import {readFileSync} from 'node:fs'
import {calibratedClip,fitMarsh,marshFloor,seatMarsh} from '../../game/marsh_rig.mjs'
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
  if(fix)fitMarsh(T,g,k)
  const mesh=g.getObjectByProperty('isSkinnedMesh',true)
  const {position,skinWeight}=mesh.geometry.attributes
  if(skinWeight.normalized)mesh.geometry.setAttribute("skinWeight",new T.Float32BufferAttribute(Float32Array.from(skinWeight.array,v=>v/255),4))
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
    assert.equal(faces.length,9966)
    for(const [count,winding] of edges.values()){
      assert.equal(count,2)
      assert.equal(winding,0)
    }
  }
  function skin(){
    g.updateMatrixWorld(true)
    for(let j=0;j<ids.length;j++)mesh.boneTransform(ids[j],vertices[j]).applyMatrix4(mesh.matrixWorld)
  }
  return {mix:new T.AnimationMixer(scene),g,skin,vertices,faces,front}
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
          result=Math.max(result,depth(f.points,t.points),depth(t.points,f.points))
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
const rows=[]
let failed=false
for(const fix of quick||movie?[true]:[false,true]){
  const {mix,g,skin,vertices,faces,front}=await model(fix)
  const clips=Object.entries(raw).map(([id,data])=>[id,fix?calibratedClip(T,id,data):T.AnimationClip.parse(data)])
  if(fix&&!movie){
    const combat=movesFor(T,raw,{
      boar_charge:{clip:'charge',off:.2,wind:.78,strike:.6,recover:1.05},
      boar_spin:{clip:'spin',off:.2,wind:.5,strike:.3,recover:.6,at:.14},
      boar_kick:{clip:'kick',off:.2,wind:.4,strike:.2,recover:.5,at:.08}})
    for(const id of ['charge','spin','kick'])clips.push([id,combat[id]])
  }
  for(const [id,clip] of clips){
    if(process.argv.includes('--rise')&&id!=='emerge')continue
    const act=mix.clipAction(clip).setLoop(T.LoopOnce,1)
    act.clampWhenFinished=true;act.play()
    const frames=movie?Math.round(raw[id].duration*24)+1:Math.ceil(clip.duration*60-1e-4)+1
    const row={id,fix,frames}
    const record=(name,y,i)=>{
      const stat=row[name]??={mm:0,frame:0,over5:0}
      if(!Number.isFinite(y))throw Error('invalid '+name)
      if(y*1000>stat.mm){stat.mm=y*1000;stat.frame=i}
      if(y>.005){stat.over5++;failed||=fix}
    }
    for(let i=0;i<frames;i++){
      if(quick&&i!==Math.floor(frames/2)&&i!==frames-1)continue
      const t=movie?raw[id].duration*i/(frames-1):Math.min(i/60,clip.duration)
      g.position.set(0,0,0);g.rotation.set(0,0,0)
      mix.setTime(t);skin()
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
    console.error(JSON.stringify(row))
    rows.push(row);mix.stopAllAction()
  }
}
console.log(JSON.stringify(rows,null,2))
assert.ok(!failed,'marsh clearance exceeds 5 mm')
