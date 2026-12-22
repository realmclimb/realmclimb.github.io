// 第一幕 04 的表演層。腳本控制時間與路線，這裡不觸發對話、切鏡、碰撞或戰鬥。
// const pose = rescueMotion(THREE, await loadJSON('dev/animation/rescue.json'),
//   {m:heroRoot, gavin:gavinRoot, lumi:lumiRoot, beam})  // 女角改傳 f
// 三個模型以同一局部原點（握點中線的地面投影）對齊，朝 +Z，外層 tilt 歸零。
// 每格先更新原混合器，再 pose.play(t)；6.8 秒後 pose.walk(累計行距, ground)。
// ground(x,z) 回傳演出局部地面高度。沿途轉彎時由路線層轉動共同父節點。
// beam 為選填，寬 1.62、高 .183、深 .215 公尺，中心在 (.4, y, 0)。
// 交還原混合器前呼叫 release()。不用同時套舊版的 rescueHands 或 castPose。
export const rescueTiming = Object.freeze({
  arrive: 0.83,
  grasp: 1.3,
  retry: 1.72,
  raised: 2.76,
  crawl: 2.46,
  clear: 4.45,
  brace: 4.91,
  stand: 5.63,
  support: 6.32,
  walk: 6.8,
  stride: 0.968,
  speed: 1.1,
})
const smooth = (t, a, b) => {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
export const beamBottom = (t) =>
  0.3 + 0.43 * smooth(t, 1.72, 2.76) * (1 - smooth(t, 4.45, 5.34))

// 在角色交接時一次綁定，不改寫原片段，也不需要每格重新啟動混合器。
function bind(T, root, data) {
  const list = T.AnimationClip.parse(data).tracks.map((track) => {
    const [bone, key] = track.name.split('.'),
      o = root.getObjectByName(bone)
    if (!o) throw Error('救援缺少骨架 ' + bone)
    const value = o[key]
    return { value, initial: value.clone(), curve: track.createInterpolant() }
  })
  return {
    sample(t) {
      for (const x of list) x.value.fromArray(x.curve.evaluate(t))
    },
    restore() {
      for (const x of list) x.value.copy(x.initial)
    },
  }
}
const flat = () => 0
function leg(T, root, side, actor) {
  const get = (k) => root.getObjectByName('mixamorig' + side + k)
  const thigh = get('UpLeg'),
    shin = get('Leg'),
    foot = get('Foot')
  const vec = () => new T.Vector3(),
    a = vec(),
    b = vec(),
    c = vec(),
    n = vec(),
    pole = vec(),
    joint = vec(),
    goal = vec()
  const q = new T.Quaternion(),
    inv = q.clone(),
    rotation = q.clone(),
    parent = q.clone()
  function aim(bone, origin, tip, target) {
    q.setFromUnitVectors(
      tip.sub(origin).normalize(),
      target.sub(origin).normalize(),
    )
    bone.parent.getWorldQuaternion(parent)
    inv.copy(parent).invert()
    bone.quaternion.premultiply(inv.multiply(q).multiply(parent)).normalize()
  }
  const left = side === 'Left',
    male = actor === 'gavin'
  const x = (male ? 0.68 : 1.269) + (left ? 1 : -1) * (male ? 0.158 : 0.148)
  const z = male ? 1.438 : 1.426
  const sole = male ? 0.149 : 0.118
  // 支撐相鎖住世界落腳點，擺動相沿下一階高度提腳，兩側獨立反解膝蓋。
  return {
    place(u, d, floor) {
      const p = (u + (left ? 0.5 : 0)) % 1,
        v = Math.max(0, (p - 0.54) / 0.46)
      const start = d + (0.27 - p) * 0.968 + z
      const f = v * v * v * (10 - 15 * v + 6 * v * v)
      const lift = Math.sin(Math.PI * v) ** 2
      const from = floor(x, start),
        to = floor(x, start + 0.968)
      goal.set(
        x,
        sole +
          from +
          (to - from) * f +
          lift * ((male ? 0.086 : 0.095) + 0.53 * Math.abs(to - from)),
        start + 0.968 * f,
      )
      return from + (to - from) * f
    },
    fit() {
      if (root.parent) goal.applyMatrix4(root.parent.matrixWorld)
      thigh.getWorldPosition(a)
      shin.getWorldPosition(b)
      foot.getWorldPosition(c)
      foot.getWorldQuaternion(rotation)
      const l = a.distanceTo(b),
        h = b.distanceTo(c)
      n.subVectors(goal, a)
      const r = Math.max(
        Math.abs(l - h) + 0.001,
        Math.min(l + h - 0.0001, n.length()),
      )
      n.normalize()
      const along = (l * l - h * h + r * r) / (2 * r)
      pole.subVectors(b, a).addScaledVector(n, -pole.dot(n)).normalize()
      joint
        .copy(a)
        .addScaledVector(n, along)
        .addScaledVector(pole, Math.sqrt(Math.max(0, l * l - along * along)))
      aim(thigh, a, b, joint)
      shin.getWorldPosition(b)
      foot.getWorldPosition(c)
      aim(shin, b, c, goal)
      shin.getWorldQuaternion(inv).invert()
      foot.quaternion.copy(inv.multiply(rotation))
    },
  }
}
export function rescueMotion(T, data, actors) {
  const sex = actors.f ? 'f' : 'm'
  const hero = bind(T, actors[sex], data[sex]),
    beam = actors.beam
  const start = beam?.position.clone()
  const pair = ['gavin', 'lumi'].map((name) => {
    const root = actors[name]
    return {
      scene: bind(T, root, data[name]),
      loop: bind(T, root, data[name + 'Walk']),
      hip: root.getObjectByName('mixamorigHips'),
      right: leg(T, root, 'Right', name),
      left: leg(T, root, 'Left', name),
    }
  })
  return {
    play(seconds) {
      const t = Math.max(0, Math.min(rescueTiming.walk, seconds))
      hero.sample(t)
      for (const a of pair) a.scene.sample(t)
      if (beam) beam.position.set(0.4, beamBottom(t) + 0.0915, 0)
      return t >= rescueTiming.walk
    },
    walk(distance, ground = flat) {
      const d = Math.max(0, distance),
        u = (d / rescueTiming.stride) % 1
      let height = Infinity
      for (const a of pair) {
        a.loop.sample(u * 0.88)
        height = Math.min(
          height,
          a.left.place(u, d, ground),
          a.right.place(u, d, ground),
        )
      }
      for (const a of pair) {
        a.hip.position.z += d
        a.hip.position.y += height
        a.left.fit()
        a.right.fit()
      }
    },
    release() {
      hero.restore()
      if (start) beam.position.copy(start)
      for (const a of pair) a.scene.restore()
    },
  }
}
