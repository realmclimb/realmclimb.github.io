import {PerformanceObserver} from 'node:perf_hooks'
const peaks=[],gc=[]
const obs=new PerformanceObserver(list=>gc.push(...list.getEntries()))
if(process.env.PROFILE)obs.observe({entryTypes:['gc']})
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import * as R from './skill_rules.mjs'
import { attachCleave, attachClip, attachLunge, attachWave, READY as allReady, clipsOf, createCaster, receiver } from './skill_cast020.mjs'
const T = createRequire(import.meta.url)('three')
const data = JSON.parse(readFileSync(new URL('../../c/skill020.json', import.meta.url)))
attachCleave(data,JSON.parse(readFileSync(new URL('../../c/gs_cleave.json',import.meta.url))))
attachClip(data,JSON.parse(readFileSync(new URL('../../c/gs_sky.json',import.meta.url))),'GS_SKY')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/tw_back.json',import.meta.url))),'TW_BACK')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/st_ice.json',import.meta.url))),'ST_ICE')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/st_nova.json',import.meta.url))),'ST_NOVA')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/bo_bind.json',import.meta.url))),'BO_BIND')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/bo_charge.json',import.meta.url))),'BO_CHARGE')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/bo_eagle.json',import.meta.url))),'BO_EAGLE')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/bo_hop.json',import.meta.url))),'BO_HOP')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/bo_pierce.json',import.meta.url))),'BO_PIERCE')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/bo_quick.json',import.meta.url))),'BO_QUICK')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/bo_rain.json',import.meta.url))),'BO_RAIN')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/bo_triple.json',import.meta.url))),'BO_TRIPLE')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/st_chain.json',import.meta.url))),'ST_CHAIN')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/st_bloom.json',import.meta.url))),'ST_BLOOM')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/st_thunder.json',import.meta.url))),'ST_THUNDER')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/st_meteor.json',import.meta.url))),'ST_METEOR')
attachWave(data,JSON.parse(readFileSync(new URL('../../c/gs_wave.json',import.meta.url))))
attachLunge(data,JSON.parse(readFileSync(new URL('../../c/gs_lunge.json',import.meta.url))))
Object.assign(data.clips, JSON.parse(readFileSync(new URL('../../c/tw_flurry.json', import.meta.url))).clips)
const READY = process.env.ORIGINAL12 ? Object.fromEntries(Object.entries(allReady).filter(([id])=>!id.startsWith('bow')&&!['gsSever','gsSky','twBack','iceSpear'].includes(id))) : allReady
const base = Object.fromEntries(['m', 'f'].map((s) => [s, JSON.parse(readFileSync(new URL(`../../cc/base_${s}.json`, import.meta.url)))]))

