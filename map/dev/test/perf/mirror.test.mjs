import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createDetail} from '../../render/detail.mjs'
const T=createRequire(import.meta.url)(process.env.THREE||'three')

// 依顯示卡的判定（實例矩陣不影響正反面）計算：看得見的每個三角形都要朝外。
function outward(im){
  const g=im.geometry,p=g.attributes.position,at=g.index,M=new T.Matrix4(),v=[0,1,2].map(()=>new T.Vector3())
  let good=0,all=0
  for(let i=0;i<im.count;i++){
    im.getMatrixAt(i,M)
    const centre=new T.Vector3().setFromMatrixPosition(M)
    for(let t=0;t<at.count;t+=3){
      v.forEach((q,k)=>q.fromBufferAttribute(p,at.getX(t+k)).applyMatrix4(M))
      const n=v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]))
      all++
      if(n.dot(v[0].clone().sub(centre))>0)good++
    }
  }
  return [good,all]
}

test('鏡射的模型用分級實例畫時仍朝外，換模後也一樣',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(90,1,.1,300)
  const items=[],api=createDetail(T,scene,items),mat=new T.MeshPhongMaterial(),dim=new T.MeshPhongMaterial(),box=new T.BoxGeometry(1,2,3)
  const meshes=[1,-1].map((s,i)=>{
    const root=new T.Group(),lod=new T.LOD(),mesh=new T.Mesh(box,mat)
    lod.addLevel(mesh,0);lod.addLevel(new T.Mesh(box,dim),60);root.add(lod);root.position.set(i*4-2,0,-12);root.scale.z=s
    items.push({lod});api.addSource(root,lod)
    return {lod,mesh}
  })
  const drawn=()=>{
    scene.updateMatrixWorld();camera.updateMatrixWorld()
    api.update(camera,'extreme')
    return scene.children.filter(o=>o.isInstancedMesh&&o.visible&&o.count)
  }
  // 釋放反繞的幾何時，來源的頂點緩衝不可一起被刪。
  const freed=[],watch=()=>{for(const m of scene.children)if(m.isInstancedMesh&&m.geometry!==box&&!m.geometry.seen){
    m.geometry.seen=true;m.geometry.addEventListener('dispose',e=>freed.push(Object.keys(e.target.attributes).length))}}
  const check=n=>{
    const list=drawn()
    assert.equal(list.reduce((s,m)=>s+(m.castShadow?0:m.count),0),2)
    for(const m of list){const [good,all]=outward(m);assert.equal(all,(m.castShadow?12:n)*m.count);assert.equal(good,all)}
    assert.equal(list.length,4) // 正常、鏡射各一批畫面與陰影
  }
  check(12);watch()
  const finer=new T.BoxGeometry(1,2,3,2,2,2)
  for(const {lod,mesh} of meshes){mesh.geometry=finer;api.changed(lod)}
  check(48)
  assert.deepEqual(freed,[0]) // 換模：舊的近景反繞索引回收一次
  watch()
  mat.dispose();dim.dispose()
  assert.equal(scene.children.filter(o=>o.isInstancedMesh).length,0)
  assert.deepEqual(freed,[0,0,0]) // 材質釋放：近、遠各一份
  assert.ok(box.attributes.position&&finer.attributes.position)
})
