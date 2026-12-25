// 只追蹤腳掌主權重頂點。對同一頂點跨兩格量世界位移，避免把滾掌時
// 「最低點從腳跟換到腳趾」誤當作滑動。r128 的整數權重須自行正規化。
const wolfPads = new WeakMap()
function pads(T, skin, human) {
  const { bones } = skin.skeleton
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  const idx = skinIndex.array,
    w = skinWeight.array
  const samples = [],
    same = new Map()
  for (let i = 0; i < position.count; i++) {
    const k = i * 4
    let best = k
    for (let j = k + 1; j < k + 4; j++) if (w[j] > w[best]) best = j
    const name = bones[idx[best]].name
    if (!(human ? /Foot|Toe/ : /Toe|Foot|Horselink/).test(name)) continue
    const sum = w[k] + w[k + 1] + w[k + 2] + w[k + 3]
    if (!sum) continue
    // 野獸的貼圖接縫把同一點拆成好幾個頂點：合成一點、記住份數，加權照原本的算
    const key = human ? i : [position.getX(i), position.getY(i), position.getZ(i), idx.slice(k, k + 4), w.slice(k, k + 4)].join()
    const twin = same.get(key)
    if (twin) {
      twin.n++
      continue
    }
    const pad = {
      k,
      n: 1,
      side: name.includes('Right') ? 1 : 0,
      sum,
      rest: new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix),
    }
    same.set(key, pad)
    samples.push(pad)
  }
  return samples
}

// 載入灰狼底模時共用唯讀足底索引與靜姿點。每隻仍保留各自的前一格位置。
export function preparePads(T, skin) {
  const key = skin.geometry.attributes.position
  if (!wolfPads.has(key)) wolfPads.set(key, pads(T, skin, false))
}

