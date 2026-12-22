import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import T from 'three'
import * as marsh from '../../game/marsh_motion.mjs'
import {createProps,fishing} from '../../game/act2_props.mjs'

const data=JSON.parse(readFileSync(new URL('../../../g/marsh_moves.json',import.meta.url)))
const context=()=>({
  THREE:T,scene:new T.Scene(),gridH:()=>0,
  mdl:async()=>new T.Mesh(new T.BoxGeometry()),
  waterAt:x=>x>606.5?3.29:-1e9
})
test('07 三潮跨岸不可追隨水域外的無效高度，落地速度歸零',async()=>{
  for(const tide of [2.152,2.785,3.291]){
    const ctx=context()
    ctx.waterAt=x=>x>606.5?tide:-1e9
    ctx.gridH=x=>3.427-1.02*(x-605)
    const b=await fishing(ctx)
    b.pose(2)
    let last=b.board.position.y,speed=0
    for(let i=1;i<=46;i++){
      b.pose(2+1.38*i/60)
      const h=b.board.position.y,v=(h-last)*60
      assert.ok(Math.abs(v)<5&&Math.abs(v-speed)<.65,'第 '+i+' 格垂直速度 '+v)
      last=h;speed=v
    }
    assert.ok(Math.abs(last-3.415)<1e-6)
    assert.equal(speed,0)
  }
})
test('07 拋出兩端連續、命中後即使晚一輪同步也不縮回、三拉後不殘留',async()=>{
  const ctx=context(),p=createProps(ctx)
  p.sync({quest:'07',step:2})
  await new Promise(r=>setImmediate(r))
  const hook=ctx.scene.children[0].children[0],rod={on:true,tip:new T.Vector3(7,4,-175),cast:-1}
  const wire=new T.Line(new T.BufferGeometry().setFromPoints(Array.from({length:13},()=>new T.Vector3())))
  const last=new T.Vector3(),point=new T.Vector3()
  p.tick(0,rod,wire,false)
  last.copy(hook.position)
  for(let i=0;i<=90;i++){
    rod.cast=i/60
    // 模擬舊地圖先寫了一條拋線。最後必須由模組依鉤眼重建。
    const pos=wire.geometry.attributes.position
    pos.setXYZ(12,rod.tip.x,rod.tip.y,rod.tip.z)
    if(i===87)p.sync({quest:'07',step:3,count:0})
    p.tick(1/60,rod,wire,i<72)
    if(i===0||i>=58)assert.ok(last.distanceTo(hook.position)<1e-6)
    assert.ok(point.fromBufferAttribute(pos,12).distanceTo(hook.position)<.00002)
    last.copy(hook.position)
  }
  for(let count=1;count<=3;count++){
    p.sync({quest:'07',step:count===3?4:3,count})
    for(let i=0;i<45;i++)p.tick(1/60,rod,wire,false)
  }
  assert.ok(!hook.visible&&!wire.visible)
  p.dispose()
})
test('09 真實出水軌在 2 秒後保持，跨越末幀、重播及回收',()=>{
  const ctx=context()
  ctx.THREE={...T,SkeletonUtils:{clone:g=>g.clone()}}
  ctx.gridH=x=>x>=672?4:1
  const g=new T.Group(),root=new T.Group(),bone=new T.Bone()
  bone.name='neck1';root.add(bone);g.add(root)
  const clip=T.AnimationClip.parse(data.emerge)
  clip.tracks=clip.tracks.filter(t=>t.name.startsWith('neck1.'))
  assert.ok(clip.tracks.length)
  const actor=marsh.riseActor(ctx,{g,acts:{emerge:{getClip:()=>clip}}})
  const neck=ctx.scene.children[0].getObjectByName('neck1')
  const start=neck.position.clone()
  actor.sample(2)
  const last=neck.position.clone(),q=neck.quaternion.clone()
  assert.ok(start.distanceTo(last)>.001)
  for(const t of [2+1/60,2.1,2.19,1.96,2.01,2.18]){
    actor.sample(t)
    if(t>=2){assert.ok(last.equals(neck.position));assert.ok(q.equals(neck.quaternion))}
  }
  actor.sample(2.2)
  assert.equal(ctx.scene.children.length,0)
})
const moves={
 boar_charge:{clip:'boar_charge',off:.2,wind:.78,strike:.6,recover:1.05},
 boar_spin:{clip:'boar_spin',off:.2,wind:.5,strike:.3,recover:.6,at:.14,r:4.3,shape:'circle'},
 boar_kick:{clip:'boar_kick',off:.2,wind:.4,strike:.2,recover:.5,at:.08,r:4.4,dir:Math.PI,arc:.8}
}
test('09 後半圓只判後方，含近身、半徑邊界、轉向與同一刀防重入',()=>{
  const ctx=context()
  const api=marsh.marshCombat(ctx,{moves})
  assert.equal(moves.boar_spin.shape,'circle')
  assert.equal(api.moves.boar_spin.shape,'cone')
  for(const angle of [0,Math.PI/2,Math.PI,-.65]){
    for(const r of [.2,3,5.329,5.331]){
      for(const offset of [0,Math.PI/2,-Math.PI/2,Math.PI,2,-2]){
        const cb={st:'strike',mv:'boar_spin',t:.14,body:1.36,moves:api.moves}
        const m={X:705,Y:678,head:angle,cb}
        const a={X:m.X+Math.sin(angle+offset)*r,Y:m.Y+Math.cos(angle+offset)*r}
        let hits=0
        for(let i=0;i<2;i++)api.resolveSweep(m,a,()=>hits++)
        assert.equal(hits,+(r<5.33&&Math.abs(offset)>Math.PI/2))
        assert.equal(!!cb.miss,!hits)
      }
    }
  }
})
for(const hp of [1,.34])for(const key of Object.keys(moves)){
  test('09 '+key+' 血量 '+hp+'，預備、命中、收招與地面弧線一致',()=>{
    const ctx=context(),M=moves[key],wind=Math.max(.4,M.wind*(hp<.35?.72:1))
    const clip=marsh.movesFor(T,data,moves)[key]
    const root=new T.Group()
    root.name='root'
    clip.tracks=clip.tracks.filter(t=>t.name==='root.position')
    const mix=new T.AnimationMixer(root),a=mix.clipAction(clip)
    a.reset().setLoop(T.LoopOnce,1).play()
    a.clampWhenFinished=true;a.time=M.off;a.timeScale=hp<.35?1/.72:1
    const api=marsh.marshCombat(ctx,{moves},mix,{[key]:a})
    const c={st:'wind',t:0,mv:key,wind,body:1.36,moves:api.moves}
    const m={X:705,Y:678,head:.5,cb:c}
    const step=(dt,expected)=>{
      mix.update(dt)
      api.sync(m,dt)
      assert.ok(Math.abs(a.time-M.off-expected)<1e-6)
      const pos=clip.tracks[0].createInterpolant().evaluate(M.off+expected)
      assert.ok(root.position.distanceTo(new T.Vector3().fromArray(pos))<1e-5)
    }
    for(let i=0;i/60<wind;i++){c.t=i/60;step(i?1/60:0,M.wind*c.t/wind)}
    c.st='strike';c.t=0;a.timeScale=1
    step(1/60,M.wind)
    for(let i=1;i<=Math.round(M.strike*60);i++){
      c.t=i/60
      c.hitDone=c.t>=M.at
      step(1/60,M.wind+(c.hitDone&&i===Math.ceil(M.at*60)?M.at:c.t))
      if(!c.hitDone)assert.equal(ctx.scene.children.length,0)
      else{
        const arc=ctx.scene.children[0]
        assert.ok(arc.visible&&arc.geometry.attributes.position.version===1)
        const p=arc.geometry.attributes.position
        for(let j=1;j<p.count;j+=2){
          const x=p.getX(j)-105,y=-128-p.getZ(j)
          assert.ok(Math.abs(Math.hypot(x,y)-M.r-1.03)<.00003)
          assert.ok(x*Math.sin(.5)+y*Math.cos(.5)<.00003)
        }
      }
    }
    c.st='recover';c.t=.31;step(.31,M.wind+M.strike+.31)
    assert.ok(!ctx.scene.children[0]?.visible)
    api.dispose();assert.equal(ctx.scene.children.length,0)
  })
}

