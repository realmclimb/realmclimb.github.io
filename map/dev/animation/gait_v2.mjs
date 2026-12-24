import { contacts, padHeight } from './contacts.mjs'
import { ease, wrap } from './timing.mjs'
import { headroom } from './headroom.mjs'

const mix = (a, b, w) => a + (b - a) * w
const shortest = (d) => wrap(d + 0.5) - 0.5

// 一個共用落掌週期。只在換招、離場和跳位清錨，速度反覆跨界不重播起步。
export function wolfGait(T, rig, clips) {
  const species = rig.species,
    names = species.clips
  const pads = contacts(T, rig)
  const neck = species.neck.map((n) => rig.root.getObjectByName(n))
  // 換檔速度與奔跑步幅。灰狼的奔跑原片一步跨得比需要的大，縮到 82%；野豬的片段已照遊戲速度烘好
  const gears = species.pace ?? { trotFrom: 1.35, trotTo: 3.05, runFrom: 3.1, runTo: 6, run: 6.6, reach: 0.82 }
  const limit = species.pace ? null : headroom(T, rig, neck)
  const original = neck.map((b) => b.quaternion.clone())
  const feet = {},
    contact = { feet }
  const keys = Object.keys(clips[names.walk].feet)
  for (const key of keys) feet[key] = { start: 0, duty: 1 }
  // 每隻腳：地面速度 vel、照原片踏時的步向量 way（都是世界座標）
  const walks = pads.states.map(() => ({ x: 0, z: 0, dx: 0, dz: 1, vel: new T.Vector3(), way: new T.Vector3() })),
    ways = walks.map((w) => w.way),
    step = { dt: 0, rate: 0, free: false, rest: false, vel: walks.map((w) => w.vel) }
  // 自己踏步時的承重窗：對角兩腳一起，後腳略早。位置固定，走換小跑也不挪動，半空中的腳不會突然被判成該落地
  const OWN = [0, 0.5, 0.46, 0.96]
  let phase = 0,
    time = 0,
    speed = 0,
    corrected = false,
    still = true,
    vx = 0,
    vz = 0,
    turnRate = 0,
    gear = 0,
    calm = false,
    heading,
    name = names.idle
  function restore() {
    pads.restore()
    if (corrected) for (let i = 0; i < neck.length; i++) neck[i].quaternion.copy(original[i])
    corrected = false
  }
  function reset() {
    restore()
    pads.reset()
    phase = speed = time = vx = vz = turnRate = gear = 0
    still = true
    heading = undefined
    for (const w of walks) ((w.dx = 0), (w.dz = 1))
    name = names.idle
  }
  // lateral、ahead＝這一格往身體右側、前方各移了多少公尺（左、後是負的）
  function update(dt, dist, y, floor, combat, lateral = 0, ahead = dist) {
    restore()
    time += dt
    // 每隻腳「地面在腳下怎麼走」：身體的移動加上身體轉動帶出來的那一份。對峙繞圈時狼一邊側移、後退一邊轉身盯人，
    // 轉身那份常比移動還大；只看移動的話，腳被釘在地上拖到極限才整排彈回來。
    const h = rig.root.rotation.y
    const spin = heading === undefined ? 0 : Math.atan2(Math.sin(h - heading), Math.cos(h - heading)) / Math.max(0.001, dt)
    heading = h
    const k = 1 - Math.exp(-dt * 14)
    vx = mix(vx, -lateral / Math.max(0.001, dt), k) // 模型正面是 +Z，身體右側是 -X
    vz = mix(vz, ahead / Math.max(0.001, dt), k)
    turnRate = mix(turnRate, Math.max(-6, Math.min(6, spin)) * (1 - ease((Math.hypot(vx, vz) - 2.6) / 1.6)), k)
    let sum = 0
    for (let i = 0; i < 4; i++) {
      const w = walks[i], r = pads.states[i].basis
      w.x = vx + turnRate * (r.z + (rig.ahead || 0))
      w.z = vz - turnRate * r.x
      sum += w.x * w.x + w.z * w.z
    }
    const pace = Math.sqrt(sum / 4)
    // 原地急轉時腳下的地面也走得很快，但那不是奔跑：只換到小跑為止，腿由自己踏。原本會切到奔跑片段，前腳被留在一公尺外
    const actual = Math.min(11, Math.max(dist / Math.max(0.001, dt), Math.min(2.4, 0.8 * pace)))
    // 遊走抵達目標時實速會直接歸零。減速先卸下奔跑姿勢，再收掌停步。
    const brake = combat ? 20 : mix(16, 5, ease((speed - 0.85) / 2.1))
    speed = mix(speed, actual, 1 - Math.exp(-dt * (actual > speed ? 15 : brake)))
    // 身體往前走：照原片踏。側移、後退、轉身：原片只有前後踏的一步，改由每隻腳自己從抬起點擺到落點（contacts.mjs）。
    // 步相一律往前走，換邊、前進換後退時節拍不中斷；踩著的腳不動，抬起的腳改落到新方向。
    const plain = pace > 0.05 ? Math.max(0, vz / pace) : 1
    const size = mix(0.58 * Math.min(1, pace / 0.9), 1, ease(plain))
    const turnTo = 1 - Math.exp(-dt * 11)
    let bent = 0
    for (let i = 0; i < 4; i++) {
      const w = walks[i], n = pace > 0.2 ? size / pace : 0
      w.dx = mix(w.dx, w.x * n, turnTo)
      w.dz = mix(w.dz, n ? w.z * n : 1, turnTo)
      bent = Math.max(bent, Math.abs(w.dx), Math.abs(1 - w.dz))
      w.way.set(w.dx * Math.cos(h) + w.dz * Math.sin(h), 0, w.dz * Math.cos(h) - w.dx * Math.sin(h))
      w.vel.set(w.x * Math.cos(h) + w.z * Math.sin(h), 0, w.z * Math.cos(h) - w.x * Math.sin(h))
    }
    const warp = bent > 0.06
    const walk = combat ? names.fight : names.walk
    // 站 0、走 1、小跑 2、奔跑 3，照速度換檔，但一格最多換一成半。同伴讓開、被推一把時速度一格就跳上去，
    // 整副姿勢曾經跟著一格換掉，尾巴甩 30 公分
    const want = ease(speed / 0.85) + ease((speed - gears.trotFrom) / (gears.trotTo - gears.trotFrom)) + ease((speed - gears.runFrom) / (gears.runTo - gears.runFrom))
    gear += Math.max(-dt * 9, Math.min(dt * 9, want - gear))
    const moving = Math.min(1, gear), trot = Math.min(1, Math.max(0, gear - 1)), run = Math.max(0, gear - 2)
    calm = !combat && !!rig.actions[names.calm]
    const rest = calm ? names.calm : names.idle
    const left = moving < 1 ? rest : trot < 1 ? walk : names.trot
    const right = moving < 1 ? walk : trot < 1 ? names.trot : names.run
    const u = moving < 1 ? moving : trot < 1 ? trot : run
    const a = clips[left],
      b = clips[right]
    const sa = left === walk ? 0.88 + 0.12 * ease(speed / 1.6) : 1
    const sb = right === names.run ? Math.max(speed, gears.run) / (b.speed * gears.reach) : right === walk ? 0.88 : 1
    const da = a ? a.speed * a.duration * sa : b.speed * b.duration * sb
    const db = b.speed * b.duration * sb
    const length = mix(da, db, u)
    // 對峙時一律自己踏：直走、斜走、側移、後退之間來回換，照片段走會一直交接
    step.free = (warp || combat) && run < 0.25
    step.rest = pace < 0.12
    step.rate = step.free ? (step.rest ? 0 : Math.min(3.3, (1.15 + 0.6 * pace) * pads.stretch())) : dist / Math.max(0.001, dt) / Math.max(0.1, length)
    step.dt = dt
    step.spin = turnRate
    const duty = mix(0.62, 0.5, ease((pace - 0.8) / 2.2))
    // 四腳站定要開始繞、轉、退：從落後得比較多的那一對對角腳正要離地的時刻起步，不會先被拖著走半圈才輪到它
    if (step.free && still && !pads.flying()) phase = wrap(duty + (pads.behind(step.vel) ? 0.5 : 0) + 0.01)
    still = moving < 0.05 || step.rest && !pads.flying()
    phase = wrap(phase + step.rate * dt)
    const pa = a ? wrap(phase + a.feet.frontToeL.start) : 0
    const pb = wrap(phase + b.feet.frontToeL.start)
    rig.sample(left, a ? pa * a.duration : time % rig.duration(left), right, pb * b.duration, u)
    name = u > 0.5 ? right : left
    if (run && limit) {
      for (let i = 0; i < neck.length; i++) original[i].copy(neck[i].quaternion)
      corrected = true
      limit(run)
    }
    // 接地窗也沿週期最短弧混合，不能在換步的那格把另一隻腳鎖回地面。
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i],
        l = a?.feet[key],
        r = b.feet[key],
        target = feet[key]
      const x = l ? l.start - a.feet.frontToeL.start : r.start - b.feet.frontToeL.start
      target.start = step.free ? OWN[i] : wrap(x + shortest(r.start - b.feet.frontToeL.start - x) * u)
      target.duty = step.free ? duty : mix(l ? l.duty : 0.999, r.duty, u)
    }
    const h0 = a ? padHeight(left, a, species) : species.height.idle
    rig.root.position.y = y + mix(h0, padHeight(right, b, species), u) + run * species.height.runLift
    return pads.apply(moving > 0.02 && !(step.free && step.rest) ? contact : null, phase, mix(sa, sb, u), floor, 1, ease((run - 0.2) / 0.5) * (1 - ease((bent - 0.06) / 0.35)), ways, step)
  }
  return {
    update,
    reset,
    // 平常站姿與備戰站姿互換時，由外層的接續層混過去
    get calm() {
      return calm
    },
    get name() {
      return name
    },
    get phase() {
      return phase
    },
  }
}

