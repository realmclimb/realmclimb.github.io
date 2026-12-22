// 離線匯出。以 #351、#353 演練台 ?motion=…&sex=…&manual&cloak=1 的 window.ex 呼叫。
// 僅取上肢，位置一律相對胸骨、單位公尺。不帶根運動、攻擊資料或演練秒數。
export function bake(T, ex) {
  const { model, motion } = ex,
    { bones } = model,
    { props, kind, rows } = motion
  const limbs = ['Left', 'Right'].flatMap((s) =>
    ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((k) => bones[s + k]),
  )
  const gear = {
    gs: ['sword'],
    sh: ['sword', 'shield'],
    bo: ['bow', 'bag'],
    tw: ['right', 'left'],
    st: ['staff'],
  }[kind]
  const clips = {
    idle: 4,
    walk: 14,
    run: 14,
    back: 12,
    backrun: 12,
    draw: 35,
    roll: 18,
    backroll: 18,
    hit: 10,
  }
  if (kind === 'gs' || kind === 'sh')
    Object.assign(clips, { guard: 5, charge: 25, cleave: 22, dash: 18, pierce: 18 })
  if (kind === 'tw' || kind === 'gs' || kind === 'sh') clips.chain = 56
  const v = new T.Vector3(),
    q = new T.Quaternion(),
    s = new T.Vector3(),
    mat = new T.Matrix4()
  const relative = (root, o) => {
    mat.copy(root.matrixWorld).invert().multiply(o.matrixWorld).decompose(v, q, s)
    return [...v.toArray(), ...q.toArray()]
  }
  const pose = (key, t) => motion.play(key, t, 1 / 60, false)
  pose('idle', 0)
  const grip = gear.map((k) =>
    relative(['shield', 'left', 'bow'].includes(k) ? bones.LeftHand : bones.RightHand, props[k]),
  )
  const frames = [],
    ranges = {}
  for (const [name, count] of Object.entries(clips)) {
    const key = name === 'back' && kind === 'bo' ? 'rack' : name
    const span =
      rows.find((r) => r[0] === key)[2] / (name.endsWith('run') ? 4 : ['walk', 'back'].includes(name) ? 3 : 1)
    ranges[name] = [frames.length, count]
    for (let i = 0; i <= count; i++) {
      const r = pose(key, (span * i) / count)
      const row = [
        ...limbs.flatMap((b) => b.quaternion.toArray()),
        r.L,
        r.R,
        ...gear.flatMap((k) => relative(bones.Spine2, props[k])),
      ]
      if (!row.every(Number.isFinite)) throw Error(key + ' ' + i)
      frames.push(row)
    }
  }
  return { gear, grip, ranges, frames }
}
