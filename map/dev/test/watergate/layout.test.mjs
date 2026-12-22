import test from 'node:test'
import assert from 'node:assert/strict'
import {layout} from './layout.mjs'

test('兩案共用現有橋面高度，拱腳壓住墩冠，墩底入河床',()=>{
  const top=12.071395912
  for(const plan of ['A','B']){
    const {arches,piers,ends,foot,base,cap}=layout(plan,top)
    assert.equal(arches.length,3)
    assert.equal(piers.length,2)
    assert.equal(ends.length,2)
    for(const a of arches){
      const [,sy]=a.scale
      assert.ok(a.y+.373*sy<top && a.y+.373*sy>top-.5)
      assert.ok(a.y+.507*sy>top)
    }
    assert.ok(cap-foot>.2)
    for(const p of [...piers,...ends]){
      assert.ok(p.y-.523*p.scale[1]<-2.4)
      assert.ok(p.y+.522*p.scale[1]>foot)
      assert.ok(base< -2.4)
    }
    for(let i=0;i<2;i++){
      const gap=arches[i+1].x-arches[i].x
      assert.equal(piers[i].x,(arches[i+1].x+arches[i].x)/2)
      assert.ok(gap<arches[i].scale[0]*1.84)
    }
  }
})
