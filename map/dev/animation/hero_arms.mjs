import { prepareBase } from './hero_action.mjs'
// 只在建立空手片段時烘焙。待機同格對齊，走跑錯開半個週期，保留前後擺臂。
// 鎖骨在角色空間鏡射，避免軀幹的偏轉被加到兩臂上。其餘關節用各自的局部軸。
export function balanceArms(T, root, clip, sex) {
  prepareBase(T, clip, sex)
  const idle = clip.name === 'MH_IDLE0'
  if (!idle && clip.name !== 'MH_WALK' && clip.name !== 'MH_RUN') return
  const track = (name) => clip.tracks.find((t) => t.name === 'mixamorig' + name + '.quaternion')
  const spine = ['Hips', 'Spine', 'Spine1', 'Spine2'].map(track)
  const pairs = ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((part) => [
    track('Left' + part),
    track('Right' + part),
  ])
  if (spine.some((t) => !t) || pairs.some((pair) => pair.some((t) => !t))) return

  // 兩底模的上臂、前臂長度各不相同。從反綁定矩陣取左右平均，不讀上一段動作的姿勢。
  // 用片段位置軌讓混合器在拔劍、戰鬥時還原原骨長，保留創角的肩寬。
  const sk = root.getObjectByName('Mesh_0')?.skeleton
  if (!sk) return
  const inverse = (name) => sk.boneInverses[sk.bones.findIndex((b) => b.name === 'mixamorig' + name)]
  const origin = (parent, child) =>
    new T.Vector3().setFromMatrixPosition(
      inverse(parent).clone().multiply(inverse(child).clone().invert()),
    )
  const length = (parent, child) =>
    (origin('Left' + parent, 'Left' + child).length() +
      origin('Right' + parent, 'Right' + child).length()) /
    2
  const collar = length('Shoulder', 'Arm')
  for (const [parent, child] of [
    ['Arm', 'ForeArm'],
    ['ForeArm', 'Hand'],
  ]) {
    const mean = length(parent, child)
    for (const side of ['Left', 'Right'])
      clip.tracks.push(
        new T.VectorKeyframeTrack('mixamorig' + side + child + '.position', [0], [0, mean, 0]),
      )
  }

  // 走跑原片分別有 31、19 個間隔，加倍取樣讓半週期正好落在鍵格上。
  const N = (pairs[0][0].times.length - 1) * (idle ? 1 : 2),
    offset = idle ? 0 : N / 2
  const times = Float32Array.from({ length: N + 1 }, (_, i) => (i * clip.duration) / N)
  const Q = T.Quaternion
  const sample = (t) => {
    const it = t.createInterpolant()
    return (i) => new Q().fromArray(it.evaluate(times[i])).normalize()
  }
  const torso = spine.map(sample)
  const chest = Array.from({ length: N }, (_, i) => torso.reduce((q, f) => q.multiply(f(i)), new Q()))
  const leftBase = origin('Spine2', 'LeftShoulder'),
    rightBase = origin('Spine2', 'RightShoulder')
  const armL = new Float32Array(times.length * 3),
    armR = new Float32Array(times.length * 3)
  // 男身待機上臂靠近衣側。兩邊各外展半度，留出呼吸時的空間。
  const spread = idle && sex === 'm' ? new Q().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 60) : null
  const mirror = (q) => q.set(q.x, -q.y, -q.z, q.w)
  for (const [left, right] of pairs) {
    const L = sample(left),
      R = sample(right),
      shoulder = left === pairs[0][0]
    const a = new Float32Array(times.length * 4),
      b = new Float32Array(times.length * 4)
    for (let i = 0; i < N; i++) {
      const j = (i + offset) % N
      const l = L(i),
        r = R(j)
      if (shoulder) {
        l.premultiply(chest[i])
        r.premultiply(chest[j])
      }
      l.slerp(mirror(r), 0.5)
      if (spread && left === pairs[1][0]) {
        // 鎖骨軌已對齊，把角色正前方的旋轉軸轉回肩關節空間。
        const clavicle = chest[i].clone().multiply(new Q().fromArray(pairs[0][0].values, i * 4))
        l.premultiply(clavicle.clone().invert().multiply(spread).multiply(clavicle))
      }
      mirror(r.copy(l))
      if (shoulder) {
        // 左右鎖骨起點也有數毫米的落差。只補在肩關節，不覆寫捏臉頁的肩寬設定。
        const a = leftBase.clone().applyQuaternion(chest[i])
        const b = rightBase.clone().applyQuaternion(chest[j])
        const delta = new T.Vector3((-b.x - a.x) / 2, (b.y - a.y) / 2, (b.z - a.z) / 2).applyQuaternion(
          l.clone().invert(),
        )
        armL.set([delta.x, collar + delta.y, delta.z], i * 3)
        armR.set([delta.x, collar - delta.y, -delta.z], j * 3)
        l.premultiply(chest[i].clone().invert())
        r.premultiply(chest[j].clone().invert())
      }
      l.toArray(a, i * 4)
      r.toArray(b, j * 4)
    }
    left.times = right.times = times
    left.values = a.copyWithin(N * 4, 0, 4)
    right.values = b.copyWithin(N * 4, 0, 4)
  }
  clip.tracks.push(
    new T.VectorKeyframeTrack('mixamorigLeftArm.position', times, armL.copyWithin(N * 3, 0, 3)),
    new T.VectorKeyframeTrack('mixamorigRightArm.position', times, armR.copyWithin(N * 3, 0, 3)),
  )
}
