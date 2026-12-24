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

test('只啟用 A16n，低中高與遠景不取原圖，晚到雙圖分幀上傳並逐像素淡入',async()=>{
 assert.match(html,/if\(z.n==='A16n'\)t.traverse/)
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
 const a=add(0),b=add(3,'B'),c=add(4,'C')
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
