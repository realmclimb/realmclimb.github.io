// 第一幕 04「守燈，還是救人」的整段動作：主角抬起斷木、露米抓住蓋文的手把他拉出來再拉起身、攙著他一跛一跛走回城。
// 編排與節奏以 Astra 的 astra/rescue-motion 9944492d 為底，改成遊戲裡即時計算（不帶烘焙檔）：
//   配合主角身高與男女身體、地面高低、轉彎的路；手的目標直接取對方身上或斷木上的位置，所以一定碰得到；
//   腳一落地就釘在世界座標，走平地、坡地、轉彎都不會滑。
// 這裡只算骨頭。流程、鏡頭、字幕、碰撞、任務都在 index.html 的 branchTick。純計算，可在 node 測試。
//
// 演出座標（公尺）：原點在主角雙手握住斷木處的地面；+z＝蓋文頭朝的方向（主角在 -z 側、面向 +z），+x＝主角的左手邊，y 往上。
//   斷木沿 x 躺著：裂口那端（x＝LOG.x1）撐在地上，另一頭壓在蓋文左小腿上；主角抬的是翹起來的這一頭，露米在蓋文頭的那一側拉他的左手。

// 演出時間（秒，從主角煞停開始算）。cut＝鏡頭切到背影、兩人已經並肩；walk＝起步
export const TIME = Object.freeze({ grasp: 0.95, try1: 1.05, slip: 1.4, heave: 1.6, up: 2.3, clear: 3.6, drop: 3.75, thud: 4.1, kneel: 3.5, pull: 4.15, stood: 4.9, cut: 5.05, walk: 0.75 })
// 斷木（BM1，長 3 公尺、直徑 0.33 公尺）：x0＝圓帽那一頭、x1＝裂口撐地那一頭，r 半徑；rest＝壓在腿上、high＝抬起來的斜度（正切）
export const LOG = Object.freeze({ x0: -0.58, x1: 2.42, r: 0.165, rest: 0.122, high: 0.285 })
// 鞋尖、鞋跟離腳踝的水平距離（四個身體的網格實測 0.19～0.22、0.08～0.12）。踮腳、落地都繞著這兩點轉，鞋子才不會插進地裡
const TOE = 0.215, HEEL = -0.1
// 攙扶步態：週期（秒）、步長（公尺，一個週期走的距離）、兩人間距
export const GAIT = Object.freeze({ cycle: 0.8, stride: 0.88, gap: 0.5 })

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
export const ease = (a, b, t) => { const u = clamp((t - a) / (b - a)); return u * u * (3 - 2 * u) }
const mix = (a, b, u) => a + (b - a) * u
// 關鍵點曲線：單調三次內插（不會衝過頭，速度連續）。keys＝[[秒, 值], …]
export function curve(t, keys) {
  const n = keys.length
  if (t <= keys[0][0]) return keys[0][1]
  if (t >= keys[n - 1][0]) return keys[n - 1][1]
  let i = 0
  while (t > keys[i + 1][0]) i++
  const slope = (j) => (keys[j + 1][1] - keys[j][1]) / (keys[j + 1][0] - keys[j][0])
  const tan = (j) => {
    if (j <= 0 || j >= n - 1) return 0
    const a = slope(j - 1), b = slope(j)
    if (a * b <= 0) return 0
    const h0 = keys[j][0] - keys[j - 1][0], h1 = keys[j + 1][0] - keys[j][0], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0
    return (w1 + w2) / (w1 / a + w2 / b)
  }
  const h = keys[i + 1][0] - keys[i][0], u = (t - keys[i][0]) / h, u2 = u * u, u3 = u2 * u
  return keys[i][1] * (2 * u3 - 3 * u2 + 1) + keys[i + 1][1] * (3 * u2 - 2 * u3) + h * (tan(i) * (u3 - 2 * u2 + u) + tan(i + 1) * (u3 - u2))
}

const SIDES = [['Right', -1], ['Left', 1]]
const SOFT = 0.035   // 手腳伸到全長的 96.5% 以後才開始收
const PARENT = {
  Hips: null, Spine: 'Hips', Spine1: 'Spine', Spine2: 'Spine1', Neck: 'Spine2', Head: 'Neck',
  RightShoulder: 'Spine2', RightArm: 'RightShoulder', RightForeArm: 'RightArm', RightHand: 'RightForeArm',
  LeftShoulder: 'Spine2', LeftArm: 'LeftShoulder', LeftForeArm: 'LeftArm', LeftHand: 'LeftForeArm',
  RightUpLeg: 'Hips', RightLeg: 'RightUpLeg', RightFoot: 'RightLeg', LeftUpLeg: 'Hips', LeftLeg: 'LeftUpLeg', LeftFoot: 'LeftLeg',
}
const JOINTS = Object.keys(PARENT)

