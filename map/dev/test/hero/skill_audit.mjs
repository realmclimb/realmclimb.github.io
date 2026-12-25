// 在庫根執行 node map/dev/test/hero/skill_audit.mjs gsSweep（需 three）
// 0 正常，1 發現異常，2 無法量測。片段從第 0 格起，施放第一步為第 1 格。
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { attachClip, attachLunge, attachWave, READY, clipsOf, createCaster } from '../../game/skill_cast020.mjs'
import { NEW } from '../../game/skill_rules.mjs'
import { tracks } from '../../animation/weapon_tracks.mjs'
const T = createRequire(import.meta.url)('three')
const id = process.argv[2]
if (!Object.hasOwn(READY, id) || !NEW[id]) {
  console.error('請指定已接線技能', Object.keys(READY).join(' '))
  process.exit(2)
}
const G = READY[id],
  skill = NEW[id],
  rates = [30, 60, 144]
const at = (p) => new URL('../../../' + p, import.meta.url)
const json = (p) => JSON.parse(readFileSync(at(p)))
const data = attachLunge(attachWave(json('c/skill020.json'),json('c/gs_wave.json')),json('c/gs_lunge.json')),
  base = { m: json('cc/base_m.json'), f: json('cc/base_f.json') }
attachClip(data,json('c/gs_sky.json'),'GS_SKY')
attachClip(data,json('c/tw_back.json'),'TW_BACK')
attachClip(data,json('c/st_ice.json'),'ST_ICE')
attachClip(data,json('c/st_nova.json'),'ST_NOVA')
attachClip(data,json('c/bo_bind.json'),'BO_BIND')
attachClip(data,json('c/bo_charge.json'),'BO_CHARGE')
attachClip(data,json('c/bo_eagle.json'),'BO_EAGLE')
attachClip(data,json('c/bo_hop.json'),'BO_HOP')
attachClip(data,json('c/bo_pierce.json'),'BO_PIERCE')
attachClip(data,json('c/bo_quick.json'),'BO_QUICK')
attachClip(data,json('c/bo_rain.json'),'BO_RAIN')
attachClip(data,json('c/bo_triple.json'),'BO_TRIPLE')
attachClip(data,json('c/st_chain.json'),'ST_CHAIN')
attachClip(data,json('c/st_bloom.json'),'ST_BLOOM')
attachClip(data,json('c/st_thunder.json'),'ST_THUNDER')
attachClip(data,json('c/st_meteor.json'),'ST_METEOR')
const fail = (...args) => {
  console.error('異常', ...args)
  process.exitCode = 1
}
console.log(id, G.clip, skill.name)

