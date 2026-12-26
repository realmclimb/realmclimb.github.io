// 崩山斬、交叉斬的施放接線與動作片段。執行：cd map && node --test dev/game/skill_cast020.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import * as R from './skill_rules.mjs'
import { MOTION, timesOf } from './skill_motion.mjs'
import { attachCleave, attachClip, attachLunge, attachWave, READY, SOUNDS, clipsOf, createCaster, receiver } from './skill_cast020.mjs'
import { tracks } from '../animation/weapon_tracks.mjs'

const T = createRequire(import.meta.url)('three')
const data = JSON.parse(readFileSync(new URL('../../c/skill020.json', import.meta.url)))
attachCleave(data,JSON.parse(readFileSync(new URL('../../c/gs_cleave.json',import.meta.url))))
attachClip(data,JSON.parse(readFileSync(new URL('../../c/gs_sky.json',import.meta.url))),'GS_SKY')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/tw_whirl.json',import.meta.url))),'TW_WHIRL')
attachClip(data,JSON.parse(readFileSync(new URL('../../c/tw_sunder.json',import.meta.url))),'TW_SUNDER')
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
const base = Object.fromEntries(['m', 'f'].map((s) => [s, JSON.parse(readFileSync(new URL(`../../cc/base_${s}.json`, import.meta.url)))]))

// 只要骨頭：從創角底模的描述檔取骨架
function skeleton(sex) {
  const J = base[sex], nodes = J.nodes.map((n, i) => { const o = new T.Bone(); o.name = (n.name || 'n' + i).replace(':', ''); o.isBone = /^mixamorig/.test(o.name); if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale); if (n.matrix) new T.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale); return o })
  J.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])))
  const hero = new T.Group(), root = new T.Group(); hero.add(root)
  nodes.filter((o) => !o.parent).forEach((o) => root.add(o))
  return { hero, root, get: (n) => root.getObjectByName('mixamorig' + n) }
}
// 逐格擺出來，回傳每格各骨頭的世界座標與朝向
function play(name, sex) {
  const S = skeleton(sex), clip = clipsOf(T, data, S.root, S.hero, sex).find((c) => c.name === name), mix = new T.AnimationMixer(S.root), a = mix.clipAction(clip); a.play(); a.setLoop(T.LoopOnce); a.clampWhenFinished = true
  const frames = [], n = Math.round(clip.duration * 60)
  for (let i = 0; i <= n; i++) { a.time = Math.min(clip.duration - 1e-4, i / 60); mix.update(0); S.hero.updateMatrixWorld(true); frames.push(Object.fromEntries(data.parts.map((b) => { const o = S.get(b), p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(); o.matrixWorld.decompose(p, q, s); return [b, { p, q }] }))) }
  return { clip, frames }
}
const axis = (f, b, x = 0, y = 0, z = 1) => new T.Vector3(x, y, z).applyQuaternion(f[b].q)

test('每一招男女都有片段，長度蓋過出招時間，名稱和接點清單相同', () => {
  for (const [id, G] of Object.entries(READY)) {
    assert.equal(G.clip, MOTION[id].clip)
    for (const sex of 'mf') { const C = data.clips[G.clip][sex]; assert.ok(C.dur >= R.NEW[id].cast + 0.15); assert.equal(C.hips.length / 3, Math.round(C.dur * 60) + 1); assert.equal(C.rot.length, data.parts.length); for (const r of C.rot) assert.equal(r.length / 4, C.hips.length / 3) }
  }
})

test('崩山斬：命中那一格劍已經劈到前下方，之前舉過頭，最快的一格不超過 50 度', () => {
  for (const sex of 'mf') {
    const { frames } = play('GS_CRAG', sex), hit = Math.round(timesOf('gsCrag').hits[0] * 60), el = (i) => (Math.asin(axis(frames[i], 'RightHand').y) * 180) / Math.PI
    assert.ok(el(hit) < -6 && el(hit) > -30, `${sex} 命中時劍的仰角 ${el(hit).toFixed(1)}`)
    assert.ok(el(25) > 35 && axis(frames[25], 'RightHand').z < 0, `${sex} 舉劍時指向後上方`)
    let most = 0; for (let i = 1; i < frames.length; i++) most = Math.max(most, (frames[i].RightHand.q.angleTo(frames[i - 1].RightHand.q) * 180) / Math.PI)
    assert.ok(most <= 50, `${sex} 單格 ${most.toFixed(1)} 度`)
  }
})

test('雙手劍各招：左掌全程握在柄上（離柄不超過 1.5 公分）', () => {
  for (const name of ['GS_CRAG', 'GS_SWEEP', 'GS_SEVER']) for (const sex of 'mf') for (const [i, f] of play(name, sex).frames.entries()) {
    const palm = (s, k) => new T.Vector3(0.046 * k, 0.084, -0.017).applyQuaternion(f[s + 'Hand'].q).add(f[s + 'Hand'].p), want = palm('Right', -1).addScaledVector(axis(f, 'RightHand'), -0.142)
    assert.ok(palm('Left', 1).distanceTo(want) < 0.015, `${name} ${sex} 第 ${i} 格差 ${(palm('Left', 1).distanceTo(want) * 1000).toFixed(0)} mm`)
  }
})

test('交叉斬：第一刀右手、第二刀左手，命中格刀都掃過正前方，一左一右交叉', () => {
  for (const sex of 'mf') {
    const { frames } = play('TW_CROSS', sex), [a, b] = timesOf('twCross').hits.map((t) => Math.round(t * 60)), side = (i, s) => frames[i][s + 'Hand'].p.x
    assert.ok(frames[a].RightHand.p.z > 0.25 && frames[b].LeftHand.p.z > 0.25, sex + ' 命中時手在身前')
    assert.ok(side(a - 4, 'Right') < side(a, 'Right') && side(a, 'Right') < side(a + 3, 'Right'), sex + ' 右刀由右往左')
    assert.ok(side(b - 4, 'Left') > side(b, 'Left') && side(b, 'Left') > side(b + 3, 'Left'), sex + ' 左刀由左往右')
  }
})
// 正式掛點上的刀尖（角色座標）：握點、握向、刀身彎度都照武器資料。看手的朝向會差好幾度
const tipOf = (id, sex, i, f) => { const g = tracks[R.NEW[id].wp + sex], q = g.grip[i], h = f[(g.hand[i] === 'L' ? 'Left' : 'Right') + 'Hand']; return new T.Vector3((i ? -1 : 1) * (READY[id].bend || 0), 0, READY[id].tip).applyQuaternion(new T.Quaternion().fromArray(q, 3).normalize()).add(new T.Vector3().fromArray(q)).applyQuaternion(h.q).add(h.p) }

test('裂甲：雙刀在命中格刺入，接著向兩側撕開',()=>{
  for(const sex of 'mf'){
    const {frames}=play('TW_SUNDER',sex)
    const tip=(i,f)=>tipOf('twSunder',sex,i,frames[f])
    const hit=Math.round(R.NEW.twSunder.at*60)
    for(const i of [0,1]){
      assert.ok(tip(i,hit).z>1 && tip(i,hit).z>tip(i,hit-4).z)
      assert.ok((i?1:-1)*tip(i,hit+6).x>.85)
    }
    assert.ok(Math.abs(tip(0,hit).x-tip(1,hit).x)<.3)
  }
})

test('交叉斬：兩把刀的刀尖過正前方的時刻，和各自的命中差不到半格', () => {
  for (const sex of 'mf') { const { frames } = play('TW_CROSS', sex); timesOf('twCross').hits.forEach((t, i) => { const x = frames.map((f) => tipOf('twCross', sex, i, f)).map((p) => [(i ? -1 : 1) * p.x, p.z]), n = Math.round(t * 60), k = [n - 1, n, n + 1].find((k) => x[k][0] < 0 && x[k + 1][0] >= 0 && x[k][1] > 0); assert.ok(k !== undefined, `${sex} 第 ${i} 刀`); const at = k - x[k][0] / (x[k + 1][0] - x[k][0]); assert.ok(Math.abs(at - t * 60) < 0.5, `${sex} 第 ${i} 刀第 ${at.toFixed(2)} 格，命中在 ${(t * 60).toFixed(2)}`) }) }
})

test('迴身橫掃：劍過正前方那一格對上命中時刻，整圈不倒退，劍身放平，單格不超過 50 度', () => {
  for (const sex of 'mf') {
    const { frames } = play('GS_SWEEP', sex), hit = timesOf('gsSweep').hits[0] * 60, dir = frames.map((f) => axis(f, 'RightHand')), tip = frames.map((f) => tipOf('gsSweep', sex, 0, f)), az = [Math.atan2(tip[0].x, tip[0].z)]
    for (let i = 1; i < tip.length; i++) { let d = Math.atan2(tip[i].x, tip[i].z) - az[i - 1]; d -= Math.round(d / 6.283185) * 6.283185; az.push(az[i - 1] + d) }
    const i = az.findIndex((a, n) => n > 12 && a > 0), at = i - 1 + -az[i - 1] / (az[i] - az[i - 1]); assert.ok(Math.abs(at - hit) < 0.3, `${sex} 劍尖第 ${at.toFixed(2)} 格過正前方，命中在 ${hit.toFixed(2)}`)
    for (let n = 13; n <= 39; n++) assert.ok(az[n] > az[n - 1], `${sex} 第 ${n} 格倒退`); assert.ok(az[39] - az[11] > 2 * Math.PI, `${sex} 只掃了 ${((az[39] - az[11]) * 57.3).toFixed(0)} 度`)
    for (let n = 15; n <= 33; n++) assert.ok(Math.abs(dir[n].y) < 0.17, `${sex} 第 ${n} 格劍身斜了`)
    for (let n = 1; n < frames.length; n++) { const v = (frames[n].RightHand.q.angleTo(frames[n - 1].RightHand.q) * 180) / Math.PI; assert.ok(v <= 50, `${sex} 第 ${n} 格 ${v.toFixed(1)} 度`) }
    // 左腳前掌是軸：人轉一圈，前掌只在原地轉。落腳點＝腳踝往腳尖方向；整段不離開原地 9 公分
    const ball = frames.map((f) => new T.Vector3(0, 0.11, 0).applyQuaternion(f.LeftFoot.q).add(f.LeftFoot.p)); for (const [n, b] of ball.entries()) assert.ok(Math.hypot(b.x - ball[0].x, b.z - ball[0].z) < 0.09, `${sex} 第 ${n} 格左前掌移開 ${(Math.hypot(b.x - ball[0].x, b.z - ball[0].z) * 100).toFixed(1)} 公分`)
    for (const b of ['LeftFoot', 'RightFoot', 'Hips']) assert.ok(frames.at(-1)[b].p.distanceTo(frames[0][b].p) < 0.01, `${sex} ${b} 要回到原位`)
  }
})

test('腳：踩住的時候不滑（腳踝水平位移每格 6 毫米內），離地才換位置', () => {
  for (const name of ['GS_CRAG', 'TW_CROSS']) for (const sex of 'mf') {
    const { frames } = play(name, sex), low = { L: Infinity, R: Infinity }
    for (const f of frames) for (const [s, b] of [['L', 'LeftFoot'], ['R', 'RightFoot']]) low[s] = Math.min(low[s], f[b].p.y)
    for (let i = 1; i < frames.length; i++) for (const [s, b] of [['L', 'LeftFoot'], ['R', 'RightFoot']]) { const p = frames[i - 1][b].p, q = frames[i][b].p; if (p.y - low[s] < 0.004 && q.y - low[s] < 0.004) assert.ok(Math.hypot(q.x - p.x, q.z - p.z) < 0.006, `${name} ${sex} ${b} 第 ${i} 格滑 ${(Math.hypot(q.x - p.x, q.z - p.z) * 1000).toFixed(1)} mm`) }
  }
})

// ---------- 接線 ----------
function world(hand = 'gs', extra = {}) {
  const S = skeleton('m'), log = [], acts = {}, CB = { skCd: {}, gcd: 0, mp: 100, target: null, cast: null, engagedT: 0 }, foe = { X: 0, Y: 2, head: 0, cb: { hp: 1e4, body: 0.5, st: 'chase' } }
  const host = { T, scene: new T.Scene(), P: { X: 0, Y: 0, head: 0 }, CB, hero: () => S.hero, root: () => S.root, sex: () => 'm', mixer: () => (S.mix ||= new T.AnimationMixer(S.root)), acts: () => acts, D: () => ({ atkSpeed: 1 }), hand: () => hand, tier: () => 1, aim: () => 0, enemies: () => [foe], can: () => true, draw: () => false, cooldown: (s) => s,
    hit: (m, dmg, N, h) => log.push(['hit', +CB.cast?.t.toFixed(3), +dmg.toFixed(2), h.i]), hold: (n, t) => log.push(['hold', n, t]), done: () => log.push(['done']), say: (t) => log.push(['say', t]), name() {}, stop() {}, shake() {}, sfx: (k) => log.push(['sfx', k]), height: () => 0, rocks: null, light: null, grade: () => 0, ...extra }
  return { host, log, CB, acts, foe, C: createCaster(host, data) }
}
const run = (w, sec) => { for (let i = 0; i < sec * 60; i++) { w.C.tick(1 / 60); if (w.CB.cast) w.C.step(1 / 60); w.C.late() } }

test('施放：扣魔、進冷卻，命中時刻與傷害照資料表，收招交還操作', () => {
  for (const [id, hand] of [['gsCrag', 'gs'], ['twCross', 'tw'], ['twFlurry', 'tw'], ['twSunder','tw'], ['twWhirl','tw'], ['gsSweep', 'gs']]) {
    const w = world(hand), S = R.NEW[id]; assert.equal(w.C.cast(id), true); assert.equal(w.CB.mp, 100 - S.mp); assert.equal(w.CB.skCd[id], S.cd); run(w, 1.2)
    const hits = w.log.filter((x) => x[0] === 'hit'); assert.deepEqual(hits.map((x) => x[3]), timesOf(id).hits.map((_, i) => i)); hits.forEach((h, i) => { assert.ok(h[1] - timesOf(id).hits[i] >= -1e-3 && h[1] - timesOf(id).hits[i] <= 1 / 60 + 1e-3); assert.equal(h[2], +(S.x * R.UNIT).toFixed(2)) })
    assert.equal(w.CB.cast, null); assert.equal(w.log.at(-1)[0], 'done')
  }
})

test('拿錯武器、冷卻、魔力不足都放不出來，也不扣魔', () => {
  const a = world('sw'); assert.equal(a.C.cast('gsCrag'), false); assert.deepEqual(a.log.at(-1), ['say', '需要雙手劍']); assert.equal(a.CB.mp, 100)
  const b = world('gs'); b.CB.skCd.gsCrag = 2; assert.equal(b.C.cast('gsCrag'), false); assert.equal(b.CB.mp, 100)
  const c = world('gs'); c.CB.mp = 3; assert.equal(c.C.cast('gsCrag'), false); assert.equal(c.CB.mp, 3)
})

test('命中前被打斷：沒有傷害，特效收掉；命中後的裂地照樣播完', () => {
  const w = world('gs'); w.C.cast('gsCrag'); run(w, 0.3); w.CB.cast = null; run(w, 1); assert.equal(w.log.filter((x) => x[0] === 'hit').length, 0); assert.equal(w.C.live, null)
  const v = world('gs'); v.C.cast('gsCrag'); run(v, 0.6); v.CB.cast = null; run(v, 0.2); assert.ok(v.C.fx.live); run(v, 5); assert.equal(v.C.fx.live, false)
})

