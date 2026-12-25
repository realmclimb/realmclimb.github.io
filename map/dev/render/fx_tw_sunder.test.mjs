import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {marksOf} from './fx_tw_sunder.mjs'
import {withStaff} from './fx_staff.mjs'
import {NEW,timing} from '../game/skill_rules.mjs'
const T=createRequire(import.meta.url)('three'),id='twSunder'
test('裂甲：空揮、中斷、多人刷新、收刀、死亡與換代',()=>{
  for(let tier=0;tier<5;tier++){
    const scene=new T.Scene(),m={g:new T.Group(),cb:{st:'idle'},net:{gen:3}}
    const rig=remote=>withStaff({update(){},interrupt(){},dispose(){}},T,scene,{tier,remote})
    const self=rig(false),other=rig(true),p=new T.Vector3(),marks=marksOf(scene)
    const tick=(fx,dt)=>fx.update(dt,[],p,0)
    const cast=(fx,hit,stop)=>{
      const c={id,S:NEW[id],time:timing(id,{}),t:0}
      fx.cue('start',c,null,p,0)
      if(stop){fx.interrupt();return}
      c.t=c.time.at;fx.cue('swing',c,0,p,0)
      if(hit)fx.staffContact(id,m)
      tick(fx,1/60)
      const mesh=scene.children.filter(o=>o.name==='staff-fx').at(-1)
      assert.ok(mesh.geometry.drawRange.count>0)
      assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite))
    }
    cast(self,false,true);assert.equal(self.live,false)
    cast(self,false);assert.equal(marks.size,0);tick(self,.6)
    cast(self,true);tick(self,3);assert.equal(marks.size,1)
    cast(other,true);other.dispose();assert.equal(marks.size,1)
    tick(self,4.99);assert.equal(marks.size,1)
    tick(self,.02);assert.equal(marks.size,0)
    cast(self,true);m.net.gen++;tick(self,.1);assert.equal(marks.size,0)
    cast(self,true);m.cb.st='dead';tick(self,.1);assert.equal(marks.size,0)
    self.dispose()
  }
})
