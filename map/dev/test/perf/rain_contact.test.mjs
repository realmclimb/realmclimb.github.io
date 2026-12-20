import test from 'node:test'
import assert from 'node:assert/strict'
import { contactRain } from '../../render/rain_contact.mjs'

class Attribute {
  constructor(array, size){ this.array=array;this.size=size }
  setXYZW(i,x,y,z,w){this.array.set([x,y,z,w],i*4)}
  setXY(i,x,y){this.array.set([x,y],i*2)}
}
const T={
  Float32BufferAttribute:Attribute,InstancedBufferAttribute:Attribute,
  InstancedBufferGeometry:class{
    attributes={}
    setIndex(){}
    setAttribute(name,v){this.attributes[name]=v}
  },
  Vector3:class{},Matrix4:class{},ShaderMaterial:class{},
  Mesh:class{constructor(g){this.geometry=g}},
}
test('雨粒只濺在最高橋板、簷邊沿重力落下，純水面不會空掉，換檔及停雨清場',()=>{
  const u={wxRain:{value:1},wxTier:{value:4}}
  let m
  const play=contactRain(T,{add(obj){m=obj}},u,{trees:{},grid:()=>0,walk:()=>0,water:()=>2})
  const roof={top:x=>x<600?6:-128}
  const tick=(x=0)=>play(1/60,{x,z:0},roof)
  for(let i=0;i<10;i++)tick()
  assert.ok(m.visible)
  const g=m.geometry,v=g.attributes.anchor.array
  let deck=0,water=0,drips=0
  for(let i=0;i<g.instanceCount;i++){
    const [x,y,,fall]=v.slice(i*4,i*4+4)
    if(fall>0){drips++;assert.ok(x>=0&&x<.2)}
    else if(x<0){deck++;assert.ok(y>=6)}
    else{water++;assert.ok(y>=2&&y<2.1)}
  }
  assert.ok(deck&&water&&drips)
  tick(60)
  assert.equal(m.visible,false)
  for(let i=0;i<10;i++)tick(60)
  assert.ok(m.visible&&g.instanceCount>0)
  u.wxTier.value=2
  tick(60)
  assert.equal(m.visible,false)
  u.wxTier.value=3
  for(let i=0;i<10;i++)tick()
  assert.ok(m.visible)
  u.wxRain.value=0
  tick()
  assert.equal(m.visible,false)
})