test('施放中換武器：這一招中斷，沒有傷害', () => {
  let hand = 'gs'; const w = world('gs', { hand: () => hand }); w.C.cast('gsCrag'); run(w, 0.2); hand = 'tw'; run(w, 1); assert.equal(w.CB.cast, null); assert.equal(w.C.live, null); assert.equal(w.log.filter((x) => x[0] === 'hit').length, 0)
})

test('音效接點用的都是現有事件', () => { const have = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8').match(/const SFX_EV=\{([^}]*)\}/)[1]; for (const L of Object.values(SOUNDS)) for (const [k] of L) assert.ok(new RegExp('(^|,)' + k + ':').test(have), k) })

test('收掉特效時每一份網格、材質各只釋放一次；畫質五檔都開得起來', async () => {
  const { createSkill020 } = await import('../render/fx_skill020.mjs')
  for (let tier = 0; tier < 5; tier++) {
    const count = new Map(), scene = new T.Scene(), fx = createSkill020(T, scene, { tier })
    fx.group.traverse((o) => { for (const x of [o.geometry, o.material]) if (x && !count.has(x)) { count.set(x, 0); x.addEventListener('dispose', () => count.set(x, count.get(x) + 1)) } })
    assert.ok(count.size > 10); fx.dispose(); assert.deepEqual([...new Set(count.values())], [1], `第 ${tier} 檔`); assert.equal(scene.children.length, 0)
  }
})

test('崩山斬：五檔的岩板都翻出草面（近處 0.9～1.4 公尺），下劈時都有大弧刀光', async () => {
  const { createSkill020 } = await import('../render/fx_skill020.mjs'), O = new T.Vector3()
  for (let tier = 0; tier < 5; tier++) {
    const stone = () => ({ geometry: new T.BoxGeometry(1, 1, 1), material: new T.MeshBasicMaterial() }), fx = createSkill020(T, new T.Scene(), { tier, rocks: () => Promise.resolve([stone(), stone(), stone()]) }), c = { id: 'gsCrag', t: 0, over: false, time: { k: 1 } }
    fx.cue('start', c, null, O, 0); await new Promise((r) => setTimeout(r, 5)); let arc = 0, top = 0, hit = false
    for (let f = 0; f <= 50; f++) {
      c.t = f / 60; if (!hit && c.t >= 0.52) { hit = true; fx.cue('swing', c, 0, O, 0) } fx.update(1 / 60, [], O, 0)
      if (!hit) fx.group.traverse((o) => { if (o.visible && o.material?.uniforms?.sweep && o.material.uniforms.sweep.value > 0.9) arc++ })
    }
    fx.group.traverse((o) => { if (!o.isInstancedMesh) return; const m = new T.Matrix4(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const e = m.elements, half = (Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9])) / 2; if (Math.hypot(e[4], e[5], e[6]) > 1 && e[14] < 2.6) top = Math.max(top, e[13] + half) } })
    assert.ok(arc > 0, `第 ${tier} 檔沒有大弧`); assert.ok(top > 0.9 && top < 1.7, `第 ${tier} 檔岩板最高 ${top.toFixed(2)}`)
  }
})

test('弓技切檔十次：當招保留，下一招立即換畫質，舊箭與定身播完釋放',()=>{
  let grade=3, disposed=0
  const w=world('bo',{grade:()=>grade})
  w.host.hit=(m,d,s,h)=>w.C.contact(m,1,h.id)
  const rings=()=>{
    const list=[]
    w.host.scene.traverse(o=>{if(o.geometry?.type==='TorusGeometry'&&o.isInstancedMesh)list.push(o.geometry)})
    return list
  }
  for(let i=0;i<=10;i++){
    Object.assign(w.CB,{skCd:{},gcd:0,mp:100})
    assert.ok(w.C.cast('bowBind'))
    const fx=w.C.bow.fx, ring=rings().at(-1)
    assert.equal(ring.parameters.radialSegments,4+grade)
    if(i===1)assert.equal(rings().length,2,"前一發定身還在，不能提前釋放")
    ring.addEventListener('dispose',()=>disposed++)
    run(w,.1)
    grade=3-grade
    run(w,.1)
    assert.equal(w.C.bow.fx,fx)
    assert.ok(rings().includes(ring))
    run(w,1)
    assert.equal(w.CB.cast,null)
  }
  run(w,6)
  assert.equal(disposed,10)
  assert.equal(rings().length,1)
  for(const [hand,id] of [["gs","gsWave"],["tw","twCross"],["st","nova"]]){
    const v=world(hand,{grade:()=>grade}), first=v.C.fx
    grade=3-grade // 切檔和出招之間沒有閒置格
    assert.ok(v.C.cast(id))
    const current=v.C.fx
    assert.notEqual(first,current,id)
    grade=3-grade
    run(v,.1)
    assert.equal(v.C.fx,current,id)
    run(v,5)
    assert.ok(current.gone,id)
  }
})

test('換畫質：還沒施放就先換好特效、載好石塊，第一招才不會缺岩板', () => {
  const w = world('gs'); let asked = 0, grade = 1; w.host.rocks = () => { asked++; return Promise.resolve([]) }; w.host.grade = () => grade
  const C = createCaster(w.host, data); C.late(); assert.equal(asked, 1); const first = C.fx
  grade = 4; C.late(); C.late(); assert.notEqual(C.fx, first); assert.equal(asked, 2, '換檔後要馬上載石塊')
  C.cast('gsCrag'); const now = C.fx; grade = 2; C.tick(1 / 60); C.step(1 / 60); C.late(); assert.equal(C.fx, now, '施放途中不換')
})