test('09 近中遠三種衝撞接觸時刻，顎當格閉合，下一次突進重新張嘴',()=>{
  const clip=marsh.movesFor(T,data,moves).boar_charge
  clip.tracks=clip.tracks.filter(t=>t.name.startsWith('marshSkin.'))
  const root=new T.Group(),skin=new T.Mesh()
  skin.name='marshSkin'
  skin.morphTargetInfluences=[0]
  skin.morphTargetDictionary={}
  root.add(skin)
  const mix=new T.AnimationMixer(root),a=mix.clipAction(clip).play()
  const api=marsh.marshCombat(context(),{moves},mix,{boar_charge:a})
  for(const wind of [.78,.78*.72])for(const at of [.08,.30,.55]){
    const cb={mv:'boar_charge',st:'wind',wind,t:0}
    api.sync({cb},0)
    cb.st='strike'
    for(let i=0;i<=36;i++){
      cb.t=i/60
      cb.hitDone=cb.t>=at
      api.sync({cb},1/60)
      if(cb.hitDone)assert.equal(skin.morphTargetInfluences[0],0)
      else assert.ok(skin.morphTargetInfluences[0]>.15)
    }
  }
})

test('09 實際選招：後方可抽到甩尾與後蹬，正面不出甩尾',()=>{
  const source=readFileSync(new URL('../../combat/combat.js',import.meta.url),'utf8')
  const selection=source.slice(source.indexOf('const moveOptions=[]'),source.indexOf('function placeTel('))
  let seed=355
  const math=Object.create(Math)
  math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const choose=Function('Math','ang',selection+';return chooseMove')(math,a=>Math.atan2(Math.sin(a),Math.cos(a)))
  const cb={moves:marsh.marshMoves({
    boar_spin:{...moves.boar_spin,min:0,max:4.3},
    boar_kick:{...moves.boar_kick,min:0,max:4.5,shape:'cone',behind:1}
  }),mcd:{}}
  const m={X:0,Y:0,head:0,cb}
  let spin=0
  for(let i=0;i<4000;i++){
    cb.aimKey=null
    if(choose(m,2,{X:0,Y:-2})==='boar_spin')spin++
    assert.equal(choose(m,2,{X:0,Y:2}),null)
  }
  assert.ok(spin>1800&&spin<2200)
})

