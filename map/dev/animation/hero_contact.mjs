export { balanceArms } from './hero_arms.mjs'
export { offhand } from './hero_offhand.mjs'
export { swordArm } from './sword_arm.mjs'
export { bakeStride, smoothRest } from './hero_stride.mjs'
// 僅處理創角 Meshy 的顯示模型。每次換身體重新建立，舊模型卸下前先 reset。
const gait = (name) => name === 'MH_WALK' || name === 'MH_RUN'

// 兩段左腳承重中心約在週期的 53% 與 39%。新動作 reset 後呼叫一次。
export function matchPhase(prev, next) {
  if (!prev || !next) return
  const a = prev.getClip(),
    b = next.getClip()
  if (gait(a.name) && gait(b.name) && a.name !== b.name) {
    // 淡出期間兩段共用步頻，避免第二步已經換腳。
    prev.timeScale = next.timeScale * a.duration / b.duration
    next.time = ((1 + prev.time / a.duration + (a.name === 'MH_WALK' ? -0.14 : 0.14)) % 1) * b.duration
  }
}

export function heroContacts(T, hero, root, sex, ground) {
  let body
  root.traverse((o) => {
    if (o.isSkinnedMesh && o.name === 'Mesh_0') body = o
  })
  if (!body) return null
  const { bones, boneInverses } = body.skeleton
  const { position, skinIndex, skinWeight } = body.geometry.attributes
  const idx = skinIndex.array,
    w = skinWeight.array
  const feet = [[], []],
    mats = bones.map(() => new T.Matrix4())
  const world = new T.Matrix4(),
    v = new T.Vector3(),
    inv = new T.Quaternion()
  const base = root.position.clone(),
    offset = new T.Vector3()
  // 只取足部主權重頂點。保存未補償的世界座標，以免將上一格修正重複回授。
  for (let i = 0; i < position.count; i++) {
    let k = 4 * i
    for (let j = k + 1; j < 4 * i + 4; j++) if (w[j] > w[k]) k = j
    const name = bones[idx[k]].name
    if (!/Foot|Toe/.test(name)) continue
    feet[+name.includes('Right')].push({
      k: 4 * i,
      rest: new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(body.bindMatrix),
      p: new T.Vector3(),
      old: new T.Vector3(),
    })
  }
  // 12-17 腳步聲依落腳觸發：每隻腳最低點離地超過 5 cm 視為抬起，走路回到 1.5 cm 內視為落地。男角跑步左腳最低仍離地約 1.9 cm，跑步才放寬到 3 cm。
  const up = [false, false]
  let last = '',
    timer = 0,
    dx = 0,
    dz = 0,
    tracking = false
  function reset() {
    root.position.copy(base)
    last = ''
    timer = dx = dz = 0
    tracking = false
    up[0] = up[1] = false
  }
  function update(dt, name, grounded, terrain, onStep, surface = ground) {
    if (!grounded) {
      reset()
      return
    }
    if (name !== last) {
      timer =
        sex === 'f' && gait(last) && (name === 'MH_IDLE' || name === 'MH_IDLE0')
          ? 0.18
          : last === 'MH_C1' && name === 'MH_C2'
            ? 0.08
            : last === 'MH_JUMP' && (name === 'MH_IDLE' || name === 'MH_IDLE0')
              ? 0.15
              : 0
      last = name
    }
    const step = name === 'MH_WALK' || name === 'Walking_Backwards'
    const walk = gait(name) || step
    // 靜止時兩腳已著地，下一次起步要先看到抬腳才播聲，避免同格雙響。
    if (!walk) up[0] = up[1] = false
    root.position.copy(base)
    let lift = 0
    if (walk || name === 'MH_ROLL' || timer > 0) {
      hero.updateMatrixWorld(true)
      world.multiplyMatrices(body.matrixWorld, body.bindMatrixInverse)
      for (let i = 0; i < bones.length; i++)
        mats[i].multiplyMatrices(world, bones[i].matrixWorld).multiply(boneInverses[i])
      // 只對接近腳底的點查地形，不把橋下的河床當支撐面。
      const slope = step && terrain && surface
      let low = Infinity
      for (let f = 0; f < 2; f++) {
        const foot = feet[f]
        for (let i = 0; i < foot.length; i++) {
          const { p, rest, k, old } = foot[i]
          old.copy(p)
          p.setScalar(0)
          for (let j = k; j < k + 4; j++)
            if (w[j]) p.addScaledVector(v.copy(rest).applyMatrix4(mats[idx[j]]), w[j])
          p.y -= hero.position.y
          if (slope && p.y < .22)
            p.y -= Math.max(-.16, Math.min(.16, surface(p.x + dx, p.z + dz) - hero.position.y))
          low = Math.min(low, p.y)
        }
      }
      // 走路上下貼地，跑步只墊穿地部分，保留騰空。地面接刀與落地淡入按混合後足底取值。
      lift = step ? Math.max(-.16, Math.min(.16, .002 - low)) : Math.min(0.085, Math.max(0, 0.001 - low))
      timer = Math.max(0, timer - dt)
      let x = 0,
        z = 0,
        n = 0
      if (walk) {
        const band = step ? .008 : .02
        for (let f = 0; f < 2; f++) {
          let sx = 0,
            sz = 0,
            m = 0
          const foot = feet[f]
          let fl = Infinity
          for (let i = 0; i < foot.length; i++) {
            const { p, old } = foot[i]
            p.y += lift
            if (p.y < fl) fl = p.y
            if (!root.userData?.strideSlope && tracking && p.y <= band && old.y <= band) {
              sx += p.x - old.x
              sz += p.z - old.z
              m++
            }
          }
          if (fl > 0.05) up[f] = true
          else if (up[f] && fl < (step ? 0.015 : 0.03)) {
            up[f] = false
            if (onStep) onStep(f)
          }
          if (m) {
            x += sx / m
            z += sz / m
            n++
          }
        }
      }
      // 雙腳承重時取平均，騰空時收回。限制模型偏離碰撞中心的距離與每格速度。
      if (n) {
        const gain = Math.min(1 / n, (dt * 1.2) / (Math.hypot(x, z) || 1))
        dx -= x * gain
        dz -= z * gain
        const k = Math.min(1, 0.04 / (Math.hypot(dx, dz) || 1))
        dx *= k
        dz *= k
      } else if (walk) {
        dx *= Math.exp(-25 * dt)
        dz *= Math.exp(-25 * dt)
      }
    }
    tracking = walk
    if (!walk) {
      dx *= Math.exp(-24 * dt)
      dz *= Math.exp(-24 * dt)
    }
    offset.set(dx, lift, dz).applyQuaternion(inv.copy(hero.quaternion).invert())
    root.position.add(offset)
  }
  return { reset, update }
}
