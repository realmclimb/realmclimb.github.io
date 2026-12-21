// 固定頻率取樣原版動作。把身體和劍的每個三角形裁到配件的局部凸體。
// 帽子沒有底蓋，完全位於帽內或只經過開口的三角形不計。
import { createAvatarRuntime } from '../../../mp/avatar_runtime.mjs'
import { createWear, strapProjection } from '../../game/cosmetic_wear.mjs'
import { rigFor } from './cosmetic_fit.mjs'

function clip(poly,distance) {
  const out=[]
  let a=poly.at(-1), da=distance(a)
  for (const b of poly) {
    const db=distance(b)
    if ((da<0)!==(db<0)) out.push(a.clone().lerp(b,da/(da-db)))
    if (db>=0) out.push(b)
    a=b; da=db
  }
  return out
}
function tester(T,part) {
  const g=part.geometry, {radiusTop,radiusBottom,height,radialSegments}=g.parameters
  const box=new T.Box3().setFromBufferAttribute(g.attributes.position)
  const inv=part.matrixWorld.clone().invert()
  const abc=new T.Triangle(),hat=part.name==='cosmetic_head'
  const planes=[]
  if (height) {
    planes.push(v=>height/2-v.y)
    for (let i=0;i<radialSegments;i++) {
      const angle=(2*i+1)*Math.PI/radialSegments
      const x=Math.sin(angle),z=Math.cos(angle),k=Math.cos(Math.PI/radialSegments)
      planes.push(v=>k*(radiusTop+(radiusBottom-radiusTop)*(.5-v.y/height))-x*v.x-z*v.z)
    }
  }
  return (a,b,c)=>{
    abc.a.copy(a).applyMatrix4(inv)
    abc.b.copy(b).applyMatrix4(inv)
    abc.c.copy(c).applyMatrix4(inv)
    if (!box.intersectsTriangle(abc)) return false
    if (!height) return true
    let poly=clip([abc.a,abc.b,abc.c],v=>v.y+height/2), crossed=false
    for (const plane of planes) {
      if (!poly.some(v=>plane(v)<0)) continue
      crossed=true
      poly=clip(poly,plane)
      if (!poly.length) return false
    }
    return !hat || crossed
  }
}

// 帶子是印在衣服表面的色帶。先裁出帶子在綁定空間內的範圍，
// 再用重心座標還原該片表面每一幀的位置，雙向測試劍與帶子的邊和面。
function strapTest(T,body,hips,sex) {
  const {index,attributes:{position}}=body.geometry
  const m=strapProjection(T,body,hips,sex), bind=[]
  for(let i=0;i<position.count;i++) bind.push(new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(m))
  const limits=[v=>v.x+.018,v=>.018-v.x,v=>v.y-.035,v=>.49-v.y]
  const faces=[]
  for(let i=0;i<(index?.count??position.count);i+=3) {
    const ids=[i,i+1,i+2].map(j=>index?index.getX(j):j)
    const t=new T.Triangle(...ids.map(j=>bind[j]))
    let poly=[t.a,t.b,t.c]
    for(const plane of limits) {
      poly=clip(poly,plane)
      if(!poly.length)break
    }
    if(poly.length<3 || !t.getArea()) continue
    const w=poly.map(v=>t.getBarycoord(v,new T.Vector3()))
    for(let j=2;j<w.length;j++) faces.push({ids,weights:[w[0],w[j-1],w[j]],p:[new T.Vector3(),new T.Vector3(),new T.Vector3()],box:new T.Box3()})
  }
  const ray=new T.Ray(),hit=new T.Vector3(),box=new T.Box3(),all=new T.Box3()
  function pierces(a,b,c,tri) {
    for(const [start,end] of [[a,b],[b,c],[c,a]]) {
      ray.origin.copy(start)
      ray.direction.subVectors(end,start)
      if(ray.intersectTriangle(...tri,false,hit) && hit.distanceToSquared(start)<=ray.direction.lengthSq()) return true
    }
    return false
  }
  return {
    update(points) {
      all.makeEmpty()
      for(const {ids:[a,b,c],weights,p,box} of faces) {
        weights.forEach(({x,y,z},i)=>p[i].copy(points[a]).multiplyScalar(x)
          .addScaledVector(points[b],y).addScaledVector(points[c],z))
        all.union(box.setFromPoints(p))
      }
    },
    intersects(a,b,c) {
      box.setFromPoints([a,b,c])
      if(!box.intersectsBox(all))return false
      return faces.some(f=>box.intersectsBox(f.box) && (pierces(a,b,c,f.p)||pierces(...f.p,[a,b,c])))
    }
  }
}