export function support(T, skin, human) {
  const { bones, boneInverses } = skin.skeleton
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  const idx = skinIndex.array,
    w = skinWeight.array
  const samples = [],
    joints = [],
    mats = [],
    scale = new Float64Array(bones.length)
  const offset = new T.Vector3(),
    inv = new T.Quaternion()
  const frame = new T.Matrix4()
  const source = wolfPads.get(position) || pads(T, skin, human)
  for (const { k, n, sum, rest, side } of source) {
    for (let j = k; j < k + 4; j++) {
      const b = idx[j]
      if (w[j] && !mats[b]) {
        joints.push(b)
        mats[b] = new T.Matrix4()
      }
    }
    samples.push({
      k,
      n,
      side,
      sum,
      rest,
      p: new T.Vector3(),
      x: 0,
      z: 0,
      gap: Infinity,
    })
  }

  // 人物換步時分腳追蹤同一批足底頂點，原本的整體補高與坡面判斷不變。
  const steps = human ? [new T.Vector3(), new T.Vector3()] : null
  let dx = 0,
    dz = 0,
    lift = 0,
    rate = 0,
    valid = false
  function reset() {
    locked = valid = false
    dx = dz = lift = rate = 0
  }
  // 每格從未施加本層修正的骨架開始。原有 IK 與步頻仍是主要支撐來源。
  function solve(group, model, dt, floor, height, plant, minGap = Infinity, ramp, fall = 18, correctionRate = 2.8, soft = false, stride = false, visual) {
    if (steps) {
      steps[0].set(0, 0, 0)
      steps[1].set(0, 0, 0)
    }
    if (!samples.length) return
    matrices(group)
    let low = minGap, contact
    const oldX = dx, oldZ = dz
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i],
        p = s.p
      project(s,p)
      // 四足的前後掌離身體中心可達 1.3 m，坡上的地面本來就差到三、四十公分。容許的高差隨距離放寬，
      // 否則上坡時會把前掌誤判成陷地，整隻被墊高 6～16 公分。人走在斜面、樓梯上（ramp）直接取實際走面。
      const span = human ? 0.23 : 0.23 + 0.5 * Math.hypot(p.x - group.position.x, p.z - group.position.z)
      const h = floor && (ramp || p.y < height + span + 0.09) ? floor(p.x + dx, p.z + dz) : height
      p.y -= ramp ? h : Math.max(height - span, Math.min(height + span, h))
      if (p.y < low) {
        low = p.y
        contact = p
      }
    }
    // 立即消除陷地，離地時慢放補高。不可把飛撲、翻身或跑步的騰空段吸回地面。
    const was = lift
    lift = Math.min(ramp ? 0.55 : human ? 0.115 : 0.58, Math.max(lift * Math.exp(-dt * (human ? 32 : fall)), 0.002 - low))
    if(stride && ramp && contact)lift=Math.max(-.11,Math.min(.55,.002-low))
    // soft：後面還有守門層會把陷地的那隻腳自己屈起來，整隻就不用一格頂上去，升降的速度慢慢變
    if (soft && dt > 0) {
      rate += Math.max(-dt * 20, Math.min(dt * 20, ((lift - was) * 0.4) / dt - rate))
      lift = Math.max(0, was + rate * dt)
    } else rate = dt > 0 ? Math.max(-3, Math.min(3, (lift - was) / Math.max(dt, 0.004))) : 0 // 剛出現那格時間極短，除出來的速度會把整隻送上天
    let x = 0,
      z = 0,
      weight = 0
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i],
        p = s.p
      const gap = p.y + lift
      const a = (1 - Math.max(gap, s.gap, 0) / 0.024) * s.n
      if (valid && plant && a > 0) {
        x += (p.x - s.x) * a
        z += (p.z - s.z) * a
        weight += a
      }
      if(stride && valid && plant){
        const b=steps[s.side], high=Math.max(gap,s.gap)
        if(high<.012 && (!b.y || high<b.y))b.set(p.x-s.x,high||1e-9,p.z-s.z)
      }else if (steps && valid && plant && gap <= 0.02 && s.gap <= 0.02) {
        const b = steps[s.side]
        b.x += p.x - s.x
        b.z += p.z - s.z
        b.y++
      }
      s.x = p.x
      s.z = p.z
      s.gap = gap
    }
    valid = plant
    if (weight > 0) {
      const gain = Math.min(1 / weight, (dt * correctionRate) / (Math.hypot(x, z) || 1))
      dx -= x * gain
      dz -= z * gain
      const limit = Math.min(1, (human ? 0.052 : 0.045) / (Math.hypot(dx, dz) || 1))
      dx *= limit
      dz *= limit
    } else {
      const k = Math.exp(-dt * 28)
      dx *= k
      dz *= k
    }
    // 上面量到的是鎖腳位移前的坡高。沿坡挪腳後在同一承重點補回高度差，
    // 不累積到下一格，也不讓平地、跳躍或板下的角色被拉到板面。
    let rise = 0
    if ((ramp || (stride && floor)) && contact) {
      const { x, z } = contact
      rise = floor(x + dx, z + dz) - floor(x + oldX, z + oldZ)
    }
    // 下坡重力尚未追上坡面，鎖點後再按最後的位置檢查鞋底，不移動碰撞中心。
    if(visual){
      for(const {p} of samples)if(p.y+lift<.25){
        const x=p.x+dx,z=p.z+dz
        const h=ramp ? ramp(p.x+oldX,p.z+oldZ) : height
        rise=Math.max(rise,Math.min(.06,.002+visual(x,z)-h-p.y-lift))
      }
    }
    offset.set(dx, lift + rise, dz).applyQuaternion(inv.copy(group.quaternion).invert()).divide(group.scale)
    model.position.add(offset)
    if (steps) for (const b of steps) {
      if(stride && b.y)b.set(b.x+dx-oldX,1,b.z+dz-oldZ)
      else if (b.y < 4) b.set(0, 0, 0)
      else b.set(b.x / b.y + dx - oldX, 1, b.z / b.y + dz - oldZ)
    }
  }
  function matrices(group) {
    group.updateMatrixWorld(true)
    frame.multiplyMatrices(skin.matrixWorld, skin.bindMatrixInverse)
    for (let i = 0; i < joints.length; i++) {
      const b = joints[i]
      mats[b].multiplyMatrices(frame, bones[b].matrixWorld).multiply(boneInverses[b])
      scale[b] = 1 / mats[b].elements[15]
    }
  }
  function project(s,p) {
    // 骨矩陣為仿射。直接累加三列，省下逐權重複製向量和齊次座標除法。
    const { x, y, z } = s.rest
    let px = 0,
      py = 0,
      pz = 0
    for (let j = s.k; j < s.k + 4; j++) {
      if (!w[j]) continue
      const e = mats[idx[j]].elements,
        a = w[j] / s.sum,
        k = scale[idx[j]]
      px += (e[0] * x + e[4] * y + e[8] * z + e[12]) * k * a
      py += (e[1] * x + e[5] * y + e[9] * z + e[13]) * k * a
      pz += (e[2] * x + e[6] * y + e[10] * z + e[14]) * k * a
    }
    p.set(px, py, pz)
  }

  // 陡梯滾掌時承重點會在屈膝後換邊。用最後的蒙皮點重測，僅修正仍在承重的腳。
  const residual = human ? [new T.Vector3(), new T.Vector3()] : null
  let locked = false
  function settleRamp(group, surface, gait) {
    if (!surface || !gait) { locked = false; return }
    // 施力後腳掌會換承重點。重新投影蒙皮，不用腳踝的預估平移當作上格頂點。
    for (let pass = 0; pass <= 2; pass++) {
      matrices(group)
      for (const b of residual) b.set(0, Infinity, 0)
      for (const s of samples) {
        project(s, s.p)
        const p = s.p, b = residual[s.side]
        s.nextGap = p.y - surface(p.x, p.z)
        const high = Math.max(s.nextGap, s.lastGap)
        if (locked && high < b.y) b.set(s.lastX - p.x, high, s.lastZ - p.z)
      }
      let moved = false
      if (pass < 2) for (let i = 0; i < 2; i++) {
        const b = residual[i]
        if (b.y > .009 || b.x*b.x+b.z*b.z < .000004) continue
        gait.anchor(i, b, surface)
        moved = true
      }
      if (!moved) break
    }
    for (const s of samples) {
      s.lastX = s.p.x
      s.lastZ = s.p.z
      s.lastGap = s.nextGap
    }
    locked = true
  }
  return { reset, solve, steps, settleRamp }
}
