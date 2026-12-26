import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {wardFeet} from './ward_feet.mjs'
const T=createRequire(import.meta.url)('three')

test('盾前四腳固定原落點，超出可達範圍換步，每格還原原骨架',()=>{
  const g=new T.Group(),geometry=new T.BufferGeometry(),bones=[],points=[],ids=[],weights=[]
  for(const name of ['frontHorselinkL','frontHorselinkR','rearHorselinkL','rearHorselinkR']){
    const hip=new T.Bone(),knee=new T.Bone(),end=new T.Bone()
    end.name=name
    hip.position.set(name.endsWith('L')?.1:-.1,.5,name.startsWith('front')?.35:-.35)
    knee.position.set(0,-.25,.18)
    end.position.set(0,-.20,-.18)
    hip.add(knee);knee.add(end);g.add(hip)
    bones.push(hip,knee,end)
    points.push(hip.position.x,.004,hip.position.z)
    ids.push(bones.length-1,0,0,0);weights.push(1,0,0,0)
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(ids,4))
  geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  const skin=new T.SkinnedMesh(geometry),apply=wardFeet(T)
  g.add(skin);g.updateMatrixWorld(true);skin.bind(new T.Skeleton(bones))
  const m={g,cb:{st:'wind'},rig:{skin}},up=new Set()
  for(let frame=0;frame<18;frame++){
    g.position.z=frame*.024
    const undo=[]
    apply(m,1/60,()=>0,undo)
    for(let i=2;i<bones.length;i+=3){
      const v=bones[i].getWorldPosition(new T.Vector3())
      if(frame<6)assert.ok(Math.abs(v.z-points[i])<.005)
      if(v.y>.075)up.add(i)
    }
    undo[0]()
    for(const b of bones)assert.equal(b.quaternion.w,1)
  }
  assert.equal(up.size,4)
})