test('兩招用到的模型都在本分支的清單裡（缺一個，遊戲裡就少一樣東西）', async () => {
  const { existsSync } = await import('node:fs'), { MODELS } = await import('./skill_cast020.mjs'), list = JSON.parse(readFileSync(new URL('../render/model_versions.json', import.meta.url))), src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
  for (const n of MODELS) for (const far of ['', 'f']) for (const end of ['.json', '.bin', '_0.jpg', '_n.jpg']) assert.ok(list[`m/${n}${far}${end}`], `m/${n}${far}${end} 不在清單`)
  assert.match(src, /M\.MODELS\.map\(/, '載入時要用同一份名單'); assert.equal(/\[\s*'RK\d'/.test(src), false, '不要另外寫死模型名稱')
  for (const n of ['GS1', 'TW1']) for (const end of ['.json', '_c.jpg', '_n.jpg']) assert.ok(existsSync(new URL(`../weapons/m/${n}${end}`, import.meta.url)), n + end)
})

test('裂縫兩側的草：裂縫在就一直倒著，淡掉才慢慢立回來；用「玩家:第幾招」區分，兩人同時放不互蓋，最多四段', async () => {
  const { createSkill020, SCARS } = await import('../render/fx_skill020.mjs'), { scarsOf } = await import('./skill_cast020.mjs')
  const fire = (fx, x) => { const O = new T.Vector3(x, 0, 4), c = { id: 'gsCrag', t: 0, over: false, time: { k: 1 } }; fx.cue('start', c, null, O, 0); fx.cue('swing', c, 0, O, 0); c.over = true; fx.cue('end', c, null, O, 0) }
  const a = createSkill020(T, new T.Scene(), { tier: 4, who: 'a' }), b = createSkill020(T, new T.Scene(), { tier: 4, who: 'b' }), all = [() => a.scars, () => b.scars], go = (sec) => { for (let i = 0; i < sec * 60; i++) for (const fx of [a, b]) if (fx.live) fx.update(1 / 60) }
  fire(a, 0); fire(b, 9); go(0.3); let L = scarsOf(all); assert.deepEqual(L.map((q) => q.key).sort(), ['a:1', 'b:1']); assert.ok(L.every((q) => q.k === 1)); assert.notEqual(L[0].from.x, L[1].from.x)
  fire(a, 3); go(0.2); assert.deepEqual(a.scars.map((q) => q.key), ['a:2', 'a:1'], '同一人再放一次，前一段還在')
  for (let i = 0; i < 4; i++) { fire(a, i); fire(b, i) } go(0.1); L = scarsOf(all); assert.equal(L.length, SCARS); assert.ok(a.scars.length <= SCARS); assert.ok(L.every((q) => q.t < 0.2), '留下的是最新的')
  go(3.3); assert.ok(scarsOf(all).every((q) => q.k === 1), '裂縫還在，草不能先立起來'); go(1.2); const k = scarsOf(all)[0].k; assert.ok(k > 0.1 && k < 0.9, `慢慢立回來 ${k}`); go(2); assert.equal(scarsOf(all).length, 0); assert.equal(a.live, false)
})

test('六人連放、一人離線：離線那位的草痕、燈光當格就消失，其他五人照舊；離線後才到的事件不理', async () => {
  const { createSkill020, SCARS } = await import('../render/fx_skill020.mjs'), { scarsOf, joinScars } = await import('./skill_cast020.mjs'), scene = new T.Scene(), from = []
  const stone = () => ({ geometry: new T.BoxGeometry(1, 1, 1), material: new T.MeshBasicMaterial() }), O = (i) => new T.Vector3(i * 5, 0, 4)
  let late; const six = [...'abcdef'].map((who, i) => { const fx = createSkill020(T, scene, { tier: 4, who, rocks: () => new Promise((ok) => { if (who === 'f') late = ok; else ok([stone()]) }) }); return { who, i, fx, leave: joinScars(from, () => fx.scars) } })
  const fire = ({ fx, i }) => { const c = { id: 'gsCrag', t: 0, over: false, time: { k: 1 } }; fx.cue('start', c, null, O(i), 0); fx.cue('swing', c, 0, O(i), 0); c.over = true; fx.cue('end', c, null, O(i), 0) }
  const go = (list, sec) => { for (let n = 0; n < sec * 60; n++) for (const p of list) if (p.fx.live) p.fx.update(1 / 60) }
  for (let n = 0; n < 2; n++) for (const p of six) { fire(p); go(six, 0.05) } // 連放兩輪，f 最後放
  let L = scarsOf(from); assert.equal(L.length, SCARS); assert.equal(L[0].key, 'f:2')
  const f = six[5], rest = six.slice(0, 5); assert.ok(f.fx.lamp); f.fx.dispose() // 就算漏了 leave，也不能留下東西
  assert.equal(f.fx.scars.length, 0); assert.equal(f.fx.live, false); for (const k of ['lamp', 'haze', 'blast']) assert.equal(f.fx[k], null, k)
  L = scarsOf(from); assert.equal(L.length, SCARS); assert.ok(L.every((q) => q.key[0] !== 'f'), '空出來的位置補上其他人的')
  f.leave(); f.leave(); assert.equal(from.length, 5, '重複離線不會拿掉別人的')
  assert.equal(f.fx.cue('swing', { id: 'gsCrag', t: 0.52, time: { k: 1 } }, 0, O(5), 0), false); f.fx.warm(); late([stone()]); await new Promise((ok) => setTimeout(ok, 5))
  assert.equal(f.fx.scars.length, 0); assert.equal(f.fx.live, false); assert.equal(f.fx.group.children.some((o) => o.isInstancedMesh), false, '離線後才載好的石塊不要再放進去'); f.fx.dispose()
  assert.equal(scene.children.length, 5); go(rest, 7); assert.equal(scarsOf(from).length, 0, '七秒後全部立回來')
  fire(rest[0]); assert.deepEqual(scarsOf(from).map((q) => q.key), rest[0].fx.scars.filter((q) => q.k > 0).map((q) => q.key)); go(rest, 0.1); assert.equal(scarsOf(from)[0].key, 'a:3', '其他人還能照常施放')
})
// 假的一把劍：照片段那樣在 0.165～0.66 秒掃一圈多
const spinBlade = (t, O) => { const k = Math.min(1, Math.max(0, (t - 0.165) / 0.5)), a = -2.6 + 7.9 * k * k * (3 - 2 * k), at = (r) => new T.Vector3(O.x + Math.sin(a) * r, 0.95, O.z + Math.cos(a) * r); return [{ root: at(0.75), tip: at(1.5) }] }

test('迴身橫掃：五檔都有一圈刀光，前緣跟著劍尖；草依劍經過的先後倒，七秒內全部站回來', async () => {
  const { createSkill020 } = await import('../render/fx_skill020.mjs'), O = new T.Vector3(3, 0, -2)
  for (let tier = 0; tier < 5; tier++) {
    let looked = 0, most = 0; const fx = createSkill020(T, new T.Scene(), { tier, height: () => (looked++, 0) }), c = { id: 'gsSweep', t: 0, over: false, time: { k: 1 } }, lit = () => fx.group.children.filter((o) => o.visible && o.material?.uniforms?.thin); let seen = 0, last = -1
    fx.cue('start', c, null, O, 0)
    for (let f = 0; f < 420; f++) {
      c.t = f / 60; looked = 0; if (f === 22) fx.cue('swing', c, 0, O, 0); if (f === 45) { c.over = true; fx.cue('end', c, null, O, 0) }
      const B = spinBlade(c.t, O); fx.update(1 / 60, B, O, 0); most = Math.max(most, looked)
      if (f >= 16 && f <= 36) { const p = lit()[0].geometry.attributes.position, a = Math.atan2(p.getX(1) - O.x, p.getZ(1) - O.z), b = Math.atan2(B[0].tip.x - O.x, B[0].tip.z - O.z); assert.ok(Math.abs(Math.sin((a - b) / 2)) < 0.01, `第 ${tier} 檔第 ${f} 格前緣沒跟上劍`); seen++; const q = fx.scars[0]; assert.ok(q.spin && q.to.z > last, '倒草要跟著往前掃'); last = q.to.z }
    }
    assert.equal(seen, 21); assert.ok(last > 5.5, `只掃了 ${last.toFixed(1)} 弧度的草`); assert.ok(most <= 40, `第 ${tier} 檔單格查高 ${most} 次`); assert.equal(fx.scars.length, 0); assert.equal(fx.live, false, '播完要收掉')
  }
})

test('迴身橫掃：被打斷就不再往前長；離線當格清空；六人連放最多四圈倒草', async () => {
  const { createSkill020, SCARS } = await import('../render/fx_skill020.mjs'), { scarsOf, joinScars } = await import('./skill_cast020.mjs'), from = [], six = [...'abcdef'].map((who, i) => { const fx = createSkill020(T, new T.Scene(), { tier: 4, who }), O = new T.Vector3(i * 7, 0, 0), c = { id: 'gsSweep', t: 0, over: false, time: { k: 1 } }; joinScars(from, () => fx.scars); fx.cue('start', c, null, O, 0); return { fx, O, c } })
  const go = (a, b, L = six) => { for (let f = a; f < b; f++) for (const p of L) { p.c.t = f / 60; p.fx.update(1 / 60, spinBlade(p.c.t, p.O), p.O, 0) } }
  go(0, 24); assert.equal(scarsOf(from).length, SCARS); const was = six[0].fx.scars[0].to.z; six[0].fx.interrupt(); go(24, 26); assert.ok(six[0].fx.scars[0].to.z - was < 0.3, '打斷後劍不再往前掃'); assert.ok(six[1].fx.scars[0].to.z - was > 0.3)
  six[1].fx.dispose(); assert.equal(six[1].fx.scars.length, 0); for (const k of ['lamp', 'haze']) assert.equal(six[1].fx[k], null, k); go(26, 40, six.slice(2)); assert.ok(scarsOf(from).every((q) => !q.key.startsWith('b')))
})

test('迴身橫掃：三隻各自扣血與火花同格，照劍掃過的先後各一次；被打斷時立刻補完，不漏播', () => {
  const at = (deg, r = 2) => ({ X: Math.sin(deg / 57.3) * r, Y: -Math.cos(deg / 57.3) * r, head: 0, cb: { hp: 1e4, body: 0.5, st: 'chase' } }) // 場景裡的方位：0＝正前方，正值往左
  const play3 = (stopAt, act, fps = 60, angles = [170, 60, -90]) => {
    const foes = angles.map(deg => at(deg)), shown = [], hits = [], w = world('gs', { enemies: () => foes, hit: (m, d, S, h, later) => { hits.push([foes.indexOf(m), frame]); later(() => shown.push([foes.indexOf(m), frame])); later(() => {}) } }); let frame = 0
    const g = new T.Object3D(); g.name = 'trial-sword'; const pivot = new T.Group(); pivot.add(g); w.host.root().add(pivot) // 假劍：照實際片段的方位轉
    w.host.hold = (n, t) => { const k = [[0, -51], [0.15, -146], [0.24, -124], [0.3, -72], [0.36, 0], [0.42, 92], [0.48, 182], [0.54, 250], [0.7, 315], [9, 315]], i = k.findIndex((q) => q[0] > t), [a, x] = k[i - 1], [b, y] = k[i]; pivot.rotation.y = (x + ((y - x) * (t - a)) / (b - a)) / 57.3 }
    w.C.cast('gsSweep')
    const dt = 1 / fps
    for (frame = 0; frame < fps * 4 / 3; frame++) {
      if (frame === stopAt) act ? act(w, foes) : (w.CB.cast = null)
      w.C.tick(dt); if (w.CB.cast) w.C.step(dt); w.C.late()
    }
    return { hits, shown }
  }
  // 前兩隻已掃過，在判定格依序結算；第三隻等劍尖到達。
  const angles = [-120, -65, 9]
  const orders = [30, 60, 144].map(fps => play3(-1, null, fps, angles).shown.map(([i]) => angles[i]))
  assert.deepEqual(orders, [angles, angles, angles])
  const first = play3(-1, null, 144, angles).shown[0][1]
  assert.deepEqual(play3(first + 1, null, 144, angles).shown, [[0, first], [1, first], [2, first + 1]], '已掃過的當格結算，打斷當格照順序補完')
  const cancelled = play3(first + 1, (w, f) => { f[2].cb.st = 'dead' }, 144, angles)
  assert.deepEqual(cancelled.hits, cancelled.shown); assert.deepEqual(cancelled.shown.map(([i]) => i), [0, 1], '等候中死亡的目標取消')
  const { hits, shown } = play3(-1); assert.equal(hits.length, 3); assert.deepEqual(hits, shown, '同一目標扣血與回饋同步')
  assert.deepEqual(shown.map((q) => q[0]), [2, 1, 0], '先右、再左前、最後左後'); const [a, b, c] = shown.map((q) => q[1]); assert.ok(a >= 21 && a <= 22 && b >= 23 && b <= 25 && c >= 27 && c <= 30, `第 ${a}、${b}、${c} 格`)
  const partial = play3(24); assert.deepEqual(partial.hits,partial.shown); const cut = partial.shown; assert.equal(cut.length, 3, '打斷也要補齊'); assert.ok(cut.every((q) => q[1] <= 24)); assert.equal(play3(12).hits.length, 0)
  const only = (r) => r.shown.map((q) => q[0]).join(''); assert.equal(only(play3(23, (w, f) => (f[0].cb.st = 'dead'))), '21', '後來死了就不播'); assert.equal(only(play3(23, (w, f) => f.splice(0, 1, at(170)))), '21', '換成另一隻就不播')
  assert.equal(only(play3(23, (w) => (w.host.root = () => null))).length, 1, '換角色就全部取消'); assert.equal(only(play3(23, (w) => w.C.fx.dispose())).length, 1, '特效收掉也取消')
  { const w = world('gs', { enemies: () => foe, hit: (m, d, S, h, later) => { m.cb.st = 'dead'; later(() => n++) } }), foe = [at(-60)]; let n = 0; w.C.cast('gsSweep'); run(w, 1); assert.equal(n, 1, '這一擊打死的，火花照播') }
})

test('迴身橫掃：同步派送跳字、聲音、附魔光，回呼暫存或中途出錯都要還原函式', () => {
  const src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8'), i = src.indexOf('hit(m,dmg,S,h,later)'), body = src.slice(i, src.indexOf('stamp:m=>', i)), code = body.trim().replace(/,$/, '')
  const go = (boom, sync=false) => {
    const log = [], wait = [], v = (x) => ({ x, clone() { return v(this.x) } }), env = { CB: { cast: { id: 'gsSweep' } }, SV2: null, P: { X: 0, Y: 0 }, FEEL: { crush: {}, skill: {} }, RCA: { ready: true }, ST: { fx: { strike: () => log.push('斬光') } }, burst: () => log.push('火花'), sfx: () => log.push('備用聲'), mobFlash: (m) => log.push('亮邊' + m.cb.flash), contactFX: { emit: () => log.push('閃光') } }
    const f = new Function('E', `let{CB,SV2,P,FEEL,RCA,ST,burst,sfx,mobFlash,contactFX}=E;const log=E.log;
      function dmgNum(p,t){log.push('跳字'+t+'@'+p.x)}function hitEnchantFX(){log.push('附魔')}function rca(ev){log.push(ev);return ev!=='beastHit'}
      function skillHit(m,d,o){const p=E.v(1);log.push('扣血');contactFX.emit(p);hitEnchantFX(CB,m,p,1);rca('voice');rca('beastHit',1,1);o.fx.hit(m,p,2);dmgNum(p,'58');m.cb.flash=.8;p.x=9;if(E.boom)throw Error('壞了')}
      const kept=[dmgNum,hitEnchantFX,rca,contactFX];const H={${code}};return{H,same:()=>kept.every((k,i)=>k===[dmgNum,hitEnchantFX,rca,contactFX][i])}`)(Object.assign(env, { log, v, boom }))
    let err = null; try { f.H.hit({ X: 0, Y: -2, cb: { flash: 0, rim: { set() {} } } }, 1, { force: 2 }, {}, (g) => sync ? g() : wait.push(g)) } catch (e) { err = e } return { log, wait, f, err }
  }
  const a = go(false); assert.deepEqual(a.log, ['扣血'], '命中格只扣血'); assert.ok(a.f.same()); for (const g of a.wait) g(); assert.deepEqual(a.log.slice(1), ['閃光', '附魔', 'voice', 'beastHit', '備用聲', '斬光', '火花', '跳字58@1', '亮邊0.8'])
  const now = go(false,true)
  assert.deepEqual(now.log,a.log)
  assert.equal(now.wait.length,0)
  assert.ok(now.f.same())
  const b = go(true); assert.ok(b.err); assert.ok(b.f.same(), '中途出錯也要還回去')
})

test('迴身橫掃：施放中被打斷，刀光、風牆、光 0.15 秒內收掉', async () => {
  const { createSkill020 } = await import('../render/fx_skill020.mjs'), O = new T.Vector3()
  for (const tier of [0, 4]) for (const stop of [18, 24, 32]) {
    const fx = createSkill020(T, new T.Scene(), { tier }), c = { id: 'gsSweep', t: 0, over: false, time: { k: 1 } }, on = () => fx.group.children.filter((o) => o.visible && o.material?.uniforms?.thin).length; fx.cue('start', c, null, O, 0)
    for (let f = 0; f <= stop; f++) { c.t = f / 60; fx.update(1 / 60, spinBlade(c.t, O), O, 0) } assert.ok(on() > 0); fx.interrupt()
    for (let f = 0; f < 9; f++) fx.update(1 / 60, [], O, 0); assert.equal(on(), 0, `${tier} 檔第 ${stop} 格打斷`); assert.ok(!fx.haze || fx.haze.k < 1e-3); assert.ok(!fx.lamp || fx.lamp.k < 1e-3)
  }
})

test('迴身橫掃：空氣扭曲避開主角和劍', async () => {
  const { createSkill020 } = await import('../render/fx_skill020.mjs'), O = new T.Vector3(5, 1, 2), fx = createSkill020(T, new T.Scene(), { tier: 4 }), c = { id: 'gsSweep', t: 0, over: false, time: { k: 1 } }; fx.cue('start', c, null, O, 0)
  for (let f = 0; f < 36; f++) { c.t = f / 60; const B = spinBlade(c.t, O); fx.update(1 / 60, B, O, 0); const h = fx.haze; if (!h || f < 16) continue; const mid = h.a.clone().add(h.b).multiplyScalar(0.5); for (const p of [h.a, h.b, mid]) assert.ok(Math.hypot(p.x - O.x, p.z - O.z) > (f > 20 ? 1.9 : 1.2), `第 ${f} 格太靠近`); assert.ok(h.keepR > Math.hypot(B[0].tip.x - O.x, B[0].tip.z - O.z) && h.keep.distanceTo(new T.Vector3(O.x, O.y + 0.95, O.z)) < 1e-6) }
  assert.match(readFileSync(new URL('../render/finish.mjs', import.meta.url), 'utf8'), /\*1\.5\*calm\*warpK\.y/)
})

test('先拿雙刀、後來換雙手劍：石塊在換上時就載，不等到第一次施放', () => {
  const w = world('tw'); let asked = 0, hand = 'tw'; w.host.rocks = () => { asked++; return Promise.resolve([]) }; w.host.hand = () => hand
  const C = createCaster(w.host, data); C.late(); assert.equal(asked, 0); hand = 'gs'; C.late(); assert.equal(asked, 1); hand = 'tw'; C.late(); hand = 'gs'; C.late(); assert.equal(asked, 1, '載過就不再載')
})

test('命中那一格不再一次查上千次地面高度：起手時就分攤查好', async () => {
  const { createSkill020 } = await import('../render/fx_skill020.mjs'), O = new T.Vector3(3, 0, 4), c = { id: 'gsCrag', t: 0, over: false, time: { k: 1 } }; let n = 0, most = 0
  const fx = createSkill020(T, new T.Scene(), { tier: 4, height: (x, z) => { n++; return x * 0.1 } }); fx.cue('start', c, null, O, 0.7)
  for (let f = 0; f < 90; f++) { c.t = f / 60; n = 0; if (f === 32) fx.cue('swing', c, 0, O, 0.7); fx.update(1 / 60, [], O, 0.7); most = Math.max(most, n) }
  assert.ok(most <= 40, `單格最多查 ${most} 次`)
})

test('草皮的著色器和舊草層都接到同一份倒伏資料', () => {
  const page = readFileSync(new URL('../../index.html', import.meta.url), 'utf8'), turf = readFileSync(new URL('../render/meadow.mjs', import.meta.url), 'utf8')
  assert.match(page, /crackAt\[4\];uniform float crackK\[4\]/); assert.match(page, /turf\.u\.turfScar\.value=crackPrint\.at\.value/); assert.match(turf, /uniform vec4 turfScar\[4\]/); assert.match(page, /z\.spin\?-z\.k:z\.k/); assert.match(page, /if\(crackK\[n\]<0\.\)/); assert.match(turf, /if\(turfScarK\[n\]<0\.\)/); assert.equal(/key:'crag'/.test(page), false, '不要再用固定的鍵')
})

test('崩山斬：劍刃在命中那一格碰地（差不到一格），入土 5～12 公分，停至少 4 格才拔起來', () => {
  const G = JSON.parse(readFileSync(new URL('../weapons/m/GS1.json', import.meta.url))), prim = G.meshes[0].primitives[0], acc = G.accessors[prim.attributes.POSITION], lo = acc.min, hi = acc.max, node = G.nodes.find((n) => n.mesh !== undefined), sc = node.scale || [1, 1, 1], k = 1.7 / 1.9, corners = []
  for (const x of [lo[0], hi[0]]) for (const z of [lo[2], hi[2]]) corners.push(new T.Vector3(x * sc[0] * 0.28, lo[1] * sc[1] - 0.618, z * sc[2]).multiplyScalar(k)) // 劍尖附近的寬度約護手的三成
  const turn = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, 0)), grip = { p: new T.Vector3(-0.046, 0.084, -0.026), q: new T.Quaternion(0, 0, Math.SQRT1_2, Math.SQRT1_2) }
  for (const sex of 'mf') {
    const { frames } = play('GS_CRAG', sex), hit = timesOf('gsCrag').hits[0] * 60, y = frames.map((f) => Math.min(...corners.map((c) => c.clone().applyQuaternion(turn).applyQuaternion(grip.q).add(grip.p).applyQuaternion(f.RightHand.q).add(f.RightHand.p).y)))
    const i = y.findIndex((v) => v < 0), touch = i - 1 + y[i - 1] / (y[i - 1] - y[i]); assert.ok(Math.abs(touch - hit) <= 0.5, `${sex} 第 ${touch.toFixed(2)} 格碰地，命中在 ${hit.toFixed(2)}`)
    for (let n = Math.ceil(hit); n < Math.ceil(hit) + 4; n++) assert.ok(y[n] < -0.05 && y[n] > -0.12, `${sex} 第 ${n} 格劍尖 ${(y[n] * 100).toFixed(1)} 公分`); assert.ok(y[42] > 0.05, '收招要拔起來')
  }
})

test('雙端演出只傳實播順序，重送、超頻、異常目標與中斷不重播', async () => {
  for (const id of ['gsSweep', 'gsCrag', 'twCross', 'twFlurry']) {
    const armIn = R.NEW[id].wp, wire = [], local = [], seen = []
    const mobs = (id === 'twFlurry' ? [1,0] : [1,0,2]).map((n, i) => ({ X: (i-1)*.6, Y: 2, cb: { hp: 1000, st: 'chase', body: .5 }, g: new T.Group(), net: { id: n, gen: 1 } }))
    const w = world(armIn, {
      enemies: () => mobs,
      visual(...a) { wire.push([wire.length+1, 'v20', ...a]); return true },
      hit(m, d, S, h, later) {
        const play = () => { local.push(m.net.id); w.C.contact(m, 1) }
        if (later) later(play); else play()
      },
      hitPoint(m) { seen.push(m.net.id); return new T.Vector3(m.X, 1, -m.Y) },
    })
    const { root, hero } = skeleton('f')
    const r = { root, g: hero, mix: new T.AnimationMixer(root), armIn, sex: 'f', x: 0, y: 0, f: 0, anim: {} }
    const recv = receiver(w.host, data, () => 1000)
    const send = e => recv(r, e, [...mobs].sort((a,b) => a.net.id-b.net.id))
    assert.ok(w.C.cast(id)); run(w, 1.2)
    assert.deepEqual(wire.map(e => e[4]), [0,1],id)
    assert.equal(local.length, R.NEW[id].n * mobs.length)
    const [begin, batch] = wire
    for (const bad of [NaN, -1, 10, 2001, {}, '1000']) send([...begin.slice(0,5), bad])
    assert.equal(r.show20, undefined)
    send(begin)
    const show = r.show20
    for (const bad of [null, [], Array(17).fill([1,1,1,400]), [[200,1,1,400]], [[1,1,4,400]], [[1,1,1,-1]], [[1,1,1,NaN]]])
      send([...batch.slice(0,5), bad])
    send(batch); send(batch); send(begin); send([4,'v20',id,2,0,1000])
    assert.equal(r.show20, show)
    let light = false
    for (let i = 0; i < 100; i++) {
      assert.ok(show.pose(1000+i*1000/60))
      r.mix.update(1/60); show.draw(1/60)
      if (show.posing && r.cur.getClip().name === READY[id].clip && show.fx.live) light = true
    }
    assert.ok(light); assert.deepEqual(seen, local)
    send([5,'v20',id,1,2,0]); assert.equal(show.pose(2700), false)
    show.dispose(); assert.ok(show.fx.gone)
  }
})