test('精準格擋保留原色，共用受擊亮邊在停格的第七格退完',()=>{
  const src=readFileSync(new URL('../../combat/combat.js',import.meta.url),'utf8')
  const code=src.slice(src.indexOf('const FTONE='),src.indexOf('// ---------- 野獸碰撞'))+
    src.slice(src.indexOf('function cbTime(dt)'),src.indexOf('let shakeAge='))
  const mat=new T.MeshStandardMaterial({emissive:0x211111}),base=mat.emissive.clone()
  const cb={flash:.75,mats:[mat],ftone:2}
  const {step,flash}=Function('THREE','MOBS','CB','motion',code+
    ';installMobRim(MOBS[0].cb);return {step:cbTime,flash:mobFlash}')(T,[{cb}],{hs:.13},null)
  const shader={uniforms:{},fragmentShader:T.ShaderLib.standard.fragmentShader}
  mat.onBeforeCompile(shader)
  assert.ok(shader.fragmentShader.includes('edge*edge'))
  flash({cb},0)
  assert.ok(shader.uniforms.mobRim.value.x>0)
  for(let k=0;k<7;k++)assert.ok(step(1/60)<.002)
  assert.equal(cb.rim.length(),0)
  assert.ok(base.equals(mat.emissive))
})

test('09 泥草只在後蹬命中格從左右後掌各噴一次，兩側向外擴，再次命中前會回收',()=>{
  const ctx=context(),root=new T.Group(),mix=new T.AnimationMixer(root)
  for(const s of [1,-1]){
    const foot=new T.Bone()
    foot.name=s===1?'rearFootL':'rearFootR'
    foot.position.set(105-s*.55,.4,-127.5)
    root.add(foot)
  }
  const cb={mv:'boar_kick',st:'strike',t:.08,hitDone:true,body:1.36}
  const api=marsh.marshCombat(ctx,{moves},mix,{boar_kick:{}})
  const m={X:705,Y:678,head:0,cb}
  api.sync(m,1/60)
  const spray=ctx.scene.children[1],pos=spray.geometry.attributes.position
  assert.equal(pos.count,252)
  for(const i of [0,3]){
    assert.ok(Math.abs((pos.getX(i)+pos.getX(i+1))/2-(i?105.55:104.45))<1e-4)
    assert.ok(Math.abs(pos.getY(i)-.4)<1e-4)
  }
  api.sync(m,.1)
  assert.equal(pos.version,2)
  assert.ok(pos.getX(0)<104.45&&pos.getX(3)>105.55)
  assert.ok(pos.getZ(0)>-127.5&&pos.getZ(3)>-127.5)
  assert.ok(pos.getZ(109)>-126)
  api.sync(m,.27)
  assert.equal(spray.visible,false)
  api.dispose()
  assert.equal(ctx.scene.children.length,0)
})

test('精準格擋只減弱中心兩層，普通、低畫質保留 36／18 枚碎光',async()=>{
  const {createFX}=await import('../../render/fx.mjs')
  for(const low of [false,true]){
    const fx=createFX(T,new T.Scene(),{},{low})
    fx.feedback('parry',new T.Vector3())
    fx.update(.001,0,0,new T.Object3D())
    const g=fx.group.children.find(o=>o.visible&&o.geometry?.attributes.pose)?.geometry
    assert.equal(g.instanceCount,low?20:38)
    const {tint,pose}=g.attributes
    for(let i=0;i<g.instanceCount;i++){
      assert.equal(pose.getW(i),i<2?1:0)
      if(i<2)assert.ok(Math.abs(tint.getW(i)-(i?.42:.68))<.01)
      else assert.equal(tint.getW(i),1)
    }
    fx.dispose()
  }
})
