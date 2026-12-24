import { ease } from './timing.mjs'
// 四腳獸最後一道：前面各層（步態、換步、撲擊、蹄步、收尾）各自解完腿之後，統一管腳和地面。
//   1 先選支撐腳並鎖在上一格畫面踩的地方，其他腳才准抬；抬起來的走完抬、跨、落一步，踩穩了下一隻才交接。
//   2 除了奔跑、騰空、直線衝刺，任何時候至少一隻腳真的踩著；剛踩下的先撐滿七格，不急點地。
//   3 任何一節腿骨一格（六十分之一秒）最多轉 35 度，整條腿同比例追；膝蓋彎的方向用身體座標記住，不翻面。
// 只改這一格的畫面，下一格取樣前整組還原；不碰位移、命中與判定。
const CLEAR = 0.022,
  NEAR = 0.026,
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
    const mid = list.reduce((q, o) => q.add(o[1]), V()).divideScalar(list.length), size = Math.max(...list.map((o) => o[1].distanceTo(mid))) * 0.12, cells = new Map()
    for (const o of list) {
      const key = ['x', 'y', 'z'].map((k) => Math.floor(o[1][k] / size)).join(), had = cells.get(key)
      if (!had || o[1].distanceToSquared(mid) > had[1].distanceToSquared(mid)) cells.set(key, o)
    }
    // 小腿上半截碰不到地，只留靠近掌底的那一半
    const ys = list.map((o) => o[1].y), foot = Math.min(...ys), reach = foot + (Math.max(...ys) - foot) * 0.55
    const points = []
    for (const [i, p] of cells.values()) {
      if (p.y > reach) continue
      const parts = []
      let sum = 0
      for (let j = 4 * i; j < 4 * i + 4; j++) {
        const w = skinWeight.array[j]
        if (w < 0.06) continue // 影響不到幾毫米的骨頭不算，省一半計算
        sum += w
        parts.push({ e: bones[skinIndex.array[j]].matrixWorld.elements, w, p: p.clone().applyMatrix4(boneInverses[skinIndex.array[j]]) })
      }
      for (const o of parts) o.w /= sum
      points.push({ parts, now: V(), last: V(), prev: V() })
    }
    const chain = []
    for (let b = end; b && /^(front|rear|clavicle)/.test(b.name); b = b.parent) chain.unshift(b)
    end.traverse((o) => o !== end && o.isBone && /^(front|rear)/.test(o.name) && chain.push(o))
    legs.push({ hip, knee, end, points, up: 0, top: 0, bend: 0, sway: 0, age: 0, low: 0, x: 0, z: 0, sx: 0, sz: 0, on: false, down: false, over: 0, step: null, side: null, joints: chain.map((b) => ({ b, raw: Q(), last: Q(), before: Q(), held: Q() })) })
  }
  const a = V(), b = V(), c = V(), dir = V(), pole = V(), v = V(), w = V(), inv = Q(), spin = Q(), keep = Q()
  const hoof = m.sp === 'deer' || m.sp === 'ibex'
  const at = V(), slide = V(), shift = V(), rest = V()
  let seen = -2, applied = false, slow = false, pace = 0, drop = 0, sink = 0, want = 0,
    whirl = false,
    land = () => 0
  function read(f, ground, seed) {
    // 骨頭沒再動過、比較的對象也沒換，就不用整圈重算
    if (f.read) return f.low
    f.read = true
    let low = Infinity, n = 0
    for (const o of f.points) {
      const p = o.now
      let x = 0, y = 0, z = 0
      for (let i = 0; i < o.parts.length; i++) {
        const k = o.parts[i], q = k.p, e = k.e, t = k.w
        x += t * (e[0] * q.x + e[4] * q.y + e[8] * q.z + e[12])
        y += t * (e[1] * q.x + e[5] * q.y + e[9] * q.z + e[13])
        z += t * (e[2] * q.x + e[6] * q.y + e[10] * q.z + e[14])
      }
      p.x = x
      p.y = y
      p.z = z
      o.h = p.y - ground(p.x, p.z)
      low = Math.min(low, o.h)
    }
    // 只看貼近地面的那一圈皮有沒有在橫移，掌背、踝轉動不算
    f.move = f.mx = f.mz = 0
    if (!seed)
      for (const o of f.points)
        if (o.h < low + 0.025) {
          const x = o.now.x - o.last.x, z = o.now.z - o.last.z
          f.move += Math.hypot(x, z)
          f.mx += x
          f.mz += z
          n++
        }
    n = Math.max(1, n)
    f.move /= n
    f.mx /= n
    f.mz /= n
    // 上一格和這一格都貼著地的那幾塊皮，平均擦了多少
    let rub = 0, k = 0
    if (!seed) for (const o of f.points) if (o.h < 0.013 && o.was < 0.013) (rub += Math.hypot(o.now.x - o.last.x, o.now.z - o.last.z)), k++
    f.rub = k ? rub / k : f.was < 0.012 && low < 0.012 ? f.move : 0
    return (f.low = low)
  }
  function aim(o, from, to) {
    o.parent.getWorldQuaternion(inv).invert()
    spin.setFromUnitVectors(from.applyQuaternion(inv).normalize(), to.applyQuaternion(inv).normalize())
    o.quaternion.premultiply(spin)
    o.updateMatrixWorld(true)
  }
  // 膝蓋往哪一面彎：繞身體橫軸算，腿甩到身後快要水平時也分得清（只比膝蓋的朝向會認錯面）
  function hinge(upper, leg) {
    v.set(1, 0, 0).applyQuaternion(m.g.quaternion)
    return w.crossVectors(upper, leg).dot(v)
  }
  // 上一格彎得明顯，這一格就得在同一面，要先伸直才能換面。岩羊四條腿在步態裡都往同一面；野鹿站姿有一隻前腿往後反，不能寫死
  function facing(f) {
    return hoof ? (Math.abs(f.bend) > 0.1 ? Math.sign(f.bend) : m.sp === 'ibex' ? 1 : 0) : 0
  }
  function knee(f) {
    a.setFromMatrixPosition(f.hip.matrixWorld)
    b.setFromMatrixPosition(f.knee.matrixWorld).sub(a)
    dir.setFromMatrixPosition(f.end.matrixWorld).sub(a).normalize()
    return hinge(b, dir) / b.length()
  }
  // 掌的朝向不變，髖、膝縮短把掌提高
  function raise(f, up, ox = 0, oz = 0, free = false) {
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
    let wrong = w.dot(f.side) < 0 // 膝蓋彎到另一邊去了
    const hand = free ? 0 : facing(f)
    if (free) wrong = false // 倒地片段自己會把腿收到另一面，照它的
    if (hand) {
      wrong = hinge(pole, dir) * hand < -0.02 * l // 幾乎伸直時本來就會往後反一點點，那不算
      w.copy(pole).normalize().applyQuaternion(inv)
    }
    if (!wrong) f.side.lerp(w, 0.3 * bent * bent).normalize()
    if (Math.abs(up) + Math.abs(ox) + Math.abs(oz) < 3e-4 && !wrong) return
    if (!free && (wrong || bent < 0.5)) {
      const size = pole.length()
      if (hand && wrong) pole.crossVectors(dir, v.set(1, 0, 0).applyQuaternion(m.g.quaternion)).normalize().multiplyScalar(hand * Math.max(size, 0.02 * l))
      else pole.copy(f.side).applyQuaternion(m.g.quaternion).multiplyScalar(Math.max(size, 0.02 * l))
      // 往原來那一側只彎一點點，等腿真的彎起來再跟
      if (wrong) up = Math.max(up, 0.004)
    }
    // 坡地上橫著搬，腳下的地也跟著高低
    c.y += up + (ox || oz ? land(c.x + ox, c.z + oz) - land(c.x, c.z) : 0)
    c.x += ox
    c.z += oz
    dir.subVectors(c, a)
    f.over = dir.length() - (l + n) * 0.998 // 腿伸直了還差多少
    const len = Math.max(Math.abs(l - n) + 1e-4, Math.min(l + n - 1e-4, dir.length()))
    dir.normalize()
    pole.addScaledVector(dir, -pole.dot(dir))
    // 腳搬得很遠時腿的方向整個變了，換到新方向後再認一次面
    if (hand && hinge(pole, dir) * hand < 0) pole.crossVectors(dir, v.set(1, 0, 0).applyQuaternion(m.g.quaternion)).multiplyScalar(hand)
    if (pole.lengthSq() < 1e-10) return
    const x = (l * l - n * n + len * len) / (2 * len)
    pole.setLength(Math.sqrt(Math.max(0, l * l - x * x))).addScaledVector(dir, x)
    f.read = false
    aim(f.hip, v.subVectors(b, a), w.copy(pole))
    b.setFromMatrixPosition(f.knee.matrixWorld)
    aim(f.knee, v.setFromMatrixPosition(f.end.matrixWorld).sub(b), w.copy(dir).multiplyScalar(len).sub(pole))
    f.end.quaternion.copy(f.knee.getWorldQuaternion(inv).invert()).multiply(keep)
    f.end.updateMatrixWorld(true)
  }
  function restore() {
    if (!applied) return
    for (const f of legs) for (const j of f.joints) j.b.quaternion.copy(j.raw)
    m.g.children[0].position.copy(rest)
    applied = false
  }
  // 整條腿用同一個比例往前追，不逐節各追各的：逐節會繞到地面下或甩出去
  function limit(f, max, each = false) {
    // 一秒只畫二、三十格的電腦，一格的上限本來就有七、八十度，擋不到什麼，卻會把踩著的腳拖著滑，所以不限
    if (slow) return false
    let far = 0
    for (const j of f.joints) far = Math.max(far, j.b.quaternion.angleTo(j.last))
    if (far <= max) return false
    f.read = false
    for (const j of f.joints) {
      const d = each ? j.b.quaternion.angleTo(j.last) : far
      if (d > max) j.b.quaternion.slerp(j.last, 1 - max / d)
    }
    f.joints[0].b.updateMatrixWorld(true)
    // 各節照比例追，伸直的腿追到一半膝蓋可能翻到另一面：翻了就在原來那一面重解，腳的位置不變
    if (hoof && !each && knee(f) * facing(f) < -0.02) {
      raise(f, 0)
      limit(f, max, true)
    }
    return true
  }
  // 起一步：從現在踩的地方抬、跨、落到原動作要的位置，並多跨一點，落地後才有餘地讓身體繼續走
  function start(f, len, s, x = f.x, z = f.z) {
    const e = f.end.matrixWorld.elements
    f.on = false
    f.step = { u: 0, wx: e[12] + x, wz: e[14] + z, n: Math.max(slow && !hoof ? 10 : 7, Math.min(slow && !hoof ? 14 : 11, len / 0.01)), h: slow ? 0.085 : Math.min(0.065, 0.034 + len * 0.3) }
  }
  // weight：1 全用守門的結果，0 照原動作。遠處和倒下之後慢慢放掉，只混畫面，解算狀態照常
  const hips = skin.skeleton.bones.find((b) => /^hips/i.test(b.name)) || skin.skeleton.bones[0]
  let phase,
    ledge = 0,
    hipY = 0
  function show(dt, frame, floor, weight = 1) {
    rest.copy(m.g.children[0].position)
    const fresh = seen !== frame - 1, s = Math.min(3, dt * 60), dead = m.cb.st === 'dead',
      // 致命一刀的頭 0.28 秒：從站姿混到倒地片段，腳一格換十公分位置，換的時候離地，不貼著地拖
      // 野鹿、岩羊側倒時撐到最後的那隻蹄跟著身體滑出去（0.3～0.5 秒，單格四公分），同樣離地
      giving = dead && m.cb.t < (hoof ? 0.56 : 0.28),
      // 野鹿、岩羊出手時四蹄由 hoof_charge.mjs 逐格鎖地，這裡只看轉角
      own = hoof && (m.cb.st === 'strike' || (/^(wind|recover)$/.test(m.cb.st) && m.cb.moves[m.cb.mv]?.shape !== 'line'))
    // 閒晃站著、挨刀踉蹌：原動作自己換重心，不另外踏步，之前搬開的慢慢還
    const quiet = (m.cb.st === 'roam' && m.st === 'idle')
    seen = frame
    slow = s > 1.2
    // 野豬甩牙旋身一格轉二十度：腳釘著不放，兩三格就被甩到肚子底下。改成兩隻後腳輪流短短踩一下
    whirl = m.cb.mv === 'boar_spin' && (m.cb.st === 'wind' || m.cb.st === 'strike')
    const back = s * (m.cb.st === 'strike' ? 1 : 0.35)
    const scuff = slow ? 0.7 * dt : (pace < 1.5 && hoof ? 0.012 : 0.026) * s // 貼地的皮一格最多容許擦多少
    const deck = Math.abs(m.y - floor(m.g.position.x, m.g.position.z)) > 0.04
    const ground = m.rig?.floor || (deck ? () => m.y : floor)
    // 該撐著卻四腳都離地：把身體放低讓最近的腳踩到，像彈簧一樣慢慢下、慢慢回，不一格頂上頂下
    if (fresh || dead || own || quiet) want = 0
    if (fresh) drop = sink = 0
    const pull = (want - drop) * 0.3 - sink
    const ease4 = m.sp === 'ibex' ? 0.002 : 0.004
    sink += Math.max(-ease4, Math.min(ease4, pull)) * s
    drop = Math.max(-0.05, Math.min(0.08, drop + sink * s))
    m.g.children[0].position.y -= drop / m.g.scale.y
    // 後蹬、頂角到一半被打斷或打死：片段一格換掉，身體跟著上下跳十幾公分。從原來的高度開始，約零點一五秒放到新片段的高度
    if (hoof) {
      m.g.updateMatrixWorld(true)
      const y = hips.matrixWorld.elements[13] - m.y
      if (fresh) ledge = 0
      else if (m.cb.st !== phase && (dead || m.cb.st === 'stag')) ledge = Math.max(-0.2, Math.min(0.2, hipY - y))
      else ledge *= Math.exp(-dt * 17)
      if (Math.abs(ledge) < 0.002) ledge = 0
      phase = m.cb.st
      m.g.children[0].position.y += ledge / m.g.scale.y
    }
    land = ground
    m.g.updateMatrixWorld(true)
    applied = true
    const g = m.g.position, v = fresh ? 0 : Math.hypot(g.x - at.x, g.z - at.z) / Math.max(dt, 0.004)
    pace = fresh ? v : pace + (v - pace) * Math.min(1, 0.25 * s)
    at.copy(g)
    let n = 0
    for (const f of legs) {
      f.read = false
      for (const j of f.joints) j.raw.copy(j.b.quaternion), j.before.copy(j.last)
      read(f, ground, fresh)
      f.top = f.low
      // 原動作自己這一格移了多少（扣掉上一格我們加的位移）
      f.dx = fresh ? 0 : f.mx + f.x
      f.dz = fresh ? 0 : f.mz + f.z
      // 原動作的腳一停下來，落點就別再往前多跨，不然踩在搆不到的地方
      const calm = Math.min(1, (hoof && Math.hypot(f.dx, f.dz) / s < 0.5 * Math.hypot(f.sx, f.sz) ? 0.7 : 0.3) * s)
      f.sx += (f.dx / s - f.sx) * calm
      f.sz += (f.dz / s - f.sz) * calm
      if (fresh || (dead && !giving)) f.x = f.z = f.up = 0
      if (fresh || dead || own || quiet) (f.sx = f.sz = 0), (f.step = null), (f.down = false), (f.on = f.low < 0.012 || (own && f.was < 0.012 && f.up < -0.003 && f.low < 0.06))
      // 剛踩下不到七格就又被原動作提起來的，先撐滿
      if (f.on && !f.step && f.age < 7 && pace < 3.5 && f.low > NEAR && f.low < 0.07) f.down = true
      if (f.down && (f.low < NEAR || f.low > 0.11)) f.down = false
      // 上一格真的踩在地上的才算一隻支撐
      if (f.on && !f.step && f.was < 0.014 && (f.low < NEAR || f.down)) n++
    }
    // 原動作要提起來、可是還沒有別隻接手的那隻，先繼續撐
    if (pace < 3.5 && !own && !quiet) for (const f of legs) if (f.on && !f.step && !f.down && f.low > NEAR && f.low < 0.1 && n < 2) (f.down = true), n++
    // 直線衝刺每秒七到十八公尺，蹄不可能釘在原地：硬釘會把四條腿往後拉、整條翻起來。照原片跑，快擦到地的抬高兩三公分就好
    const dash = !hoof && !fresh && m.cb.st === 'strike' && m.cb.moves[m.cb.mv]?.shape === 'line' && Math.max(v, pace) > 4
    if (dash)
      for (const f of legs) {
        f.on = f.down = false
        f.step = null
        const k = Math.exp(-dt * 30)
        f.x *= k
        f.z *= k
        f.up = Math.min(f.up + 0.014 * s, Math.max(f.up - 0.02 * s, CLEAR + 0.008 - f.low, 0))
        f.sx = f.sz = 0
      }
    if (!dead && !own && !quiet && !fresh && !dash) plan(s, n)
    if (giving && !fresh)
      for (const f of legs) {
        f.on = false
        // 斷氣那一格腳還停在守門搬過的位置：先原地提起來，離地後才慢慢還，不一格掃回去
        const away = Math.hypot(f.x, f.z)
        if (away > 0.004 && f.was < 0.016) (f.x = -f.mx), (f.z = -f.mz)
        else fade(f, 2.5 * s)
        const want = away > 0.004 ? CLEAR - f.low : m.cb.t < (hoof ? 0.48 : 0.15) && f.low < CLEAR && Math.hypot(f.mx, f.mz) > 0.02 * s ? CLEAR + 0.008 - f.low : 0
        f.up = Math.max(Math.min(want, f.up + 0.012 * s), f.up - 0.006 * s, -f.low)
      }
    for (const f of legs) {
      const held = f.on
      f.px = f.end.matrixWorld.elements[12]
      f.pz = f.end.matrixWorld.elements[14]
      if (giving && !fresh && f.up + Math.abs(f.x) + Math.abs(f.z) > 3e-4) raise(f, f.up, f.x, f.z, true)
      if (dash) {
        raise(f, f.up, f.x, f.z)
        limit(f, TURN * s, true)
        if (read(f, ground, fresh) < -0.004) (raise(f, 0.003 - f.low), limit(f, TURN * s, true))
      } else if (!dead && !fresh) {
        // 鹿羊出手接過去時，踩著的蹄先留在原地，離地後才把搬開的那一點還回去
        if (own && m.cb.st !== 'strike' && f.on && f.was < 0.012 && Math.hypot(f.mx, f.mz) < 0.3) (f.x = -f.mx), (f.z = -f.mz)
        if (own) (f.low > 0.03 && f.was > 0.014 && fade(f, 7 * back), (f.up -= Math.max(-0.04 * back, Math.min(0.04 * back, f.up))), (f.up = Math.max(f.up, Math.min(0.08, -f.low))))
        if (quiet) (fade(f, 0.7 * s), (f.up -= Math.max(-0.012 * s, Math.min(0.012 * s, f.up))), (f.up = Math.max(f.up, Math.min(0.08, -f.low))))
        raise(f, f.up, f.x, f.z)
        pole.setFromMatrixPosition(f.end.matrixWorld)
        const cut = limit(f, TURN * s, own), now = f.end.matrixWorld.elements
        let short = Math.max(cut ? pole.distanceTo(c.setFromMatrixPosition(f.end.matrixWorld)) : 0, held && !own ? Math.hypot(now[12] - f.px - f.x, now[14] - f.pz - f.z) : 0)
        f.cut = cut
        if (own) {
          for (let k = 0; k < 3 && read(f, ground, fresh) < -0.004; k++) {
            raise(f, 0.003 - f.low)
            limit(f, TURN * s, true)
          }
          if (f.low < -0.004) rise(f, 0.045, s, ground)
        }
        // 掌自己的轉角被限住時踝沒動、掌緣卻可能插進地裡或掃過去
        if (!own && short <= (held ? 0.022 : 0.008)) {
          read(f, ground, fresh)
          if ((cut && f.low < -0.006) || f.rub > scuff) short = 0.03
        }
        if (short > (held ? 0.022 : 0.008) && !own && !(held && quiet)) {
          // 身體轉太快、踩著的腳也跟不上：當作離地重踩
          if (held && !quiet) (start(f, short, s, 0, 0), (f.down = false))
          // 半空的腳角度追不上：再懸空一格，下一格才踩，不在半路貼地拖過去；離落點越遠抬越高
          const high = Math.min(0.055, CLEAR + short * 0.6), low = read(f, ground, fresh)
          // 幾節各追一半，掌可能繞到地面下：抬、限速反覆幾次，讓髖和膝一起把掌提上來
          for (let k = 0, h = low; k < 4 && h < high - 0.006; k++) {
            raise(f, high - h)
            limit(f, TURN * s)
            h = read(f, ground, fresh)
          }
          // 還是鑽地（腿原本拉得筆直，一格彎不回來）：從上一格的姿勢直直提起來，下一格再追
          // 收招馬上掉頭：姿勢一格換掉，剛離地兩公分就掃過去十幾公分，也先從原地提起來
          if (read(f, ground, fresh) < -0.004 || (hoof && f.was < 0.02 && f.low < 0.04 && f.move > Math.min(0.05 * s, 0.075))) rise(f, high, s, ground)
        }
      }
      // 倒下時前腿一格轉五十幾度，看起來像甩斷；照樣限三十五度。限完還貼著地掃的，從上一格的姿勢直直提起來，下一格在半空追
      if (hoof && dead && !fresh && m.cb.t < 1.2) {
        const cut = limit(f, TURN * s, true),
          low = read(f, ground, fresh)
        if (giving && low < 0.02 && f.rub + (f.was < 0.02 ? f.move : 0) > 0.02 * s) rise(f, Math.min(0.06, Math.max(0, f.was) + 0.02 * s), s, ground)
        else if (cut && low < -0.006) (raise(f, -low, 0, 0, true), limit(f, TURN * s, true))
      }
      keepLast(f, ground, fresh)
    }
    // 四腳都沒真的踩到：挑最低、最沒在甩的那隻直直踩下，之後就由它撐著。奔跑、騰空、直線衝刺本來就會離地，不壓
    const fly = m.cb.lift > 0 || v > 3.8 || (m.cb.st === 'strike' && m.cb.moves[m.cb.mv]?.shape === 'line')
    if (!fly && !quiet && !dead && !fresh && Math.min(...legs.map((f) => f.low)) > 0.01) {
      const order = legs.filter((f) => f.low < 0.14 ).sort((a, b) => cost(a) - cost(b))
      for (const f of order) {
        for (const j of f.joints) j.held.copy(j.b.quaternion)
        // 這一格要重新擺，拿上一格真正畫出來的位置來比
        for (const o of f.points) {
          o.last.copy(o.prev)
          o.was = o.g
        }
        let low = read(f, ground, false)
        const stay = f.was < 0.012
        for (let k = 0; k < 4 && (Math.abs(low - 0.004) > 0.004 || (stay && f.rub > scuff * 0.6)); k++) {
          // 上一格還踩著的，就在原地多撐一下
          raise(f, 0.004 - low, stay ? -f.mx : 0, stay ? -f.mz : 0)
          if (!slow)
            for (const j of f.joints) {
              const d = j.b.quaternion.angleTo(j.before)
              if (d > TURN * s) (j.b.quaternion.slerp(j.before, 1 - (TURN * s) / d), (f.read = false))
            }
          f.joints[0].b.updateMatrixWorld(true)
          low = read(f, ground, false)
        }
        const good = !(stay && Math.hypot(f.x, f.z) > (whirl ? 0.2 : hoof ? 1 : 0.35)) && low < 0.011 && low > -0.006 && f.rub < scuff
        if (good) {
          f.on = true
          f.step = null
          f.down = f.top > NEAR
          f.up = Math.min(f.up, 0.004 - f.top)
        } else {
          for (const j of f.joints) j.b.quaternion.copy(j.held)
          f.read = false
          f.joints[0].b.updateMatrixWorld(true)
        }
        keepLast(f, ground, fresh)
        if (good) break
      }
      // 每一隻都差一點點搆不到：身體放低一兩公分，之後照彈簧慢慢回
      const low = Math.min(...legs.map((f) => f.low))
      if (low > 0.011 && low < 0.07) {
        const down = Math.min(0.035, low - 0.008)
        drop += down
        m.g.children[0].position.y -= down / m.g.scale.y
        m.g.updateMatrixWorld(true)
        for (const f of legs) {
          f.low -= down
          for (const o of f.points) (o.last.y -= down), (o.was -= down)
        }
      }
    }
    for (const f of legs) {
      f.was = f.low
      f.age = f.on ? f.age + (f.low < 0.012 ? s : 0) : 0 // 真的踩到地才開始算
    }
    // 鹿羊衝刺踩著的蹄要一格轉三十八度才跟得上地面，限到三十五度後差的一兩公分由整隻水平補，不拖蹄
    if (own && !fresh) {
      let x = 0, z = 0, n = 0
      for (const f of legs)
        for (const o of f.points) if (o.h < 0.02 && o.g < 0.02) (x += o.x), (z += o.z), n++
      const l = n ? Math.hypot(x, z) / n : 0, k = l > 0.001 ? Math.min(1, 0.025 / l) / n : 0
      slide.set(x * k, 0, z * k)
    } else slide.multiplyScalar(fresh ? 0 : Math.max(0, 1 - 0.25 * s))
    if (slide.lengthSq() > 1e-8) {
      for (const f of legs) for (const o of f.points) o.last.add(slide)
      shift.copy(slide).applyQuaternion(inv.copy(m.g.quaternion).invert()).divide(m.g.scale)
      m.g.children[0].position.add(shift)
      m.g.updateMatrixWorld(true)
    } else shift.set(0, 0, 0)
    // 衝出去的第一格，腿怎麼收都還鑽地：整隻抬高幾公分，之後照同一條彈簧慢慢回來
    const deep = Math.min(...legs.map((f) => f.low))
    if (deep < -0.015 && m.cb.st === 'strike' && !own && !fresh) {
      const up = Math.min(0.05, 0.013 - deep)
      drop -= up
      sink = 0
      m.g.children[0].position.y += up / m.g.scale.y
      m.g.updateMatrixWorld(true)
      for (const f of legs) {
        f.low += up
        for (const o of f.points) o.last.y += up
      }
    }
    // 踩著的腿伸直了還搆不到，也一起放低
    const low = Math.min(...legs.map((f) => f.low)), over = Math.max(0, ...legs.map((f) => (f.on && !f.down ? Math.min(0.04, f.over) : 0)))
    want = !quiet && pace < 3.5 && !m.cb.lift && m.cb.st !== 'strike' ? Math.max(0, Math.max(0, drop) + (low > 0.01 || over > 0.002 ? Math.max(low - 0.004, over) : -0.01)) : 0
    if (hoof) hipY = hips.matrixWorld.elements[13] - m.y
    if (weight < 1) {
      for (const f of legs) for (const o of f.joints) o.b.quaternion.slerp(o.raw, 1 - weight)
      m.g.children[0].position.lerp(rest, 1 - weight)
      m.g.updateMatrixWorld(true)
    }
  }
  // 從上一格的姿勢直直提起來
  function rise(f, high, s, ground) {
    f.read = false
    for (const j of f.joints) j.b.quaternion.copy(j.last)
    f.joints[0].b.updateMatrixWorld(true)
    raise(f, high - read(f, ground, false))
    limit(f, TURN * s)
  }
  const cost = (f) => f.low + f.sway * 0.4 + (f.was > 0.012 ? 0 : f.over > 0.004 ? 0.03 : -0.06)
  function keepLast(f, ground, fresh) {
    for (const j of f.joints) j.last.copy(j.b.quaternion)
    f.joints[0].b.updateMatrixWorld(true)
    if (hoof) f.bend = knee(f)
    // 實際搬了多少（腿不夠長、轉角追不上時會比想要的少），下一格從這裡接
    f.x = f.end.matrixWorld.elements[12] - f.px
    f.z = f.end.matrixWorld.elements[14] - f.pz
    read(f, ground, fresh)
    f.read = false // 接著「上一格」要換成這一格
    if (f.move) f.sway = f.move
    for (const o of f.points) {
      o.x = o.last.x - o.now.x
      o.z = o.last.z - o.now.z
      o.g = o.was
      o.was = o.h
      o.prev.copy(o.last)
      o.last.copy(o.now)
    }
  }
  // 先選支撐腳並鎖在原地，其他腳才准抬；抬起來的走完一步落穩了，下一隻才交接
  function plan(s, n) {
    // 慢走、停轉至少留兩隻腳撐著，小跑一隻；奔跑與撲擊本來就有騰空，不留
    const need = whirl || m.cb.st === 'strike' || legs.every((f) => f.low > 0.15) ? 0 : pace < 2 ? 2 : pace < 3.5 ? 1 : 0
    // 原動作那隻腳一格移多少以內算是在踩（跑得越快，踩著的腳本來就滑得越多），超過多少算是在跨
    const still = whirl ? 0.05 : 0.012 + (0.35 * pace) / 60, swing = 0.035 + (0.7 * pace) / 60, far = 0.05 + 0.02 * Math.min(6, Math.max(0, pace - 2))
    const ask = []
    for (const f of legs) {
      const drift = Math.hypot(f.dx, f.dz) / s, near = f.low < NEAR || f.down
      // 跨得越快抬越高，不貼著地皮掃過去
      const clear = CLEAR + (pace < 0.5 && hoof ? 0.021 : Math.min(0.02, drift * 0.12))
      if (f.step) {
        // 還沒真的離地就先別往前跨
        const q = f.step, u = (q.u = Math.min(1, q.u + ((f.was < 0.02 && q.u > 0.05 && q.u < 0.4 && !slow && !hoof ? 0.3 : f.cut ? 0.6 : n < need ? 1.3 : 1) * s) / q.n)), k = 1 - ease((u - 0.1) / 0.85)
        const lead = need && near ? Math.min(6, 0.05 / Math.max(1e-4, Math.hypot(f.sx, f.sz))) : 0
        if (u >= 1 || (f.low > 0.05 && Math.hypot(f.x, f.z) < 0.01)) {
          f.step = null
          f.on = near && (drift < swing || n < need)
          if (f.on) n++
        }
        if (!f.on) {
          // 跨的全程都離地兩公分以上，到了定位才直直踩下
          // 從離地那一點在世界上跨到落點；頭幾格只往上，不跟著身體平移
          const e = f.end.matrixWorld.elements
          const gx = (q.wx - e[12]) * k + f.sx * lead * (1 - k) - f.x, gz = (q.wz - e[14]) * k + f.sz * lead * (1 - k) - f.z
          // 急轉時原動作的蹄一格就跨十幾公分，落後的那段要是在最後一格補完，蹄會瞬移三十公分
          const share = hoof && pace < 0.6 ? Math.min(1, (0.09 * s) / Math.max(1e-6, Math.hypot(gx, gz))) : 1
          f.x += gx * share
          f.z += gz * share
          // 打直的腿縮短兩公分，膝蓋就要彎出去十公分：離地頭兩格先慢
          q.t = (q.t || 0) + s
          const lift = (slow ? 0.05 : Math.min(0.024, 0.003 + 0.007 * q.t)) * s
          // 從被按住的高度漸漸放回原動作的高度，不一格彈上去
          f.up = Math.min(Math.max(f.up + lift, Math.min(0, Math.min(clear, Math.max(CLEAR, f.was + 1.5 * lift)) - f.low), Math.min(clear, f.was + lift) - f.low), Math.max(0, Math.max(slow ? 0.062 : clear, q.h * Math.sin(Math.PI * u)) - f.low))
          continue
        }
        hold(f, s)
      } else if (f.on && near) {
        const len = Math.hypot(f.mx, f.mz)
        if (whirl && len > 0.13 * s) {
          f.on = f.down = false
          fade(f, 4 * s)
          f.up = Math.max(0, clear - f.low)
          continue
        }
        hold(f, s)
        if (whirl) continue
        // 剛踩下的先撐滿七格再換，不急點地
        if (f.age > 7 ? len > far || (f.over > 0.004 && len > 0.02) || drift > swing : len > 0.22 || f.over > 0.03) ask.push([len + Math.max(0, f.over) * 3, f])
      } else if (near) {
        // 正要落地：原動作已經踩穩就接手；還在移的，撐著的腳夠就懸著跨過去，不夠就當場踩下
        if (drift < still || (n < need && drift < 0.06)) {
          f.on = true
          n++
          hold(f, s)
        } else {
          fade(f, s)
          f.up = Math.max(0, clear - f.low, f.up - 0.011 * s)
        }
      } else {
        f.on = false
        fade(f, s)
        f.up = f.up < 0 ? Math.min(0, Math.max(f.up + 0.02 * s, CLEAR - f.low)) : Math.max(0, f.up - 0.011 * s)
      }
    }
    // 撐著的不夠：把懸在半空、離地最近又沒在跨的那隻放下來踩
    if (need && (n < 1 || (ask.length && n < 2))) {
      let best = null
      for (const f of legs) if (!f.on && !f.step && f.low < 0.09 && Math.hypot(f.dx, f.dz) < (n < 1 || (n < 2 && ask.some((o) => o[0] > 0.12)) ? 0.065 : 0.03) * s && (!best || f.low < best.low)) best = f
      if (best) {
        best.on = best.down = true
        hold(best, s)
      }
    }
    ask.sort((a, b) => b[0] - a[0])
    for (const [len, f] of ask)
      if (n > need || (len > 0.1 && n > 1) || len > 0.24 || !need) {
        f.down = false
        start(f, len, s)
        n--
      }
  }
  // 釘在上一格畫面踩的地方，掌底慢慢貼到地
  function hold(f, s) {
    f.x = -f.mx
    f.z = -f.mz
    const to = f.low > 0.007 ? 0.006 - f.low : Math.max(0, -f.low)
    // 已經踩著的，原動作再怎麼提都跟著壓住；還在半空的才慢慢放下
    f.up = f.was < 0.012 ? to : Math.max(f.up - 0.018 * s, to)
  }
  function fade(f, s) {
    const l = Math.hypot(f.x, f.z), k = l > 1e-5 ? Math.max(0, 1 - (0.012 * s) / l) : 0
    f.x *= k
    f.z *= k
  }
  return { show, restore }
}