// 一個角色的骨架。休息姿勢由蒙皮的綁定矩陣還原，所以載入後、動畫播到一半也能建立。
export class Puppet {
  constructor(T, root, scale = 1) {
    this.T = T
    this.root = root
    this.scale = scale
    let skin = null
    root.traverse((o) => { if (o.isSkinnedMesh && !skin) skin = o })
    if (!skin) throw Error('救援演出缺少蒙皮')
    const bones = skin.skeleton.bones, V = () => new T.Vector3(), Q = () => new T.Quaternion()
    const name = (b) => b.name.replace(/^mixamorig:?/, '')
    const m = new T.Matrix4(), s = V()
    this.bone = {}
    this.rest = {}
    bones.forEach((b, i) => {
      const k = name(b), r = { p: V(), q: Q(), s: 1 }
      m.copy(skin.skeleton.boneInverses[i]).invert().decompose(r.p, r.q, s)
      r.s = s.x
      this.bone[k] ??= b
      this.rest[k] ??= r
    })
    for (const k of JOINTS) if (!this.bone[k]) throw Error('救援演出缺少骨架 ' + k)
    // 每根骨頭離上一節的位移（休息姿勢的方向）。用目前的骨頭長度算，肩寬滑桿也跟著走
    this.off = {}
    for (const k of JOINTS) {
      const a = PARENT[k]
      this.off[k] = a ? this.bone[k].position.clone().multiplyScalar(this.rest[a].s).applyQuaternion(this.rest[a].q) : V()
    }
    // 手：手指方向 f、掌心朝向 n（休息姿勢）。掌心在 A 字站姿朝身體這一側
    this.palm = {}
    this.fingers = {}
    for (const [side, sg] of SIDES) {
      const f = this.rest[side + 'Hand'].p.clone().sub(this.rest[side + 'ForeArm'].p).normalize()
      const n = V().crossVectors(f, new T.Vector3(0, 0, 1)).multiplyScalar(sg).normalize()
      n.addScaledVector(f, -n.dot(f)).normalize()
      this.palm[side] = { f, n, inv: this.basis(f, n, Q()).invert() }
      const list = []
      this.bone[side + 'Hand'].traverse((o) => {
        if (o === this.bone[side + 'Hand'] || !o.isBone) return
        const k = name(o)
        if (!this.rest[k]) return
        const thumb = /Thumb/.test(k), d = /(\d)$/.exec(k)
        // 露米的手指只有一串沒有編號的骨頭：照離手掌的順序彎
        let j = 0
        for (let q = o.parent; q && q !== this.bone[side + 'Hand']; q = q.parent) j++
        list.push({ bone: o, up: name(o.parent), k, thumb, j: d && !/Bone/.test(k) ? +d[1] - 1 : j, q: Q() })
      })
      this.fingers[side] = list
    }
    this.D = {}
    this.at = {}
    this.has = {}
    for (const k of JOINTS) { this.D[k] = Q(); this.at[k] = V(); this.has[k] = false }
    this.curl = { Left: 0, Right: 0 }
    this.yaw = 0
    this.saved = [...JOINTS.map((k) => this.bone[k]), ...this.fingers.Left.map((x) => x.bone), ...this.fingers.Right.map((x) => x.bone)].map((o) => ({ o, q: o.quaternion.clone(), p: o === this.bone.Hips ? o.position.clone() : null }))
    this.on = false
    // 重複使用的暫存
    this.v = Array.from({ length: 12 }, V)
    this.q = Array.from({ length: 8 }, Q)
    this.m = new T.Matrix4()
  }

