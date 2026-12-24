import { bossMotion } from './boss_motion.mjs'
import clips from './boss_clips.mjs'
// 只改本格顯示。下一格在 AI、骨架、地形之前還原，招式的相位與碰撞中心不跟著演出移動。
const sat = (x) => Math.max(0, Math.min(1, x))
const ease = (x) => sat(x) ** 2 * (3 - 2 * sat(x))
const peak = (x, a, b, c) => ease((x - a) / (b - a)) * (1 - ease((x - b) / (c - b)))
const palette = {
  grass: [0x667d39, 0x9eb85b, 0x8a623f],
  mud: [0x654b35, 0x946741, 0x6e5744],
  stone: [0x7e7970, 0xb5a790, 0x544f49],
  water: [0x92d4e7, 0xd1f4ef, 0x60a5bc],
  moss: [0x637e28, 0x9eaf49, 0x465b18],
  claw: [0x4c3425, 0x765032, 0x493729],
}
function debris(T, scene) {
  const cap = 112,
    body = new T.Object3D(),
    color = new T.Color()
  const mesh = new T.InstancedMesh(new T.OctahedronGeometry(1, 0), new T.MeshLambertMaterial(), cap)
  mesh.visible = false
  mesh.frustumCulled = false
  scene.add(mesh)
  const pool = Array.from({ length: cap }, () => ({ left: 0 }))
  let index = 0
  function spray(x, y, z, kind, n, force, dir, arc = Math.PI) {
    for (let j = 0; j < n; j++) {
      const i = index++ % cap,
        p = pool[i],
        r = (i * 0.61803399) % 1,
        a = dir + (2 * r - 1) * arc
      const leaf = kind === 'moss' || (kind === 'grass' && j % 3 !== 2)
      const scratch = kind === 'claw',
        flat = scratch || (kind === 'grass' && j % 4 === 0)
      const speed = flat ? 0 : force * (0.86 + 1.65 * ((i * 0.416) % 1))
      const rad = scratch ? 0 : (flat ? 0.45 : 0.13) * force
      p.x = x + rad * Math.sin(a) + (scratch ? (j - 1) * 0.085 * Math.cos(dir) : 0)
      p.z = z + rad * Math.cos(a) - (scratch ? (j - 1) * 0.085 * Math.sin(dir) : 0)
      p.y = y + 0.016
      p.vx = Math.sin(a) * speed
      p.vz = Math.cos(a) * speed
      p.vy = flat ? 0 : force * (1.1 + 1.75 * r)
      p.life = p.left = flat ? 0.94 : leaf ? 0.82 : 0.56
      p.spin = flat ? 0 : 8 + 3 * r
      p.angle = a
      p.gravity = flat ? 0 : leaf ? 6 : 11
      const size = (0.027 + 0.041 * ((i * 0.23) % 1)) * force
      p.sx = scratch ? 0.021 : leaf ? size * 0.64 : size
      p.sy = flat ? 0.008 : leaf ? size * 0.16 : size * 0.82
      p.sz = scratch ? 0.43 : leaf ? size * 2.4 : kind === 'water' ? size * 1.65 : size
      p.tint = palette[kind][j % 3]
    }
  }
  function tick(dt) {
    let count = 0
    for (const p of pool) {
      if (p.left <= 0 || (p.left -= dt) <= 0) continue
      const t = p.life - p.left,
        y = p.y + p.vy * t - p.gravity * t * t * 0.5
      if (y < p.y - 0.045) continue
      const k = ease((3 * p.left) / p.life)
      body.position.set(p.x + t * p.vx, y, p.z + t * p.vz)
      body.rotation.set(p.spin * t, p.angle, p.spin * t * 0.42, 'YXZ')
      body.scale.set(k * p.sx, k * p.sy, k * p.sz)
      body.updateMatrix()
      mesh.setMatrixAt(count, body.matrix)
      mesh.setColorAt(count++, color.setHex(p.tint))
    }
    mesh.visible = count > 0
    mesh.count = count
    if (count) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor.needsUpdate = true
    }
  }
  return { spray, tick }
}