// 只要骨頭：從創角底模的描述檔取骨架
function skeleton(sex) {
  const J = base[sex], nodes = J.nodes.map((n, i) => { const o = new T.Bone(); o.name = (n.name || 'n' + i).replace(':', ''); o.isBone = /^mixamorig/.test(o.name); if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale); if (n.matrix) new T.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale); return o })
  J.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])))
  const hero = new T.Group(), root = new T.Group(); hero.add(root)
  nodes.filter((o) => !o.parent).forEach((o) => root.add(o))
  return { hero, root, get: (n) => root.getObjectByName('mixamorig' + n) }
}
function world(hand = 'gs', extra = {}) {
  const S = skeleton('m'), acts = {}, CB = { skCd: {}, gcd: 0, mp: 100, target: null, cast: null, engagedT: 0 }, foe = { X: 0, Y: 2, head: 0, cb: { hp: 1e4, body: 0.5, st: 'chase' } }
  const host = { T, scene: new T.Scene(), P: { X: 0, Y: 0, head: 0 }, CB, hero: () => S.hero, root: () => S.root, sex: () => 'm', mixer: () => (S.mix ||= new T.AnimationMixer(S.root)), acts: () => acts, D: () => ({ atkSpeed: 1 }), hand: () => hand, tier: () => 1, aim: () => 0, enemies: () => [foe], can: () => true, draw: () => false, cooldown: (s) => s,
    done(){}, say(){}, name(){}, stop(){}, shake(){}, sfx(){}, height:()=>0, rocks:null, ...extra }
  return { host, CB, acts, foe, C: createCaster(host, data) }
}
const body3 = (w) => { // 一塊綁在骨頭上的皮當本體，武器節點在 equip 加入
  const bone = w.host.root().getObjectByName('mixamorigSpine2'), g = new T.BoxGeometry(0.4, 1, 0.3, 6, 6, 6), n = g.attributes.position.count; g.setAttribute('skinIndex', new T.Uint16BufferAttribute(new Uint16Array(n * 4), 4)); const sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) sw[4 * i] = 1; g.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4))
  const m = new T.SkinnedMesh(g, new T.MeshStandardMaterial()); w.host.root().add(m); w.host.hero().updateMatrixWorld(true); m.bind(new T.Skeleton([bone]));
}
// node --expose-gc dev/game/skill_perf020.mjs [畫質索引] [日0夜1] [輪數]
// 重用施放測試的骨架與簡化蒙皮。合計本機及五個遠端，不含 GPU、地圖與網路傳輸。
function sample(tier,night){
 const dt=1/60,scene=new T.Scene(), peers=[], startMax={},max={}, where={}, after={}, rounds=[]
 let now=1000,hand,active
 const lit={dir:new T.Vector3(.5,1,.25),sun:new T.Color(1,.91,.83),ambient:new T.Color(.4,.45,.53)}
 const w=world('gs',{light:()=>lit,scene,grade:()=>tier,night:()=>night,hand:()=>hand,
  hitPoint:m=>new T.Vector3(m.X,1,-m.Y),
  hit(m,d,S,h,later){const f=()=>w.C.contact(m,1,h.id);if(later)later(f);else f()},
  move(d){this.P.Y+=d},
  hold(n,t){
   const a=w.acts[n]
   if(a!==active){active?.stop();active=a;a.reset().play();a.timeScale=0}
   a.time=t
  },
  visual(...e){for(const r of peers)recv(r,[1,'v20',...e],mobs);return true}
 })
 const mobs=[2,4,6,8].map((Y,id)=>({...w.foe,Y,net:{id,gen:1},g:new T.Group()}))
 w.host.enemies=()=>mobs
 const recv=receiver(w.host,data,()=>now)
 function equip(root,hero){
  body3({host:{root:()=>root,hero:()=>hero}})
  for(const name of new Set(Object.values(READY).flatMap(g=>g.gear))){
   const o=new T.Group();o.name=name
   root.getObjectByName('mixamorig'+(name.includes('left')?'Left':'Right')+'Hand').add(o)
  }
  scene.add(hero)
 }
 equip(w.host.root(),w.host.hero())
 for(let i=1;i<=5;i++){
  const sex=i%2?'f':'m',{root,hero}=skeleton(sex)
  equip(root,hero)
  peers.push({root,g:hero,mix:new T.AnimationMixer(root),sex,x:i*.35,y:0,f:0,anim:{},peer:i})
 }
 function frame(){
  w.C.tick(dt);if(w.CB.cast)w.C.step(dt)
  w.host.hero().position.z=-w.host.P.Y
  w.host.mixer().update(dt);w.C.late()
  for(const r of peers){
   r.g.position.set(r.x,0,-w.host.P.Y);r.y=w.host.P.Y
   if(r.show20&&!r.show20.pose(now)){if(r.show20.retire)r.show20.retire();else r.show20.dispose();r.show20=null}
   r.mix.update(dt);r.show20?.draw(dt)
  }
  scene.updateMatrixWorld();now+=1000*dt
 }
 // 角色進入可視範圍後，模擬遊戲每格最多準備一人一招。舊版沒有 prepare。
 hand=R.NEW[Object.keys(READY)[0]].wp
 for(const r of peers)r.armIn=hand
 if(!process.env.COLD)for(let i=0;i<40;i++){peers.some(r=>recv.prepare?.(r));frame()}
 for(let j=0;j<Number(process.argv[4]||4);j++){
  for(const [id,g] of Object.entries(READY)){
   hand=R.NEW[id].wp
   Object.assign(w.CB,{mp:999,gcd:0,skCd:{},target:mobs[0]})
   w.host.P.Y=0
   for(const r of peers){r.armIn=hand;r.y=0}
   const frames=Math.max(65,Math.ceil((R.NEW[id].cast+(R.NEW[id].hold?.max||0)+.1)*60))
   for(let i=0;i<frames;i++){
    const cpu=(process.env.CPU || process.env.PROFILE) && process.threadCpuUsage()
    const start=performance.now()
    if(!i){assert.ok(w.C.cast(id),id);assert.ok(peers.every(r=>r.show20?.id===id))}
    frame()
    const elapsed=performance.now()-start
    if(cpu && elapsed>16){
     const u=process.threadCpuUsage(cpu)
     if(process.env.PROFILE)peaks.push({tier,night,id,j:j+1,i,start,elapsed,cpu:(u.user+u.system)/1000});else console.error(tier,night,id,j+1,i,elapsed.toFixed(2),((u.user+u.system)/1000).toFixed(2))
    }
    if(!i)startMax[id]=Math.max(startMax[id]||0,elapsed)
    if(!max[id]||elapsed>max[id]){max[id]=elapsed;where[id]=[j+1,i]}
    if(i)after[id]=Math.max(elapsed,after[id]||0)
   }
   assert.equal(w.CB.cast,null)
  }
  for(let i=0;i<360;i++)frame()
  const mats=new Set();let lights=0
  scene.traverse(o=>{if(o.isLight)lights++;if(o.material)for(const m of [].concat(o.material))mats.add(m)})
  assert.ok(peers.every(r=>!r.show20))
  global.gc();global.gc()
  const m=process.memoryUsage()
  rounds.push([mats.size,lights,...[m.heapUsed,m.arrayBuffers].map(n=>+(n/1048576).toFixed(2))])
 }
 console.log(JSON.stringify({tier,night,startMax,max,where,after,rounds}))
}
for(const t of process.argv[2]?[+process.argv[2]]:[0,1,2,3,4])
 for(const n of process.argv[3]?[+process.argv[3]]:[0,1])sample(t,n)

if(process.env.PROFILE)setImmediate(()=>{
 gc.push(...obs.takeRecords())
 obs.disconnect()
 for(const p of peaks){
  p.gc=gc.reduce((sum,g)=>sum+Math.max(0,Math.min(p.start+p.elapsed,g.startTime+g.duration)-Math.max(p.start,g.startTime)),0)
  console.error(JSON.stringify(p))
 }
})
