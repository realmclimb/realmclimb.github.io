import { ease } from './timing.mjs'
// 四腳獸最後一道：前面各層（步態、換步、撲擊、蹄步、收尾）各自解完腿之後，統一守兩條規則。
//   1 會動的腳不貼地：掌底離地不到兩公分、又在往旁邊或前後移的那隻腳，屈膝抬起兩公分跨過去。真的踩著（沒在移）的腳完全不動。
//   2 任何一節腿骨，一格（六十分之一秒）最多轉 35 度（衝刺踩著的蹄 40 度），膝蓋彎的方向用身體座標記住，伸直再彎回來不會翻面。
// 只改這一格的畫面，下一格取樣前整組還原；不碰位移、命中與判定。
const CLEAR = 0.022,
  TURN = (34.8 * Math.PI) / 180
export function footGuard(T, m, skin) {
  const { bones, boneInverses } = skin.skeleton,
    { position, skinIndex, skinWeight } = skin.geometry.attributes,
    V = () => new T.Vector3(),
    Q = () => new T.Quaternion()
  const legs = []
  for (const end of bones) {
    if (!/Horselink[LR]$/.test(end.name)) continue
    const knee = end.parent, hip = knee.parent, own = new Set()
    end.traverse((o) => own.add(bones.indexOf(o)))
      const list = []
    for (let i = 0; i < position.count; i++) {
      let k = 4 * i
      for (let j = k + 1; j < 4 * i + 4; j++) if (skinWeight.array[j] > skinWeight.array[k]) k = j
      if (own.has(skinIndex.array[k])) list.push([i, V().fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix)])
    }
    if (!list.length) continue
    // 掌、趾、爪的外皮按小格各取離中心最遠的一點。只取掌底的話，掌歪著時爪尖已經刮到地還以為離地五公分
    const mid = list.reduce((q, o) => q.add(o[1]), V()).divideScalar(list.length), size = Math.max(...list.map((o) => o[1].distanceTo(mid))) * 0.2, cells = new Map()
    for (const o of list) {
      const key = ['x', 'y', 'z'].map((k) => Math.floor(o[1][k] / size)).join(), had = cells.get(key)
      if (!had || o[1].distanceToSquared(mid) > had[1].distanceToSquared(mid)) cells.set(key, o)
    }
    const points = []
    for (const [i, p] of cells.values()) {
      const parts = []
      let sum = 0
      for (let j = 4 * i; j < 4 * i + 4; j++) {
        const w = skinWeight.array[j]
        if (!w) continue
        sum += w
        parts.push({ b: bones[skinIndex.array[j]], w, p: p.clone().applyMatrix4(boneInverses[skinIndex.array[j]]) })
      }
      for (const o of parts) o.w /= sum
      points.push({ parts, now: V(), last: V() })
    }
    const chain = []
    for (let b = end; b && /^(front|rear|clavicle)/.test(b.name); b = b.parent) chain.unshift(b)
    end.traverse((o) => o !== end && o.isBone && /^(front|rear)/.test(o.name) && chain.push(o))
    legs.push({ hip, knee, end, points, up: 0, was: 0, side: null, joints: chain.map((b) => ({ b, raw: Q(), last: Q() })) })
  }
  const a = V(), b = V(), c = V(), dir = V(), pole = V(), v = V(), w = V(), inv = Q(), spin = Q(), keep = Q()
  let seen = -2, applied = false
  function read(f, ground, seed) {
    let low = Infinity, n = 0
    for (const o of f.points) {
      const p = o.now.set(0, 0, 0)
      for (const k of o.parts) p.addScaledVector(v.copy(k.p).applyMatrix4(k.b.matrixWorld), k.w)
      o.h = p.y - ground(p.x, p.z)
      low = Math.min(low, o.h)
    }
    // 只看貼近地面的那一圈皮有沒有在橫移，掌背、踝轉動不算
    f.move = 0
    if (!seed)
      for (const o of f.points)
        if (o.h < low + 0.025) {
          f.move += Math.hypot(o.now.x - o.last.x, o.now.z - o.last.z)
          n++
        }
    f.move /= Math.max(1, n)
    return low
  }
  function aim(o, from, to) {
    o.parent.getWorldQuaternion(inv).invert()
    spin.setFromUnitVectors(from.applyQuaternion(inv).normalize(), to.applyQuaternion(inv).normalize())
    o.quaternion.premultiply(spin)
    o.updateMatrixWorld(true)
  }
  // 掌的朝向不變，髖、膝縮短把掌提高
  function raise(f, up) {
    a.setFromMatrixPosition(f.hip.matrixWorld)
    b.setFromMatrixPosition(f.knee.matrixWorld)
    c.setFromMatrixPosition(f.end.matrixWorld)
    f.end.getWorldQuaternion(keep)
    const l = a.distanceTo(b), n = b.distanceTo(c)
    if (l < 1e-3 || n < 1e-3) return
    dir.subVectors(c, a).normalize()
    pole.subVectors(b, a).addScaledVector(dir, -pole.dot(dir))
    inv.copy(m.g.quaternion).invert()
    const bent = Math.min(1, pole.length() / (0.12 * l))
    w.copy(pole).normalize().applyQuaternion(inv)
    if (!f.side) f.side = w.clone()
    const wrong = w.dot(f.side) < 0 // 膝蓋彎到另一邊去了
    if (!wrong) f.side.lerp(w, 0.3 * bent * bent).normalize()
    if (up <= 0 && !wrong) return
    if (wrong || bent < 0.5) {
      const size = pole.length()
      pole.copy(f.side).applyQuaternion(m.g.quaternion).multiplyScalar(Math.max(size, 0.02 * l))
      // 往原來那一側只彎一點點，等腿真的彎起來再跟
      if (wrong) up = Math.max(up, 0.004)
    }
    c.y += up
    dir.subVectors(c, a)
    const len = Math.max(Math.abs(l - n) + 1e-4, Math.min(l + n - 1e-4, dir.length()))
    dir.normalize()
    pole.addScaledVector(dir, -pole.dot(dir))
    if (pole.lengthSq() < 1e-10) return
    const x = (l * l - n * n + len * len) / (2 * len)
    pole.setLength(Math.sqrt(Math.max(0, l * l - x * x))).addScaledVector(dir, x)
    aim(f.hip, v.subVectors(b, a), w.copy(pole))
    b.setFromMatrixPosition(f.knee.matrixWorld)
    aim(f.knee, v.setFromMatrixPosition(f.end.matrixWorld).sub(b), w.copy(dir).multiplyScalar(len).sub(pole))
    f.end.quaternion.copy(f.knee.getWorldQuaternion(inv).invert()).multiply(keep)
    f.end.updateMatrixWorld(true)
  }
  function restore() {
    if (!applied) return
    for (const f of legs) for (const j of f.joints) j.b.quaternion.copy(j.raw)
    applied = false
  }
  function limit(f, max) {
    let cut = false
    for (const j of f.joints) {
      const d = j.b.quaternion.angleTo(j.last)
      if (d > max) (j.b.quaternion.slerp(j.last, 1 - max / d), (cut = true))
    }
    if (cut) f.joints[0].b.updateMatrixWorld(true)
    return cut
  }
  function show(dt, frame, floor) {
    const fresh = seen !== frame - 1, s = Math.min(3, dt * 60), dead = m.cb.st === 'dead',
      // 野鹿、岩羊出招時四蹄由 hoof_charge.mjs 逐格鎖地，這裡只看轉角
      own = (m.sp === 'deer' || m.sp === 'ibex') && (m.cb.st === 'wind' || m.cb.st === 'strike' || m.cb.st === 'recover')
    seen = frame
    const deck = Math.abs(m.y - floor(m.g.position.x, m.g.position.z)) > 0.04
    const ground = m.rig?.floor || (deck ? () => m.y : floor)
    m.g.updateMatrixWorld(true)
    applied = true
    for (const f of legs) {
      for (const j of f.joints) j.raw.copy(j.b.quaternion)
      if (dead) f.up = 0
      else if (own) {
        f.up = 0
        f.was = read(f, ground, fresh)
        if (!fresh) limit(f, 1.15 * TURN * s)
      } else {
        // 先限一次轉角再看掌有沒有在貼地移動，不然抬起來的那兩公分又被限速吃回去
        let low = read(f, ground, fresh)
        // 踩穩了沒在移，或是剛從半空踩下來的那一格
        const land = low < 0.012 && f.was > 0.03, held = land || (low < 0.012 && f.move / s < 0.011)
        f.was = low
        // 本來就踩得好好的腳不預先限，不然角度追不上、反而把它拖著走
        if (!fresh && !held && limit(f, 0.72 * TURN * s)) low = read(f, ground, fresh)
        // 一格移不到一公分半的當作踩著
        const goal = !land && low < CLEAR ? CLEAR * ease((f.move / s - 0.011) / 0.011) - low : 0
        f.up = fresh ? 0 : Math.max(0, goal, f.up - 0.011 * s)
        raise(f, f.up > 5e-4 ? f.up : 0)
        // 每秒十四公尺衝刺時踩著的那隻蹄，腿本來就要一格轉三十八度才跟得上地面；硬限會把蹄拖著滑六公分
        if (!fresh) limit(f, (held && m.cb.st === 'strike' ? 1.15 : 1) * TURN * s)
      }
      for (const j of f.joints) j.last.copy(j.b.quaternion)
      f.joints[0].b.updateMatrixWorld(true)
      read(f, ground, fresh)
      for (const o of f.points) o.last.copy(o.now)
    }
  }
  return { show, restore }
}