  height(k) { return this.rest[k].p.y * this.scale }
  length(a, b) { return this.rest[a].p.distanceTo(this.rest[b].p) * this.scale }
  basis(f, n, out) {
    const T = this.T, z = new T.Vector3().copy(f).normalize(), y = new T.Vector3().copy(n).addScaledVector(z, -n.dot(z)).normalize(), x = new T.Vector3().crossVectors(y, z)
    return out.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z))
  }

  // ---- 擺姿勢（演出座標） ----
  begin(x, y, z, yaw = 0) {
    for (const k of JOINTS) this.has[k] = false
    this.at.Hips.set(x, y, z)
    this.done = { Hips: 1 }
    this.yaw = yaw
    this.curl.Left = this.curl.Right = 0
    return this
  }
  delta(k) {
    while (k && !this.has[k]) k = PARENT[k]
    return k ? this.D[k] : this.q[7].identity()
  }
  pos(k) {
    const a = PARENT[k]
    if (!a) return this.at.Hips
    return this.at[k].copy(this.off[k]).multiplyScalar(this.scale).applyQuaternion(this.delta(a)).add(this.pos(a))
  }
  // 相對於身體朝向的轉動：x 前傾、y 左右轉、z 側傾
  turn(k, x, y = 0, z = 0) {
    this.D[k].setFromEuler(this.eu || (this.eu = new this.T.Euler(0, 0, 0, 'YXZ')).set(0, 0, 0))
    this.eu.set(x, y + this.yaw, z, 'YXZ')
    this.D[k].setFromEuler(this.eu)
    this.has[k] = true
    return this
  }
  // 脊椎一節一節彎：pitch＝[髖, 腰, 胸, 肩, 頸, 頭]
  spine(pitch, lean = 0, twist = 0, look = 0) {
    const names = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'], share = [0.3, 0.55, 0.8, 1, 1, 1]
    names.forEach((k, i) => this.turn(k, pitch[i], twist * share[i] + (i > 3 ? look * (i - 3) * 0.5 : 0), lean * share[i]))
    return this
  }
  // 兩節反解。骨長固定，pole 決定膝蓋、手肘往哪邊彎
  solve(k, j, end, target, pole, limit = 150) {
    const [a, b, v, n, u, one, two] = this.v, S = this.scale
    a.copy(this.off[j]).multiplyScalar(S)
    b.copy(this.off[end]).multiplyScalar(S)
    const l = a.length(), h = b.length()
    v.copy(target).sub(this.pos(k))
    const d = v.length() || 1e-6
    n.copy(v).divideScalar(d)
    // 快伸直時柔軟地收住：硬夾到全長，膝蓋和手肘會在一格之內彈直
    const L = l + h, soft = L * SOFT, edge = L - soft
    const r = Math.max(Math.sqrt(l * l + h * h + 2 * l * h * Math.cos((limit * Math.PI) / 180)), d < edge ? d : edge + soft * (1 - Math.exp((edge - d) / soft)) - 1e-4)
    const f = (l * l - h * h + r * r) / (2 * r)
    u.copy(pole).addScaledVector(n, -pole.dot(n))
    if (u.lengthSq() < 1e-6) u.set(n.y, n.z, n.x)
    u.normalize()
    one.copy(n).multiplyScalar(f).addScaledVector(u, Math.sqrt(Math.max(0, l * l - f * f)))
    two.copy(n).multiplyScalar(r).sub(one)
    // 先把上段對準，再把同一個轉角帶到下段，保留原本的扭轉
    const q = this.q[0].copy(this.delta(PARENT[k]))
    a.applyQuaternion(q).normalize()
    this.D[k].setFromUnitVectors(a, one.normalize()).multiply(q)
    this.has[k] = true
    b.applyQuaternion(this.D[k]).normalize()
    this.D[j].setFromUnitVectors(b, two.normalize()).multiply(this.D[k])
    this.has[j] = true
    return d - (l + h)
  }
  // 腳：(x, z)＝腳踝正下方的地面、g＝那裡的高度、yaw 朝向、pitch>0 腳跟離地（繞鞋尖）、<0 腳尖翹起（繞鞋跟）
  foot(side, x, g, z, yaw = 0, pitch = 0, lift = 0, knee = null) {
    const S = this.scale, h = this.rest[side + 'Foot'].p.y * S, arm = (pitch >= 0 ? TOE : HEEL) * S
    const c = Math.cos(pitch), s = Math.sin(pitch), back = -arm * c + h * s, up = arm * s + h * c
    const o = this.v[8].set(x + Math.sin(yaw) * (arm + back), g + up + lift, z + Math.cos(yaw) * (arm + back))
    const pole = this.v[9]
    if (knee) pole.copy(knee)
    else pole.set(Math.sin(yaw), 0, Math.cos(yaw))
    this.solve(side + 'UpLeg', side + 'Leg', side + 'Foot', o, pole)
    const e = this.eu
    e.set(pitch, yaw, 0, 'YXZ')
    this.D[side + 'Foot'].setFromEuler(e)
    this.has[side + 'Foot'] = true
    return o
  }
  // 髖太高、腿搆不到腳踩的地方時，把髖放低到剛好搆得到（下坡、步子大的時候）
  settle(feet) {
    let drop = 0
    for (const [side] of SIDES) {
      const f = feet[side], j = this.pos(side + 'UpLeg'), S = this.scale, h = this.rest[side + 'Foot'].p.y * S
      const R = (this.off[side + 'Leg'].length() + this.off[side + 'Foot'].length()) * S * (1 - SOFT - 0.004)
      // 腳跟離地時腳踝跟著往前、往上
      const s = Math.sin(f.pitch), c = Math.cos(f.pitch), arm = (f.pitch >= 0 ? TOE : HEEL) * S, back = arm - arm * c + h * s
      const x = f.x + Math.sin(f.yaw) * back - j.x, z = f.z + Math.cos(f.yaw) * back - j.z, y = j.y - (f.g + (f.up || 0) + arm * s + h * c)
      const d = x * x + z * z
      drop = Math.max(drop, y - Math.sqrt(Math.max(0.01, R * R - d)))
    }
    this.at.Hips.y -= drop
    return drop
  }
  // 手搆不到時，整個上身往目標挪過去（身高、男女的手臂長短不同）。targets＝{Left, Right} 手腕位置
  lean(targets, most = 0.16) {
    const g = this.v[8].set(0, 0, 0), u = this.v[9]
    let n = 0
    for (const [side] of SIDES) {
      const w = targets[side], S = this.scale, L = (this.off[side + 'ForeArm'].length() + this.off[side + 'Hand'].length()) * S * 0.955
      if (!w) continue
      n++
      u.copy(w).sub(this.pos(side + 'Arm'))
      const d = u.length()
      if (d > L) g.addScaledVector(u, (d - L) / d)
    }
    if (n) this.at.Hips.add(g.divideScalar(n).clampLength(0, most))
    return this
  }
  // 腳踝直接給位置（趴著、跪著用）：pitch 腳掌往下壓的角度
  // g＝腳下的地面：腳踝抬到鞋尖、鞋跟都不會進到地裡
  ankle(side, p, pitch, yaw, knee, g = -Infinity) {
    const S = this.scale, h = this.rest[side + 'Foot'].p.y * S, s = Math.sin(pitch), c = Math.cos(pitch)
    p.y = Math.max(p.y, g + 0.01 + (h - (c < 0 ? 0.075 * S : 0)) * c + Math.max(TOE * S * s, HEEL * S * s))   // 腳背朝下時算鞋面
    this.solve(side + 'UpLeg', side + 'Leg', side + 'Foot', p, knee, 160)
    this.eu.set(pitch, yaw, 0, 'YXZ')
    this.D[side + 'Foot'].setFromEuler(this.eu)
    this.has[side + 'Foot'] = true
  }
  // 手：wrist 手腕、f 手指方向、n 掌心朝向、elbow 手肘往哪邊彎、reach 肩膀跟著往前送多少
  hand(side, wrist, f, n, elbow, reach = 0.25) {
    const T = this.T, up = 'Spine2', S = side + 'Shoulder', A = side + 'Arm', q = this.q[1]
    this.has[S] = false
    const d = this.v[10].copy(wrist).sub(this.pos(A)).normalize(), a = this.v[11].copy(this.off[A]).applyQuaternion(this.delta(up)).normalize()
    q.setFromUnitVectors(a, d)
    this.D[S].identity().slerp(q, reach * 0.5).multiply(this.delta(up))
    this.has[S] = true
    const over = this.solve(A, side + 'ForeArm', side + 'Hand', wrist, elbow, 155)
    const P = this.palm[side], H = this.D[side + 'Hand']
    this.basis(f, n, H).multiply(P.inv)
    this.has[side + 'Hand'] = true
    // 手掌的扭轉分一半給前臂，手腕才不會擰成麻花
    const F = this.D[side + 'ForeArm'], r = this.q[2].copy(F).invert().multiply(H), ax = this.v[10].copy(this.off[side + 'Hand']).normalize()
    let w = 2 * Math.atan2(r.x * ax.x + r.y * ax.y + r.z * ax.z, r.w)
    if (w > Math.PI) w -= 2 * Math.PI
    if (w < -Math.PI) w += 2 * Math.PI
    F.multiply(this.q[3].setFromAxisAngle(ax, clamp(w, -2.2, 2.2) * 0.55))
    return over
  }

  // ---- 寫回骨頭 ----
  // 每格更新混合器之前把骨頭還給混合器（r128 的混合器只在數值有變時才寫回，不還回去會殘留）
  restore() {
    if (!this.on) return
    this.on = false
    for (const x of this.saved) { x.o.quaternion.copy(x.q); if (x.p) x.o.position.copy(x.p) }
  }
  // stage＝演出座標 → 世界的矩陣與水平轉角；w＝0～1 與原本動作的混合
  apply(stage, w = 1) {
    if (w <= 0) return
    if (!this.on) for (const x of this.saved) { x.q.copy(x.o.quaternion); if (x.p) x.p.copy(x.o.position) }
    this.on = true
    const q = this.q[4], a = this.q[5], h = this.bone.Hips, up = h.parent
    up.updateWorldMatrix(true, false)
    // 髖：世界位置、朝向換回上一層
    const p = this.v[10].copy(this.at.Hips).applyMatrix4(stage.matrix).applyMatrix4(this.m.copy(up.matrixWorld).invert())
    up.getWorldQuaternion(a).invert()
    q.copy(a).multiply(stage.quat).multiply(this.D.Hips).multiply(this.rest.Hips.q)
    if (w >= 1) { h.position.copy(p); h.quaternion.copy(q) } else { h.position.lerp(p, w); h.quaternion.slerp(q, w) }
    for (const k of JOINTS) {
      const b = PARENT[k]
      if (!b) continue
      // 本節相對上一節：上一節世界⁻¹ × 本節世界
      a.copy(this.delta(b)).multiply(this.rest[b].q).invert()
      q.copy(a).multiply(this.delta(k)).multiply(this.rest[k].q)
      if (w >= 1) this.bone[k].quaternion.copy(q)
      else this.bone[k].quaternion.slerp(q, w)
    }
    for (const [side] of SIDES) {
      const c = this.curl[side]
      if (!c) continue
      const P = this.palm[side], ax = this.v[10].crossVectors(P.f, P.n).normalize()
      for (const x of this.fingers[side]) {
        // 四指往掌心彎；拇指往掌心扣一點
        q.setFromAxisAngle(ax, c * (x.thumb ? 0.3 : [0.75, 0.95, 0.6][Math.min(2, x.j)]))
        a.copy(this.rest[x.up].q).invert().multiply(q).multiply(this.rest[x.k].q)
        x.bone.quaternion.slerp(a, w)
      }
    }
    h.updateWorldMatrix(false, true)
  }
}

