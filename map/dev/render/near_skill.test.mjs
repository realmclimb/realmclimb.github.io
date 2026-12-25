import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {withStaff} from './fx_staff.mjs'
import {withWave} from './fx_gs_wave.mjs'
import * as R from '../game/skill_rules.mjs'
const T=createRequire(import.meta.url)('three')
const sample=(id,z)=>{
 const scene=new T.Scene(),p=new T.Vector3(),eye=new T.PerspectiveCamera()
 eye.position.set(0,1.2,z)
 const base={update(){},dispose(){}},wave=id==='gsWave'
 const fx=(wave?withWave:withStaff)(base,T,scene,{tier:4,camera:()=>eye})
 const c=R.startCast(id,{me:{X:0,Y:0,head:0},d:{atkSpeed:1},tier:1,cast:1})
 fx.cue('start',c,null,p,0)
 c.t=c.time.at
 fx.cue(wave?'shot':'swing',c,wave?{d:.45,dir:0}:0,p,0)
 fx.update(1/60,[],p,0)
 let result
 if(wave){
   const m=scene.getObjectByName('GS_WAVE').children[1]
   result=[m.material.uniforms.closeView.value,...m.position.toArray()]
 }else{
   const g=scene.getObjectByName('staff-fx').geometry
   result=g.attributes.color.array.slice(0,4*g.drawRange.count)
 }
 fx.dispose()
 return result
}
test('平常距離原值，近鏡僅淡化旋刃前緣與飛刃，不移動判定中心',()=>{
 const far=sample('twWhirl',7),near=sample('twWhirl',1.6)
 assert.deepEqual(far,sample('twWhirl',10))
 assert.ok(far.length>100)
 assert.equal(near.length,far.length)
 assert.ok(near.some((n,i)=>i%4===3&&far[i]>.5&&n===0))
 assert.ok(near.every((n,i)=>i%4===3?n<=far[i]:n===far[i]))
 const [off,...a]=sample('gsWave',7),[on,...b]=sample('gsWave',1.6)
 assert.deepEqual(a,b);assert.equal(off,0);assert.equal(on,1)
})
