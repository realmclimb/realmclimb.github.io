import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read = rel => readFileSync(new URL(rel,import.meta.url),'utf8')
const html = read('../../index.html')
const cut = (a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)))
const skip=Function(read('./river_mirror.mjs').split('\n').find(l=>l.includes('const skip = (o)'))+';return skip')()
class Instance {
  constructor(geometry,material){Object.assign(this,{geometry,material,userData:{},instanceMatrix:{},slots:[],isMesh:true,isInstancedMesh:true})}
  add(child){child.parent=this}
  setMatrixAt(i,m){this.slots[i]=m.value}
}
const T={InstancedMesh:Instance,MeshDepthMaterial:class{}}
const {quayRead,quayInstance,quayFree}=Function('THREE',cut('function quayRead(','function quayFetch(')+cut('function quayInstance(','function quayLevel(')+';return {quayRead,quayInstance,quayFree}')(T)
const slot=Function('im','WLT','s','WLC','k',cut('WLT.multiplyMatrices(s.M,im.userData.loc);const slot','// 視錐與分級'))
const finish=Function('W','WLC',cut('for(let k=0;k<W.ims.length;k++){const im=W.ims[k];if(!im)continue;im.count=WLC','let A13R=').trim().slice(0,-2))
function fixture(id,missing){
  const doc=JSON.parse(read('../../m/'+id+'.json'))
  let releases=0
  const map={dispose(){releases++}},normalMap={dispose(){releases++}}
  const children=doc.meshes[0].primitives.map(({material},i)=>({
    isMesh:true,geometry:{attributes:{position:{}},dispose(){}},
    material:{map,normalMap,dispose(){},transparent:doc.materials[material].alphaMode==='BLEND'},
    matrixWorld:{clone:()=>i+1}
  }))
  if(missing)children.pop()
  const L=quayRead({scene:{updateMatrixWorld(){},traverse(fn){children.reverse().forEach(fn)}}},id)
  return {L,im:quayInstance(L,2,true,'QW4'),releases:()=>releases}
}
for(const id of ['QW4','QW4m','QW4f'])test(id+' 苔帶跟著本體重排、換階，進倒影且不投影',()=>{
  const {L,im,releases}=fixture(id),m=im.quayMoss
  assert.ok(!im.material.transparent && m.material.transparent && !m.material.depthWrite && !m.castShadow)
  assert.ok(m.parent===im && m.renderOrder===1 && html.includes('m.renderOrder=2;scene.add(m)'))
  assert.equal(skip(m),false)
  assert.equal(skip({...m,userData:{}}),true)
  const W={ims:[im]},WLC=[0],tmp={multiplyMatrices(a,b){this.value=a*b;return this}}
  for(const list of [[3,7],[7],[]]){
    WLC[0]=0
    for(const M of list)slot(im,tmp,{M},WLC,0)
    finish(W,WLC)
    assert.equal(m.count,list.length)
    assert.equal(im.count,m.count)
    for(let i=0;i<list.length;i++)assert.equal(m.slots[i],list[i]*2)
  }
  quayFree(L)
  assert.equal(releases(),2)
})
test('單一 MASK 舊檔仍能建立本體',()=>{
 const {im}=fixture('QW4',true)
 assert.ok(!im.quayMoss && im.customDepthMaterial)
})