// 與 arm_natural 共用同一份底模及 meshopt 解碼方式，另取完整三角索引。
async function mesh(sex) {
  const J = base[sex],
    bin = readFileSync(at(`cc/base_${sex}.bin`)),
    box = { module: {}, WebAssembly, Uint8Array, Promise, console }
  vm.runInNewContext(readFileSync(at('cc/meshopt_decoder.js'), 'utf8') + ';this.D=MeshoptDecoder', box)
  await box.D.ready
  const nodes = J.nodes.map((n) => {
    const o = new T.Bone()
    o.name = (n.name || '').replace(/^mixamorig:?/, '')
    if (n.translation) o.position.fromArray(n.translation)
    if (n.rotation) o.quaternion.fromArray(n.rotation)
    if (n.scale) o.scale.fromArray(n.scale)
    return o
  })
  J.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])))
  nodes.filter((o) => !o.parent).forEach((o) => o.updateMatrixWorld(true))
  const views = {},
    view = (i) =>
      (views[i] ??= (() => {
        const v = J.bufferViews[i],
          c = v.extensions?.EXT_meshopt_compression
        if (!c) return { d: new Uint8Array(bin.buffer, bin.byteOffset + (v.byteOffset || 0), v.byteLength), s: v.byteStride }
        const out = new Uint8Array(c.count * c.byteStride)
        box.D.decodeGltfBuffer(
          out,
          c.count,
          c.byteStride,
          new Uint8Array(bin.buffer, bin.byteOffset + (c.byteOffset || 0), c.byteLength),
          c.mode,
          c.filter,
        )
        return { d: out, s: c.byteStride }
      })())
  const TY = {
      5120: [Int8Array, 127],
      5121: [Uint8Array, 255],
      5122: [Int16Array, 32767],
      5123: [Uint16Array, 65535],
      5126: [Float32Array, 1],
    },
    N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
  const read = (i) => {
    const a = J.accessors[i],
      { d, s } = view(a.bufferView),
      [K, top] = TY[a.componentType],
      n = N[a.type],
      w = K.BYTES_PER_ELEMENT,
      step = s || n * w,
      out = new Float32Array(a.count * n),
      dv = new DataView(d.buffer, d.byteOffset)
    const get = {
      Int8Array: 'getInt8',
      Uint8Array: 'getUint8',
      Int16Array: 'getInt16',
      Uint16Array: 'getUint16',
      Float32Array: 'getFloat32',
    }[K.name]
    for (let k = 0; k < a.count; k++)
      for (let j = 0; j < n; j++)
        out[k * n + j] = dv[get]((a.byteOffset || 0) + k * step + j * w, true) / (a.normalized ? top : 1)
    return out
  }
  const at0 = J.nodes.findIndex((n) => n.mesh != null && n.skin != null),
    P = J.meshes[J.nodes[at0].mesh].primitives[0].attributes,
    skin = J.skins[J.nodes[at0].skin]
  const pos = read(P.POSITION),
    si = read(P.JOINTS_0),
    sw = read(P.WEIGHTS_0),
    inv = read(skin.inverseBindMatrices),
    names = skin.joints.map((j) => nodes[j].name),
    bone = Object.fromEntries(nodes.filter((o) => o.name).map((o) => [o.name, o]))
  const indices = read(J.meshes[J.nodes[at0].mesh].primitives[0].indices)
  const points = new Map(),
    sides = [[], []],
    inverse = names.map((_, i) => new T.Matrix4().fromArray(inv, 16 * i))
  const majority = new Uint8Array(pos.length / 3)
  const labels = Array.from({ length: pos.length / 3 }, (_, i) => {
    let k = i * 4
    for (let j = k + 1; j < i * 4 + 4; j++) if (sw[j] > sw[k]) k = j
    majority[i] = sw[k] > 0.5
    const match = /^(Left|Right)(UpLeg|Leg|Foot|Toe)/.exec(names[si[k]])
    return match ? Number(match[1] === 'Right') : -1
  })
  // 三點都由同側腿主導才算，排除胯部相連的面。
  for (let i = 0; i < indices.length; i += 3) {
    const ids = Array.from(indices.subarray(i, i + 3)),
      side = labels[ids[0]]
    if (side < 0 || ids.some((k) => labels[k] !== side)) continue
    const v = ids.map((k) => {
      if (!points.has(k)) points.set(k, new T.Vector3())
      return points.get(k)
    })
    sides[side].push({ v, box: new T.Box3(), strong: ids.every((k) => majority[k]) })
  }
  if (sides.some((a) => !a.length)) throw Error('缺腿部三角面')
  bone.Hips.parent?.remove(bone.Hips)
  const temp = new T.Vector3()
  return (clip, f) => {
    data.parts.forEach((name, k) => bone[name].quaternion.fromArray(clip.rot[k], 4 * f).normalize())
    bone.Hips.position.fromArray(clip.hips, 3 * f).multiplyScalar(0.0001)
    bone.Hips.updateMatrixWorld(true)
    const matrices = skin.joints.map((j, k) => nodes[j].matrixWorld.clone().multiply(inverse[k]))
    for (const [i, p] of points) {
      p.setScalar(0)
      for (let j = 4 * i; j < 4 * i + 4; j++)
        if (sw[j]) p.addScaledVector(temp.fromArray(pos, 3 * i).applyMatrix4(matrices[si[j]]), sw[j])
    }
    for (const list of sides) for (const t of list) t.box.setFromPoints(t.v)
    return intersect(...sides)
  }
}