function scan(T,obj,tests,strap) {
  const {index,attributes:{position}}=obj.geometry
  const points=[]
  for (let i=0;i<position.count;i++) {
    const v=new T.Vector3()
    if (obj.isSkinnedMesh) obj.boneTransform(i,v)
    else v.fromBufferAttribute(position,i)
    points.push(v.applyMatrix4(obj.matrixWorld))
  }
  if(obj.isSkinnedMesh)strap.update(points)
  const counts=[0,0,0,0],at=i=>points[index?index.getX(i):i]
  for (let i=0;i<(index?.count ?? position.count);i+=3) {
    const a=at(i),b=at(i+1),c=at(i+2)
    if(!obj.isSkinnedMesh && strap.intersects(a,b,c)) counts[3]++
    for (let j=0;j<3;j++) if (tests[j](a,b,c)) counts[j]++
  }
  return counts
}
export async function motion(sex,hair,cloak,hz=30,capture) {
  const H=window.__mpHost,T=H.THREE
  const runtime=await createAvatarRuntime(H,p=>p)
  const cc=await runtime.build(btoa(JSON.stringify({sex,hair})),512)
  const {root,hairObj}=cc,wear=createWear(T)
  const {sword,rig,make,mix}=rigFor(H,cc)
  const results=[]
  try {
    window.__cloak.apply(root,sex,cloak,sex==='f'&&hair===8 ? hairObj : null)
    for(let i=0;cloak&&!window.__cloak.worn(root)&&i<500;i++) await new Promise(r=>setTimeout(r,20))
    if (cloak!==window.__cloak.worn(root)) throw Error('披肩未就緒')
    wear.apply(root,sex,7,hairObj,cloak,hair)
    const parts=['head','back','waist'].map(s=>root.getObjectByName('cosmetic_'+s))
    const strap=strapTest(T,cc.sk,root.getObjectByName('mixamorigHips'),sex)
    for(const key of ['DRAW','SHEATHE','A1','A2','A3','ROLL','HITL','HITH']) {
      rig.restore()
      mix.stopAllAction()
      const draw=key==='DRAW'||key==='SHEATHE', reverse=key==='SHEATHE'
      const clip=make(draw?'MH_IDLE0':'MH_'+key)
      const n=Math.round(hz*H.MHJ['MH_'+key].duration)
      const action=mix.clipAction(clip).reset().play()
      action.clampWhenFinished=true
      action.setLoop(T.LoopOnce,1)
      for(let frame=0;frame<=n;frame++) {
        rig.restore()
        mix.setTime(draw ? .15 : clip.duration*frame/n)
        root.updateMatrixWorld(true)
        rig.pose(draw?(reverse?1-frame/n:frame/n):1,reverse)
        root.updateMatrixWorld(true)
        const tests=parts.map(o=>tester(T,o))
        const body=scan(T,cc.sk,tests,strap), blade=[0,0,0,0]
        sword.traverse(o=>{
          if(o.isMesh) scan(T,o,tests,strap).forEach((x,j)=>blade[j]+=x)
        })
        const row={sex,hair,cloak,key,frame,n,body,blade}
        results.push(row)
        capture?.(root,row)
      }
    }
    return results
  } finally {
    sword.parent?.remove(sword)
    wear.clear(root)
    window.__cloak.apply(root,sex,false)
    runtime.dispose(cc)
  }
}