function pose(T, m) {
  const g = m.g,
    skin = g.getObjectByProperty('isSkinnedMesh', true)
  const find = (a, b) => g.getObjectByName(a) || (b && g.getObjectByName(b))
  const spine = find('spine_03', 'spine_01'),
    chest = find('chest'),
    head = find('head'),
    jaw = find('jaw'),
    earL = find('earL'),
    earR = find('earR')
  const neck = find('neck_01', 'neck1'),
    tail = find('tail1', 'tail_02')
  // Blender 蒙皮、前掌 IK 與身體曲線烘成相對姿勢。只取旋轉，不讓片段改動世界位移。
  const delta = new T.Quaternion()
  const intro = T.AnimationClip.parse(clips[m.sp]).tracks.flatMap((track) => {
    const bone = find(track.name.split('.')[0])
    return bone ? [{ bone, sample: track.createInterpolant() }] : []
  })
  const joints = [
    ...new Set([spine, chest, head, jaw, earL, earR, neck, tail, ...intro.map((k) => k.bone)].filter(Boolean)),
  ]
  const rotations = joints.map((b) => b.quaternion.clone())
  const feet = ['front', 'rear'].flatMap((n) =>
    ['L', 'R'].map((side) => find(n + 'Foot' + side, n + 'Horselink' + side)),
  )
  const pos = g.position.clone(),
    rot = g.quaternion.clone(),
    v = new T.Vector3(),
    tint = new T.Color()
  const sculpt = bossMotion(T,m,skin)
  const material = skin?.material
  function restore() {
    sculpt?.restore()
    g.position.copy(pos)
    g.quaternion.copy(rot)
    for (let i = 0; i < joints.length; i++) joints[i].quaternion.copy(rotations[i])
    if (material?.color) material.color.copy(tint)
  }
  function save() {
    pos.copy(g.position)
    rot.copy(g.quaternion)
    for (let i = 0; i < joints.length; i++) rotations[i].copy(joints[i].quaternion)
    if (material?.color) tint.copy(material.color)
  }
  function stage(dt, rich) {
    const c = m.cb,
      life = c.hp / c.max,
      dead = c.st === 'dead'
    const k = life <= 0.3 ? 2 : life <= 0.6 ? 1 : 0
    const s = state
    s.damage += (k - s.damage) * (1 - Math.exp(-dt * 6))
    s.breath += dt * (3.3 + s.damage * 2.3)
    const action = c.st === 'wind' || c.st === 'strike' || c.st === 'recover' || c.st === 'stag'
    s.intensity += ((action || dead ? 0 : 1) - s.intensity) * (1 - Math.exp(-dt * 14))
    const severity = s.damage * s.intensity * (rich ? 1 : 0.65)
    const heave = severity * (0.5 + 0.5 * Math.sin(s.breath))
    if (severity > 0) {
      if (chest) chest.rotation.x -= 0.032 * heave
      if (neck) neck.rotation.x += 0.093 * severity - 0.037 * heave
      if (head) head.rotation.z += 0.034 * severity
      if (earL) earL.rotation.z += 0.18 * severity
      if (earR) earR.rotation.z -= 0.18 * severity
      if (jaw) jaw.rotation.x += 0.067 * heave
    }
    if (material?.color && !c.flash && s.damage > 0) {
      material.color.g *= 1 - 0.043 * s.damage
      material.color.b *= 1 - 0.086 * s.damage
      material.color.r *= 1 - 0.019 * s.damage
    }
    if (dead) {
      // 原有死亡片段與整身貼地解算持續負責骨架。頭頸與尾端比軀幹晚半拍鬆開。
      const t = c.t - (c.fall || 1.19)
      if (earL) earL.rotation.z += 0.27 * ease(c.t / 0.6)
      if (earR) earR.rotation.z -= 0.27 * ease(c.t / 0.6)
      if (tail) tail.rotation.y += 0.14 * peak(t, -0.31, 0.11, 0.59)
      if (jaw) jaw.rotation.x += 0.07 * peak(t, -0.4, 0.02, 0.48)
      return
    }
    if (!(c.introT > 0) || action) return
    if (m.sp === 'lynx') {
      // 沿用 roar 的 0.73 秒重踏與低吼，先飛越觀測台邊緣，再以右鉤刨地。
      const t = 2.9 - c.introT,
        u = sat(t / 0.73),
        jump = 1 - ease(u)
      const distance = jump * (rich ? 2.9 : 1.65)
      g.position.x -= Math.sin(m.head) * distance
      g.position.z += Math.cos(m.head) * distance
      const high = (rich ? 2.65 : 1.7) * (1 - u * u) + 0.38 * Math.sin(Math.PI * u)
      g.position.y += high
      if (sculpt) sculpt.air = high
      g.rotateX(0.34 * peak(t, 0, 0.47, 0.75))
    }
    const t = (m.sp === 'lynx' ? 2.9 : 1.6) - c.introT
    for (let i = 0; i < intro.length; i++) {
      const { bone, sample } = intro[i]
      bone.quaternion.multiply(delta.fromArray(sample.evaluate(t)).normalize())
    }
  }
  const state = {
    save,
    restore,
    stage,
    sculpt,
    feet,
    v,
    chest,
    tail,
    intensity: 1,
    damage: 0,
    breath: 0,
    oldIntro: 0,
    oldState: '',
    move: '',
    hit: false,
    down: false,
    step: 0,
    foot: 0,
  }
  return state
}

