// 四肢收尾。起步換承重腳、出招鬆開鎖腳、膝彎換面時，前面幾層的解算可能一格就換到另一個解，腿單格掃掉半公尺。
// 這裡限制顯示姿勢的加速度：每格最多比上一格快六成，約四格就追上解算結果；本來就連續的快動作碰不到上限，完全不改。
// 先逐關節限轉角，再看整條腿的蹄尖。蹄尖要「相對地面」和「相對身體」都突然變快才算跳：
// 踩住的腳在身體衝出去時相對身體很快，擺出去的腳相對地面很快，都是正常的。
// 只改畫面，不回授給鎖腳、混合器與判定；下一格取樣前由外層整組還原。
const TURN = { start: 12.6, add: 4.2, slow: 6 }, // 弧度／秒
  MOVE = { start: 1.6, add: 0.6, slow: 0.6 }, // 體長／秒
  GROW = 1.6
// 這格最多走多少。追趕中每格走剩下的一半多，快追上時自然減速
function pace(r, gap, dt, k, late) {
  const max = dt * Math.max(k.start, r * GROW + k.add)
  return gap > max || late ? Math.min(gap, max, Math.max(gap * 0.55, dt * k.slow)) : gap
}
export function settle(T, bones, length) {
  const rows = bones.map((b) => ({ b, q: b.quaternion, last: new T.Quaternion(), speed: 0, late: false, wide: 1 }))
  const legs = []
  for (const r of rows) {
    if (!/Horselink[LR]$/.test(r.b.name)) continue
    const toe = r.b.children[0]?.children[0] || r.b.children[0] || r.b
    // 這條腿自己的關節：從最上面的腿骨到蹄尖
    const chain = [], over = (o) => o && (over(o.parent), chain.push(o))
    over(toe)
    legs.push({ toe, end: r.b, knee: r.b.parent, hip: r.b.parent.parent, rows: rows.filter((o) => chain.includes(o.b)), at: new T.Vector3(), rel: new T.Vector3(), speed: 0, late: false, low: 0, up: 0 })
  }
  const p = new T.Vector3(),
    v = new T.Vector3()
  const a = new T.Vector3(), b = new T.Vector3(), d = new T.Vector3(), pole = new T.Vector3(), from = new T.Vector3()
  const keep = new T.Quaternion(), spin = new T.Quaternion(), inv = new T.Quaternion()
  // 把關節 o 從 from 方向轉到 to 方向（世界座標）
  function aim(o, x, to) {
    o.parent.getWorldQuaternion(inv).invert()
    spin.setFromUnitVectors(x.applyQuaternion(inv).normalize(), to.applyQuaternion(inv).normalize())
    o.quaternion.premultiply(spin)
    o.updateMatrixWorld(true)
  }
  function bend(f, up) {
    const { hip, knee, end } = f
    a.setFromMatrixPosition(hip.matrixWorld)
    b.setFromMatrixPosition(knee.matrixWorld)
    d.setFromMatrixPosition(end.matrixWorld)
    end.getWorldQuaternion(keep)
    const l = a.distanceTo(b),
      m = b.distanceTo(d)
    if (l < 1e-3 || m < 1e-3) return
    from.subVectors(d, a).normalize()
    pole.subVectors(b, a)
    d.sub(a)
    d.y += up
    const len = Math.max(Math.abs(l - m) + 1e-4, Math.min(l + m - 1e-4, d.length()))
    d.normalize()
    pole.addScaledVector(from, -pole.dot(from)).addScaledVector(d, -pole.dot(d))
    if (pole.lengthSq() < 1e-10) return
    const k = (l * l - m * m + len * len) / (2 * len)
    pole.setLength(Math.sqrt(Math.max(0, l * l - k * k))).addScaledVector(d, k)
    from.subVectors(b, a)
    d.multiplyScalar(len).sub(pole)
    aim(hip, from, pole)
    b.setFromMatrixPosition(knee.matrixWorld)
    from.setFromMatrixPosition(end.matrixWorld).sub(b)
    aim(knee, from, d)
    end.quaternion.copy(knee.getWorldQuaternion(inv).invert()).multiply(keep)
    end.updateMatrixWorld(true)
  }
  // loose：放寬倍數。穩定走跑的擺腿本來就快，只攔真正的跳；換動作、出招、受擊的接點才收緊
  // ground：撲咬落地時給，腿慢半拍還伸著的那隻腳自己屈起來，不讓後面貼地把整隻一格頂高十公分
  // x、z 是身體中心的渲染座標，y 是站面高度，h 是朝向
  return function step(dt, fresh, group, x, y, z, h, loose = 1, ground = null) {
    if (dt <= 0) return
    const s = Math.sin(h),
      c = Math.cos(h)
    const local = (a, out) => out.set((a.x - x) * c - (a.z - z) * s, a.y - y, (a.x - x) * s + (a.z - z) * c)
    group.updateMatrixWorld(true)
    // 解算結果裡蹄尖幾乎沒動＝正踩著地。這條腿放寬，不然膝蓋慢半拍會把蹄子拖著走
    for (let i = 0; i < legs.length; i++) {
      const f = legs[i],
        still = p.setFromMatrixPosition(f.toe.matrixWorld).distanceTo(f.at) < dt * length * 0.6
      f.low = fresh ? p.y : Math.min(p.y, f.at.y)
      for (let j = 0; j < f.rows.length; j++) f.rows[j].wide = still ? 4 : 1
    }
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      if (fresh) r.speed = r.late = 0
      else {
        const gap = r.q.angleTo(r.last),
          go = pace(r.speed, gap, dt * loose * r.wide, TURN, r.late)
        if (go < gap) r.q.slerp(r.last, 1 - go / gap)
        r.late = go < gap - 1e-4
        r.speed = go / Math.max(dt, 0.004)
      }
    }
    group.updateMatrixWorld(true)
    for (let i = 0; i < legs.length; i++) {
      const f = legs[i]
      p.setFromMatrixPosition(f.toe.matrixWorld)
      local(p, v)
      if (fresh) f.speed = f.late = f.up = 0
      else {
        const gap = Math.min(p.distanceTo(f.at), v.distanceTo(f.rel)) / length,
          go = pace(f.speed, gap, dt * loose, MOVE, f.late)
        if (go < gap) {
          for (let j = 0; j < f.rows.length; j++) {
            const r = f.rows[j]
            r.q.slerp(r.last, 1 - go / gap)
          }
          f.rows[0].b.updateMatrixWorld(true)
          p.setFromMatrixPosition(f.toe.matrixWorld)
          local(p, v)
        }
        // 幾個關節各自慢半拍，蹄尖可能繞過兩端都低的弧線、鑽進地面，後面貼地會把整隻墊高。屈膝把蹄尖抬回來，掌的朝向不變
        // 只管貼近地面的腳，和舉高去抓人的爪子；撲擊、奔跑擺在半空的不用管。抬的量也限速，不然膝蓋會在一格內折起來
        const sunk = Math.max(0, ground ? Math.min(ground(p.x, p.z) + 0.022 - p.y, 0.14 * length) : 0, Math.min((f.low > y + 0.2 * length ? f.low : Math.min(f.low, y + 0.05 * length)) - p.y, 0.14 * length)),
          rate = dt * 1.5 * length
        f.up += Math.max(-rate, Math.min(rate, sunk - f.up))
        if (f.up > 1e-4) {
          bend(f, f.up)
          p.setFromMatrixPosition(f.toe.matrixWorld)
          local(p, v)
        }
        f.late = go < gap - 1e-4
        f.speed = Math.min(p.distanceTo(f.at), v.distanceTo(f.rel)) / length / Math.max(dt, 0.004)
      }
      f.at.copy(p)
      f.rel.copy(v)
    }
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      if (!fresh) r.speed = r.q.angleTo(r.last) / Math.max(dt, 0.004)
      r.last.copy(r.q)
    }
  }
}