test('亂舞五檔空揮仍有五道交替刀光與金色雙斬，斷招不補光、不送火花', () => {
  for (let tier=0; tier<=4; tier++) for (const stop of [false,true]) {
    const events=[]
    const w=world('tw',{grade:()=>tier,enemies:()=>[],visual:(...a)=>!!events.push(a)})
    const gear=READY.twFlurry.gear.map(name=>{
      const o=new T.Group(); o.name=name; w.host.root().add(o); return o
    })
    const g=w.host.scene.getObjectByName('TW_FLURRY'), seen=new Set()
    assert.ok(w.C.cast('twFlurry'))
    for(let i=0;i<90;i++){
      if(i===21&&stop) w.CB.cast=null
      for(const o of gear)o.position.x=i*.01
      run(w,1/60)
      if(stop&&i>=21)assert.equal(g.visible,false)
      for(const [j,o] of g.children.entries()) if(g.visible&&o.visible){
        const u=o.material.uniforms,n=Math.round(u.phase.value/1.87)
        assert.equal(u.finish.value,+(n===5))
        if(n!==5)assert.equal(n,j)
        else assert.ok(j===5||j===6)
        seen.add(n+':'+j)
      }
    }
    assert.equal(seen.size,stop?2:7)
    assert.deepEqual(events.map(e=>e[2]),stop?[0,2]:[0])
    w.C.fx.dispose()
    assert.equal(g.parent,null)
  }
})

test('遠端亂舞第二刀中斷，之後即使收到舊收據也不復播', () => {
  const w=world('tw'), {root,hero}=skeleton('f')
  for(const name of READY.twFlurry.gear){ const o=new T.Group(); o.name=name; root.add(o) }
  const r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'tw',sex:'f',x:0,y:0,f:0,anim:{}}
  const t=1000, recv=receiver(w.host,data,()=>t)
  const send=(phase,arg)=>recv(r,[phase+1,'v20','twFlurry',1,phase,arg],[])
  send(0,1000)
  const show=r.show20, band=w.host.scene.children.findLast(o=>o.name==='TW_FLURRY')
  for(let i=0;i<19;i++){
    assert.ok(show.pose(t+5+i*1000/60))
    r.mix.update(1/60);show.draw(1/60)
  }
  assert.ok(band.visible && band.children[1].visible)
  send(2,0);send(1,[[0,1,3,940]])
  assert.equal(show.pose(t+950),false)
  show.draw(1/60)
  assert.equal(band.visible,false)
  show.dispose()
  assert.equal(band.parent,null)
})

test('亂舞第五刀保留前三道扇面，末刀雙刃同亮、照明會退去',()=>{
  const w=world('tw',{grade:()=>4})
  const band=w.host.scene.getObjectByName('TW_FLURRY')
  for(const name of READY.twFlurry.gear){const o=new T.Group();o.name=name;w.host.root().add(o)}
  w.C.cast('twFlurry')
  for(let f=1;f<=45;f++){
    run(w,1/60)
    for(const o of band.children.filter(o=>o.visible))tips(o)
  }
  function tips(o){
    const g=o.geometry,p=g.attributes.position,uv=g.attributes.uv
    for(const j of [0,g.drawRange.count/3]){
      assert.deepEqual(Array.from(p.array.slice(j*3,j*3+3)),Array.from(p.array.slice(j*3+3,j*3+6)))
      assert.equal(uv.getX(j),uv.getX(j+1))
    }
    assert.ok(g.drawRange.count>=12)
  }
  assert.ok(band.children.slice(2,5).every(o=>o.visible))
  run(w,12/60)
  assert.ok(band.children.slice(5).every(o=>o.visible&&o.material.uniforms.finish.value===1))
  band.children.slice(5).forEach(tips)
  assert.ok(w.C.fx.lamp.k>2)
  run(w,.6)
  assert.equal(band.visible,false)
  assert.equal(w.C.fx.lamp,null)
})

test('破空巨刃五檔蓄滿、發射和穿透與飛行判定同格，收招後仍可命中',()=>{
  for(let tier=0;tier<5;tier++){
    const seen=[], mobs=[2,10.6,11.2].map(Y=>({X:0,Y,cb:{hp:100,body:.5,st:'chase'}}))
    const w=world('gs',{grade:()=>tier,enemies:()=>mobs,hit:m=>seen.push(m.Y)})
    const sword=new T.Group();sword.name='trial-sword';w.host.root().add(sword)
    const [charge,wave]=w.host.scene.getObjectByName('GS_WAVE').children
    assert.ok(w.C.cast('gsWave'))
    run(w,60/60)
    assert.ok(charge.visible&&charge.material.uniforms.flash.value>.99)
    run(w,5/60);assert.equal(wave.visible,false)
    run(w,1/60);assert.ok(wave.visible&&!charge.visible)
    assert.equal(wave.scale.x,1.3)
    assert.equal(wave.scale.y*2,2.6)
    assert.equal(wave.position.y,1.3)
    assert.ok(w.C.fx.blast?.k>0)
    for(let f=1;f<=22;f++){
      run(w,1/60)
      assert.ok(Math.abs(wave.position.z+.4*f)<1e-6)
    }
    assert.ok(!w.CB.cast)
    run(w,1/60)
    assert.equal(wave.visible,false)
    assert.deepEqual(seen,[2,10.6])
    assert.ok(!w.C.fx.blast)
    w.C.fx.dispose()
  }
})

test('破空巨刃加速只縮短出手，蓄力遭中斷不發射，遠端只播演出',async()=>{
  const {receiver}=await import('./skill_cast020.mjs')
  const w=world('gs',{D:()=>({atkSpeed:2})})
  w.C.cast('gsWave');run(w,.9);w.CB.cast=null;run(w,.7)
  assert.ok(!w.host.scene.getObjectByName('GS_WAVE').visible)
  const {root,hero}=skeleton('f')
  const r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'gs',sex:'f',x:0,y:0,f:Math.PI,anim:{}}
  const recv=receiver(w.host,data,()=>1000)
  recv(r,[1,'v20','gsWave',1,0,500],[])
  const show=r.show20, wave=w.host.scene.children.findLast(o=>o.name==='GS_WAVE').children[1]
  const frame=ms=>{show.pose(1000+ms);show.draw(.016)}
  frame(750);assert.equal(r.cur.time,.75)
  frame(1049);assert.ok(!wave.visible)
  frame(1150);assert.ok(wave.visible&&Math.abs(wave.position.z+2.4)<1e-6)
  frame(1300);assert.ok(wave.visible)
  frame(1426);assert.ok(!wave.visible)
  assert.ok(!w.log.some(e=>e[0]==='hit'))
  show.dispose()
})

test('破空巨刃後段收據仍屬於原施放者，遠端中斷不補射',async()=>{
  const {receiver}=await import('./skill_cast020.mjs'), sent=[]
  const w=world('gs',{D:()=>({atkSpeed:2}),visual:(...a)=>!!sent.push(a),hit:m=>w.C.contact(m,2)})
  Object.assign(w.foe,{Y:10.6,net:{id:1,gen:3}})
  w.C.cast('gsWave')
  run(w,1.3)
  assert.equal(w.CB.cast,null)
  assert.equal(sent.length,1)
  run(w,.2)
  assert.equal(sent.length,2)
  const [id,serial,phase,rows]=sent[1]
  assert.deepEqual([id,serial,phase],['gsWave',1,1])
  assert.ok(rows[0][3]>1300&&rows[0][3]<=1425)
  const {root,hero}=skeleton('m'),r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'gs',sex:'m',x:0,y:0,f:0,anim:{}}
  const recv=receiver(w.host,data,()=>1000)
  recv(r,[1,'v20',...sent[0]],[])
  r.show20.pose(1700)
  recv(r,[2,'v20',id,serial,2,0],[])
  recv(r,[3,'v20',...sent[1]],[])
  assert.equal(r.show20.pose(2200),false)
  r.show20.draw(.016)
  assert.ok(!w.host.scene.children.findLast(o=>o.name==='GS_WAVE').visible)
  r.show20.dispose()
})

test('貫虹突五檔同位移，撞牆不延長光軌，穿透火花只走實際命中',()=>{
  for(let tier=0;tier<5;tier++)for(const limit of [2,7]){
    const w=world('gs',{grade:()=>tier,move:(ds,dir)=>{
      w.host.P.Y=Math.min(limit,w.host.P.Y+ds*Math.cos(dir))
      w.host.hero().position.z=-w.host.P.Y
    }})
    w.host.hero().rotation.y=Math.PI
    w.foe.Y=6
    const group=w.host.scene.getObjectByName('GS_LUNGE')
    assert.ok(w.C.cast('gsLunge'))
    run(w,14/60)
    assert.ok(group.children[0].visible)
    run(w,7/60)
    assert.ok(Math.abs(w.host.P.Y-limit)<1e-12)
    const ring=group.children.at(-2)
    assert.ok(ring.visible&&Math.abs(ring.position.z+limit+1.55)<.001)
    assert.equal(w.log.filter(a=>a[0]==='hit').length,+(limit===7))
    const width=group.children[1].scale.y
    run(w,6/60)
    assert.ok(group.children[1].scale.y>width)
    run(w,.5)
    assert.ok(!group.visible)
    w.C.fx.dispose()
  }
})

test('貫虹突遠端依插值位置拉光，雙端被中斷不出氣圈',async()=>{
  const {receiver}=await import('./skill_cast020.mjs')
  const w=world('gs',{move:ds=>{w.host.P.Y+=ds}})
  w.C.cast('gsLunge');run(w,.1);w.CB.cast=null;run(w,.2)
  assert.ok(!w.host.scene.getObjectByName('GS_LUNGE').visible)
  const {root,hero}=skeleton('m'),r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'gs',sex:'m',x:0,y:0,f:Math.PI,anim:{}}
  const recv=receiver(w.host,data,()=>1000)
  recv(r,[1,'v20','gsLunge',1,0,1000],[])
  const group=w.host.scene.children.findLast(o=>o.name==='GS_LUNGE')
  for(let i=0;i<10;i++){r.g.position.z=-i*.2;r.show20.pose(1000+i*16);r.show20.draw(.016)}
  assert.ok(group.children[1].scale.x>3)
  recv(r,[2,'v20','gsLunge',1,2,0],[])
  assert.equal(r.show20.pose(1400),false)
  r.show20.draw(.016)
  assert.ok(!group.visible)
  assert.equal(w.log.filter(a=>a[0]==='hit').length,0)
  r.show20.dispose()
})

for(const [id,G] of Object.entries(READY))if(R.NEW[id].wp==='st'||id==='gsSky'){
  test(id+'：五檔施放、提前中斷、遠端只播畫面',()=>{
    for(let tier=0;tier<5;tier++){
      const w=world(R.NEW[id].wp,{grade:()=>tier,D:()=>({castMul:.8})})
      const t=R.timing(id,{castMul:.8})
      assert.ok(w.C.cast(id))
      run(w,t.at*.5)
      const mesh=w.host.scene.getObjectByName('staff-fx')
      assert.ok(mesh.visible)
      w.CB.cast=null;run(w,2)
      assert.ok(!mesh.visible&&!w.log.some(a=>a[0]==='hit'))
      w.CB.skCd[id]=w.CB.gcd=0;w.CB.target=w.foe
      assert.ok(w.C.cast(id))
      let peak=0
      for(let i=0;i<360;i++){
        run(w,1/60)
        if(!mesh.visible)continue
        const n=mesh.geometry.drawRange.count
        peak=Math.max(peak,n)
        assert.ok(n<=mesh.geometry.attributes.position.count)
        assert.ok(Number.isFinite(mesh.geometry.attributes.position.getY(n-1)))
      }
      assert.ok(peak>60&&!mesh.visible)
      assert.equal(w.log.filter(a=>a[0]==='hit').length,1)
      const {root,hero}=skeleton('f')
      const r={root,g:hero,mix:new T.AnimationMixer(root),armIn:R.NEW[id].wp,sex:'f',x:0,y:0,f:Math.PI,anim:{}}
      const recv=receiver(w.host,data,()=>1000)
      recv(r,[1,'v20',id,1,0,id==='gsSky'?[1000,0,200]:800],[])
      const show=r.show20
      const frame=t=>{show.pose(1000+t*1000);show.draw(.016)}
      frame(t.at*.5)
      assert.ok(show.fx.live)
      if(id==='gsSky')recv(r,[1,'v20',id,1,3,[100,210]],[])
      frame(t.at+.01)
      assert.ok(show.fx.live)
      assert.equal(w.log.filter(a=>a[0]==='hit').length,1)
      show.dispose()
      assert.ok(!show.fx.live)
    }
  })
}

test('裂天劍：移動目標只在第 42 格結算一次，送出最後的實際落點',()=>{
  const packets=[]
  const w=world('gs',{visual:(...msg)=>packets.push(msg)})
  w.CB.target=w.foe
  assert.ok(w.C.cast('gsSky'))
  run(w,41/60)
  assert.equal(w.log.filter(row=>row[0]==='hit').length,0)
  w.foe.Y=6.77
  run(w,1/60)
  assert.equal(w.log.find(row=>row[0]==='hit')[1],.7)
  run(w,1.5)
  assert.equal(w.log.filter(row=>row[0]==='hit').length,1)
  assert.deepEqual(packets.slice(0,2),[['gsSky',1,0,[1000,0,200]],['gsSky',1,3,[0,677]]])
})
for(const id of Object.keys(READY).filter(id=>R.NEW[id].wp==='st'&&R.NEW[id].shape.t==='spot')){
  test(id+'：落點與收據同步，越界、重送不覆蓋，遠端不結算',()=>{
    const sent=[], w=world(R.NEW[id].wp,{visual:(...a)=>{sent.push(a);return true}})
    w.foe.net={id:3,gen:4};w.CB.target=w.foe
    w.host.hit=(m,dmg,S,h)=>w.C.contact(m,1,h.id)
    w.C.cast(id);run(w,2)
    const t=R.NEW[id],at=t.at+(t.delay||0)
    assert.deepEqual(sent.map(e=>e[2]),[0,3,1])
    assert.deepEqual(sent[1][3],[0,200])
    assert.deepEqual(sent[2][3],[[3,4,1,Math.round(at*1000)]])
    const {root,hero}=skeleton('m'),r={root,g:hero,mix:new T.AnimationMixer(root),armIn:R.NEW[id].wp,sex:'m',x:0,y:0,f:Math.PI,anim:{}}
    const recv=receiver(w.host,data,()=>1000)
    recv(r,[1,'v20',...sent[0]],[])
    const show=r.show20
    show.pose(1100);show.draw(.1)
    for(const a of [[0,NaN],[0,10000],[0,50,200],sent[1][3],[0,150]])show.read(3,a,1200)
    show.pose(1000+t.at*1000+1);show.draw(.016)
    const mesh=w.host.scene.children.findLast(o=>o.name==='staff-fx')
    assert.ok(mesh.visible)
    const pos=mesh.geometry.attributes.position
    let distance=Infinity
    for(let j=0;j<mesh.geometry.drawRange.count;j++)
      distance=Math.min(distance,Math.hypot(pos.getX(j)+600,pos.getZ(j)-548))
    assert.ok(distance<6)
    assert.equal(sent.length,3)
    show.dispose()
  })
}