// 鹿保留原本戰鬥用播放器。移動時單獨從三組旋轉軌抽樣，避免重設時間或改動判定。
export function deerGait(T, m, skin) {
  // 三段的左前蹄落地相位（blender/stride.py 印出來的著地格）。對齊之後走換跑才不會兩條腿在半空交叉
  const LAND = [4 / 48, 15 / 30, 12 / 28]
  const clips = [m.cb.walk, m.cb.trot, m.cb.run].map((k) => m.acts?.[k]?.getClip())
  if (clips.some((c) => !c)) return null
  const tracks = []
  for (const bone of skin.skeleton.bones) {
    const sources = clips.map((c) => c.tracks.find((t) => t.name === bone.name + '.quaternion'))
    if (sources.some((t) => !t)) continue
    tracks.push({ bone, curves: sources.map((t) => t.createInterpolant()) })
  }
  // 身體起伏也要跟同一個步相。原本只換轉角，起伏照混合器另一個相位播（起播是亂數），蹄子有時踩進地裡、有時浮著
  const rises = []
  for (const bone of skin.skeleton.bones) {
    const sources = clips.map((c) => c.tracks.find((t) => t.name === bone.name + '.position'))
    if (sources.every((t) => t?.times.length > 1)) rises.push({ bone, curves: sources.map((t) => t.createInterpolant()) })
  }
  const p = new T.Vector3(),
    r = new T.Vector3()
  const q = new T.Quaternion(),
    b = new T.Quaternion()
  let phase = 0
  // 站、走、小跑、奔跑之間的混合一格最多換一成多。從站姿起跑時三格就換完，腿會一口氣掃過去
  let gear = 0
  // 停下來要淡回站姿才算完。原本一停就切斷、又一直記著上次的走路比例，停步和再起步那一格頭都會甩二、三十公分
  walk.on = () => gear > 0
  walk.stand = (dt) => { gear = Math.max(0, gear - dt * 9) }
  return walk
  function walk(speed, distance, dt = 1 / 60) {
    const want = ease(speed / 0.72) + ease((speed - 0.8) / 1.8) + ease((speed - 2.75) / 2.45)
    gear += Math.max(-dt * 9, Math.min(dt * (gear < 1 ? 14 : 8), want - gear))
    const trot = Math.max(0, Math.min(1, gear - 1)),
      run = Math.max(0, gear - 2)
    const left = trot < 1 ? 0 : 1,
      u = trot < 1 ? trot : run
    const stride = mix(
      mix(clips[0].duration * 1, clips[1].duration * 1.9, trot),
      clips[2].duration * 7.2,
      run,
    )
    phase = wrap(phase + distance / Math.max(0.1, stride))
    const at = (i) => wrap(phase + LAND[i]) * clips[i].duration
    const weight = Math.min(1, gear)
    for (let j = 0; j < tracks.length; j++) {
      const t = tracks[j]
      q.fromArray(t.curves[left].evaluate(at(left))).normalize()
      b.fromArray(t.curves[left + 1].evaluate(at(left + 1))).normalize()
      t.bone.quaternion.slerp(q.slerp(b, u), weight)
    }
    for (let j = 0; j < rises.length; j++) {
      const t = rises[j]
      p.fromArray(t.curves[left].evaluate(at(left)))
      r.fromArray(t.curves[left + 1].evaluate(at(left + 1)))
      t.bone.position.lerp(p.lerp(r, u), weight)
    }
  }
}
