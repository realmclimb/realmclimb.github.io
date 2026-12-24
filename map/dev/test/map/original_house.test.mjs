import {readFileSync} from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'

const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const src=html.slice(html.indexOf('const originalHouses='),html.indexOf('function requestNear('))
const flush=()=>new Promise(r=>setImmediate(r))
function setup(){
 const requests=[],uploads=[],closed=[],disposed=[]
 const renderer={initTexture(t){uploads.push(t.image.id)}}
 const THREE={
  Vector3:class{set(x,y,z){Object.assign(this,{x,y,z})}},
  Texture:class{constructor(image){this.image=image}dispose(){disposed.push(this.image.id)}},
  Box3:class{setFromObject(g){this.g=g;return this}distanceToPoint(c){return Math.abs(c-this.g.x)}}
 }
 async function asset(path,{signal}){
  return new Promise(resolve=>requests.push({path,signal,send:(ok=true)=>resolve({ok,blob:()=>path})}))
 }
 const bitmap=async id=>({id,close(){closed.push(id)}})
 const api=Function('renderer','THREE','asset','window','createImageBitmap','console',src+
  ';return {register:originalHouse,tick:updateOriginalHouses,entries:originalHouses}')(renderer,THREE,asset,{createImageBitmap:bitmap},bitmap,{warn(){}})
 function add(x,name='A16n'){
  const m={map:{isCompressedTexture:true},normalMap:{isCompressedTexture:true},addEventListener(k,f){this[k]=f}}
  api.register(m,{g:{x,children:[{}],updateWorldMatrix(){}}},name)
  const sh={uniforms:{},fragmentShader:'#include <map_fragment>\n#include <normal_fragment_maps>'}
  m.onBeforeCompile(sh)
  return {m,sh,u:sh.uniforms}
 }
 return {...api,requests,uploads,closed,disposed,add}
}

test('建築近模，低中高與遠景不取原圖，晚到雙圖分幀上傳並逐像素淡入',async()=>{
 assert.match(html,/originalNames.test\(z.n\)/)
 assert.match(html,/updateOriginalHouses\(QN,camera.position,dt\)/)
 const {tick,add,requests,uploads,disposed,closed}=setup()
 const {u,sh}=add(0)
 assert.match(sh.fragmentShader,/smoothstep\(2\.,7\.5,length\(vViewPosition\)\)/)
 for(const q of ['low','mid','high'])tick(q,1,.1)
 tick('ultra',15,.1)
 assert.equal(requests.length,0)
 tick('extreme',10,.1)
 assert.deepEqual(requests.map(r=>r.path),['m/A16n_0.jpg','m/A16n_1.jpg'])
 requests[1].send();await flush();tick('extreme',1,1)
 assert.equal(uploads.length,0)
 requests[0].send();await flush()
 for(let i=1;i<=2;i++){tick('ultra',1,.1);assert.equal(uploads.length,i);assert.equal(u.houseGain.value,0)}
 tick('ultra',1,1);assert.ok(u.houseGain.value>0&&u.houseGain.value<.12)
 for(let i=0;i<30;i++)tick('extreme',3,1/60)
 assert.equal(u.houseGain.value,1)
 tick('extreme',13,1);assert.equal(disposed.length,0)
 tick('extreme',14,1)
 assert.equal(u.housePaint.value,null);assert.equal(u.houseCut.value,null)
 assert.equal(disposed.length,2);assert.deepEqual(closed,disposed)
})

test('兩棟上限含下載中，降檔和卸模取消，遲到及單張失敗無殘留',async()=>{
 const {tick,add,requests,disposed,entries}=setup()
 const a=add(3),b=add(4,'B'),c=add(7,'C')
 tick('ultra',3,.1)
 assert.equal(requests.length,4)
 requests[1].send();await flush()
 a.m.dispose();assert.equal(entries.size,2)
 assert.ok(requests[0].signal.aborted)
 assert.equal(disposed.length,1)
 tick('ultra',3,.1)
 assert.equal(requests.length,6)
 requests[0].send();requests[2].send(false);requests[3].send();await flush()
 assert.equal(b.u.houseGain.value,0)
 tick('high',3,.1)
 assert.ok(requests[5].signal.aborted)
 requests[4].send();requests[5].send();await flush()
 assert.equal(c.u.houseGain.value,0)
 assert.ok([...entries].every(e=>!e.job))
})