test('隕火：吟唱加速不縮短落下的半秒，落點不追蹤，出手後中斷不撤銷',()=>{
  for(const hz of [30,60,144]){
    const w=world('st',{D:()=>({castMul:.8})})
    w.CB.target=w.foe
    w.C.cast('meteor')
    const frame=()=>{w.C.tick(1/hz);if(w.CB.cast)w.C.step(1/hz);w.C.late()}
    const at=.9*.8+.5
    for(let i=1;i<=Math.ceil(at*hz)+3;i++){
      frame()
      if(i===Math.ceil(.8*hz))w.CB.cast=null
      assert.equal(w.log.filter(e=>e[0]==='hit').length,Number(i>=Math.ceil(at*hz)))
    }
    const other=world('st')
    other.CB.target=other.foe;other.C.cast('meteor')
    run(other,1);other.foe.Y=14;run(other,1)
    assert.ok(!other.log.some(e=>e[0]==='hit'))
  }
})

test('共用夜光每次取日光原值，夜色不重複乘、白天不變',()=>{
  for(const id of ['gsCrag','gsSweep','twCross']) {
    const sun=new T.Color(1,1,1), ambient=sun.clone()
    for (const night of [1,0]) {
      const w=world(R.NEW[id].wp,{night:()=>night,light:()=>({dir:new T.Vector3(0,1,0),sun,ambient})})
      assert.ok(w.C.cast(id))
      run(w,R.NEW[id].at+.03)
      const u=w.C.fx.group.children.find(o=>o.material?.uniforms?.sunCol).material.uniforms
      assert.equal(u.moonDust.value,id==='gsSweep'?night:0)
      assert.equal(u.sunCol.value.r,1-.8*night)
      assert.equal(u.ambient.value.g,1-.72*night)
      assert.equal(sun.r,1);assert.equal(ambient.g,1)
      w.C.fx.dispose()
    }
  }
})

test('霜華綻放：16 個目標腳下霜氣隨行，4 秒後消失',()=>{
  const foes=Array.from({length:16},(_,i)=>({X:i*.1,Y:2,g:new T.Group(),cb:{hp:1,st:'idle'}}))
  const w=world('st',{grade:()=>4,enemies:()=>foes,hit:m=>w.C.contact(m,1,'frostBloom')})
  w.CB.target=foes[0]
  w.C.cast('frostBloom')
  run(w,.7)
  const m=w.host.scene.getObjectByName('staff-fx')
  for(let i=0;i<66;i++){
    run(w,1/60)
    assert.ok(m.geometry.drawRange.count<=m.geometry.attributes.position.count)
  }
  for(const q of foes)q.g.position.x=7
  run(w,2.66)
  assert.ok(m.visible)
  assert.ok(Math.abs(m.geometry.attributes.position.getX(0)-7)<1)
  run(w,.25)
  assert.ok(!m.visible)
})

test('隕火疊上 16 隻野獸的霜氣，不截斷也不超出共用緩衝',()=>{
  const foes=Array.from({length:16},(_,i)=>({X:i*.1,Y:2,g:new T.Group(),cb:{hp:1,st:'idle'}}))
  const w=world('st',{grade:()=>4,enemies:()=>foes,hit:(m,d,S,h)=>w.C.contact(m,1,h.id)})
  w.CB.target=foes[0]
  w.C.cast('frostBloom');run(w,1.2)
  w.CB.gcd=0
  assert.ok(w.C.cast('meteor'))
  run(w,1.35)
  const g=w.host.scene.getObjectByName('staff-fx').geometry
  assert.equal(g.drawRange.count,5364+16*(64+18)*6)
  assert.ok(w.host.scene.getObjectByName("meteor-rock").visible)
  assert.ok(g.drawRange.count<g.attributes.position.count)
})

test('連鎖閃電只沿命中名單逐跳，中斷無出手，過代即停',()=>{
  for(let tier=0;tier<5;tier++){
    const sent=[],w=world('st',{grade:()=>tier,hitPoint:m=>m.g.position,visual:(...a)=>sent.push(a)})
    const mobs=Array.from({length:5},(_,id)=>({...w.foe,Y:2+id*5,net:{id,gen:2},g:new T.Group()}))
    w.host.enemies=()=>mobs
    w.host.hit=(m,dmg,S,h)=>w.C.contact(m,1,h.id)
    w.CB.target=mobs[0]
    assert.ok(w.C.cast('chainBolt'));run(w,1)
    assert.deepEqual(sent.map(q=>q[2]),[0,1])
    assert.deepEqual(sent[1][3].map(q=>q[0]),[0,1,2,3])
    const {root,hero}=skeleton('m'),r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'st',sex:'m',x:0,y:0,f:Math.PI,anim:{}}
    const recv=receiver(w.host,data,()=>1000)
    recv(r,[1,'v20',...sent[0]],mobs)
    const show=r.show20
    show.pose(1100);show.draw(.1)
    let strikes=0
    show.fx.strike=()=>strikes++
    if(tier===0)show.read(2,0,1250)
    if(tier===1)mobs[2].net.gen++
    if(tier===2)mobs[1].X=14
    for(let j=0;j<2;j++)recv(r,[1,'v20',...sent[1]],mobs)
    for(let j=0;j<4;j++){
      show.pose(1434+51*j);show.draw(.051)
      assert.equal(strikes,Math.min(j+1,[0,2,1,4,4][tier]))
    }
    assert.equal(sent.length,2)
    show.dispose()
  }
})

test('連鎖每跳扣血與亮邊同格，四跳相隔三格',()=>{
  const w=world('st'),hit=[],light=[]
  const mobs=Array.from({length:4},(_,i)=>({...w.foe,Y:2+i*5}))
  w.host.enemies=()=>mobs
  let frame=0
  w.host.hit=(m,dmg,S,h,later)=>{hit.push(frame);later(()=>light.push(frame))}
  w.CB.target=mobs[0]
  assert.ok(w.C.cast('chainBolt'))
  for(frame=1;frame<=50;frame++)run(w,1/60)
  assert.deepEqual(hit,[26,29,32,35])
  assert.deepEqual(light,[26,29,32,35])
})

// ---------- 流影步 ----------
const gone = (t) => { const u = Math.min(1, t / 0.28); return 4 * u * u * (3 - 2 * u) } // 程式帶的位移，和 skill_rules.mjs 的 ease 相同

test('流影步：兩把刀在命中那一刻正好橫著指向兩側（差不到半格），由後往前掃；兩手單格不超過 35 度', () => {
  for (const sex of 'mf') {
    const { frames } = play('TW_FLOW', sex), g = tracks['tw' + sex]
    for (const [i, s, k] of [[0, 'RightHand', -1], [1, 'LeftHand', 1]]) {
      const turn = new T.Quaternion().fromArray(g.grip[i], 3).normalize(), az = frames.map((f) => { const d = new T.Vector3(0, 0, 1).applyQuaternion(turn).applyQuaternion(f[s].q); return Math.atan2(k * d.x, d.z) * 57.29578 })
      const n = az.findIndex((a, j) => j > 12 && a < 90), at = n - 1 + (az[n - 1] - 90) / (az[n - 1] - az[n]); assert.ok(Math.abs(at - 0.28 * 60) < 0.5, `${sex} ${s} 第 ${at.toFixed(2)} 格指向側面，命中在 16.80`)
      for (let j = 14; j <= 20; j++) assert.ok(az[j] < az[j - 1], `${sex} ${s} 第 ${j} 格倒退`); assert.ok(az[9] > 110, `${sex} ${s} 滑行時刀要拖在身後（${az[9].toFixed(0)} 度）`)
      for (let j = 1; j < frames.length; j++) { const v = frames[j][s].q.angleTo(frames[j - 1][s].q) * 57.29578; assert.ok(v <= 35, `${sex} ${s} 第 ${j} 格 ${v.toFixed(1)} 度`) }
    }
  }
})

test('流影步：腳步配合 4 公尺位移——左腳落地後在世界裡踩住不動，騰空時貼地（10 公分內），重心壓低 15 公分以上', () => {
  for (const sex of 'mf') {
    const { frames } = play('TW_FLOW', sex), ball = (f, s) => new T.Vector3(0, 0.11, 0).applyQuaternion(f[s + 'Foot'].q).add(f[s + 'Foot'].p), at = (i, s) => { const p = ball(frames[i], s); p.z += gone(i / 60); return p }
    for (let i = 16; i < frames.length; i++) { const a = at(i - 1, 'Left'), b = at(i, 'Left'); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.006, `${sex} 左腳第 ${i} 格滑 ${(Math.hypot(a.x - b.x, a.z - b.z) * 1000).toFixed(1)} mm`) }
    for (let i = 27; i < frames.length; i++) { const a = at(i - 1, 'Right'), b = at(i, 'Right'); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.006, `${sex} 右腳第 ${i} 格`) }
    for (const s of ['Left', 'Right']) { const y0 = ball(frames[0], s).y; for (const [i, f] of frames.entries()) assert.ok(ball(f, s).y - y0 < 0.10, `${sex} ${s} 第 ${i} 格離地 ${((ball(f, s).y - y0) * 100).toFixed(1)} 公分`) }
    assert.ok(frames[0].Hips.p.y - Math.min(...frames.map((f) => f.Hips.p.y)) > 0.15, sex + ' 重心')
  }
})
function slide(extra = {}) { // 真的往前走的世界：場景 z＝−Y
  const w = world('tw', {move(ds,dir){this.P.X+=Math.sin(dir)*ds;this.P.Y+=Math.cos(dir)*ds},...extra}); w.sync = () => { w.host.hero().position.set(w.host.P.X, 0, -w.host.P.Y); w.host.hero().rotation.y = Math.PI - w.host.P.head; w.host.hero().updateMatrixWorld(true) }; return w
}
const body3 = (w) => { // 一塊綁在骨頭上的皮當本體，另加一把刀
  const bone = w.host.root().getObjectByName('mixamorigSpine2'), g = new T.BoxGeometry(0.4, 1, 0.3, 6, 6, 6), n = g.attributes.position.count; g.setAttribute('skinIndex', new T.Uint16BufferAttribute(new Uint16Array(n * 4), 4)); const sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) sw[4 * i] = 1; g.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4))
  const m = new T.SkinnedMesh(g, new T.MeshStandardMaterial()); w.host.root().add(m); w.host.hero().updateMatrixWorld(true); m.bind(new T.Skeleton([bone])); let freed = 0; g.addEventListener('dispose', () => freed++); return { mesh: m, bone, get freed() { return freed } }
}
const go = (w, sec, dt = 1 / 60, each) => { for (let t = 0; t < sec - 1e-9; t += dt) { w.C.tick(dt); if (w.CB.cast) w.C.step(dt); w.sync(); w.C.late(); each?.() } }

test('流影步：走滿 4 公尺，位移交給 host.move 而且註明可以穿過小型野獸；沿途兩隻各中一次', () => {
  const seen = [], foes = [1, 3.4].map((Y) => ({ X: 0.5, Y, head: 0, cb: { hp: 1e4, body: 0.5, st: 'chase' } })), hits = []
  const w = slide({ enemies: () => foes, hit: (m) => hits.push(m), move(ds, dir, pass) { seen.push(pass); this.P.X += Math.sin(dir) * ds; this.P.Y += Math.cos(dir) * ds } }); w.C.cast('twFlow'); go(w, 0.8)
  assert.ok(Math.abs(w.host.P.Y - 4) < 1e-6); assert.ok(seen.length && seen.every((x) => x === true)); assert.deepEqual(hits, foes)
})

test('流影步：五檔各留 2～6 個殘影，姿勢凍在當下；撞牆停住就不再原地疊', () => {
  for (const [grade, n] of [2, 3, 4, 5, 6].entries()) {
    const w = slide({ grade: () => grade }), B = body3(w); w.sync(); w.C.late(); let most = 0; w.C.cast('twFlow'); go(w, 0.3, 1 / 60, () => (most = Math.max(most, w.C.fx.ghosts))); assert.equal(most, n, `第 ${grade} 檔`)
    const G = w.C.fx.group.children.filter((o) => o.isSkinnedMesh && o.visible); assert.equal(G.length, w.C.fx.ghosts); assert.ok(G.every((o) => o.geometry === B.mesh.geometry && o.skeleton !== B.mesh.skeleton)); const was = G.map((o) => o.skeleton.boneMatrices.slice()); assert.notDeepEqual(was[0], was.at(-1))
    B.bone.rotation.x += 1; B.bone.updateMatrixWorld(true); B.mesh.skeleton.update(); for (const o of G) o.skeleton.update(); G.forEach((o, i) => assert.deepEqual(o.skeleton.boneMatrices, was[i]))
    go(w, 2.4); assert.equal(w.C.fx.live, false, '播完要收起來'); w.C.fx.dispose(); assert.equal(B.freed, 0, '不能釋放主角自己的網格')
  }
  const w = slide({ grade: () => 4, move() {} }); body3(w); w.sync(); w.C.cast('twFlow'); go(w, 0.3); assert.equal(w.C.fx.ghosts, 0)
})

test('流影步：被打斷、換武器 0.16 秒內收乾淨；離線當格清空', () => {
  for (const how of ['cut', 'swap', 'gone']) {
    let hand = 'tw'; const w = slide({ grade: () => 4, hand: () => hand }); body3(w); w.sync(); w.C.late(); w.C.cast('twFlow'); go(w, 0.2); assert.ok(w.C.fx.ghosts > 3)
    if (how === 'gone') { const fx = w.C.fx; fx.dispose(); assert.equal(fx.ghosts, 0); assert.equal(fx.live, false); assert.equal(fx.group.parent, null); assert.equal(fx.group.children.filter((o) => o.isSkinnedMesh).length, 0); continue }
    if (how === 'cut') w.CB.cast = null; else hand = 'gs'
    go(w, 0.16); const left = w.C.fx.group.children.filter((o) => o.visible && (o.isSkinnedMesh || (o.isMesh && !o.geometry.isInstancedBufferGeometry))); assert.equal(left.length, 0, how + ' 還留著 ' + left.length); assert.equal(w.C.fx.lamp, null); assert.equal(w.C.fx.haze, null)
  }
})

test('流影步：30、60、144 格率，流光都蓋到整段路，不因更新率高就變短', () => {
  for (const hz of [30, 60, 144]) { const w = slide({ grade: () => 2 }); body3(w); w.sync(); const o = new T.Group(); o.name = 'trial-right'; w.host.root().add(o); let long = 0; w.C.cast('twFlow'); go(w, 0.34, 1 / hz, () => { o.position.copy(new T.Vector3(0, 0.6, 0)); for (const m of w.C.fx.group.children) if (m.visible && m.geometry.attributes.run) { const p = m.geometry.attributes.position, k = m.geometry.drawRange.count / 6; long = Math.max(long, Math.abs(p.getZ(0) - p.getZ(2 * k))) } }); assert.ok(long > 3, `${hz} 格率只有 ${long.toFixed(1)} 公尺`) }
})

