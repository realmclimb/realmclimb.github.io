import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createDetail, outsideBox, dissolve} from '../../render/detail.mjs'
const T=createRequire(import.meta.url)(process.env.THREE||'three')

test('盒測只剔除八角都在同一裁面外的剛體，含斜視、旋轉、鏡射和非均勻縮放',()=>{
  const c=new T.PerspectiveCamera(50,16/9,.2,150)
  c.position.set(4,6,1)
  c.lookAt(1,3,-9)
  c.updateMatrixWorld()
  const f=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
  const box=new T.Box3(new T.Vector3(-1,-2,-3),new T.Vector3(4,2,8))
  let culled=0
  const obj=new T.Object3D()
  for(let i=0;i<500;i++){
    obj.position.set(57*Math.sin(i),i%20,-i%165)
    obj.rotation.set(i*.2,i*.5,i*.33)
    obj.scale.set(i%2?-2:.7,2,.13)
    obj.updateMatrix()
    const corners=Array.from({length:8},(_,j)=>new T.Vector3(j&1?4:-1,j&2?2:-2,j&4?8:-3).applyMatrix4(obj.matrix))
    const expected=f.planes.some(p=>corners.every(v=>p.distanceToPoint(v)<-.05))
    assert.equal(outsideBox(f.planes,obj.matrix.elements,box),expected)
    if(expected)culled++
  }
  assert.ok(culled>0&&culled<500)
})


test('超高和極致只收緊主畫面，鏡外建物仍投影，高畫質保留原球測',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(90,1,.1,100)
  const items=[],detail=createDetail(T,scene,items)
  const root=new T.Group(),lod=new T.LOD(),m=new T.MeshPhongMaterial()
  const g=new T.BoxGeometry(1,12,1,70,70,70)
  lod.addLevel(new T.Mesh(g,m),0)
  lod.addLevel(new T.Mesh(new T.BoxGeometry(),m.clone()),30)
  root.add(lod)
  root.position.set(13,0,-10)
  items.push({lod})
  detail.addSource(root,lod)
  function step(q,x){
    camera.position.x=x
    camera.updateMatrixWorld()
    detail.update(camera,q)
    const visible=scene.children.filter(o=>o.isInstancedMesh&&o.visible)
    assert.equal(visible.filter(o=>o.castShadow).length,1)
    return visible.filter(o=>!o.castShadow).length
  }
  assert.equal(step('extreme',0),0)
  assert.equal(step('extreme',3),1)
  assert.equal(step('extreme',0),0)
  assert.equal(step('ultra',0),0)
  assert.equal(step('ultra',3),1)
  scene.userData.before206b=true
  assert.equal(step('ultra',0),1)
  delete scene.userData.before206b
  assert.equal(step('high',0),1)
})

test('整批無交接才省略 discard。建物門檻不染色、樹冠保留色差與兩道交疊門檻',()=>{
  for(const plant of [true,false]){
    const m=new T.MeshPhongMaterial()
    dissolve(m,plant,plant)
    const g=new T.BufferGeometry(),o=new T.InstancedMesh(g,m,2)
    const attr=(n,l=1)=>new T.InstancedBufferAttribute(new Float32Array(2*l).fill(n),l)
    const a=plant?attr(1):attr(1,3)
    if(plant){
      g.setAttribute('detailCut',a)
      g.setAttribute('detailMin',attr(0))
    }else o.instanceColor=a
    const full=()=>m.rcSolidFor(g,o)
    const compiled=material=>{
      const sh={...T.ShaderLib.phong}
      material.onBeforeCompile(sh)
      return sh.fragmentShader
    }
    const variant=full()
    assert.notEqual(variant,m)
    assert.equal(variant,full())
    assert.equal(compiled(variant).includes('<color_fragment>'),plant)
    assert.doesNotMatch(compiled(variant),/discard/)
    for(const k of [-.25,.35]){
      a.setX(1,k)
      assert.equal(full().rcFull,false)
      assert.match(compiled(full()),/discard/)
    }
    a.setX(1,1)
    if(plant){
      g.attributes.detailMin.setX(0,.1)
      assert.equal(full().rcFull,false)
      g.attributes.detailMin.setX(0,0)
    }
    let disposed=0
    variant.addEventListener('dispose',()=>disposed++)
    m.map=new T.Texture()
    const replacement=full()
    assert.equal(replacement.map,m.map)
    assert.equal(disposed,1)
    replacement.addEventListener('dispose',()=>disposed++)
    m.dispose()
    assert.equal(disposed,2)
  }
})

test('門框斜照的深度過渡只套用建物，不改樹冠或共用陰影程式',()=>{
  const chunk=T.ShaderChunk.shadowmap_pars_fragment
  for(const plant of [false,true]){
    const m=new T.MeshPhongMaterial()
    dissolve(m,plant,false,T)
    const sh={...T.ShaderLib.phong}
    m.onBeforeCompile(sh)
    assert.equal(sh.fragmentShader.includes('smoothstep( compare-0.000067, compare+0.000067'),!plant)
    assert.equal(sh.fragmentShader.includes('#include <shadowmap_pars_fragment>'),plant)
  }
  assert.equal(T.ShaderChunk.shadowmap_pars_fragment,chunk)
})