// 一隻腳的落腳表：[[離地秒, 落地秒, x, z, 朝向], …]，第一筆是開場站的位置（前兩格填 0）。著地期間完全不動
export function step(t, plan, out, lift = 0.09, roll = 1) {
  let i = 0
  while (i + 1 < plan.length && t >= plan[i + 1][0]) i++
  const b = plan[i], a = plan[Math.max(0, i - 1)], u = i ? clamp((t - b[0]) / (b[1] - b[0])) : 1
  const s = u * u * u * (10 - 15 * u + 6 * u * u)
  out.x = mix(a[2], b[2], s)
  out.z = mix(a[3], b[3], s)
  out.yaw = mix(a[4], b[4], s)
  out.lift = lift * Math.sin(Math.PI * u) ** 2 * Math.min(1, Math.hypot(b[2] - a[2], b[3] - a[3]) / 0.25 + 0.3)
  // 離地前 0.12 秒腳跟先起、落地時腳跟先著地
  const next = plan[i + 1], push = next && u >= 1 ? ease(next[0] - 0.14, next[0], t) : 0
  out.pitch = roll * (u < 1 ? 0.62 * (1 - ease(0, 0.45, u)) - 0.22 * ease(0.45, 0.8, u) * (1 - ease(0.8, 1, u)) : 0.62 * push)
  return out
}

// 斷木在 x 處的軸心高度（tan＝斜度）；底面再減半徑
export const logY = (x, tan) => LOG.r * Math.sqrt(1 + tan * tan) + (LOG.x1 - x) * tan
// 斷木斜度：第一次沒抬動，第二次抬起來，人出來之後放手、砸到地上彈一下
export function logTan(t) {
  const { try1, slip, heave, up, drop, thud } = TIME, R = LOG.rest, H = LOG.high
  if (t < heave) return R + 0.022 * ease(try1, try1 + 0.18, t) * (1 - ease(slip - 0.14, slip, t))
  if (t < drop) return mix(R, H, ease(heave, up, t)) + 0.0025 * Math.sin(t * 23) * ease(up, up + 0.2, t)
  if (t < thud) return H * (1 - ((t - drop) / (thud - drop)) ** 2)
  const u = (t - thud) / 0.22
  return u < 1 ? 0.018 * 4 * u * (1 - u) : 0
}

const O = {}   // 落腳暫存
// ---- 主角：彎腰、雙手伸到斷木底下 → 第一次只繃住 → 第二次用腿把它抬起來撐住 → 放手、站直 ----
const HERO = {
  // 站姿：右腳在後、左腳在前頂住
  Right: [[0, 0, -0.16, -1.62, 0], [0.02, 0.24, -0.17, -0.98, -0.1], [4.35, 4.62, -0.17, -0.86, -0.1]],
  Left: [[0, 0, 0.14, -1.3, 0], [0.18, 0.56, 0.17, -0.44, 0.12], [4.05, 4.32, 0.17, -0.62, 0.1]],
}
export function heroPose(p, t, G) {
  const { grasp, slip, heave, up, drop } = TIME, k = p.height('Hips'), T = p.T
  const low = ease(0.32, grasp, t) * (1 - ease(drop + 0.12, drop + 0.8, t))   // 蹲低
  const rise = ease(heave + 0.05, up, t)
  const strain = ease(1.05, 1.2, t) * (1 - ease(slip - 0.1, slip + 0.05, t)) + ease(heave - 0.05, heave + 0.15, t) * (1 - ease(up, up + 0.3, t))
  const hold = ease(up - 0.1, up + 0.1, t) * (1 - ease(drop, drop + 0.15, t))
  const shake = (strain * 0.6 + hold) * Math.sin(t * 25)
  const z = curve(t, [[0, -1.45], [0.45, -0.82], [grasp, -0.77], [heave, -0.78], [up, -0.55], [drop, -0.54], [drop + 0.5, -0.66], [5, -0.74]])
  const y = k * curve(t, [[0, 0.95], [0.32, 0.93], [grasp, 0.55], [1.12, 0.56], [slip, 0.52], [heave, 0.51], [up, 0.87], [drop, 0.86], [drop + 0.3, 0.84], [drop + 0.8, 0.985], [5, 0.985]])
  p.begin(0.012 * shake, G(0, z) + y + 0.004 * shake, z)
  // 背：蹲下時前傾、抬頭看蓋文；使力時挺胸
  const bend = curve(t, [[0, 0.16], [0.4, 0.5], [grasp, 1.1], [slip, 1.06], [heave, 1.12], [up, 0.32], [drop, 0.3], [drop + 0.25, 0.5], [drop + 0.8, 0.06], [5, 0.04]])
  p.spine([bend * 0.45, bend * 0.7, bend * 0.9, bend, bend * 0.55, bend * 0.18 - 0.3 * low - 0.15 * strain], 0.02 * shake, 0, 0.35 * ease(up, up + 0.4, t))
  // 手：掌心朝上托住斷木下緣，手指繞到前面；放手後自然垂下
  const grip = ease(0.4, grasp - 0.03, t) * (1 - ease(drop - 0.02, drop + 0.34, t)), tan = logTan(t), near = -LOG.r * 0.72, base = G(LOG.x1, 0)
  const H = p.H || (p.H = { Left: { w: new T.Vector3(), f: new T.Vector3(), n: new T.Vector3() }, Right: { w: new T.Vector3(), f: new T.Vector3(), n: new T.Vector3() } }), e = p.v[6], reach = p.reach || (p.reach = {})
  for (const [side, sg] of SIDES) {
    // 手掌貼在斷木靠近自己這一側的下緣
    const x = sg * 0.2, { w, f, n } = H[side]
    f.set(-sg * 0.12, 0.34, 0.93).normalize()
    n.set(0, 0.93, -0.34).normalize()
    w.set(x, base + logY(x, tan) - LOG.r * 0.8, near).addScaledVector(f, -0.1 * p.scale).addScaledVector(n, -0.042 * p.scale)
    reach[side] = w
  }
  if (grip > 0.02) { const h = p.v[5].copy(p.at.Hips); p.lean(reach, 0.2); p.at.Hips.lerp(h, 1 - grip) }
  for (const [side, sg] of SIDES) {
    const f = step(t, HERO[side], O, 0.1)
    // 後腳蹲低時踮腳
    const heel = side === 'Right' ? 0.55 * low * (1 - 0.6 * rise) : 0
    p.foot(side, f.x, G(f.x, f.z), f.z, f.yaw, Math.max(f.pitch, heel), f.lift, p.v[7].set(sg * 0.32, 0, 1))
  }
  for (const [side, sg] of SIDES) {
    const { w, f, n } = H[side], s = p.pos(side + 'Arm'), hang = 1 - grip
    w.lerp(e.set(s.x + sg * 0.1, s.y - 0.3 * p.scale, s.z + 0.05 + 0.12 * sg * (1 - ease(0, 0.5, t))), hang)
    f.lerp(e.set(sg * 0.15, -0.95, 0.2), hang).normalize()
    n.lerp(e.set(-sg * 0.95, -0.15, -0.1), hang).normalize()
    p.hand(side, w, f, n, e.set(sg * 0.8, -0.5 - 0.3 * grip, -0.55), 0.35 * grip)
    p.curl[side] = 0.25 + 0.75 * grip
  }
}