test('流影步：武器資料裡的兩臂和片段是同一份（片段重新匯出後要再跑 skill_track.py）', () => {
  for (const sex of 'mf') {
    const t = tracks['tw' + sex], D = new Int16Array(new Uint8Array(readFileSync(new URL(`../weapons/tw${sex}.bin`, import.meta.url))).buffer), [from, n] = t.ranges['up:TW_FLOW'], C = data.clips.TW_FLOW[sex], w = 34 + 7 * t.gear.length; assert.equal(n + 1, C.hips.length / 3)
    const at = ['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((b) => data.parts.indexOf(s + b)))
    for (let i = 0; i <= n; i++) at.forEach((k, j) => { let d = 0; for (let c = 0; c < 4; c++) d += (D[(from + i) * w + 4 * j + c] / 16000) * C.rot[k][4 * i + c] * 1e-4; assert.ok(Math.abs(d) > 0.9999, `${sex} 第 ${i} 格第 ${j} 根骨頭不同`) })
  }
})

test('翻滾每個相位接流影步，右大腿世界轉角每格不超過 35 度',()=>{
  const roll=JSON.parse(readFileSync(new URL('../../c/hero_meshy.json',import.meta.url))).MH_ROLL
  for (const sex of 'mf') {
    const rig=skeleton(sex), mix=new T.AnimationMixer(rig.root)
    const src=mix.clipAction(T.AnimationClip.parse(roll))
    const dst=mix.clipAction(clipsOf(T,data,rig.root,rig.hero,sex).find(c=>c.name==='TW_FLOW'))
    let peak=0
    for(let k=0;k<=67;k++){
      mix.stopAllAction()
      src.reset().play();src.time=k/60;src.timeScale=roll.duration/.56;mix.update(0)
      const leg=rig.get('RightUpLeg'),prev=leg.getWorldQuaternion(new T.Quaternion())
      const w=slide({acts:()=>({Dodge_Forward:src}), hold:(n,t,fd)=>{
        if (!dst.isScheduled()){
          src.fadeOut(fd);dst.reset().fadeIn(fd).play();dst.timeScale=0
        }
        dst.time=t
      }})
      w.CB.dodge={kind:'roll'}
      assert.ok(w.C.cast('twFlow'))
      for(let i=0;i<12;i++){
        w.C.step(1/60);mix.update(1/60)
        const q=leg.getWorldQuaternion(new T.Quaternion())
        peak=Math.max(peak,prev.angleTo(q)*180/Math.PI);prev.copy(q)
      }
      w.C.fx.dispose()
    }
    console.log('翻滾切入',sex,peak)
    assert.ok(peak<=35)
  }
})

test('流影步每份人形都留住雙刀小網格，用各自取樣的頸高淡化頭部',()=>{
  const w=slide({grade:()=>4})
  body3(w)
  for(const side of ['left','right']){
    const blade=new T.Mesh(new T.BoxGeometry(.02,.04,.43),new T.MeshStandardMaterial())
    blade.name='trial-'+side
    w.host.root().add(blade)
  }
  w.sync()
  w.C.cast('twFlow')
  go(w,.28)
  const meshes=w.C.fx.group.children.filter(m=>m.visible && m.material?.uniforms?.neckY)
  assert.equal(meshes.filter(m=>m.isSkinnedMesh).length,6)
  assert.equal(meshes.filter(m=>m.material.defines.BLADE).length,12)
  assert.ok(meshes.every(m=>Number.isFinite(m.material.uniforms.neckY.value)))
  w.C.fx.dispose()
})

test('流影步播放片段保留起手兩腳的蒙皮取樣點',()=>{for(const s of 'mf'){const {root,hero}=skeleton(s);assert.equal(clipsOf(T,data,root,hero,s).find(c=>c.name==='TW_FLOW').soles.length,2)}})

test('背襲：五檔只成功瞬移一次，背擊收據點金；受阻正面出刀，空揮與打斷不點金', () => {
  for(let tier=0;tier<5;tier++)for(const mode of ['back','wall','cancel','empty']){
    const wire=[],hits=[]
    let places=0
    const w=world('tw',{
      grade:()=>tier, enemies:()=>mode==='empty'?[]:[w.foe],
      place(x,y){places++;if(mode==='wall')return false;Object.assign(w.host.P,{X:x,Y:y});return true},
      hit(m,d,S,h){hits.push(d);w.C.contact(m,1,h.id,h.back)},
      visual(...a){wire.push([wire.length+1,'v20',...a]);return true},
      hitPoint(){return new T.Vector3(0,1,-2)}
    })
    w.foe.net={id:0,gen:1};w.foe.g=new T.Group()
    if(mode==='wall')w.foe.head=Math.PI
    assert.ok(w.C.cast('twBack'))
    run(w,.15)
    if(mode==='cancel')w.CB.cast=null
    run(w,.15)
    assert.equal(places,mode==='empty'?0:1)
    const rear=mode==='back', hit=rear||mode==='wall'
    assert.equal(hits.length,+hit)
    if(hit){
      const S=R.NEW.twBack
      assert.equal(hits[0],S.x*R.UNIT*R.tierK(1)*(rear?1.5:1))
      assert.equal(wire.find(e=>e[4]===1)[5][0][2],rear?5:1)
    }
    assert.equal(wire.some(e=>e[4]===3),rear||mode==='cancel')
    const geo=w.host.scene.getObjectByName('staff-fx').geometry
    if(mode!=='cancel')assert.ok(geo.drawRange.count>0)
    assert.ok(geo.attributes.position.array.every(Number.isFinite))
    const {root,hero}=skeleton('f')
    const r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'tw',sex:'f',x:0,y:0,f:Math.PI,anim:{}}
    const recv=receiver(w.host,data,()=>1000)
    for(const e of wire)recv(r,e,[w.foe])
    const show=r.show20
    if(mode==='cancel')assert.equal(show.pose(1150),false)
    else{
      for(let i=0;i<=18;i++){
        assert.ok(show.pose(1000+i*1000/60))
        r.mix.update(1/60);show.draw(1/60)
      }
      if(tier>=3 && hit)assert.equal(!!show.fx.lamp?.k,rear)
    }
    show.dispose()
    run(w,.9);assert.equal(w.C.fx.live,false)
    w.C.fx.dispose()
  }
})

test('冰槍：出手後晚於收招命中，命中才留霜，目標換代就停',()=>{
  const w=world('st')
  const actual=w.host.hit
  w.host.hit=(m,dmg,S,h)=>{actual(m,dmg,S,h);w.C.contact(m,1,h.id)}
  w.foe.net={id:1,gen:1};w.foe.Y=19
  w.C.cast('iceSpear');run(w,.7)
  assert.ok(!w.C.live&&!w.log.some(a=>a[0]==='hit'))
  run(w,.7)
  assert.equal(w.log.filter(a=>a[0]==='hit').length,1)
  const m=w.host.scene.getObjectByName('staff-fx')
  assert.ok(m.visible)
  w.foe.net.gen++;run(w,.05)
  assert.ok(!m.visible)
})

test("冰槍 21 m 遠端留霜 3 s",()=>{
 const sent=[],w=world('st',{visual:(...e)=>!!sent.push(e)})
 w.foe.net={gen:1,id:0};w.foe.g=new T.Group();w.foe.Y=21;w.host.hit=(m,d,S,h)=>w.C.contact(m,1,h.id)
 w.C.cast('iceSpear');run(w,1.5)
 const {root,hero}=skeleton('m'),r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'st',sex:'m',x:0,y:0,f:Math.PI,anim:{}}
 w.host.hitPoint=()=>new T.Vector3();const recv=receiver(w.host,data,()=>1000)
 recv(r,[1,'v20',...sent[0]],[w.foe])
 const show=r.show20
 const until=sent[1][3][0][3]/1000+R.NEW.iceSpear.slow.dur
 const mesh=()=>w.host.scene.children.findLast(o=>o.name==='staff-fx')
 for(let i=0;i<until*60;i++){
   if(i===62)show.read(1,sent[1][3],2020)
   assert.ok(show.pose(1000+i*1000/60),'提前收尾 '+i)
   show.draw(1/60)
   if(i===235)assert.ok(mesh().visible)
 }
 assert.equal(show.pose(1000+(until+.25)*1000),false)
 show.dispose()
})

test('法杖六招：武器、學習、指定目標、實際耗魔和減免後冷卻',()=>{
 const ids=Object.keys(R.NEW).filter(id=>R.NEW[id].wp==='st')
 assert.equal(ids.length,6)
 for(const id of ids){
  assert.equal(world('tw').C.cast(id),false,id)
  assert.equal(world('st',{tier:()=>0}).C.cast(id),false,id)
  const w=world('st',{tier:()=>3,cooldown:(v,k)=>{assert.equal(k,id);return v*.8}})
  w.CB.target=w.foe
  assert.ok(w.C.ready(id)&&w.C.cast(id),id)
  assert.equal(w.CB.cast.r20.target,w.foe)
  assert.equal(w.CB.mp,100-R.NEW[id].mp)
  assert.equal(w.CB.skCd[id],R.cdOf(id,3)*.8)
  run(w,2.5)
  assert.ok(w.log.some(([name])=>name==='hit'),id)
  assert.equal(w.CB.cast,null,id)
  w.CB.gcd=0
  assert.equal(w.C.cast(id),false,id)
 }
})

test('冰槍：第 73 格晚包，21 公尺命中，遠端從命中起算完整三秒霜氣',()=>{
  for(const hz of [60]){
    const w=world('st',{hitPoint:m=>m.g.position})
    const mobs=[{...w.foe,Y:21,net:{id:0,gen:1},g:new T.Group()}]
    const {root,hero}=skeleton('m'),r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'st',sex:'m',x:0,y:0,f:Math.PI,anim:{}}
    let clock=1000
    const recv=receiver(w.host,data,()=>clock)
    const send=(phase,arg)=>recv(r,[1,'v20','iceSpear',1,phase,arg],mobs)
    send(0,1000)
    const show=r.show20,hit=1025
    let last=0,sent=false
    for(let i=0;i<=5*hz;i++){
      const ms=i*1000/hz
      clock=1000+ms
      if(!sent&&i===73){send(1,[[0,1,1,hit]]);sent=true}
      if(!show.pose(clock))break
      show.draw(1/hz)
      const mesh=w.host.scene.getObjectByName('staff-fx')
      if(mesh.visible&&mesh.geometry.drawRange.count>0)last=ms
    }
    assert.ok(Math.abs(last-hit-3000)<=1000/hz+.001,hz+' Hz, '+(last-hit)+' ms')
    show.dispose()
  }
})

test('冰槍：21 公尺命中，遠端從命中起算完整三秒霜氣',()=>{
  for(const hz of [30,60,144]){
    const w=world('st',{hitPoint:m=>m.g.position})
    const mobs=[{...w.foe,Y:21,net:{id:0,gen:1},g:new T.Group()}]
    const {root,hero}=skeleton('m'),r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'st',sex:'m',x:0,y:0,f:Math.PI,anim:{}}
    let clock=1000
    const recv=receiver(w.host,data,()=>clock)
    const send=(phase,arg)=>recv(r,[1,'v20','iceSpear',1,phase,arg],mobs)
    send(0,1000)
    const show=r.show20,hit=1025
    let last=0,sent=false
    for(let i=0;i<=5*hz;i++){
      const ms=i*1000/hz
      clock=1000+ms
      if(!sent&&ms>=hit+(hz===144?160:0)){send(1,[[0,1,1,hit]]);sent=true}
      if(!show.pose(clock))break
      show.draw(1/hz)
      const mesh=w.host.scene.getObjectByName('staff-fx')
      if(mesh.visible&&mesh.geometry.drawRange.count>0)last=ms
    }
    assert.ok(Math.abs(last-hit-3000)<=1000/hz+.001,hz+' Hz, '+(last-hit)+' ms')
    show.dispose()
  }
})

for(const id of ['frostBloom','iceSpear'])test(id+' 三連：同一代只留一份腳霜，從最後一次命中算到期',()=>{
  const w=world('st',{grade:()=>4,hit:m=>w.C.contact(m,1,id)})
  w.foe.g=new T.Group()
  w.CB.target=w.foe
  const count=()=>{const mesh=w.host.scene.getObjectByName('staff-fx');return mesh.visible?mesh.geometry.drawRange.count:0}
  const interval=id==='iceSpear'?1.2:2.15
  let first
  for(let i=0;i<3;i++){
    w.CB.gcd=w.CB.skCd[id]=0
    assert.ok(w.C.cast(id))
    run(w,interval)
    if(!i)first=count()
    assert.ok(first>0)
    assert.equal(count(),first,'同一隻腳下不能疊第 '+(i+1)+' 份霜')
  }
  run(w,R.NEW[id].slow.dur-interval)
  assert.ok(count()>0)
  run(w,1)
  assert.equal(count(),0)
  w.C.fx.dispose()
})

test('霜華接冰槍：兩招交疊與霜華到期後各只畫一份腳霜',()=>{
  const w=world('st',{grade:()=>4,hit:(m,d,s,h)=>w.C.contact(m,1,h.id)})
  w.foe.g=new T.Group()
  w.CB.target=w.foe
  const count=()=>w.host.scene.getObjectByName('staff-fx').geometry.drawRange.count
  assert.ok(w.C.cast('frostBloom'))
  run(w,2.25)
  const n=count()
  assert.ok(n>0)
  w.CB.gcd=0
  assert.ok(w.C.cast('iceSpear'))
  run(w,.95)
  assert.equal(count(),n)
  run(w,1.65)
  assert.equal(count(),n)
  run(w,1.1)
  assert.equal(count(),0)
  w.C.fx.dispose()
})
for(const id of Object.keys(READY).filter(id=>R.NEW[id].wp==='bo')){
 test(id+' 弓技快捷施放、鎖定、箭數、收據與對端清場',()=>{
  const sent=[],S=R.NEW[id]
  const w=world('bo',{visual:(...a)=>!!sent.push(a),cooldown:n=>n*.8})
  w.host.move=(ds,f)=>{w.host.P.Y+=ds*Math.cos(f)}
  w.foe.net={gen:2,id:0};w.foe.g=new T.Group();w.CB.target=w.foe
  w.host.hit=(m,d,s,h)=>w.C.contact(m,1,h.id)
  assert.equal(world('sw').C.cast(id),false)
  assert.ok(w.C.cast(id));assert.equal(w.CB.cast.r20.target,w.foe)
  assert.equal(w.CB.skCd[id],S.cd*.8);assert.equal(w.CB.mp,100-S.mp)
  if(S.hold){run(w,1.25);assert.equal(w.C.live.hits,0);w.C.release()}
  run(w,id==='bowRain'?4.8:4)
  assert.ok(!w.C.live&&!w.C.bow.live)
  assert.equal(w.C.cast(id),false)
  assert.ok(sent.length<=3)
  const rows=sent.find(e=>e[2]===1)[3]
  assert.deepEqual(rows.map(q=>q[4]),Array.from({length:S.n},(_,i)=>i))
  if(S.move)assert.deepEqual(sent[1][3],[0,-500])
  if(id==='bowRain')assert.deepEqual(sent[1][3],[0,200])
  const {root,hero}=skeleton('f'),r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'bo',sex:'f',x:0,y:0,f:Math.PI,anim:{}}
  const recv=receiver(w.host,data,()=>1)
  for(const e of sent)recv(r,[0,'v20',...e],[w.foe])
  const show=r.show20
  let seen=false
  for(let i=0;i<330&&show.pose(1+i*1000/60);i++){
    show.draw(1/60);seen||=show.fx.live
  }
  assert.ok(seen&&!show.fx.live,id)
  show.dispose()
  w.C.bow.dispose()
 })
}

