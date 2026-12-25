import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {letterFlock,senbaStart,senbaStep} from './senba.mjs'
import {V2} from './stats_v2_table.mjs'
import {paper} from '../render/letter_mesh.mjs'
const T=createRequire(import.meta.url)('three')
test('千羽迴信｜十二隻各飛一次、發射不跳位、結束無殘留',()=>{
 for(const fps of [15,60,144]){
  const scene=new T.Scene(),p=new T.Vector3(),fx=letterFlock(T,scene,V2.senba)
  const mesh=scene.children[0],s=senbaStart(),target={X:3,Y:3,cb:{h:.8},g:{position:new T.Vector3(3,0,-3)}}
  let count=0
  const world={enemies:()=>[target],dist:()=>4,alive:()=>true,launch(k){
    fx.launch(k,p)
    assert.equal(k.i,count++)
    assert.ok(Math.abs(Math.hypot(k.sx,k.sz)-1.31)<1e-6)
  },hit(){},damage:()=>1,poise(){},burst(){},distTo:()=>0}
  fx.frame(p,0,null,-.1);assert.ok(mesh.visible)
  fx.frame(p,0,null,null);assert.ok(!mesh.visible)
  for(let i=0;i<9*fps;i++){
    senbaStep(s,1/fps,world);fx.frame(p,0,s)
    if(s.t>.52&&s.t<.88)assert.equal(mesh.geometry.drawRange.count,36*(paper.bird.length+2*paper.wing.length))
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite))
  }
  assert.equal(count,12);assert.ok(!mesh.visible)
  fx.dispose();assert.equal(scene.children.length,0)
 }
})
test('遠端只接同一輪，離線清場',async()=>{
 const {peerLetters}=await import('../render/fx_senba.mjs')
 const actor={g:new T.Group(),f:0},peers=new Map([[5,actor]])
 const scene=new T.Scene(),remote=peerLetters(T,scene,V2.senba,()=>peers)
 remote.read(5,1,0,0);remote.read(5,1,0,0);remote.step(.61)
 assert.equal(scene.children.length,1)
 const mesh=scene.children[0],n=mesh.geometry.drawRange.count
 remote.read(5,2,1,[100,0,0]);remote.read(5,1,2,[99999,0,0]);remote.step(.4)
 assert.equal(mesh.geometry.drawRange.count,n)
 remote.read(5,1,1,[100,0,0]);remote.step(.4)
 assert.equal(mesh.geometry.drawRange.count,n*11/12)
 peers.clear();remote.step(.01);assert.equal(scene.children.length,0)
})