// 先沿高度篩選，再雙向測邊穿面，排除只碰邊或共面的情形。
function intersect(left, right) {
  const plane = new T.Plane(),
    p = new T.Vector3(),
    uv = new T.Vector3()
  function pierces([a, b, c], v) {
    plane.setFromCoplanarPoints(a, b, c)
    for (let i = 0; i < 3; i++) {
      const u = v[i],
        w = v[(i + 1) % 3],
        d = plane.distanceToPoint(u),
        e = plane.distanceToPoint(w)
      if (d * e >= 0) continue
      p.lerpVectors(u, w, d / (d - e))
      if (T.Triangle.getBarycoord(p, a, b, c, uv) && Math.min(uv.x, uv.y, uv.z) > 0) return true
    }
    return false
  }
  for (const list of [left, right]) list.sort((a, b) => a.box.min.y - b.box.min.y)
  let start = 0, mixed = false
  for (const a of left) {
    while (start < right.length && right[start].box.max.y < a.box.min.y) start++
    for (let j = start; j < right.length && right[j].box.min.y <= a.box.max.y; j++) {
      const b = right[j]
      if (a.box.intersectsBox(b.box) && (pierces(a.v, b.v) || pierces(b.v, a.v))) {
        // 兩面共六個頂點的主骨都須過半。混合區先記下，繼續找同格其他面。
        if (a.strong && b.strong) return 'strict'
        mixed = true
      }
    }
  }
  return mixed ? 'mixed' : null
}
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
function world(sex, extra) {
  const S = skeleton(sex),
    acts = {},
    CB = { skCd: {}, gcd: 0, mp: 1000, target: null, cast: null, engagedT: 0 }
  // 角色正前方 +Z 映到地圖 -Y，規則層朝向為 π。
  const host = {
    T,
    scene: new T.Scene(),
    P: { X: 0, Y: 0, head: Math.PI },
    CB,
    hero: () => S.hero,
    root: () => S.root,
    sex: () => sex,
    mixer: () => (S.mix ||= new T.AnimationMixer(S.root)),
    acts: () => acts,
    D: () => ({ atkSpeed: 1 }),
    hand: () => skill.wp,
    tier: () => 1,
    aim: () => Math.PI,
    move(ds, dir) { host.P.X += ds * Math.sin(dir); host.P.Y += ds * Math.cos(dir); S.hero.position.set(host.P.X, 0, -host.P.Y) },
    can: () => true,
    draw: () => false,
    cooldown: (s) => s,
    hold() {},
    done() {},
    say() {},
    name() {},
    stop() {},
    shake() {},
    sfx() {},
    height: () => 0,
    rocks: null,
    light: null,
    grade: () => 0,
    ...extra,
  }
  return { host, CB, C: createCaster(host, data) }
}
function replay(w, hz, step) {
  try {
    if (!w.C.cast(id)) throw Error('無法施放 ' + id)
    for (let frame = 1; frame <= (skill.cast + 1) * hz; frame++) {
      step(frame)
      w.C.tick(1 / hz)
      if (w.CB.cast) w.C.step(1 / hz)
      w.C.late()
    }
  } finally {
    w.C.fx.dispose()
  }
}
function timing(sex, sample, hz, speed) {
  const hits = [],
    front = [],
    target = { X: 0, Y: -1.5, cb: { hp: 1000, body: 0.5, st: 'chase' } }
  let frame = 0,
    prev
  const w = world(sex, {
    D: () => ({ atkSpeed: speed }),
    enemies: () => [target],
    hit: () => hits.push(frame),
    hold: (_, t) => {
      const tips = sample(t)
      if (prev) for (const { i } of crossings(prev, tips)) front.push([G.gear[i], frame])
      prev = tips
    },
  })
  replay(w, hz, (f) => (frame = f))
  console.log(sex, hz, speed, '結算格', hits, '越線格', front)
  if (!hits.length) fail('正前方靶未命中，請確認招式範圍')
}