test('蓄力射短按只中第一隻，滿弦穿一隻，打斷不補箭',()=>{
  for(const hold of [0,.5,1.2,3,-1]){
    const w=world('bo'),second={...w.foe,Y:4},third={...w.foe,Y:6}
    w.host.enemies=()=>[w.foe,second,third]
    assert.ok(w.C.cast('bowCharge'))
    run(w,Math.abs(hold))
    if(hold<0)w.CB.cast=null
    else w.C.release()
    run(w,2)
    assert.equal(w.log.filter(e=>e[0]==='hit').length,hold<0?0:hold>=1.2?2:1)
    assert.ok(!w.C.bow.live)
    w.C.bow.dispose()
  }
})

for(const id of ['bowQuick','bowTriple','bowRain','bowCharge']) for(const why of ['打斷','翻滾','換武器']){
 test(id+' '+why+' 後本機與遠端發射數相同，已放出的箭和區域仍播完',()=>{
  const S=R.NEW[id]
  for(const seconds of [0.1,.36,...(id==='bowTriple'?[.41]:[]),...(S.hold?[1.65]:[]),...(id==='bowRain'?[S.at+.04]:[])]){
   const sent=[],w=world('bo',{visual:(...e)=>!!sent.push(e)})
   w.foe.net={id:0,gen:2};w.foe.g=new T.Group()
   w.host.hit=(m,d,s,h)=>w.C.contact(m,1,h.id)
   assert.ok(w.C.cast(id))
   let local=0,remote=0
   const track=(fx,add)=>{for(const k of ['shot','mark']){
    const orig=fx[k];fx[k]=(...a)=>{add();return orig(...a)}
   }}
   track(w.C.bow.fx,()=>local++)
   const {root,hero}=skeleton('f'),r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'bo',sex:'f',x:0,y:0,f:Math.PI,anim:{}}
   let clock=1000,n=0
   const recv=receiver(w.host,data,()=>clock)
   const deliver=()=>{while(n<sent.length)recv(r,[1,'v20',...sent[n++]],[w.foe])}
   deliver();const show=r.show20
   track(show.rig.fx,()=>remote++)
   let ended=false
   for(let i=0;i<360;i++){
    clock=1000+i*1000/60
    if(S.hold&&i===72)w.C.release()
    if(i===Math.round(seconds*60)){
     if(why==='換武器'){w.host.hand=()=> 'gs';r.armIn='gs'}
     else {w.CB.cast=null;if(why==='翻滾')w.CB.dodge={kind:'roll'}}
    }
    run(w,1/60);deliver()
    if(!ended&&show.pose(clock))show.draw(1/60)
    else if(!ended){ended=true;show.dispose()}
   }
   if(id==='bowQuick'&&seconds===.36)assert.equal(local,1)
   assert.equal(remote,local,id+' '+why+' '+seconds)
   assert.ok(sent.length<=3)
   assert.ok(!show.fx.live&&!w.C.bow.live)
   w.C.bow.dispose()
  }
 })
}

for(const id of Object.keys(READY).filter(k=>['gs','tw'].includes(R.NEW[k].wp))){
 test(id+' 近戰施放、冷卻回填、換手中斷與遠端起手',()=>{
  const wp=R.NEW[id].wp,sent=[],mask={}
  const w=world(wp,{visual:(...e)=>!!sent.push(e),cooldown:(sec,k)=>mask[k]=sec*.8,move(){}})
  assert.ok(w.C.cast(id))
  assert.equal(w.CB.skCd[id],R.cdOf(id,1)*.8)
  assert.equal(mask[id],w.CB.skCd[id])
  assert.deepEqual([sent[0][0],sent[0][2]],[id,0])
  w.host.hand=()=>wp==='gs'?'tw':'gs'
  run(w,1)
  assert.equal(w.CB.cast,null)
  assert.equal(w.C.fx.live,false)
  assert.equal(w.C.cast(id),false)
 })
}

test('斷岳斬｜五檔，光刃只在接觸時停三格，地裂晚於刃光收尾',async()=>{
  const {withStaff}=await import('../render/fx_staff.mjs')
  const S=R.NEW.gsSever
  for(let tier=0;tier<5;tier++)for(const hit of [0,1]){
    const p=new T.Vector3(),scene=new T.Scene(),c={id:'gsSever',t:0,S,time:R.timing('gsSever',{})}
    let kicks=0
    const fx=withStaff({update(){},dispose(){},interrupt(){}},T,scene,{tier,height:()=>0,shake(){kicks++}})
    fx.cue('start',c,null,p,0);fx.interrupt();fx.update(.01,[],p,0)
    assert.ok(!fx.live)
    fx.cue('start',c,null,p,0);c.t=c.time.at
    fx.cue('swing',c,0,p,0)
    if(hit)fx.staffContact(c.id,{X:600,Y:551})
    const g=scene.getObjectByName('staff-fx').geometry
    function step(){
      fx.update(1/60,[],p,0)
      const v=g.attributes.position
      assert.ok(g.drawRange.count<v.count)
      let front=0
      for(let j=0;j<g.drawRange.count;j++)if(v.getY(j)>.5)front=Math.max(front,v.getZ(j))
      return front
    }
    const begin=step()
    for(let i=0;i<3;i++){const r=step();if(hit)assert.equal(r,begin);else assert.ok(r>begin)}
    const moving=step()
    assert.ok(moving>begin)
    if(hit)assert.ok(moving<begin+.52)
    else assert.ok(moving>4)
    assert.equal(kicks,hit)
    for(let i=0;i<40;i++)step()
    assert.ok(g.drawRange.count>0)
    for(let i=0;i<45;i++)step()
    assert.ok(!fx.live);fx.dispose()
  }
})

test('遠端空檔逐招預備，收招重用材質，換模型或離線才釋放',()=>{
  let now=1000, tier=2
  const w=world('tw',{grade:()=>tier}),recv=receiver(w.host,data,()=>now)
  const peer=()=>{const {root,hero}=skeleton('f');return {root,g:hero,mix:new T.AnimationMixer(root),armIn:'tw',sex:'f',x:0,y:0,f:0,anim:{}}}
  const r=peer()
  for(let i=0;i<12;i++)recv.prepare(r)
  const pool=r.skillPool,fx=pool.fx
  assert.equal(fx.live,false)
  for(let i=1;i<=3;i++){
    recv(r,[1,'v20','twCross',i,0,1000],[])
    assert.equal(r.show20.fx,fx)
    assert.ok(r.show20.pose(now+100))
    r.show20.draw(.1)
    assert.equal(recv.prepare(r),false)
    r.show20.retire();r.show20=null
    assert.equal(fx.live,false)
    now+=2000
  }
  tier=3;recv.prepare(r)
  assert.ok(fx.gone)
  const again=r.skillPool
  Object.assign(r,peer());recv.prepare(r)
  assert.ok(again.fx.gone)
  r.skillPool.dispose();assert.equal(r.skillPool,null)
})

test('遠端連續崩山斬與原版每次獨立建立的裂紋序列相同，雙手劍不預熱雙刀或法杖',()=>{
  let now=1000
  const w=world('gs'),recv=receiver(w.host,data,()=>now)
  const {root,hero}=skeleton('m'),r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'gs',sex:'m',x:0,y:0,f:0,anim:{}}
  recv.prepare(r)
  const fx=r.skillPool.fx
  fx.primeStaff=()=>assert.fail('不應預熱法杖')
  for(let i=0;i<14;i++)recv.prepare(r)
  assert.ok(!r.skillPool.fx.supports('twFlurry'))
  const scans=[]
  for(let i=1;i<=3;i++){
    recv(r,[1,'v20','gsCrag',i,0,1000],[])
    const seeds=[]
    for(let n=0;n<45;n++){
      assert.ok(r.show20.pose(now))
      r.mix.update(1/60)
      r.show20.draw(1/60)
      now+=1000/60
    }
    w.host.scene.traverse(m=>{
      const u=m.material?.uniforms
      if(u?.seed && u?.grow && u?.len && u.seed.value)seeds.push(u.seed.value)
    })
    assert.ok(seeds.length)
    scans.push(seeds)
    r.show20.retire();r.show20=null
    now+=2000
  }
  assert.deepEqual(scans[0],scans[1])
  assert.deepEqual(scans[0],scans[2])
  r.skillPool.dispose()
})

test('每招在死亡、傳送、換手、斷線、切頁時只付一次，恢復後沒有殘留',()=>{
 const tp=readFileSync(new URL('../../index.html',import.meta.url),'utf8').match(/function teleport\(X,Y,same\)\{[^\n]+/)[0]
 const jump=new Function('CB','P','afterAction',`const FALLRIDE={},heroLand=()=>{},swapDrop=()=>{},resetWaterPick=swapDrop,motion=null,jam={},heroContact=null,CL=x=>x,walkTop=()=>0,blocked=()=>false;${tp};teleport(630,410)`)
 for(const stage of ['start','middle'])for(const id of Object.keys(READY))for(const cause of ['death','teleport','swap','disconnect','resume']){
  const S=R.NEW[id],w=world(S.wp,{D:()=>({atkSpeed:1,castMul:1}),visual:()=>true,move(l){this.P.Y+=l}})
  const {host,C,CB,foe}=w
  foe.net={id:101,gen:1}; CB.target=foe
  assert.ok(C.cast(id),id)
  run(w,stage==='start'?.1:Math.max(1,Math.floor(CB.cast.r20.time.cast*60*.6))/60)
  const n=id+' '+cause+' '+stage,cd=R.cdOf(id,1)
  assert.ok(CB.cast,n)
  if(cause==='death'){CB.dead=true;CB.cast=null}
  if(cause==='teleport')jump(CB,host.P,host.done)
  if(cause==='swap')host.hand=()=> 'sw'
  if(cause==='disconnect'){host.visual=()=>false;run(w,.15);host.visual=()=>true}
  if(cause==='resume'){C.release();C.tick(.05);if(CB.cast)C.step(.05);C.late()}
  run(w,1/60)
  if(['death','swap','teleport'].includes(cause))assert.ok(!CB.cast&&!C.live,n)
  run(w,7)
  assert.ok(!CB.cast&&!C.live&&!C.bow?.live&&!C.fx.live,n)
  assert.equal(CB.mp,100-S.mp,n)
  assert.equal(CB.skCd[id],cd,n)
  C.fx.dispose()
 }
})

test('鐵壁迎擊特效接點｜格擋不重複、遠端早到、解除與反砍',async()=>{
  const {attachGuard}=await import('./skill_cast020.mjs')
  // 只借用測試骨架，正式版等 CC1 的動作檔。
  attachGuard(data,{...data,clips:{GS_GUARD:data.clips.GS_CRAG}})
  try{
    for(let tier=0;tier<5;tier++){
      const wire=[],w=world('gs',{grade:()=>tier,visual:(...a)=>wire.push([0,'v20',...a])})
      assert.ok(w.C.cast('gsGuard'))
      assert.equal(w.C.guardHit(20,2,1),false)
      assert.ok(w.C.guardHit(20,0,1))
      assert.ok(w.C.guardHit(20,0,1))
      run(w,.25)
      assert.ok(w.C.guardHit(20,0,2))
      assert.equal(w.C.live.stored,32)
      assert.deepEqual(wire.map(e=>e[4]),[0,4,4])
      const {root,hero}=skeleton('f'),r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'gs',sex:'f',x:0,y:0,f:0,anim:{}}
      const recv=receiver(w.host,data,()=>1000)
      for(const e of [wire[0],wire[2],wire[1]])recv(r,e,[])
      const show=r.show20
      show.pose(1250);show.draw(1/60)
      assert.ok(show.fx.lamp.k>3)
      run(w,.55)
      assert.equal(w.C.guardHit(10,0,3),false)
      run(w,.2);assert.equal(w.log.filter(q=>q[0]==='hit').length,1)
      show.pose(1960);show.draw(1/60);assert.ok(show.fx.live)
      show.dispose();w.C.fx.dispose()
      const broken=world("gs",{grade:()=>tier})
      assert.ok(broken.C.cast("gsGuard"));run(broken,.15)
      broken.CB.cast=null;broken.C.late();run(broken,1.1)
      assert.equal(broken.C.fx.live,false)
      assert.equal(broken.log.filter(q=>q[0]==="hit").length,0)
      broken.C.fx.dispose()
    }
  }finally{delete READY.gsGuard;delete data.clips.GS_GUARD}
})

test('鐵壁迎擊｜正式受擊入口，兩獸同格、重送、背後與窗口截止',async()=>{
  const {attachGuard}=await import('./skill_cast020.mjs')
  const body=file=>readFileSync(new URL(file,import.meta.url),'utf8').match(/function hurtHero\(raw,m,heavy,move\)[\s\S]*?return res\}/)[0]
  const src=body('../combat/combat.js')
  assert.equal(src,body('../../index.html'))
  const make=Function('window','CB','P','hero','THREE',`
    const noop=()=>{},cancelBlade=noop,camKick=noop,hPlay=noop,sfx=noop,drinkStop=noop,heroOuch=noop,dmgNum=noop,headPos=noop,cbLog=noop
    const HOT={},GEAR={dr:.25},v2Hurt=()=>1,growLvHurt=()=>1,skillFX={feedback:noop}
    ${src}
    return hurtHero`)
  attachGuard(data)
  try{
    for(const [time,back] of [[.1,false],[.1,true],[.8,false]]){
      const w=world(),{C,CB,host}=w
      Object.assign(CB,{hp:100,kx:0,ky:0,stats:{blocked:0},shake:0,hs:0})
      assert.ok(C.cast('gsGuard'))
      run(w,time)
      const hurt=make({__cast20:C},CB,host.P,host.hero(),T), c=C.live
      const strike=(id,Y=2)=>hurt(16,{X:0,Y,cb:{},net:{id,gen:1,attack:3}},true)
      if(time<.8){
        for(const id of [1,1,2])assert.equal(strike(id),'blocked')
        assert.deepEqual([c.stored,c.blocks,CB.stats.blocked,CB.hp,CB.ky],[24,2,2,100,0])
      }
      if(back||time>=.8){
        assert.equal(strike(3,back?-2:2),'hit')
        assert.equal(CB.cast,null)
        assert.equal(CB.hp,88)
      }
      C.late();run(w,1.4)
      assert.equal(w.log.filter(q=>q[0]==='hit').length,back||time>=.8?0:1)
      C.fx.dispose()
    }
  }finally{delete READY.gsGuard;delete data.clips.GS_GUARD}
})

test('r128 遠端離開施法距離時不移除普通動作共用的骨架綁定，回來沿用原動作',()=>{
  const w=world('gs'), recv=receiver(w.host,data,()=>1000)
  const {root,hero}=skeleton('m'),r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'gs',sex:'m',x:0,y:0,f:0,anim:{}}
  const idle=clipsOf(T,data,root,hero,'m','TW_CROSS')[0]
  r.mix.clipAction(idle).play()
  r.mix.update(.01)
  let first
  for(let i=0;i<12;i++){
    recv.prepare(r)
    const a=r.skillPool.action('GS_CRAG')
    first??=a
    assert.equal(a,first)
    r.skillPool.dispose()
    r.mix.update(.01)
  }
})

test('遠端快射第二箭才入鏡，未搭過第一箭也能卸載', async()=>{
  const {archery}=await import('./skill_bow020.mjs')
  const scene=new T.Scene(), actor=new T.Group(), bow=new T.Group(), hand=new T.Bone()
  bow.name='trial-bow'
  hand.name='mixamorigRightHand'
  actor.add(bow,hand)
  const rig=archery({T,scene,grade:()=>2,height:()=>0})
  rig.pose(actor,[0,0,0],{nock:[[0,.2],[.4,.6]]},.5)
  assert.ok(rig.live)
  let disposed=0
  scene.traverse(o=>{if(o.geometry)o.geometry.addEventListener('dispose',()=>disposed++)})
  rig.dispose()
  assert.equal(scene.children.length,0)
  assert.ok(disposed>0)
  assert.equal(rig.live,false)
})

