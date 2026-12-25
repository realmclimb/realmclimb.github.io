import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import * as R from '../game/skill_rules.mjs'
import {withStaff} from './fx_staff.mjs'
const T=createRequire(import.meta.url)('three')
test('旋刃：規則四擊、起落、冷啟動、打斷及遠端無起落事件',()=>{
  for(const tier of [0,1,2,3,4])for(const hz of [30,60,144])for(const remote of [false,true]){
    const scene=new T.Scene(),p=new T.Vector3(),dt=1/hz,sounds=[]
    const fx=withStaff({update(){},interrupt(){},dispose(){}},T,scene,{tier,remote,sound:s=>sounds.push(s)})
    for(const atkSpeed of [1,1.35]){
      let peak=0
      for(const cut of [true,false]){
        const me={head:0,X:0,Y:0},c=R.startCast('twWhirl',{me,d:{atkSpeed},tier:1,cast:1})
        sounds.length=0
        const W={me,enemies:()=>[],cue:(name,c,i)=>{
          if(!remote||!['up','down'].includes(name))fx.cue(name,c,i,p,0)
        }}
        for(let i=0;i<2*hz;i++){
          R.stepCast(c,dt,W)
          if(cut&&c.hits===1){fx.interrupt();break}
          fx.update(dt,[],p,0)
          const g=scene.getObjectByName('staff-fx').geometry
          peak=Math.max(peak,g.drawRange.count/3)
          if(i%6===0)assert.ok(g.attributes.position.array.subarray(0,g.drawRange.count*3).every(Number.isFinite))
        }
        assert.deepEqual(sounds,cut?['gust']:['gust','gust','gust','gust','impact'])
        assert.equal(fx.live,false)
      }
      if(!remote && hz===60)console.log(tier,atkSpeed,peak)
    }
    fx.dispose()
  }
})