test('市集以實例原點限兩攤，移動先淡出，原圖不重複載入',async()=>{
 const {register,tick,requests,entries,uploads}=setup()
 const mat={map:{isCompressedTexture:true},normalMap:{isCompressedTexture:true},addEventListener(){}}
 const slots=[0,4,8,40].map(x=>({g:{x,children:[{}],updateWorldMatrix(){},traverse(f){
  f({isMesh:true,matrixWorld:{elements:{12:x,14:1}}})
 }}}))
 register([mat],slots,'A24an')
 const sh={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <map_fragment>'}
 mat.onBeforeCompile(sh)
 const u=sh.uniforms
 tick('extreme',0,.05)
 assert.equal(requests.length,2)
 for(const r of requests)r.send()
 await flush()
 for(let i=0;i<14;i++)tick('extreme',0,.05)
 assert.equal(u.houseA.value.x,0)
 assert.equal(u.houseB.value.x,4)
 assert.match(sh.vertexShader,/instanceMatrix/)
 tick('extreme',8,.05)
 assert.ok(u.houseA.value.z>0&&u.houseA.value.z<1)
 for(let i=0;i<22;i++)tick('extreme',8,.05)
 assert.deepEqual([u.houseA.value.x,u.houseB.value.x],[4,8])
 assert.equal(uploads.length,2)
 assert.equal([...entries][0].locations.filter(l=>l.active).length,2)
})

test('鐵匠鋪四張同進同退算一棟，仍可載入另一棟且一幀只上傳一張',async()=>{
 const {register,tick,requests,uploads,add,disposed}=setup()
 const mats=[0,2].map(i=>({map:{isCompressedTexture:true,name:'A14n_'+i+'.jpg'},
  normalMap:{isCompressedTexture:true,name:'A14n_'+(i+1)+'.jpg'},addEventListener(){}}))
 register(mats,[{g:{x:0,children:[{}],updateWorldMatrix(){}}}],'A14n')
 add(9,'A07n');add(4,'A13n')
 tick('ultra',1,.05)
 assert.deepEqual(requests.map(r=>r.path),['m/A14n_0.jpg','m/A14n_1.jpg','m/A14n_2.jpg','m/A14n_3.jpg','m/A13n_0.jpg','m/A13n_1.jpg'])
 for(const r of requests)r.send()
 await flush()
 for(let i=1;i<=6;i++){tick('ultra',1,.05);assert.equal(uploads.length,i)}
 tick('high',1,.05)
 assert.equal(disposed.length,6)
})

test('只接管壓縮近模，保留獨立 hqx 原圖、營火及其他道具',()=>{
 const names=Function(src+';return originalNames')()
 for(const key of ['07','10','13','14','15','16','17','23','24a','24b','24c']){
  assert.ok(names.test('A'+key+'n'))
  assert.ok(!names.test('A'+key))
 }
 for(const key of ['08','09','21A','21B','21C','30','31','36','38L','38S'])
  assert.ok(!names.test('A'+key+'n'))
})

test('放大取樣依 UV 導數啟用，主牆、攤位和巡守站各用實際法線尺寸',()=>{
 const {add}=setup()
 for(const [name,width] of [['A13n',2048],['A24an',1024],['A18',1024]]){
  const {sh}=add(0,name)
  assert.ok(sh.fragmentShader.includes('brushInk(housePaint,vUv,paintScale(vUv,2048.))'))
  assert.ok(sh.fragmentShader.includes('normalSize='+width+'.;'))
  assert.match(sh.fragmentShader,/fwidth\(uv\)/)
 }
})
test('鐘樓等 hqx 原圖換回一般材質時不帶近景取樣',()=>{
 const hook=Function(src+';return closeLandmark')()
 const m={map:{name:'A08n_c.jpg'},onBeforeCompile(){},customProgramCacheKey(){return 'base'}}
 hook(m)
 function compile(){
  const sh={fragmentShader:'#include <map_fragment>\n#include <normal_fragment_maps>'}
  m.onBeforeCompile(sh)
  return sh.fragmentShader
 }
 assert.match(compile(),/brushInk\(map/)
 m.map={name:'A08n_0.jpg',isCompressedTexture:true}
 assert.doesNotMatch(compile(),/brushInk/)
 assert.equal(m.customProgramCacheKey(),'base')
})