test('裂甲：命中刷新五秒，延遲回報不延長，死亡、換代與模型替換清掉記號', async()=>{
  const {sunderMarks}=await import('../render/fx_tw_sunder.mjs')
  const scene=new T.Scene(),m={g:new T.Group(),net:{gen:1},cb:{hp:10}}
  const marks=sunderMarks({...T,TextureLoader:class {load(){return new T.Texture()}}},scene)
  const dur=R.NEW.twSunder.sunder.dur
  marks.hit(m,dur,0)
  assert.equal(marks.update(4.9),1)
  marks.hit(m,dur,0)
  assert.equal(marks.update(4),1)
  marks.hit(m,dur,4.5)
  assert.equal(marks.update(1),0)
  for(const change of [()=>m.net.gen++,()=>m.g=new T.Group(),()=>m.cb.hp=0]){
    marks.hit(m,dur,0)
    assert.equal(marks.update(0),1)
    change()
    assert.equal(marks.update(0),0)
    assert.equal(scene.children[0].visible,false)
  }
  marks.dispose()
  assert.equal(scene.children.length,0)
})

test('旋刃：五檔沿用同一套四擊時間，升降依動作時間，中斷歸零',()=>{
  for(const grade of [0,1,2,3,4]){
    const w=world('tw',{grade:()=>grade})
    assert.ok(w.C.cast('twWhirl'))
    run(w,.15)
    assert.ok(Math.abs(w.CB.hop)<1e-6)
    run(w,.35)
    assert.ok(Math.abs(w.CB.hop-.9)<1e-6)
    run(w,.35)
    assert.equal(w.CB.hop,0)
    assert.deepEqual(w.log.filter(x=>x[0]==='hit').map(x=>x[3]),[0,1,2,3])
    const other=world('tw',{grade:()=>grade})
    assert.ok(other.C.cast('twWhirl'))
    run(other,.4)
    other.CB.cast=null
    other.C.late()
    assert.equal(other.CB.hop,0)
  }
})

test('旋刃：兩筆各從刀尖起筆，低中高無筆刷，收招、換檔及中斷都能清除',async()=>{
  const {withWhirl}=await import('../render/fx_tw_whirl.mjs')
  const engine={...T,TextureLoader:class {load(){return new T.Texture()}}}
  const base={update(){},interrupt(){},dispose(){},reset(){},live:false}
  const old=globalThis.document
  globalThis.document={}
  try{
    for(const tier of [0,1,2,3,4]){
      const scene=new T.Scene(),fx=withWhirl(base,engine,scene,{tier})
      const blades=[1,-1].map(()=>({root:new T.Vector3(),tip:new T.Vector3()}))
      for(const hz of [30,60,144])for(const speed of [1,1.35]){
        const c={id:'twWhirl',t:0,S:R.NEW.twWhirl,time:{k:1/speed}}
        fx.cue('start',c)
        for(let i=1;i<hz*.8/speed;i++){
          c.t=i/hz
          const a=c.t*speed*36
          blades.forEach((b,j)=>b.tip.set(Math.cos(a+j*3),1,Math.sin(a+j*3)))
          fx.update(1/hz,blades)
          if(tier<3){assert.equal(scene.children.length,0);continue}
          if(c.t*speed<.22)continue
          assert.equal(scene.children.length,2)
          scene.children.forEach(({visible,geometry:g},j)=>{
            assert.ok(visible && g.drawRange.count<=g.index.count)
            const vertex=k=>new T.Vector3().fromBufferAttribute(g.attributes.position,k)
            const mid=k=>vertex(k).lerp(vertex(k+1),.5)
            const end=g.attributes.position.count-2
            assert.ok(mid(0).distanceTo(blades[j].tip)<1e-6)
            assert.ok(vertex(0).distanceTo(vertex(1))>.25)
            assert.ok(vertex(end).distanceTo(vertex(end+1))<.08)
            const tail=mid(end),head=mid(0)
            assert.ok(Math.abs(head.x*tail.x+head.z*tail.z)<1e-5)
            for(let n=2;n<=end;n+=2)assert.ok(mid(n).distanceTo(mid(n-2))<.06)
          })
        }
        if(hz===30)fx.interrupt()
        else if(hz===60)fx.cue('end',c)
        else fx.clearWhirl()
        assert.ok(!fx.live&&!scene.children.some(o=>o.visible))
      }
      fx.dispose()
      assert.equal(scene.children.length,0)
    }
  }finally{
    if(old===undefined)delete globalThis.document
    else globalThis.document=old
  }
})

test('旋刃在空中只避開地面攻擊',()=>{
  const w=world('tw')
  assert.ok(w.C.cast('twWhirl'))
  assert.equal(w.C.evades({}),false)
  run(w,.4)
  assert.equal(w.C.evades({shape:'arc'}),true)
  assert.equal(w.C.evades({shape:'leap'}),false)
  assert.equal(w.C.evades({air:true}),false)
  run(w,1)
  assert.equal(w.C.evades({}),false)
})

test('破盾倒數讀戰鬥狀態，停格、提早回家、死亡都不留下獨立計時',async t=>{
  const {staffSlow}=await import('./staff_slow.mjs')
  const {sunderMarks}=await import('../render/fx_tw_sunder.mjs')
  let now=0
  t.mock.method(performance,'now',()=>now)
  const scene=new T.Scene(),m={g:new T.Group(),cb:{st:'chase',hp:100,armor:25}}
  const marks=sunderMarks({...T,TextureLoader:class {load(){return new T.Texture()}}},scene)
  for(const cast of [1,2,3]){
    staffSlow.hit(m,'twSunder','solo',cast)
    marks.hit(m,staffSlow.left(m.cb),0)
    assert.equal(marks.update(20,staffSlow.left),1)
    now+=4999
    assert.equal(marks.update(0,staffSlow.left),1)
    if(cast===1)now++
    if(cast===2)staffSlow.clear(m.cb)
    if(cast===3)m.cb.st='dead'
    assert.equal(marks.update(0,staffSlow.left),0)
    assert.equal(scene.children[0].visible,false)
  }
  marks.dispose()
})

test('旋刃：命中停頓保留筆長，折返從當格刀尖重起，不接上反向的舊尾',async()=>{
  const {withWhirl}=await import('../render/fx_tw_whirl.mjs')
  const engine={...T,TextureLoader:class {load(){return new T.Texture()}}}
  const scene=new T.Scene(),center=new T.Vector3(-185,15,124)
  const old=globalThis.document
  globalThis.document={}
  try{
    const fx=withWhirl({update(){},dispose(){}},engine,scene,{tier:3})
    const c={id:'twWhirl',t:.14,S:R.NEW.twWhirl,time:{k:1}}
    fx.cue('start',c)
    function draw(a,tail,dt=1/60){
      c.t+=dt
      const at=b=>new T.Vector3(Math.sin(b),1,Math.cos(b)).add(center)
      const blades=[a,a+1.6].map(b=>({tip:at(b)}))
      fx.update(dt,blades,center)
      if(tail==null)return
      for(const [i,mesh] of scene.children.entries()){
        assert.ok(mesh.visible)
        const p=mesh.geometry.attributes.position
        const v=j=>new T.Vector3().fromBufferAttribute(p,j)
        const mid=j=>v(j).lerp(v(j+1),.5)
        assert.ok(mid(0).distanceTo(blades[i].tip)<.00002)
        assert.ok(mid(p.count-2).distanceTo(at(tail+i*1.6))<.00002)
      }
    }
    draw(2.5,null,0)
    for(const a of [3,3.5,4.1,4.6])draw(a,Math.max(2.5,a-Math.PI/2))
    for(let i=0;i<10;i++)draw(4.6,4.6-Math.PI/2,.001)
    draw(4.2,4.6)
    fx.dispose()
  }finally{
    if(old===undefined)delete globalThis.document
    else globalThis.document=old
  }
})

test('弓箭｜正式順序先取弓尖再推進飛箭，坡上移動目標扣血同格有身體高度的命中光',()=>{
  for(const id of ['bowTriple','bowEagle']){
    const w=world('bo',{height:(x,z)=>(550-z)*.12})
    const m=w.CB.target=w.foe
    m.cb.h=.55
    m.g=new T.Group()
    const range=R.NEW[id].shape.range
    let hits=0
    w.host.hit=(m,d,s,h)=>{hits++;w.C.contact(m,1,h.id)}
    assert.ok(w.C.cast(id))
    w.C.bow.pose=()=>({tip:[0,1,.55],base:[0,0,0]})
    for(let i=0;i<120;i++){
      m.Y=range-.4*Math.sin(i/30)**2
      m.g.position.y=m.Y*.12
      const prev=hits
      if(w.CB.cast)w.C.step(1/60)
      w.C.late(true)
      w.C.tick(1/60)
      if(hits===prev)continue
      const g=w.C.bow.fx.mesh.geometry,p=g.attributes.position
      let seen=false
      for(let j=0;j<g.drawRange.count*2/3;j++){
        if(Math.hypot(p.getX(j),p.getY(j)-m.g.position.y-m.cb.h,p.getZ(j)-m.Y)<1e-4)seen=true
      }
      assert.ok(seen,id+' '+i)
    }
    assert.equal(hits,R.NEW[id].n)
    w.C.bow.dispose()
  }
})


test('鐵壁四下各一次，連鎖空放有聲且第一個目標不另播通用命中',async()=>{
  const {attachGuard}=await import('./skill_cast020.mjs')
  attachGuard(data,JSON.parse(readFileSync(new URL('../../c/gs_guard.json',import.meta.url))))
  try{
    const keys=[],recording=k=>keys.push(k)
    const w=world('gs',{recording})
    assert.ok(w.C.cast('gsGuard'))
    for(let i=1;i<=4;i++){
      run(w,.12)
      assert.ok(w.C.guardHit(20,0,i))
      assert.ok(w.C.guardHit(20,0,i))
    }
    run(w,1)
    assert.deepEqual(keys,['heroBlock',...Array(4).fill('block/metal'),'counter'])
    for(const empty of [true,false]){
      keys.length=0
      const a=world('st',{recording,enemies:()=>empty?[]:[a.foe],
        hit(m,d,s,h){if(!a.C.audio('contact',h))keys.push('通用')},
        hitPoint:()=>new T.Vector3(0,1,-2)})
      assert.ok(a.C.cast('chainBolt'))
      run(a,1)
      assert.deepEqual(keys,[empty?'swing/staff/thrust':'hit/magic'])
    }
  }finally{attachGuard(data)}
})

test('27 招真實提示點：揮空、命中與早取消的聲音可通過旁聽白名單，合批重送不增減段數',async()=>{
  const {skillMix}=await import('./skill_sound020.mjs')
  const {attachGuard}=await import('./skill_cast020.mjs')
  attachGuard(data,JSON.parse(readFileSync(new URL('../../c/gs_guard.json',import.meta.url))))
  try{
    for(const [id,S] of Object.entries(R.NEW))for(const mode of ['empty','hit','cancel']){
      let f=0
      const local=[],remote=[],sent=[],p={X:0,Y:0}
      const mix=skillMix(k=>remote.push(k),()=>f)
      const w=world(S.wp,{
        recording:k=>local.push(k),
        shareSound:(cast,key,v,r)=>sent.push([sent.length+1,cast,Math.round(f*1000/60),key,v,r]),
        move(ds,dir){w.host.P.Y+=ds*Math.cos(dir)},
        place(x,y){Object.assign(w.host.P,{X:x,Y:y});return true},
        enemies:()=>mode==='empty'?[]:[w.foe],
        hit(m,d,s,h,later){
          if(!w.C.audio('contact',h)){
            const play=()=>w.C.audio('impact',h,['hit',false,s.brk])
            if(later)later(play);else play()
          }
          w.C.contact(m,1,h.id,h.back)
        },
        hitPoint:()=>new T.Vector3(0,1,-2)
      })
      w.foe.g=new T.Group()
      w.foe.net={gen:1,id:0}
      if(mode!=='empty')w.CB.target=w.foe
      assert.ok(w.C.cast(id),id)
      for(f=1;f<=235;f++){
        if(mode==='cancel'&&f===3)w.CB.cast=null
        if(S.hold&&f===Math.ceil(S.hold.full*60)+2)w.C.release()
        run(w,1/60)
        const now=Math.round(f*1000/60)
        if(f%6===0)mix.read(p,sent,false,0,now)
        mix.pump([p],p,now)
      }
      assert.deepEqual(remote,mode==='cancel'?[]:local,id+' '+mode)
      if(mode!=='cancel')assert.ok(remote.length,id)
      if(mode==='empty'&&id==='bowTriple')assert.equal(remote.length,3)
      if(mode==='empty'&&id==='twFlurry')assert.equal(remote.length,6)
      if(mode==='empty'&&id==='bowRain')assert.equal(remote.filter(k=>k==='arrow/hit/dirt').length,6)
    }
  }finally{attachGuard(data)}
})

test('遠端雙刀：姿勢先到、連續停格、過預定收勢仍在連砍，換片才交還',()=>{
  for(const id of ['twFlurry','twWhirl','twCross'])for(const speed of [.85,1,1.5]){
    const w=world('tw'), {root,hero}=skeleton('m')
    const arg=Math.round(1000/speed), n=READY[id].clip
    const r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'tw',sex:'m',x:0,y:0,f:0,anim:{n,ts:0,t:.04}}
    receiver(w.host,data,()=>1000)(r,[1,'v20',id,1,0,arg],[])
    const s=r.show20
    assert.ok(s.pose(1001))
    assert.ok(Math.abs(r.cur.time-.04)<1e-5)
    for(const [ms,shown,expected] of [[150,.12,.12],[300,.12,.12],[350,.1,.12],[R.NEW[id].cast*arg+80,.25,.25]]){
      Object.assign(r.anim,{drawAt:1000+ms,shown})
      assert.ok(s.pose(1000+ms))
      assert.ok(s.posing && !s.released)
      assert.ok(Math.abs(r.cur.time-expected)<1e-5,id+' '+speed+' '+r.cur.time)
    }
    r.anim.n='Sword_Idle'
    s.pose(1000+R.NEW[id].cast*arg+100)
    assert.ok(!s.posing && s.released)
    s.dispose()
  }
})

test('遠端旋刃：先到的姿勢使用旋刃本身，後到的施放事件不能重啟片段',()=>{
  const w=world('tw'), {root,hero}=skeleton('f'), recv=receiver(w.host,data,()=>1000)
  const r={root,g:hero,mix:new T.AnimationMixer(root),armIn:'tw',sex:'f',x:0,y:0,f:0,anim:{n:'TW_WHIRL',ts:0,t:.2},acts:{Idle:{}}}
  recv.prepare(r)
  const src=readFileSync(new URL('../../mp/mp.js',import.meta.url),'utf8')
  const play=new Function('H',src.slice(src.indexOf('function playAnim('),src.indexOf('\n}',src.indexOf('function playAnim('))+2)+';return playAnim')({THREE:T})
  r.anim.once=true
  play(r,false)
  const act=r.cur
  assert.equal(act,r.skillPool.action('TW_WHIRL'))
  recv(r,[1,'v20','twWhirl',1,0,667],[])
  r.show20.pose(1000)
  assert.equal(r.cur,act)
  assert.ok(Math.abs(act.time-.2)<1e-6)
  r.show20.dispose()
})