export function bossPresence(T, env) {
  const states = new WeakMap(),
    active = []
  let fx, frame = 0
  function restore() {
    frame++
    for (const s of active) s.restore()
    active.length = 0
  }
  function show(m, P, dt, floor) {
    if (
      !m.cb ||
      m.hide ||
      !m.g.visible ||
      (m.sp !== 'lynx' && m.sp !== 'marsh') ||
      (m.X - P.X) ** 2 + (m.Y - P.Y) ** 2 > 55 * 55
    )
      return
    let s = states.get(m)
    if (!s) {
      s = pose(T, m)
      states.set(m, s)
    }
    const rich = env.rich(),
      c = m.cb,
      cat = m.sp === 'lynx',
      intro = c.introT || 0
    s.save()
    active.push(s)
    s.stage(dt, rich)
    const cut = s.lastFrame !== frame - 1
    // 掌墊鎖地最花時間：高畫質做到 32 公尺、低畫質做到 18 公尺，最後四公尺淡掉
    s.sculpt?.show(dt, floor, cut, 1 - ease((Math.hypot(m.X - P.X, m.Y - P.Y) - (rich ? 28 : 14)) / 4))
    s.lastFrame = frame
    const strike = c.st === 'strike',
      dead = c.st === 'dead',
      M = c.moves?.[c.mv]
    // 走出 55 公尺再回來（或剛出現）：先照現在的狀態對齊，中間錯過的爪擊、落地、倒地不補噴泥
    if (cut) {
      s.hit = !!c.hitDone || c.st === 'recover'
      s.down = dead && c.t >= (c.fall || 1.19)
      s.oldState = c.st
      s.move = c.mv
      s.oldIntro = intro
      s.x = m.X
      s.y = m.Y
      s.step = 0
      return
    }
    if (c.st === 'wind' || s.move !== c.mv) s.hit = false
    if (!dead) s.down = false
    const hit =
      !s.hit &&
      M &&
      ((strike && (c.hitDone || (M.shape === 'line' && c.t >= M.strike * 0.8))) ||
        (c.st === 'recover' && s.oldState === 'strike'))
    const land = cat && intro > 0 && intro <= 2.17 && s.oldIntro > 2.17
    const claw = cat && intro > 0 && intro <= 0.86 && s.oldIntro > 0.86
    const toss = !cat && intro > 0 && ((intro <= 1.19 && s.oldIntro > 1.19) || (intro <= 0.79 && s.oldIntro > 0.79))
    const down = dead && !s.down && c.t >= (c.fall || 1.19)
    s.oldState = c.st
    s.move = c.mv
    s.oldIntro = intro
    if (hit) s.hit = true
    if (down) s.down = true
    const travel = Math.hypot(m.X - (s.x ?? m.X), m.Y - (s.y ?? m.Y))
    s.x = m.X
    s.y = m.Y
    if (!dead && !intro && !c.lift && travel < 1) s.step += travel
    const step = s.step > (rich ? 1.14 : 2.1)
    if (!step && !land && !claw && !toss && !down && !hit) return
    const scene = env.scene()
    if (!scene) return
    fx ??= debris(T, scene)
    const dir = Math.PI - m.head,
      v = s.v
    if (toss) {
      if (s.chest) s.chest.getWorldPosition(v)
      else v.copy(m.g.position)
      fx.spray(v.x, v.y + 0.29, v.z, 'water', rich ? 21 : 6, 1.12, dir)
      fx.spray(v.x, v.y + 0.32, v.z, 'moss', rich ? 13 : 4, 0.91, dir)
    }
    if (step) {
      s.step = 0
      s.foot = (s.foot + 1) % 4
    }
    if (!(step || land || claw || down || hit)) return
    const tail = hit && c.mv === 'boar_spin',
      kick = hit && c.mv === 'boar_kick'
    const strong = land || hit || down
    const count = strong && rich ? 2 : 1
    for (let i = 0; i < count; i++) {
      const index = claw ? 1 : strong ? i + (kick ? 2 : 0) : s.foot
      const b = down ? s.chest : tail ? s.tail : s.feet[index]
      if (b) b.getWorldPosition(v)
      else v.copy(m.g.position)
      const angle = dir + (kick || tail ? Math.PI : 0) + (tail ? (i ? -0.83 : 0.83) : 0)
      if (tail) {
        v.x += 1.16 * Math.sin(angle)
        v.z += 1.16 * Math.cos(angle)
      }
      const y = floor(v.x, v.z),
        kind = env.surface(v.x, v.z, y)
      if (claw && kind !== 'water') fx.spray(v.x, y, v.z, 'claw', 3, 1, dir)
      fx.spray(
        v.x,
        y,
        v.z,
        kind,
        rich ? (strong ? 18 : 7) : strong ? 7 : 3,
        strong ? 1.24 : 0.62,
        angle,
        strong && !down ? 1.18 : Math.PI,
      )
      if (rich && kind === 'grass') env.flatten?.(v.x, v.z, strong ? 1.28 : 0.58)
    }
    if (strong && !land && Math.hypot(P.X - m.X, P.Y - m.Y) < 15) env.impact?.(down ? 0.038 : 0.021)
  }
  return {
    restore,
    show,
    tick(dt) {
      fx?.tick(dt)
    },
  }
}
