import {withStaff} from './fx_staff.mjs'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const three=createRequire(import.meta.url)('three')
let created=0
const T={...three,Vector3:class extends three.Vector3{constructor(...args){super(...args);created++}}}
let cpu=0
for(const id of ['chainBolt','nova','frostBloom']){
 created=0
 const h=createHash('sha256')
 for(let tier=0;tier<5;tier++){
 const scene=new T.Scene(),p=new T.Vector3(0,2,0),m={X:602,Y:550,net:{gen:1},cb:{}},fx=withStaff({update(){},reset(){},dispose(){},interrupt(){}},T,scene,{tier})
 for(let iteration=0;iteration<2;iteration++){
 const c={id,t:.2,time:{at:.3},S:{shape:{r:4.8},slow:{dur:4}}}
 fx.cue('start',c,null,p,0)
 fx.update(.016,[],p,0)
 if(id==='chainBolt')fx.cue('chain',c,[m,{X:599,Y:555},{X:603,Y:551}],p,0)
 if(id==='frostBloom'){fx.cue('mark',c,{x:603,y:551},p,0)}
 c.t=.3;fx.cue('swing',c,null,p,0)
 if(id==='frostBloom')fx.staffContact(id,m,.1)
 const geo=scene.getObjectByName('staff-fx').geometry
 for(let f=0;f<245;f++){
 const start=process.threadCpuUsage();fx.update(1/60,[],p,0);const t=process.threadCpuUsage(start);cpu+=t.user+t.system
 const n=geo.drawRange.count
 h.update(String(n))
 for(const a of Object.values(geo.attributes))h.update(Buffer.from(a.array.buffer,0,n*a.itemSize*4))
 }
 assert.equal(fx.live,false)
 }
 fx.dispose()
 }
 console.log(id,h.digest('hex'),created)
}
console.log(cpu/1000)
