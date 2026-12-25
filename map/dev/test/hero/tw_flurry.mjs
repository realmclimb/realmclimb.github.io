// node dev/test/hero/tw_flurry.mjs [cross.mjs 的輸出目錄]
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { READY, clipsOf } from '../../game/skill_cast020.mjs'
import { NEW } from '../../game/skill_rules.mjs'
import { tracks } from '../../animation/weapon_tracks.mjs'
import { flurryExit } from '../../animation/tw_flurry_exit.mjs'
import { judge, skillRows, report, BONES } from './arm_natural.mjs'
const T = createRequire(import.meta.url)('three')
const json = p => JSON.parse(readFileSync(new URL('../../../'+p, import.meta.url)))
const data = json('c/tw_flurry.json'), skill = NEW.twFlurry
const G = { ...READY.twCross, clip: 'TW_FLURRY' }
const base = { m: json('cc/base_m.json'), f: json('cc/base_f.json') }
// 與 skill_audit 相同的正式骨架、握點和過線量法，尚未登錄 READY。
function skeleton(sex) {
  const J = base[sex],
    nodes = J.nodes.map((n, i) => {
      const o = new T.Bone()
      o.name = (n.name || 'n' + i).replace(':', '')
      o.isBone = /^mixamorig/.test(o.name)
      if (n.translation) o.position.fromArray(n.translation)
      if (n.rotation) o.quaternion.fromArray(n.rotation)
      if (n.scale) o.scale.fromArray(n.scale)
      if (n.matrix) new T.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale)
      return o
    })
  J.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])))
  const hero = new T.Group(),
    root = new T.Group()
  hero.add(root)
  nodes.filter((o) => !o.parent).forEach((o) => root.add(o))
  return { hero, root, get: (n) => root.getObjectByName('mixamorig' + n) }
}

// 在角色座標中套用正式握點、握向與左右刃偏移，避免把手腕方向當成劍尖。
function player(sex) {
  const S = skeleton(sex),
    mix = new T.AnimationMixer(S.root)
  const clip = clipsOf(T, data, S.root, S.hero, sex).find((c) => c.name === G.clip)
  const action = mix.clipAction(clip).setLoop(T.LoopOnce, 1).play()
  action.clampWhenFinished = true
  const track = tracks[skill.wp + sex]
  const blades = G.gear.map((name, i) => {
    const grip = track.grip[i],
      hand = S.get(track.hand[i] === 'L' ? 'LeftHand' : 'RightHand')
    const local = new T.Vector3((i ? -1 : 1) * (G.bend || 0), 0, G.tip)
      .applyQuaternion(new T.Quaternion().fromArray(grip, 3).normalize())
      .add(new T.Vector3().fromArray(grip))
    return () =>
      local.clone().applyQuaternion(hand.getWorldQuaternion(new T.Quaternion())).add(hand.getWorldPosition(new T.Vector3()))
  })
  return (t) => {
    action.time = Math.min(clip.duration - 1e-7, t)
    mix.update(0)
    S.hero.updateMatrixWorld(true)
    return blades.map((get) => get())
  }
}
function crossings(before, after) {
  return after.flatMap((v, i) => {
    const u = before[i]
    if (u.x < 0 === v.x < 0) return []
    const k = u.x / (u.x - v.x)
    return u.z + (v.z - u.z) * k > 0 ? [{ i, k }] : []
  })
}
function precise(sample, duration) {
  const events = [],
    n = Math.ceil(duration * 600)
  let prev = sample(0)
  for (let j = 1; j <= n; j++) {
    const tips = sample(j / 600)
    for (const { i, k } of crossings(prev, tips)) events.push({ blade: G.gear[i], t: (j - 1 + k) / 600 })
    prev = tips
  }
  return events
}
for (const sex of 'mf') {
  const fire = precise(player(sex), skill.cast)
  const tests = await judge(skillRows(G.clip,sex,data), sex)
  console.log(sex, report(tests.filter(t=>t.bad.length)))
  assert.ok(tests.every(t=>!t.bad.length))
  for (let i=0; i<skill.n; i++) {
    const t = skill.at+i*skill.gap
    const hit = fire.filter(x=>x.blade===G.gear[i%2] && Math.abs(x.t-t)*60 < .5)
    assert.equal(hit.length,1)
    console.log(i+1,(hit[0].t*60).toFixed(3))
  }
}

// 每一個可取消格都從當下姿勢接到實際雙刀 Dodge_Forward 起手。
const dir = process.argv[2]
if (dir) for (const sex of 'mf') {
  const { names, res } = JSON.parse(readFileSync(dir+'/tw'+sex+'.json'))
  const frames = res.find(r=>r.from==='架勢' && r.to==='Dodge_Forward').F
  const dodge = frames.map(({W}) => {
    const world = Object.fromEntries(names.map((name,i)=>[name,new T.Matrix4().fromArray(W[i])]))
    const local = {}
    for (const s of ['Left','Right']) {
      let p = 'Spine2'
      for (const name of BONES) {
        local[s+name] = p
        p = s+name
      }
      Object.assign(local,{[s+'UpLeg']:'Hips',[s+'Leg']:s+'UpLeg',[s+'Foot']:s+'Leg'})
    }
    Object.assign(local,{Spine:'Hips',Spine1:'Spine',Spine2:'Spine1',Neck:'Spine2',Head:'Neck'})
    return data.parts.map(b=>{
      const M = local[b] ? world[local[b]].clone().invert().multiply(world[b]) : world[b]
      return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().extractRotation(M)).normalize()
    }).concat(new T.Vector3().setFromMatrixPosition(world.Hips))
  })
  const C=data.clips[G.clip][sex], rows=[], out=[]
  const arms=['Left','Right'].flatMap(s=>BONES.map(b=>s+b))
  for(let i=0;i<skill.cast*60;i++) {
    const bones=Object.fromEntries(data.parts.map((b,j)=>[b,{quaternion:new T.Quaternion().fromArray(C.rot[j],4*i).normalize()}]))
    bones.Hips.position = new T.Vector3().fromArray(C.hips,3*i).multiplyScalar(.0001)
    const exit=flurryExit(bones,data.parts)
    const sample=()=>arms.flatMap(b=>bones[b].quaternion.toArray())
    const path=[sample()], take=[]
    for(let j=1;j<=6;j++) {
      data.parts.forEach((b,k)=>bones[b].quaternion.copy(dodge[j][k]))
      bones.Hips.position.copy(dodge[j].at(-1))
      assert.equal(exit(j/60), j<6)
      path.push(sample())
      take.push([bones.Hips.position.toArray(),data.parts.map(b=>bones[b].quaternion.toArray())])
    }
    // 倒著走回切出點，讓兩條路徑之間也只相隔亂舞的一格。
    rows.push(...path,...path.slice(0,-1).reverse())
    out.push(take)
  }
  writeFileSync(dir+'/exit'+sex+'.json',JSON.stringify(out))
  const tests=await judge(rows,sex)
  console.log(sex,'翻滾',report(tests.filter(t=>t.bad.length)))
  if(tests.some(t=>t.bad.length)) process.exitCode=1
}