// ---- 蓋文、露米：趴著被壓住（wait 秒數讓他掙扎）→ 露米抓住他的左手、等斷木抬起來兩把拖出來 → 單膝跪起 → 拉他站起來 ----
const LUMI = {   // 面向 -z（朝蓋文）；右腳在 +x 側
  Right: [[0, 0, 1.13, 1.4, Math.PI - 0.15], [2.3, 2.7, 1.12, 1.96, Math.PI - 0.12], [3.16, 3.52, 1.1, 2.4, Math.PI - 0.1], [4.45, 4.8, 1.14, 2.5, Math.PI - 0.15]],
  Left: [[0, 0, 0.86, 1.98, Math.PI + 0.2], [2.7, 3.02, 0.86, 2.4, Math.PI + 0.2], [3.52, 3.86, 0.84, 2.74, Math.PI + 0.2]],
}
const GAVIN = { Right: [[0, 0, 0.5, 1.74, -0.12]], Left: [[0, 0, 0.84, 1.24, 0], [4.42, 4.78, 0.84, 1.5, 0.12]] }
const lerp6 = (a, b, u, out) => { for (let i = 0; i < 6; i++) out[i] = mix(a[i], b[i], u); return out }
const PRONE = [1.5, 1.2, 1.0, 0.9, 0.5, 0.12], CRAWL = [1.48, 1.28, 1.14, 1.05, 0.6, 0.2], KNEEL = [0.42, 0.52, 0.62, 0.68, 0.3, 0.02], STAND = [0.1, 0.16, 0.2, 0.24, 0.12, 0.02]
const S6 = [0, 0, 0, 0, 0, 0], S7 = [0, 0, 0, 0, 0, 0]
export function pairPose(g, l, t, G, wait = 0) {
  const T = g.T, V = () => new T.Vector3(), { kneel, pull, stood } = TIME
  // ---- 蓋文 ----
  const free = ease(1.6, 2.15, t), wig = 1 - free, beat = wait % 3.4, tryUp = wig * ease(0.5, 1.0, beat) * (1 - ease(1.5, 2.2, beat)), breath = Math.sin(wait * 2.3)
  const gz = curve(t, [[2.12, 0.47], [2.45, 0.72], [2.78, 0.93], [3.0, 0.97], [3.3, 1.22], [3.62, 1.4], [4.1, 1.47], [pull, 1.47], [4.6, 1.56], [stood, 1.6]])
  const kn = ease(kneel, kneel + 0.62, t), up = ease(pull, stood - 0.06, t)
  // 小腿擺到身下後才壓低骨盆，避免跨越屈膝解的極限。
  const tugIdle = tryUp, gx = 0.68, ky = 0.07 - 0.062 * ease(0.64, 1, kn) + g.length('LeftUpLeg', 'LeftLeg') + 0.05 * g.scale
  const gy = mix(mix(0.19 + 0.012 * tryUp + 0.02 * free, ky, kn), g.height('Hips') * 0.95, up)
  g.begin(gx, G(gx, gz) + gy, gz + 0.025 * tryUp, 0)
  lerp6(PRONE, CRAWL, free * (1 - kn), S6)
  lerp6(S6, KNEEL, kn, S6)
  lerp6(S6, STAND, up, S6)
  const tug = ease(2.12, 2.4, t) * (1 - ease(2.7, 2.95, t)) + ease(2.98, 3.2, t) * (1 - ease(3.5, 3.7, t))
  S6[1] -= 0.1 * tryUp; S6[2] -= 0.16 * tryUp; S6[3] -= 0.24 * tryUp - 0.02 * wig * breath + 0.1 * tug; S6[4] += 0.12 * wig * (1 - tryUp); S6[5] += 0.16 * wig * (1 - tryUp) - 0.12 * tryUp
  g.spine(S6, 0.05 * tryUp * Math.sin(wait * 9) * 0.4 + 0.08 * up, 0.16 * (1 - kn) + 0.1 * kn * (1 - up) + 0.05 * tryUp, 0.25 * (1 - up))
  const a = V(), k = V(), f = V(), n = V(), e = V(), w = V()
  for (const [side, sg] of SIDES) {
    // 趴著：腳背貼地往後伸；右腳在被拖的時候一蹬一蹬幫忙
    const push = side === 'Right' ? ease(1.75, 2.1, t) * (1 - ease(2.2, 2.7, t)) + ease(2.74, 2.98, t) * (1 - ease(3.05, 3.5, t)) : 0
    const back = 0.64 - 0.22 * push - 0.035 * tryUp * (side === 'Right' ? 1 : 0.15)
    a.set(gx + sg * (0.15 + 0.08 * push), 0.1 + 0.03 * push, gz - back)
    a.y += G(a.x, a.z)
    k.set(sg * (0.9 + 1.1 * push), -0.45 + 0.75 * push, 0.15)
    // 跪：左膝著地、右腳踩到前面；站：右腿撐起來，左腳（傷腳）最後才收上來，只用腳尖點地
    const F = step(t, GAVIN[side], O, 0.08), S = g.scale, h = g.rest[side + 'Foot'].p.y * S
    let pitch = mix(2.75 - 0.9 * push, side === 'Left' ? 1.75 : 0, kn)
    f.set(gx + (side === 'Left' ? 0.13 : -0.18), side === 'Left' ? 0.14 : h, side === 'Left' ? 1.205 : 1.74)
    f.y += G(f.x, f.z) + (side === 'Right' ? 0.12 * Math.sin(Math.PI * kn) : 0)
    a.lerp(f, kn)
    if (side === 'Left') {
      e.set(F.x, G(F.x, F.z) + h + 0.032 * S + F.lift, F.z)
      const u = ease(4.42, 4.78, t)
      a.lerp(e, u)
      pitch = mix(pitch, 0.42, u)
      k.lerp(e.set(0.25, -0.1, 1), kn)
    } else k.lerp(e.set(-0.25, 0.2, 1), kn)
    g.ankle(side, a, pitch, side === 'Left' ? 0.1 * up : -0.12 * kn, k, G(a.x, a.z) - (side === 'Left' ? 0.018 : 0.005) * up)
  }
  // ---- 露米：單膝跪在他頭前面、兩手握著他的手 → 蹲穩 → 往後仰著拖兩把 → 站直把他拉起來 ----
  const face = Math.PI + 0.08, lz = curve(t, [[1.5, 1.72], [2.12, 1.86], [2.45, 2.08], [2.78, 2.2], [3.0, 2.22], [3.3, 2.44], [3.62, 2.56], [4.1, 2.44], [pull, 2.42], [4.55, 2.52], [stood, 2.47]])
  const lx = curve(t, [[0, 1.0], [3.6, 0.98], [stood, 1.0]]), crouch = ease(1.35, 1.95, t), stand = ease(3.7, 4.2, t), lean = tug + 0.9 * ease(pull, pull + 0.2, t) * (1 - ease(stood - 0.3, stood, t))
  const LH = l.height('Hips'), kl = 0.06 + l.length('RightUpLeg', 'RightLeg') + 0.04
  const ly = mix(mix(kl + 0.005 * breath * wig, LH * 0.66, crouch), LH * 0.875, stand) - 0.05 * lean
  l.begin(lx, G(lx, lz) + ly, lz + 0.05 * tugIdle, face)
  const pit = -0.2 * tugIdle + curve(t, [[0, 0.72], [1.4, 0.7], [2.1, 0.78], [2.45, 0.2], [2.8, 0.34], [3.0, 0.5], [3.3, 0.1], [3.65, 0.3], [pull, 0.42], [4.5, -0.02], [stood, 0.06]])
  // 等待時抬頭看玩家那一側（從蓋文頭上看過去），開始抬之後看斷木、看他
  const lookUp = 1 - ease(0.2, 0.9, t)
  S7[0] = pit * 0.35; S7[1] = pit * 0.7; S7[2] = pit * 0.95; S7[3] = pit; S7[4] = pit * mix(0.75, 0.2, lookUp); S7[5] = pit * mix(0.5, -0.25, lookUp)
  // 喘氣的空檔抬頭往玩家那邊喊，使力時低頭看著他
  l.spine(S7, 0.02 * Math.sin(wait * 0.9), 0, lookUp * 0.3 * (1 - tryUp))
  // ---- 手 ----
  // 握點在兩人肩膀的連線上，照手臂長度分；兩隻手腕錯開半個手掌，掌心包住對方的前臂
  const sG = g.pos('LeftArm').clone(), sL = l.pos('RightArm').clone(), sM = l.pos('LeftArm').clone()
  const ag = g.length('LeftArm', 'LeftForeArm') + g.length('LeftForeArm', 'LeftHand'), al = l.length('RightArm', 'RightForeArm') + l.length('RightForeArm', 'RightHand')
  const mid = V().addVectors(sL, sM).multiplyScalar(0.5), dir = V().subVectors(mid, sG), span = dir.length()
  dir.normalize()
  const sag = Math.max(0, ag + al - span) * 0.32, grip = V().copy(sG).lerp(mid, ag / (ag + al))
  grip.y -= sag
  grip.y = Math.max(grip.y, G(grip.x, grip.z) + 0.12)
  // 蓋文的手：從上面搭住露米的右前臂（掌心朝下）
  const gd = V().subVectors(grip, sG).normalize(), down = V().set(0, -1, 0)
  w.copy(grip).addScaledVector(gd, -0.075).add(e.set(0, 0.035, 0))
  g.hand('Left', w, gd, n.copy(down).addScaledVector(gd, 0.2), e.set(0.75, -0.5, -0.2), 0.7)
  g.curl.Left = 0.85
  // 露米：右手從下面托住他的手腕，左手從上面扣住；手快搆不到時上身跟著往前
  const rd = V().subVectors(grip, sL).normalize(), wr = V().copy(grip).addScaledVector(rd, -0.055).add(e.set(0.012, -0.045, 0))
  const q = V().copy(grip).addScaledVector(gd, -0.06).add(e.set(0, 0.075, 0)), ld = V().subVectors(q, sM).normalize(), wl = V().copy(q).addScaledVector(ld, -0.09)
  l.lean({ Right: wr, Left: wl }, 0.08)
  for (const [side, sg] of SIDES) {
    const F = step(t, LUMI[side], O, 0.07, 0.35), gr = G(F.x, F.z)
    if (side === 'Left' && crouch < 1) {
      // 左膝跪著、腳尖頂地 → 收起來踩穩
      a.set(0.88, G(0.88, 1.98) + 0.105, 1.99)
      k.set(-0.1, -1, -0.4)
      const o = l.foot(side, F.x, gr, F.z, F.yaw, 0.2, 0)
      a.lerp(o, crouch)
      k.lerp(e.set(-0.25, 0.1, -1), crouch)
      // 依露米鞋尖的蒙皮輪廓補償共用踝高，站起時退回一般鞋底。
      l.ankle(side, a, mix(1.52, 0.2, crouch), F.yaw, k, G(a.x, a.z) - 0.042 * (1 - crouch))
    } else l.foot(side, F.x, gr, F.z, F.yaw, Math.max(F.pitch, 0), F.lift, k.set(sg * -0.28, 0, -1))
  }
  l.hand('Right', wr, rd, n.set(-0.25, 0.95, 0), e.set(0.8, -0.6, 0.35), 0.6)
  l.hand('Left', wl, ld, n.set(0.35, -0.95, 0), e.set(-0.8, -0.5, 0.35), 0.7)
  l.curl.Left = l.curl.Right = 0.9
  // 蓋文右手：撐著地、往前扒 → 按在右膝上 → 垂在身側按著肚子
  const plant = step(t, GHAND, O, 0.09)
  a.set(plant.x, G(plant.x, plant.z) + 0.1 + plant.lift, plant.z)
  f.set(-0.18, -0.1, 1).normalize()
  n.set(0, -1, -0.1)
  const knee = g.pos('RightLeg').clone().add(e.set(-0.02, 0.12, 0.02)), sR = g.pos('RightArm')
  const belly = V().set(sR.x + 0.1, sR.y - 0.3, sR.z + 0.2)
  const toKnee = ease(kneel, kneel + 0.78, t)
  a.lerp(knee, toKnee)
  a.x -= 0.1 * Math.sin(Math.PI * toKnee)
  a.lerp(belly, ease(pull + 0.35, stood, t))
  f.lerp(e.set(0.1, -0.5, 0.85), toKnee).lerp(e.set(0.85, -0.4, 0.3), ease(pull + 0.35, stood, t)).normalize()
  n.lerp(e.set(0.2, -0.2, -0.95), ease(pull + 0.35, stood, t))
  g.hand('Right', a, f, n, e.set(-0.75, mix(-0.35, -0.6, kn), -0.6), 0.35)
  g.curl.Right = 0.3 + 0.5 * tryUp
}
const GHAND = [[0, 0, 0.36, 1.08, 0], [2.2, 2.5, 0.38, 1.52, 0], [2.98, 3.3, 0.4, 2.0, 0]]

