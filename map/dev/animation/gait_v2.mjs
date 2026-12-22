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
  const limit = headroom(T, rig, neck)
  const original = neck.map((b) => b.quaternion.clone())
  const feet = {},
    contact = { feet }
  const keys = Object.keys(clips[names.walk].feet)
  for (const key of keys) feet[key] = { start: 0, duty: 1 }
  let phase = 0,
    time = 0,
    speed = 0,
    corrected = false,
    vx = 0,
    vz = 0,
    turned = 0,
    name = names.idle
  function restore() {
    pads.restore()
    if (corrected) for (let i = 0; i < neck.length; i++) neck[i].quaternion.copy(original[i])
    corrected = false
  }
  function reset() {
    restore()
    pads.reset()
    phase = speed = time = vx = vz = turned = 0
    name = names.idle
  }
  const way = new T.Vector3(),
    ahead3 = new T.Vector3()
  // lateral、ahead＝這一格往身體右側、前方各移了多少公尺（左、後是負的）
  function update(dt, dist, y, floor, combat, lateral = 0, ahead = dist) {
    restore()
    time += dt
    const actual = Math.min(11, dist / Math.max(0.001, dt))
    // 遊走抵達目標時實速會直接歸零。減速先卸下奔跑姿勢，再收掌停步。
    const brake = combat ? 20 : mix(16, 5, ease((speed - 0.85) / 2.1))
    speed = mix(speed, actual, 1 - Math.exp(-dt * (actual > speed ? 15 : brake)))
    // 對峙繞圈時身體朝著玩家往旁邊走、也會後退，原本照樣播往前踏的步子，四掌整排橫著滑。
    // 把每一步的跨距轉到實際移動方向，側移時步子縮小、踏得更勤，兩側的腿才不會互相穿過。
    const k = 1 - Math.exp(-dt * 14)
    vx = mix(vx, lateral / Math.max(0.001, dt), k)
    vz = mix(vz, ahead / Math.max(0.001, dt), k)
    const pace = Math.hypot(vx, vz),
      across = pace > 0.25 ? Math.min(1, Math.abs(vx) / pace) : 0
    const want = pace > 0.25 && (across > 0.12 || vz < 0) ? 1 : 0
    turned += Math.max(-dt * 7, Math.min(dt * 7, want - turned))
    const warp = turned > 0.001
    const shrink = 1 - turned * (0.42 * across + (vz < 0 ? 0.2 * (1 - across) : 0))
    if (warp) {
      const h = rig.root.rotation.y
      // 模型正面是 +Z；身體右側是 -X
      // 被打退、換邊時方向會反轉。慢到近乎停住就縮小跨距，不讓四掌在一格內從前擺翻到後擺
      way.set(Math.sin(h) * vz - Math.cos(h) * vx, 0, Math.cos(h) * vz + Math.sin(h) * vx).divideScalar(Math.max(pace, 0.9))
      ahead3.set(Math.sin(h), 0, Math.cos(h))
      way.lerpVectors(ahead3, way, turned)
    }
    const walk = combat ? names.fight : names.walk
    const moving = ease(speed / 0.85)
    const trot = ease((speed - 1.35) / 1.7)
    const run = ease((speed - 3.1) / 2.9)
    const left = moving < 1 ? names.idle : trot < 1 ? walk : names.trot
    const right = moving < 1 ? walk : trot < 1 ? names.trot : names.run
    const u = moving < 1 ? moving : trot < 1 ? trot : run
    const a = clips[left],
      b = clips[right]
    const sa = left === walk ? 0.88 + 0.12 * ease(speed / 1.6) : 1
    const sb = right === names.run ? Math.max(speed, 6.6) / (b.speed * 0.82) : right === walk ? 0.88 : 1
    const da = a ? a.speed * a.duration * sa : b.speed * b.duration * sb
    const db = b.speed * b.duration * sb
    const length = mix(da, db, u)
    phase = wrap(phase + dist / Math.max(0.1, length * shrink))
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
      target.start = wrap(x + shortest(r.start - b.feet.frontToeL.start - x) * u)
      target.duty = mix(l ? l.duty : 0.999, r.duty, u)
    }
    const h0 = a ? padHeight(left, a, species) : species.height.idle
    rig.root.position.y = y + mix(h0, padHeight(right, b, species), u) + run * species.height.runLift
    return pads.apply(moving > 0.02 ? contact : null, phase, mix(sa, sb, u) * shrink, floor, 1, run > 0.25, warp ? way : null)
  }
  return {
    update,
    reset,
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
  const clips = [m.cb.walk, m.cb.trot, m.cb.run].map((k) => m.acts?.[k]?.getClip())
  if (clips.some((c) => !c)) return null
  const tracks = []
  for (const bone of skin.skeleton.bones) {
    const sources = clips.map((c) => c.tracks.find((t) => t.name === bone.name + '.quaternion'))
    if (sources.some((t) => !t)) continue
    tracks.push({ bone, curves: sources.map((t) => t.createInterpolant()) })
  }
  const q = new T.Quaternion(),
    b = new T.Quaternion()
  let phase = 0
  return (speed, distance) => {
    const trot = ease((speed - 0.8) / 1.8),
      run = ease((speed - 2.75) / 2.45)
    const left = trot < 1 ? 0 : 1,
      u = trot < 1 ? trot : run
    const stride = mix(
      mix(clips[0].duration * 0.76, clips[1].duration * 1.91, trot),
      clips[2].duration * 8,
      run,
    )
    phase = wrap(phase + distance / Math.max(0.1, stride))
    const weight = ease(speed / 0.72)
    for (let j = 0; j < tracks.length; j++) {
      const t = tracks[j]
      q.fromArray(t.curves[left].evaluate(phase * clips[left].duration)).normalize()
      b.fromArray(t.curves[left + 1].evaluate(phase * clips[left + 1].duration)).normalize()
      t.bone.quaternion.slerp(q.slerp(b, u), weight)
    }
  }
}
