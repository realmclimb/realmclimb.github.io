import { ease } from './timing.mjs'
// 野鹿、岩羊的原地轉身換步。牠們走跑播的是片段，站著轉身時片段沒有腳步，四蹄跟著身體在地上橫掃
// （第九串 12-22：角頂後轉身逃跑，右後蹄貼地每格橫移 15 公分）。
// 對角兩蹄釘在地上、另外兩蹄提起來跨到轉過去之後的位置，落地再換邊。只改畫面用的蹄子目標，不碰朝向與位移。
export function pivotSteps(T, count, length) {
  const feet = Array.from({ length: count }, () => ({ at: new T.Vector3(), from: new T.Vector3(), turn: 0, start: 0 }))
  const v = new T.Vector3(),
    up = new T.Vector3(0, 1, 0),
    q = new T.Quaternion()
  let weight = 0, pair = 0, t = 0, time = 0.1, rest = 0, last, rate = 0, sum = 0
  const home = (f, x, z, turn, out) => {
    const c = Math.cos(turn), s = Math.sin(turn), a = f.x - x, b = f.z - z
    return out.set(x + a * c + b * s, f.y, z - a * s + b * c)
  }
  return {
    get active() {
      return weight > 0
    },
    reset() {
      weight = 0
      last = undefined
      rate = sum = 0
    },
    // h：畫面朝向；speed：身體實際速度；legs：每條腿的 { front, left, origin, foot, world }，已是這一格的原始姿勢
    step(dt, h, speed, legs, x, z, allow) {
      const d = last === undefined ? 0 : Math.atan2(Math.sin(h - last), Math.cos(h - last))
      last = h
      rate = d / Math.max(dt, 1e-3)
      // 對峙時微調方向不換步；同一個方向累積轉了十七度以上才算轉身
      sum = d * sum < 0 ? d : sum * Math.exp(-dt * 3) + d
      const turning = allow && speed < 2.2 && Math.abs(rate) > (weight ? 1.2 : 2.4) && (weight || Math.abs(sum) > 0.3 || Math.abs(rate) > 4.6)
      if (!weight && !turning) return false
      if (!weight) {
        // 正轉先提左前、右後；第一步短一點
        pair = rate > 0 ? 0 : 1
        t = rest = 0
        time = 0.09
        weight = 1
        for (let i = 0; i < legs.length; i++) {
          // 上一格的蹄子還在轉之前的位置
          home(legs[i].foot, x, z, -d, feet[i].at)
          feet[i].turn = -d
          feet[i].from.copy(feet[i].at)
          feet[i].start = -d
        }
      } else {
        for (let i = 0; i < legs.length; i++) (feet[i].turn -= d), (feet[i].start -= d)
      }
      if (turning) rest = 0
      t += dt
      if (t >= time + 1e-6 || t >= time - dt * 0.3) {
        // 落地：擺動腳釘在落點，換另一對
        for (let i = 0; i < legs.length; i++)
          if ((legs[i].front === legs[i].left ? 0 : 1) === pair) {
            feet[i].at.copy(feet[i].goal || feet[i].at)
            feet[i].turn = feet[i].aim || 0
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
      }
      const u = Math.min(1, t / time)
      // 跑起來、出招就交還片段；停下來則等兩對蹄都踩回原位
      const keep = allow && speed < (turning ? 3 : 0.6) && rest < 3
      weight = keep ? 1 : Math.max(0, weight - dt * 9)
      const lead = Math.max(-0.5, Math.min(0.5, rate * time * (1 - u) + rate * time * 0.5)) * (turning ? 1 : 0)
      for (let i = 0; i < legs.length; i++) {
        const f = legs[i],
          o = feet[i],
          swing = (f.front === f.left ? 0 : 1) === pair
        let turn = o.turn
        v.copy(o.at)
        if (swing) {
          const w = ease((u - 0.04) / 0.92) // 起落兩端留一點直上直下，不貼著地掃
          o.goal ||= new T.Vector3()
          home(f.foot, x, z, lead, o.goal)
          o.aim = lead
          v.lerpVectors(o.from, o.goal, w)
          turn = o.start + (lead - o.start) * w
          v.y = f.foot.y + 0.07 * length * Math.sin(Math.PI * u) ** 1.2
        } else v.y = f.foot.y
        const k = ease(weight)
        v.sub(f.foot).multiplyScalar(k)
        // 腕骨要繞著蹄尖一起轉回去。只平移的話，釘住的蹄子每格會被扭開兩公分
        q.setFromAxisAngle(up, turn * k)
        f.origin.sub(f.foot).applyQuaternion(q)
        f.foot.add(v)
        f.origin.add(f.foot)
        f.world.premultiply(q)
      }
      return true
    },
  }
}
