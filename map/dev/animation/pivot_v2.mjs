import { ease } from './timing.mjs'
// 野鹿、岩羊的原地轉身換步。牠們走跑播的是片段，站著轉身時片段沒有腳步，四蹄跟著身體在地上橫掃
// （第九串 12-22：角頂後轉身逃跑，右後蹄貼地每格橫移 15 公分）。
// 對角兩蹄釘在地上、另外兩蹄提起來跨到轉過去之後的位置，落地再換邊。只改畫面用的蹄子目標，不碰朝向與位移。
// 每隻蹄取十四個方向最外側的皮。站姿片段的蹄尖自己也會彎，所以每格照骨頭現在的姿勢算最低點在趾骨下面多少公尺，
// 不能拿靜止姿勢的蹄子套上去（岩羊右後蹄因此差三公分，整隻被墊高）
function soles(T, skin) {
  const { bones, boneInverses } = skin.skeleton,
    { position, skinIndex, skinWeight } = skin.geometry.attributes,
    p = new T.Vector3(), at = new T.Vector3()
  const dirs = []
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (Math.abs(x) + Math.abs(y) + Math.abs(z) !== 2 && (x || y || z)) dirs.push(new T.Vector3(x, y, z))
  return (toe, end) => {
    const own = new Set()
    end.traverse((o) => own.add(bones.indexOf(o)))
    const best = dirs.map(() => -Infinity), ids = dirs.map(() => 0)
    for (let i = 0; i < position.count; i++) {
      let k = 4 * i
      for (let j = k + 1; j < 4 * i + 4; j++) if (skinWeight.array[j] > skinWeight.array[k]) k = j
      if (!own.has(skinIndex.array[k])) continue
      p.fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix)
      dirs.forEach((d, n) => p.dot(d) > best[n] && ((best[n] = p.dot(d)), (ids[n] = i)))
    }
    const points = [...new Set(ids)].map((i) => {
      const parts = []
      let sum = 0
      for (let j = 4 * i; j < 4 * i + 4; j++) if (skinWeight.array[j]) (sum += skinWeight.array[j]), parts.push({ b: bones[skinIndex.array[j]], w: skinWeight.array[j], p: new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix).applyMatrix4(boneInverses[skinIndex.array[j]]) })
      for (const o of parts) o.w /= sum
      return parts
    })
    return () => {
      let low = 0
      const y = at.setFromMatrixPosition(toe.matrixWorld).y
      for (let i = 0; i < points.length; i++) {
        let h = 0
        for (let j = 0; j < points[i].length; j++) { const o = points[i][j], e = o.b.matrixWorld.elements; h += o.w * (e[1] * o.p.x + e[5] * o.p.y + e[9] * o.p.z + e[13]) }
        low = Math.min(low, h - y)
      }
      return low
    }
  }
}
export function pivotSteps(T, count, length, skin) {
  const sole = soles(T, skin)
  const feet = Array.from({ length: count }, () => ({ at: new T.Vector3(), from: new T.Vector3(), now: new T.Vector3(), goal: new T.Vector3(), off: new T.Vector3(), gone: 0, aim: 0, shown: 0, turn: 0, start: 0, hold: 0, free: false, y: 0, sole: null }))
  const v = new T.Vector3(),
    up = new T.Vector3(0, 1, 0),
    q = new T.Quaternion()
  let on = false, leaving = 0, pair = 0, t = 0, time = 0.1, rest = 0, last, rate = 0, sum = 0, wait = false, strafe = false, lx, lz, vx = 0, vz = 0
  const home = (f, x, z, turn, out) => {
    const c = Math.cos(turn), s = Math.sin(turn), a = f.x - x, b = f.z - z
    return out.set(x + a * c + b * s, f.y, z - a * s + b * c)
  }
  return {
    // 正在換步（還沒開始交還片段）
    get active() {
      return on && !leaving
    },
    // 正在橫著走或往後退
    get strafe() {
      return on && strafe
    },
    // 只是橫著走、沒有同時轉身：腳搆得到，不必蹲低
    get glide() {
      return on && strafe && Math.abs(rate) < 1.2
    },
    get leaving() {
      return on && leaving > 0
    },
    reset() {
      on = strafe = false
      last = undefined
      rate = sum = 0
    },
    // h：畫面朝向；at(x, z)：那一點的地面高度（坡上前後蹄差可達四十公分，不能用身體中心的）；speed：身體實際速度；legs：每條腿的 { front, left, origin, foot, world }，已是這一格的原始姿勢
    // allow：站著可以換步；jolt：挨刀、倒地，姿勢要快點讓出來
    step(dt, h, speed, legs, x, at, z, allow, jolt) {
      const d = last === undefined ? 0 : Math.atan2(Math.sin(h - last), Math.cos(h - last))
      // 邊走邊轉：落點要連身體這一步會走多遠一起算進去，不然腳落在身體後面，被拖到伸直才輪到它
      if (last === undefined || lx === undefined) vx = vz = 0
      else {
        const k = 1 - Math.exp(-dt * 16)
        vx += ((x - lx) / Math.max(dt, 1e-3) - vx) * k
        vz += ((z - lz) / Math.max(dt, 1e-3) - vz) * k
      }
      lx = x
      lz = z
      last = h
      rate = d / Math.max(dt, 1e-3)
      // 一開始轉就把四蹄釘住（第一格也不能橫滑），同一個方向累積轉了十七度以上才算轉身、開始提蹄；對峙時微調方向不換步
      sum = d * sum < 0 ? d : sum * Math.exp(-dt * 3) + d
      // 橫著走、往後退也一樣：片段只有往前走的步子，蹄子會整路貼地橫拖，要自己一對一對跨
      const ahead = vx * Math.sin(h) + vz * Math.cos(h), aside = Math.hypot(vx * Math.cos(h) - vz * Math.sin(h), Math.min(0, ahead))
      strafe = allow && speed < 2.3 && aside > (strafe ? 0.15 : 0.3) && aside > 0.6 * ahead
      const turning = strafe || (allow && speed < 2.2 && Math.abs(rate) > (on ? 1.2 : 1.5)), commit = strafe || Math.abs(sum) > 0.3 || Math.abs(rate) > 4.6
      if (!on && !turning) return false
      if (!on || (leaving && turning && speed < 1)) {
        // 正轉先提左前、右後；第一步短一點。還沒交還完又要動的，半空那一對接著跨；剛踩下的不能馬上又提
        pair = !on ? (rate > 0 ? 0 : 1) : t < time ? pair : 1 - pair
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
        time = Math.max(dt * 2, 0.115, Math.min(0.22, 0.75 / Math.max(1, Math.abs(rate) + 2.2 * speed)))
        // 要跨得遠就走久一點，蹄尖不會一格掃二十公分
        for (let i = 0; i < legs.length; i++)
          if ((legs[i].front === legs[i].left ? 0 : 1) === pair) {
            home(legs[i].foot, x, z, Math.max(-0.5, Math.min(0.5, rate * time * 0.5)), v)
            time = Math.max(time, Math.min(0.2, 0.34 * Math.hypot(v.x - feet[i].at.x, v.z - feet[i].at.z)))
          }
      }
      const u = Math.min(1, t / time)
      // 跑起來、出招就交還片段；停下來則等兩對蹄都踩回原位
      if (!leaving && !(allow && speed < (strafe ? 2.4 : turning ? 1.6 : 0.6) && rest < 3)) leaving = 1e-6
      if (leaving) leaving += dt
      const lead = Math.max(-0.5, Math.min(0.5, rate * time * (1 - u) + rate * time * 0.5)) * (turning ? 1 : 0)
      for (let i = 0; i < legs.length; i++) {
        const f = legs[i],
          o = feet[i],
          swing = (f.front === f.left ? 0 : 1) === pair
        let turn = o.turn
        v.copy(o.at)
        // 站姿片段常有一隻前腳半抬著。換步時每隻蹄都要真的踩到地上，原本懸著的慢慢放下
        const deep = o.sole()
        o.y += Math.max(-dt * 0.9 * length, Math.min(dt * 0.9 * length, -deep - o.y))
        if (swing) {
          const w = ease((u - 0.04) / 0.84) // 起落兩端留一點直上直下，不貼著地掃
          // 交還之後不再追新的落點，把這一步踩完；快落地時也不改，不然貼著地皮掃六公分
          if (!leaving && u < 0.72) {
            home(f.foot, x, z, lead, o.goal)
            const go = turning ? Math.min(time * (1.5 - u), 0.26) : 0
            o.goal.x += vx * go
            o.goal.z += vz * go
            o.aim = lead
          }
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
