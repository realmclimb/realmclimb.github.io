import { ease } from './timing.mjs'
// 野鹿、岩羊的原地轉身換步。牠們走跑播的是片段，站著轉身時片段沒有腳步，四蹄跟著身體在地上橫掃
// （第九串 12-22：角頂後轉身逃跑，右後蹄貼地每格橫移 15 公分）。
// 對角兩蹄釘在地上、另外兩蹄提起來跨到轉過去之後的位置，落地再換邊。只改畫面用的蹄子目標，不碰朝向與位移。
// 每隻蹄取十四個方向最外側的皮，記成相對腕骨的位置。蹄子不管折成什麼角度，都知道最低點在趾骨下面多少公尺
function soles(T, skin, scale) {
  const { bones, boneInverses } = skin.skeleton,
    { position, skinIndex, skinWeight } = skin.geometry.attributes,
    p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(), at = new T.Vector3()
  const dirs = []
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (Math.abs(x) + Math.abs(y) + Math.abs(z) !== 2 && (x || y || z)) dirs.push(new T.Vector3(x, y, z))
  const bind = (b) => new T.Matrix4().copy(boneInverses[bones.indexOf(b)]).invert()
  return (toe, end) => {
    const own = new Set()
    end.traverse((o) => own.add(bones.indexOf(o)))
    bind(end).decompose(p, q, s)
    q.invert()
    at.setFromMatrixPosition(bind(toe))
    const best = dirs.map(() => -Infinity), points = dirs.map(() => new T.Vector3())
    for (let i = 0; i < position.count; i++) {
      let k = 4 * i
      for (let j = k + 1; j < 4 * i + 4; j++) if (skinWeight.array[j] > skinWeight.array[k]) k = j
      if (!own.has(skinIndex.array[k])) continue
      p.fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix).sub(at).applyQuaternion(q).multiplyScalar(scale)
      dirs.forEach((d, n) => p.dot(d) > best[n] && ((best[n] = p.dot(d)), points[n].copy(p)))
    }
    return points
  }
}
export function pivotSteps(T, count, length, skin, scale) {
  const sole = soles(T, skin, scale)
  const feet = Array.from({ length: count }, () => ({ at: new T.Vector3(), from: new T.Vector3(), now: new T.Vector3(), goal: new T.Vector3(), off: new T.Vector3(), gone: 0, grip: 0, pinned: false, pin: new T.Vector3(), aim: 0, shown: 0, turn: 0, start: 0, hold: 0, free: false, y: 0, sole: null }))
  const v = new T.Vector3(), p = new T.Vector3(),
    up = new T.Vector3(0, 1, 0),
    q = new T.Quaternion()
  let on = false, leaving = 0, pair = 0, t = 0, time = 0.1, rest = 0, last, rate = 0, sum = 0, wait = false
  const home = (f, x, z, turn, out) => {
    const c = Math.cos(turn), s = Math.sin(turn), a = f.x - x, b = f.z - z
    return out.set(x + a * c + b * s, f.y, z - a * s + b * c)
  }
  // 走跑時片段的蹄子著地那兩三格並不是完全不動（奔跑時起落各滑每秒一到五公尺）。
  // 著地就釘在那一點，蹄子要離地或拖得太遠再放手，落差在半空裡走完。
  function grip(dt, legs, at, hold) {
    for (let i = 0; i < legs.length; i++) {
      const f = legs[i], o = feet[i]
      if (!o.sole) o.sole = sole(f.toe, f.end)
      let deep = 0
      for (let j = 0; j < o.sole.length; j++) deep = Math.min(deep, p.copy(o.sole[j]).applyQuaternion(f.world).y)
      const gap = f.foot.y + deep - at(f.foot.x, f.foot.z), down = hold && gap < 0.02 * length
      if (down && !o.pinned) o.pin.copy(f.foot).add(v.copy(o.off).multiplyScalar(o.grip))
      if (o.pinned && (!down || Math.hypot(o.pin.x - f.foot.x, o.pin.z - f.foot.z) > 0.12 * length)) o.pinned = false
      else o.pinned = down
      if (o.pinned) (o.off.subVectors(o.pin, f.foot), (o.off.y = at(o.pin.x, o.pin.z) - at(f.foot.x, f.foot.z)), (o.grip = 1))
      else o.grip = Math.max(0, o.grip - dt * 9)
      if (!o.grip) continue
      v.copy(o.off).multiplyScalar(ease(o.grip))
      f.foot.add(v)
      f.origin.add(v)
    }
  }
  return {
    // 正在換步（還沒開始交還片段）
    get active() {
      return on && !leaving
    },
    get leaving() {
      return on && leaving > 0
    },
    reset() {
      on = false
      last = undefined
      rate = sum = 0
      for (const o of feet) (o.grip = 0), (o.pinned = false)
    },
    // h：畫面朝向；at(x, z)：那一點的地面高度（坡上前後蹄差可達四十公分，不能用身體中心的）；speed：身體實際速度；legs：每條腿的 { front, left, origin, foot, world }，已是這一格的原始姿勢
    // allow：站著可以換步；jolt：挨刀、倒地，姿勢要快點讓出來
    step(dt, h, speed, legs, x, at, z, allow, jolt) {
      const d = last === undefined ? 0 : Math.atan2(Math.sin(h - last), Math.cos(h - last))
      last = h
      rate = d / Math.max(dt, 1e-3)
      // 一開始轉就把四蹄釘住（第一格也不能橫滑），同一個方向累積轉了十七度以上才算轉身、開始提蹄；對峙時微調方向不換步
      sum = d * sum < 0 ? d : sum * Math.exp(-dt * 3) + d
      const turning = allow && speed < 2.2 && Math.abs(rate) > (on ? 1.2 : 1.5), commit = Math.abs(sum) > 0.3 || Math.abs(rate) > 4.6
      if (!on && !turning) {
        grip(dt, legs, at, allow && speed > 1.2)
        return false
      }
      if (!on || (leaving && turning && speed < 1)) {
        // 正轉先提左前、右後；第一步短一點
        pair = rate > 0 ? 0 : 1
        wait = !on && !commit
        t = rest = leaving = 0
        time = 0.12
        for (let i = 0; i < legs.length; i++) {
          const o = feet[i]
          // 上一格的蹄子還在轉之前的位置
          if (!o.sole) o.sole = sole(legs[i].toe, legs[i].end)
          if (!on) o.y = legs[i].foot.y - at(legs[i].foot.x, legs[i].foot.z)
          if (!on) (home(legs[i].foot, x, z, -d, o.at), (o.turn = -d))
          else {
            // 還沒交還完又要轉：從畫面上現在的位置接著踏
            o.at.copy(o.now)
            o.y = o.now.y - at(o.now.x, o.now.z)
            o.turn = o.shown - d
          }
          o.from.copy(o.at)
          o.goal.copy(o.at)
          o.start = o.aim = o.turn
          o.hold = 1
          o.free = false
        }
        for (const o of feet) (o.grip = 0), (o.pinned = false)
        on = true
      } else for (let i = 0; i < legs.length; i++) ((feet[i].turn -= d), (feet[i].start -= d), (feet[i].aim -= d))
      if (turning) rest = 0
      if (wait) {
        const held = Math.abs(feet[0].turn)
        // 轉得快就馬上提蹄，不然後腿會被扭到伸不直才輪到它
        if (commit || held > 0.3 || Math.abs(rate) > 2.6) (wait = false), (pair = rate > 0 ? 0 : 1)
        else if (!turning) {
          // 只轉一點就停：差幾公分直接交還，差得多就踏一步回到身體下面
          wait = false
          if (held < 0.08) leaving = 1e-6
        }
      }
      if (!wait) t += dt
      if (!leaving && (t >= time + 1e-6 || t >= time - dt * 0.3)) {
        // 落地：擺動腳釘在落點，換另一對
        for (let i = 0; i < legs.length; i++)
          if ((legs[i].front === legs[i].left ? 0 : 1) === pair) {
            feet[i].at.copy(feet[i].goal)
            feet[i].turn = feet[i].aim
          }
        if (!turning) rest++
        pair = 1 - pair
        t = Math.min(dt, Math.max(dt * 0.5, t - time))
        for (let i = 0; i < legs.length; i++) {
          feet[i].from.copy(feet[i].at)
          feet[i].start = feet[i].turn
        }
        // 至少兩格：慢的電腦也看得到提起、落下
        time = Math.max(dt * 2, 0.1, Math.min(0.17, 0.55 / Math.max(1, Math.abs(rate))))
        // 要跨得遠就走久一點，蹄尖不會一格掃二十公分
        for (let i = 0; i < legs.length; i++)
          if ((legs[i].front === legs[i].left ? 0 : 1) === pair) {
            home(legs[i].foot, x, z, Math.max(-0.5, Math.min(0.5, rate * time * 0.5)), v)
            time = Math.max(time, Math.min(0.15, 0.27 * Math.hypot(v.x - feet[i].at.x, v.z - feet[i].at.z)))
          }
      }
      const u = Math.min(1, t / time)
      // 跑起來、出招就交還片段；停下來則等兩對蹄都踩回原位
      if (!leaving && !(allow && speed < (turning ? 1.6 : 0.6) && rest < 3)) leaving = 1e-6
      if (leaving) leaving += dt
      const lead = Math.max(-0.5, Math.min(0.5, rate * time * (1 - u) + rate * time * 0.5)) * (turning ? 1 : 0)
      for (let i = 0; i < legs.length; i++) {
        const f = legs[i],
          o = feet[i],
          swing = (f.front === f.left ? 0 : 1) === pair
        let turn = o.turn
        v.copy(o.at)
        // 站姿片段常有一隻前腳半抬著。換步時每隻蹄都要真的踩到地上，原本懸著的慢慢放下
        let deep = 0
        for (let j = 0; j < o.sole.length; j++) deep = Math.min(deep, p.copy(o.sole[j]).applyQuaternion(f.world).y)
        o.y += Math.max(-dt * 0.9 * length, Math.min(dt * 0.9 * length, -deep - o.y))
        if (swing) {
          const w = ease((u - 0.04) / 0.92) // 起落兩端留一點直上直下，不貼著地掃
          // 交還之後不再追新的落點，把這一步踩完
          if (!leaving) (home(f.foot, x, z, lead, o.goal), (o.aim = lead))
          v.lerpVectors(o.from, o.goal, w)
          turn = o.start + (o.aim - o.start) * w
          // 跨得小就提得低，小幅轉向不會抬高腿跺步
          const far = Math.hypot(o.goal.x - o.from.x, o.goal.z - o.from.z) / length
          v.y = at(v.x, v.z) + o.y + length * Math.min(0.07, 0.03 + 0.2 * far) * Math.sin(Math.PI * u) ** 1.2
        } else v.y = at(v.x, v.z) + o.y
        // 一隻一隻交還：片段那隻蹄正在半空時才放手，落差就在半空走完；還踩著的繼續釘在地上。
        // 四隻一起淡出的話，走跑片段和釘住的蹄子重疊，會在地上橫掃一大步
        if (leaving && !o.free) o.free = !allow || leaving > 0.45 || f.foot.y - at(f.foot.x, f.foot.z) > 0.03 * length - deep || Math.hypot(v.x - f.foot.x, v.z - f.foot.z) > 0.3 * length
        // 放手之後落差跟著身體走，只會縮小，不會因為身體跑掉越拉越長
        if (o.free) {
          if (o.hold === 1) o.off.subVectors(v, f.foot)
          v.addVectors(f.foot, o.off)
          turn = o.gone
        } else o.gone = turn
        if (o.free) o.hold = Math.max(0, o.hold - dt * (jolt ? 9 : 4.5))
        const k = ease(o.hold)
        o.now.copy(f.foot).lerp(v, k)
        o.shown = turn * k
        v.sub(f.foot).multiplyScalar(k)
        // 腕骨要繞著蹄尖一起轉回去。只平移的話，釘住的蹄子每格會被扭開兩公分
        q.setFromAxisAngle(up, turn * k)
        f.origin.sub(f.foot).applyQuaternion(q)
        f.foot.add(v)
        f.origin.add(f.foot)
        f.world.premultiply(q)
      }
      if (leaving && feet.every((o) => !o.hold)) on = false
      return true
    },
  }
}