// 可重播的轉動夾具，隔離動作修改對佇列的影響。火花計數點為 host.hit 延後回呼，無需 GPU。
function sparks(hz, mode) {
  let frame = 0,
    hand = skill.wp
  const hits = [],
    shown = [],
    angles = skill.shape.t === 'circle' ? [-120, -65, 160] : [-5, 0, 5]
  const foes = angles.map((z) => ({
    X: Math.sin((z * Math.PI) / 180) * 2,
    Y: -Math.cos((z * Math.PI) / 180) * 2,
    cb: { hp: 1000, body: 0.5, st: 'chase' },
    z,
  }))
  const last = foes.at(-1)
  const w = world('m', {
    hand: () => hand,
    enemies: () => foes.filter((m) => !m.hide),
    hit: (m, d, S, r, later) => {
      const entry = { z: m.z, frame, deferred: !!later }
      hits.push(entry)
      const emit = () => shown.push({ entry, frame })
      if (later) later(emit)
      else emit()
    },
  })
  const sword = new T.Group()
  sword.name = G.gear[0]
  w.host.root().add(sword)
  w.host.hold = (_, t) => (sword.rotation.y = (t - skill.at) * 23)
  replay(w, hz, (f) => {
    frame = f
    if (!hits.length || frame !== hits[0].frame + 1) return
    if (mode === 'dead') {
      last.cb.hp = 0
      last.cb.st = 'dead'
    }
    if (mode === 'gone') last.hide = true
    if (mode === 'swap') hand = skill.wp === 'tw' ? 'gs' : 'tw'
    if (mode === 'dispose') w.C.fx.dispose()
    if (mode === 'root') w.host.root = () => null
    if (mode === 'cancel') w.CB.cast = null
  })
  if (!hits.length) {
    fail(hz, '火花靶未命中')
    return false
  }
  if (!hits.some((h) => h.deferred)) {
    console.log(hz, '無延後回呼，失效與播序不適用')
    return false
  }
  const first = hits[0].frame
  console.log(
    hz,
    mode,
    '結算',
    hits.map((h) => h.z + '@' + h.frame).join(),
    '回呼',
    shown.map((s) => s.entry.z + '@' + s.frame).join(),
  )
  if (new Set(shown.map((s) => s.entry)).size !== shown.length) fail(hz, mode, '重播')
  if (mode === 'normal' || mode === 'cancel') {
    if (hits.some((h) => !shown.some((s) => s.entry === h))) fail(hz, mode, '漏播')
  }
  if (mode === 'normal' && skill.shape.t === 'circle') {
    if (!angles.every((z) => hits.some((h) => h.z === z))) fail(hz, '三靶未全中')
    const order = shown.map((s) => s.entry.z)
    if (order.some((z, i) => i && z < order[i - 1])) fail(hz, '逆序')
    if (shown[0] && shown[0].frame === shown[1]?.frame) fail(hz, '前兩靶同格')
  }
  const stale = shown.filter(
    (s) =>
      s.frame > first &&
      s.entry.frame === first &&
      (['root', 'dispose'].includes(mode) || (['dead', 'gone'].includes(mode) && s.entry.z === last.z)),
  )
  if (['swap', 'cancel'].includes(mode) && shown.some((s) => s.entry.frame === first && s.frame > first + 1))
    fail(hz, mode, '中斷後仍有延遲回呼')
  if (stale.length)
    fail(
      hz,
      mode,
      '失效後仍觸發',
      stale.map((s) => s.entry.z),
    )
  return true
}

async function main() {
  for (const sex of 'mf') {
    const clip = data.clips[G.clip][sex] || data.clips[G.clip].m
    const test = await mesh(sex),
      bad = [], mixed = []
    for (let f = 0; f < clip.hips.length / 3; f++) {
      const result = test(clip, f)
      if (result === 'strict') bad.push(f)
      if (result === 'mixed') mixed.push(f)
    }
    if (mixed.length) console.warn('警告', sex, '僅混合權重區相交格', mixed)
    if (bad.length) fail(sex, '兩腿相穿格', bad)
    else if (!mixed.length) console.log(sex, '兩腿未相穿')
    const sample = player(sex),
      events = precise(sample, clip.dur)
    console.log(
      sex,
      '正前方秒數',
      events.map((e) => e.blade + '@' + e.t.toFixed(5)),
      '首擊',
      skill.at,
    )
    // 直劈、突刺等沒有橫掃越線的要求，僅列資料。
    if (skill.shape.t === 'circle' && !events.some((e) => Math.abs(e.t - skill.at) <= 1 / 60))
      fail(sex, '環掃越線與首擊差超過 1/60 秒')
    for (const hz of rates) for (const speed of [1, 1.4]) timing(sex, sample, hz, speed)
  }
  for (const hz of rates)
    if (sparks(hz, 'normal')) for (const mode of ['dead', 'gone', 'root', 'dispose', 'swap', 'cancel']) sparks(hz, mode)
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 2
})
