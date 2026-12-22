import { SHIELD_DIAMETER } from './weapon_dimensions.mjs'
import { STAFF } from './weapon_staff.mjs'
// 握點回解。演練台與遊戲的髖、腰、胸轉量不同，兩掌不能分別追各自的舊位置。
// 用英雄朝向作共同座標。先取可達的劍柄，再從同一個柄解兩腕。
export function reach(T, root, arms, kind, gear, grips, sex) {
  const V = () => new T.Vector3(),
    Q = () => new T.Quaternion(),
    M = () => new T.Matrix4()
  const y = V().set(0, 1, 0),
    z = V().set(0, 0, 1),
    a = V(),
    b = V(),
    c = V(),
    dir = V(),
    pole = V(),
    elbow = V(),
    center = V()
  const inv = M(),
    chest = M(),
    mat = M(),
    world = Q(),
    rev = Q(),
    q = Q(),
    turn = Q()
  const toLocal = (obj, v) => v.setFromMatrixPosition(obj.matrixWorld).applyMatrix4(inv)
  function aim(joint, child, end) {
    toLocal(joint, c)
    a.subVectors(toLocal(child, b), c).normalize()
    b.subVectors(end, c).normalize()
    joint.parent.getWorldQuaternion(q).invert().multiply(world)
    turn.setFromUnitVectors(a.applyQuaternion(q), b.applyQuaternion(q))
    joint.quaternion.premultiply(turn)
    joint.updateMatrixWorld(true)
  }
  function arm(i) {
    const upper = arms[i + 1],
      lower = arms[i + 2],
      hand = arms[i + 3]
    const start = V(),
      wrist = V(),
      fore = V(),
      target = V(),
      offset = V()
    const palm = V().set(i ? -0.046 : 0.046, 0.084, -0.017)
    const orient = Q(),
      free = Q(),
      axis = V()
    const lastWrist = V(),
      lastPole = V(),
      oldOrient = Q()
    let was = false,
      l,
      h,
      weight = 0
    function prepare(pos, angle, k, lock, grip) {
      toLocal(upper, start)
      toLocal(hand, wrist)
      toLocal(lower, fore)
      l = start.distanceTo(fore)
      h = fore.distanceTo(wrist)
      hand.getWorldQuaternion(free).premultiply(rev)
      if (k === 'shield' || k === 'bow') {
        if (k === 'bow') axis.set(1, 0, 0).applyQuaternion(angle)
        orient.fromArray(grip, 3).normalize().invert().premultiply(angle)
        offset.fromArray(grip).negate().applyQuaternion(orient)
      } else {
        // 只約束長軸，允許手繞圓柄旋轉，保留各刀原本的旋腕。
        axis.copy(z).applyQuaternion(angle)
        orient.setFromUnitVectors(a.copy(z).applyQuaternion(free), axis).multiply(free)
        // 繞柄的自由度取前一格的腕向，防止跨過半圈時突然翻面。
        if (weight > 0.55) {
          turn.setFromUnitVectors(b.copy(z).applyQuaternion(oldOrient), axis).multiply(oldOrient)
          orient.copy(turn.rotateTowards(orient, 12 * elapsed)).normalize()
        }
        oldOrient.copy(orient)
        const gap = kind === 'gs' ? (i ? 0.009 : -0.139) : kind === 'sh' ? 0.047 : 0
        offset.copy(axis).multiplyScalar(gap).sub(a.copy(palm).applyQuaternion(orient))
      }
      weight = lock
    }
    function limit(pos) {
      if (weight < 0.98) return
      if (was && kind !== 'gs') {
        b.addVectors(pos, offset).sub(lastWrist)
        const maxDist = elapsed * 3.8
        if (b.length() > maxDist) pos.addScaledVector(b, maxDist / b.length() - 1)
      }
      a.addVectors(pos, offset).sub(start)
      const len = a.length()
      const max = l + h - 0.009
      if (len > max) pos.addScaledVector(a, max / len - 1)
      else if (len < 0.139 && len > 0.0001 && (kind !== 'gs' || !i)) pos.addScaledVector(a, 0.139 / len - 1)
    }
    function solve(pos) {
      if (weight <= 0) {
        was = false
        lastPole.set(0, 0, 0)
        return
      }
      target.copy(wrist).lerp(a.addVectors(pos, offset), weight)
      // 放開弓把時，手腕先退到弓面內側，避免小臂從木柄中間直接穿過。
      if (kind === 'bo' && !i && weight < 1) {
        const away = 0.064 * Math.sin(Math.PI * weight)
        target.addScaledVector(axis, -away)
      }
      lastWrist.copy(target)
      was = weight > 0.83
      dir.subVectors(target, start)
      const r = Math.max(0.0001, dir.length())
      dir.multiplyScalar(1 / r)
      pole.subVectors(fore, start)
      pole.addScaledVector(dir, -dir.dot(pole))
      if (pole.lengthSq() < 0.00001) {
        pole.set(i ? -1 : 1, -1, -0.5)
        pole.addScaledVector(dir, -dir.dot(pole))
      }
      pole.normalize()
      // 手臂幾乎伸直時，兩節骨的解會在肘部兩側跳轉。保留前一格彎肘方向。
      if (lastPole.lengthSq() > 0.01) {
        lastPole.addScaledVector(dir, -lastPole.dot(dir))
        if (lastPole.lengthSq() > 0.01) {
          lastPole.normalize()
          const delta = Math.atan2(dir.dot(a.crossVectors(lastPole, pole)), lastPole.dot(pole))
          pole.copy(lastPole).applyAxisAngle(dir, T.MathUtils.clamp(delta, -12 * elapsed, 12 * elapsed))
        }
      }
      lastPole.copy(pole)
      const f = (l * l - h * h + r * r) / (2 * r)
      elbow
        .copy(start)
        .addScaledVector(dir, f)
        .addScaledVector(pole, Math.sqrt(Math.max(0, l * l - f * f)))
      aim(upper, lower, elbow)
      aim(lower, hand, target)
      lower.getWorldQuaternion(q).invert().multiply(world)
      hand.quaternion.copy(q).multiply(free.slerp(orient, weight))
      hand.updateMatrixWorld(true)
    }
    return { prepare, limit, solve }
  }
  const left = arm(0),
    right = arm(4)
  const states = gear.map(() => ({ p: V(), q: Q(), seen: false }))
  const carry = Q(),
    seat = V()
  let carrying = false
  const rotMat = M(),
    point = V(),
    angle = Q()
  const shown = arms.map(Q),
    parent = Q(),
    to = Q()
  let seen = false,
    elapsed = 0
  return (parts, close, key, phase, stroke, dt, progress, resting) => {
    elapsed = dt
    const hero = root.parent
    inv.copy(hero.matrixWorld).invert()
    hero.getWorldQuaternion(world)
    rev.copy(world).invert()
    chest.multiplyMatrices(inv, arms[0].parent.matrixWorld)
    mat.copy(chest).invert()
    center.lerpVectors(toLocal(arms[1], a), toLocal(arms[5], b), 0.5)
    const strike = phase != null
    const roll = key === 'roll' || key === 'backroll'
    for (let j = 0; j < parts.length; j++) {
      const { o, hand } = parts[j],
        k = gear[j],
        hist = states[j]
      if (k === 'bag') continue
      point.copy(o.position).applyMatrix4(chest)
      angle.setFromRotationMatrix(rotMat.extractRotation(chest)).multiply(o.quaternion)
      const bow = k === 'bow',
        shield = k === 'shield',
        main = hand ? right : left
      const lock = Math.max(
        T.MathUtils.smoothstep(close[hand], 0.15, 0.95),
        key === 'draw' ? T.MathUtils.smoothstep(progress, 0, shield ? 0.4 : 0.26) : 0,
      )
      let second = kind === 'gs' ? T.MathUtils.smoothstep(close[0], 0, 1) : 0
      if (kind === 'gs' && roll) second = Math.max(second, T.MathUtils.smoothstep(progress, 0.65, 0.92))
      const len = bow
        ? 0.54
        : shield
          ? SHIELD_DIAMETER / 2
          : kind === 'gs'
            ? 1.41
            : kind === 'sh'
              ? 0.77
              : kind === 'tw'
                ? 0.51
                : STAFF.foot
      if (kind === 'gs' && key === 'run') {
        // 以護手上方的劍身為支點，保持原來跟隨右肩的起伏。
        seat.copy(point).addScaledVector(a.copy(z).applyQuaternion(angle), 0.235)
        const covered = !!root.userData.cloak
        // 披肩的褶面隨步相變化，第二次落腳比第一次高。
        const settle = (1 - Math.cos(2 * Math.PI * (progress - 0.36))) * 0.5
        const fold = 1 - T.MathUtils.smoothstep(Math.abs(progress - 0.71), 0, 0.18)
        seat.y += covered
          ? Math.max(sex === 'f' ? -0.016 : -0.02, 0.004 - 0.039 * settle + 0.018 * fold)
          : sex === 'f'
            ? -0.018
            : -0.024
        // 男角狼披肩的後落腳高點。跨過步週期邊界時仍保持連續，其他步相與女角不動。
        if (covered && sex === 'm' && root.userData.cloak?.mesh?.geometry?.attributes?.mantle) {
          const d = Math.abs(progress - 0.90)
          seat.y -= 0.0077 * (1 - T.MathUtils.smoothstep(Math.min(d, 1 - d), 0.04, 0.13))
        }
        seat.x -= covered ? 0.04 : 0.017
        angle.premultiply(turn.setFromAxisAngle(y, (16 * Math.PI) / 180))
        angle.multiply(turn.setFromAxisAngle(z, -0.17))
        if (!carrying) carry.copy(angle)
        carry.slerp(angle, 1 - Math.exp(-dt / 0.045))
        angle.rotateTowards(carry, Math.PI / 80)
        point.copy(seat).addScaledVector(a.copy(z).applyQuaternion(angle), -0.235)
        carrying = true
      } else carrying = false
      if (kind === 'tw' && resting) {
        // 右手稍向後收，左手留在身前。以握點為軸翻出刀面，保持原刀厚和材質。
        const side = j ? 1 : -1
        point.set(side * 0.32, j ? -0.2 : -0.265, j ? 0.235 : -0.055).add(center)
        const open = Math.sin(((j ? 38 : 27) * Math.PI) / 180)
        const rise = j ? 0.32 : -0.47
        dir.set(side * open, rise, side * Math.sqrt(1 - open * open - rise * rise))
        a.copy(z).applyQuaternion(angle)
        angle.premultiply(turn.setFromUnitVectors(a, dir))
        angle.multiply(turn.setFromAxisAngle(z, j ? 1.15 : -0.98))
      }
      // 單手劍的下半身照原招扭腰，出手在既有命中格穿過角色前方。
      if (strike && !shield && (kind !== 'tw' || stroke === 2 || j === stroke)) {
        const u = (phase - 0.5) * 2
        const weight = 1 - T.MathUtils.smoothstep(Math.abs(u), 0.14, 0.88)
        const sign = stroke === 1 ? -1 : 1
        if (bow) {
          // 弓的上下梢都超出手掌半公尺。以弓腹前推，弦留在左臂外側。
          // 不能像刀一樣令長軸指向敵人，否則下梢會從腋下倒穿回來。
          const wind = Math.sin(Math.PI * phase)
          const sweep = stroke === 2 ? 0 : sign * u
          a.set(0.18 - sweep * 0.2, -0.16 - (stroke === 2 ? u * 0.17 : 0), 0.25 + 0.22 * wind).add(center)
          point.copy(a)
          angle.setFromAxisAngle(y, -1.35)
          angle.premultiply(turn.setFromAxisAngle(z, -0.28 + sweep * 0.53))
          angle.premultiply(turn.setFromAxisAngle(a.set(1, 0, 0), 0.22 - (stroke === 2 ? u * 0.28 : 0)))
        } else {
          const height = stroke === 2 ? -u * 0.93 : -u * 0.24
          const side = kind === 'tw' ? (j ? 1 : -1) * 0.18 : kind === 'gs' ? 0 : -0.085
          a.set(side + 0.18 * sign * u, -0.09 + height * 0.13, 0.37).add(center)
          point.lerp(a, weight)
          dir.set((stroke === 2 ? 0 : u * sign * 1.12) + side * 0.35, height - 0.08, 1).normalize()
          a.copy(z).applyQuaternion(angle)
          angle.premultiply(turn.setFromUnitVectors(a, dir).slerp(q.identity(), 1 - weight))
        }
      }
      if (bow && key === 'draw') {
        // 先卸下背架，再把弓梢繞過左肘。收回時用同一條路徑。
        const lift = T.MathUtils.smoothstep(progress, 0, 0.13)
        const clear = lift * (1 - T.MathUtils.smoothstep(progress, 0.27, 0.49))
        point.addScaledVector(a.set(0.11, 0.05, -0.14), clear)
        angle.premultiply(turn.setFromAxisAngle(z, 0.14 * clear))
      }
      if (bow && key === 'roll') {
        // 團身時把弓橫收至左側。用肩線中心跟隨高低，弦朝外避開小臂。
        point.set(0.29, -0.19, 0.33).add(center)
        angle.setFromAxisAngle(y, -1.18)
        angle.premultiply(turn.setFromAxisAngle(z, -1.77))
      }
      if (roll) {
        const axis = bow ? y : z
        dir.copy(axis).applyQuaternion(angle)
        const lo = Math.min(0, (0.045 - point.y) / len)
        const hi = k === 'staff' ? Math.max(0, (point.y - 0.045) / STAFF.tip) : bow ? -lo : 1
        if (dir.y < lo || dir.y > hi) {
          const yy = T.MathUtils.clamp(dir.y, lo, hi)
          a.set(dir.x, 0, dir.z)
            .normalize()
            .multiplyScalar(Math.sqrt(Math.max(0, 1 - yy * yy)))
          a.y = yy
          angle.premultiply(turn.setFromUnitVectors(dir, a))
        }
      }
      if (hist.seen) {
        const max = dt * (roll ? 6.6 : 4.55)
        const dist = point.distanceTo(hist.p)
        if (dist > max) point.lerp(hist.p, 1 - max / dist)
        angle.copy(hist.q.rotateTowards(angle, dt * 22)).normalize()
      }
      main.prepare(point, angle, k, lock, grips[j])
      if (second) left.prepare(point, angle, k, second, grips[j])
      for (let pass = 0; pass < (second ? 8 : 1); pass++) {
        if (second) left.limit(point)
        main.limit(point)
      }
      main.solve(point)
      if (second) left.solve(point)
      hist.p.copy(point)
      hist.q.copy(angle)
      hist.seen = true
      o.position.copy(point).applyMatrix4(mat)
      o.quaternion.setFromRotationMatrix(rotMat.extractRotation(mat)).multiply(angle)
      o.updateMatrixWorld(true)
    }
    // 逆解後還有一次交接。手指閉合不可在一格內把整條手臂扭到另一側。
    for (let i = 0; i < 8; i++) {
      const joint = arms[i],
        last = shown[i]
      to.setFromRotationMatrix(rotMat.extractRotation(joint.matrixWorld)).premultiply(rev).normalize()
      if (i % 4 === 0) parent.setFromRotationMatrix(rotMat.extractRotation(chest))
      // 握緊後只限制繞骨軸的扭轉。彎肘必須跟著握點，否則下一格手掌會脫把。
      const firm = close[i < 4 ? 0 : 1] > 0.1
      if (!seen) last.copy(to)
      else if (firm && (i % 4 === 1 || i % 4 === 2)) {
        const axis = arms[i + 1].position
        a.copy(axis).normalize().applyQuaternion(last)
        b.copy(axis).normalize().applyQuaternion(to)
        turn.setFromUnitVectors(a, b)
        last
          .premultiply(turn)
          .rotateTowards(to, dt * 7)
          .normalize()
      } else last.rotateTowards(to, dt * 28).normalize()
      joint.quaternion.copy(parent).invert().multiply(last)
      parent.copy(last)
    }
    arms[0].updateMatrixWorld(true)
    arms[4].updateMatrixWorld(true)
    seen = true
  }
}