// ---- 攙扶同行（世界座標） ----
// 路線：點 [[x, z], …]（three 座標），yaw＝起步朝向。回傳 at(s)＝走了 s 公尺的位置與朝向
export function walkPath(T, points, yaw) {
  const p0 = points[0], pts = [p0, [p0[0] + Math.sin(yaw) * 0.9, p0[1] + Math.cos(yaw) * 0.9], ...points.slice(1)]
  const c = new T.CatmullRomCurve3(pts.map(([x, z]) => new T.Vector3(x, 0, z)), false, 'centripetal')
  c.arcLengthDivisions = 400
  const len = c.getLength(), n = Math.ceil(len / 0.2), A = []
  for (let i = 0; i <= n; i++) A.push(c.getPointAt(i / n))
  const Y = A.map((_, i) => { const a = A[Math.max(0, i - 1)], b = A[Math.min(n, i + 1)]; return Math.atan2(b.x - a.x, b.z - a.z) })
  Y[0] = yaw
  for (let i = 1; i <= n; i++) while (Math.abs(Y[i] - Y[i - 1]) > Math.PI) Y[i] += Y[i] > Y[i - 1] ? -2 * Math.PI : 2 * Math.PI
  return {
    length: len,
    at(s, out) {
      const u = clamp(s / len) * n, i = Math.min(n - 1, Math.floor(u)), f = u - i
      out.x = mix(A[i].x, A[i + 1].x, f)
      out.z = mix(A[i].z, A[i + 1].z, f)
      out.yaw = mix(Y[i], Y[i + 1], f)
      return out
    },
  }
}
// 每隻腳著地的起點與長度（一個週期 0～1）。內側兩隻腳（蓋文的傷腳、露米的右腳）一起落地，傷腳著地的時間最短
const FEET = {
  gavin: { Right: [0, 0.6], Left: [0.54, 0.46] },
  lumi: { Left: [0, 0.58], Right: [0.5, 0.6] },
}
const R1 = {}, R2 = {}, R3 = {}
// 第 n 次著地時腳踩在哪：身體走到這次著地的四成時，腳正好在髖的正下方（後半段腳跟會離地，可以拖得比較後面）。開頭（s≤0）兩腳並排站著
function footfall(path, s, foot, x, out) {
  const [a, d] = foot, L = GAIT.stride, u = s / L - a, n = Math.floor(u), ph = u - n
  const spot = (k, o) => { path.at(Math.max(0, (k + a + d * 0.42) * L), o); const c = Math.cos(o.yaw), q = Math.sin(o.yaw); o.x += c * x; o.z -= q * x; return o }
  const from = spot(n, R1)
  if (ph < d) { out.x = from.x; out.z = from.z; out.yaw = from.yaw; out.lift = 0; out.u = 0; out.pitch = 0.75 * ease(d - 0.22, d, ph); return out }
  const v = (ph - d) / (1 - d), k = v * v * v * (10 - 15 * v + 6 * v * v), to = spot(n + 1, R2)
  out.u = v
  out.x = mix(from.x, to.x, k); out.z = mix(from.z, to.z, k); out.yaw = mix(from.yaw, to.yaw, k)
  out.span = Math.hypot(to.x - from.x, to.z - from.z)
  out.lift = Math.sin(Math.PI * v) ** 2 * Math.min(1, out.span / 0.3)
  out.pitch = 0.75 * (1 - ease(0, 0.5, v)) - 0.2 * ease(0.5, 0.82, v) * (1 - ease(0.86, 1, v))
  return out
}
// s＝走了幾公尺；join＝並肩後的秒數（剛搭上肩、把人往上頂一下再起步）；halt 0～1＝停下來等（兩腳收攏）
export function supportPose(g, l, s, path, G, join = 9, halt = 0) {
  const T = g.T, V = () => new T.Vector3(), c = path.at(s, R3), ph = ((s / GAIT.stride) % 1 + 1) % 1
  const move = Math.min(1, s / 0.5) * (1 - halt), fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), lx = Math.cos(c.yaw), lz = -Math.sin(c.yaw)
  // 傷腳承重的那一下：身子往下沉、往露米那邊倒
  const hurt = Math.sin(Math.PI * clamp((ph - 0.54) / 0.46)) ** 2 * move, good = Math.sin(Math.PI * clamp(ph / 0.54)) ** 2 * move
  const hitch = ease(0, 0.2, join) * (1 - ease(0.28, 0.6, join))   // 並肩後把他往上頂一下
  const yaw = c.yaw, k = V(), w = V(), f = V(), n = V(), e = V(), A = V(), B = V()
  const world = (v, x, y, z) => v.set(x * lx + z * fx, y, x * lz + z * fz)   // 隊伍方向（左、上、前）→ 世界
  const person = (p, name, x, y, lead, sway) => {
    const feet = FEET[name], half = name === 'gavin' ? 0.115 : 0.1
    // 先算兩隻腳，再由腳下的地面決定髖的高度
    const F = p.F || (p.F = { Left: {}, Right: {} })
    let low = Infinity
    for (const [side, sg] of SIDES) {
      const o = footfall(path, s, feet[side], x + sg * half, F[side])
      if (halt > 0) { const h = path.at(s, R1); o.x = mix(o.x, h.x + lx * (x + sg * half), halt); o.z = mix(o.z, h.z + lz * (x + sg * half), halt); o.yaw = mix(o.yaw, h.yaw, halt); o.lift = o.lift * (1 - halt) + 0.4 * Math.sin(Math.PI * halt) * Math.min(1, Math.hypot(o.x - h.x, o.z - h.z)); o.pitch *= 1 - halt }
      o.g = G(o.x, o.z)
      low = Math.min(low, o.g)
    }
    const a = F.Left.g, b = F.Right.g, floor = mix(low, (a + b) / 2, 0.35)
    const hx = c.x + lx * (x + sway) + fx * lead, hz = c.z + lz * (x + sway) + fz * lead
    p.begin(hx, floor + y, hz, yaw)
    return F
  }
  const legs = (p, F, bend) => {
    for (const [side] of SIDES) F[side].up = F[side].lift * p.rest[side + 'Foot'].p.y * 0.75
    p.settle(F)
    for (const [side, sg] of SIDES) {
      const o = F[side]
      world(k, sg * bend, 0, 1)
      p.foot(side, o.x, o.g, o.z, o.yaw + sg * 0.1, o.pitch, o.up, k)
    }
  }
  const gap = GAIT.gap, HG = g.height('Hips'), HL = l.height('Hips')
  // ---- 蓋文：垂著頭、上身往前往露米那邊掛 ----
  const gF = person(g, 'gavin', -gap * 0.46, HG * (0.94 - 0.05 * hurt + 0.012 * good + 0.02 * hitch), -0.01, 0.03 * hurt - 0.02 * good)
  S6[0] = 0.08 + 0.05 * hurt; S6[1] = 0.15 + 0.05 * hurt; S6[2] = 0.2 + 0.05 * hurt; S6[3] = 0.26 + 0.05 * hurt; S6[4] = 0.24 + 0.08 * hurt; S6[5] = 0.2 + 0.1 * hurt
  g.spine(S6, -0.055 - 0.075 * hurt + 0.02 * good, 0.05 * Math.sin(ph * 2 * Math.PI) * move, 0.12)
  legs(g, gF, 0.16)
  // ---- 露米：靠過去頂住他，偶爾抬頭看他 ----
  const lF = person(l, 'lumi', gap * 0.54, HL * (0.945 - 0.035 * hurt - 0.05 * hitch * (1 - ease(0.2, 0.45, join))), 0.02, -0.015 * hurt)
  S7[0] = 0.08; S7[1] = 0.14; S7[2] = 0.18; S7[3] = 0.22 + 0.04 * hurt; S7[4] = 0.05; S7[5] = -0.1
  l.spine(S7, 0.03 + 0.05 * hurt, -0.04 * Math.sin(ph * 2 * Math.PI) * move, -0.28 - 0.1 * hurt)
  legs(l, lF, 0.12)
  // ---- 手：蓋文左臂從背後搭過露米的肩、手扣在她左肩上；她左手抓著他那隻手、右手環住他的腰 ----
  const near = l.pos('RightArm').clone(), far = l.pos('LeftArm').clone(), sg = g.pos('LeftArm').clone()
  A.copy(far).add(world(e, 0.0, 0.078, -0.02))
  world(f, 0.9, -0.12, 0.42).normalize()
  w.copy(A).addScaledVector(f, -0.115)
  g.hand('Left', w, f, world(n, -0.1, -0.95, 0.2), world(e, 0.1, 0.55, -1), 0.75)
  g.curl.Left = 0.7
  // 露米左手：從前面往上扣住他的手
  B.copy(A).add(world(e, 0.03, -0.03, 0.085))
  world(f, -0.3, 0.75, -0.3).normalize()
  w.copy(B).addScaledVector(f, -0.095)
  l.hand('Left', w, f, world(n, -0.25, -0.2, -0.95), world(e, 0.7, -0.75, 0.1), 0.2)
  l.curl.Left = 0.9
  // 露米右手：繞過他的後腰
  const waist = g.pos('Spine').clone()
  A.copy(waist).add(world(e, 0.03, 0.03, -0.19))
  world(f, -0.95, -0.12, 0.16).normalize()
  w.copy(A).addScaledVector(f, -0.1)
  l.hand('Right', w, f, world(n, 0.1, 0.05, 1), world(e, 0.25, -0.35, -1), 0.6)
  l.curl.Right = 0.35
  // 蓋文右手：按著肚子，隨步子晃
  const sr = g.pos('RightArm').clone()
  A.copy(g.pos('Spine1')).add(world(e, -0.06, -0.05, 0.2 + 0.02 * hurt))
  world(f, 0.9, -0.1, 0.25).normalize()
  w.copy(A).addScaledVector(f, -0.1)
  g.hand('Right', w, f, world(n, 0.15, 0.1, -1), world(e, -0.8, -0.6, -0.35), 0.15)
  g.curl.Right = 0.3
  void near; void sg; void sr
  return c
}
