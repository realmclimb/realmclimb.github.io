import { channels, catchm, catchf } from './hero_rework_keys.mjs'

// 僅更動顯示，復原在下一次混合器取樣之前。所有暫存跟角色走。
export function settling(T, root, skin) {
  const { bones, boneInverses } = skin.skeleton
  const hips = root.getObjectByName('mixamorigHips')
  const nodes = channels.map((key) => root.getObjectByName('mixamorig' + key))
  if (!hips || nodes.some((x) => !x)) return
  const female = -boneInverses[bones.indexOf(hips)].elements[13] > 0.765
  const curves = female ? catchf : catchm
  const V = () => new T.Vector3(),
    Q = () => new T.Quaternion()
  const start = V(),
    joint = V(),
    end = V(),
    u = V(),
    v = V(),
    target = V(),
    axis = V()
  const shift = V()
  const rev = Q(),
    angle = Q(),
    step = Q()
  const ease = T.MathUtils.smoothstep
  function aim(bone, from, to) {
    bone.parent.getWorldQuaternion(rev).invert()
    step.setFromUnitVectors(from.normalize().applyQuaternion(rev), to.normalize().applyQuaternion(rev))
    bone.quaternion.premultiply(step).normalize()
    bone.updateMatrixWorld(true)
  }
  function foot(i) {
    const thigh = nodes[i],
      shin = nodes[i + 1],
      ankle = nodes[i + 2],
      toe = ankle.children[0] || ankle
    const contact = V(),
      knee = V(),
      landing = V(),
      pole = V()
    const toeQ = Q()
    const before = Q(),
      dest = Q()
    function mark() {
      contact.setFromMatrixPosition(ankle.matrixWorld).add(shift)
      toeQ.copy(toe.quaternion)
      before.setFromRotationMatrix(ankle.matrixWorld).normalize()
      knee.setFromMatrixPosition(shin.matrixWorld).add(shift)
      return toe.matrixWorld.elements[13]
    }
    function plan(t) {
      const w = ease(t, 0.11, 0.88)
      if (toe !== ankle) toe.quaternion.slerp(toeQ, 1 - w)
      landing.setFromMatrixPosition(ankle.matrixWorld).lerp(contact, 1 - w)
      landing.y += 0.075 * Math.sin(Math.PI * t) ** 2
      dest
        .setFromRotationMatrix(ankle.matrixWorld)
        .normalize()
        .slerp(before, 1 - w)
      pole.setFromMatrixPosition(shin.matrixWorld).lerp(knee, 1 - w)
    }
    function place() {
      start.setFromMatrixPosition(thigh.matrixWorld)
      joint.setFromMatrixPosition(shin.matrixWorld)
      end.setFromMatrixPosition(ankle.matrixWorld)
      const l = start.distanceTo(joint),
        r = joint.distanceTo(end)
      axis.subVectors(landing, start)
      const d = Math.max(0.001, Math.min(l + r - 0.0001, axis.length()))
      axis.normalize()
      const x = (d * d + l * l - r * r) / (2 * d)
      pole.sub(start).addScaledVector(axis, -pole.dot(axis)).normalize()
      target
        .copy(start)
        .addScaledVector(axis, x)
        .addScaledVector(pole, Math.sqrt(Math.max(0, l * l - x * x)))
      aim(thigh, u.subVectors(joint, start), v.subVectors(target, start))
      end.setFromMatrixPosition(ankle.matrixWorld)
      aim(shin, u.subVectors(end, target), v.subVectors(landing, target))
      shin.getWorldQuaternion(angle).invert()
      ankle.quaternion.copy(angle).multiply(dest)
    }
    return { mark, plan, place }
  }
  const left = foot(1),
    right = foot(4)

  const pos = new T.Vector3(),
    pelvis = pos.clone(),
    backup = pos.clone()
  const pelvisQ = hips.quaternion.clone(),
    a = new T.Quaternion(),
    b = a.clone()
  let clean = true,
    working = false,
    moving = false,
    time = -1,
    first = 0
  function restore() {
    if (!clean) hips.position.copy(backup)
    clean = true
  }
  function reset() {
    restore()
    moving = false
    time = -1
  }
  function apply(dt, name, c, free) {
    const roll = c.dodge?.kind === 'roll'
    if (roll) {
      moving = false
      time = -1
      const track = curves[+(c.sword?.parent?.name === 'mixamorigRightHand')]
      const t = Math.max(0, Math.min(33, (33.6 * c.dodge.t) / c.dodge.G.dur - 1)),
        i = t | 0
      const l = track[i],
        r = track[Math.min(33, i + 1)],
        f = t - i
      root.position.y += (l[0] + f * (r[0] - l[0])) * 0.0001
      for (let j = 0; j < nodes.length; j++) {
        const k = 1 + 4 * j
        a.fromArray(l, k).normalize()
        b.fromArray(r, k).normalize()
        nodes[j].quaternion.multiply(a.slerp(b, f)).normalize()
      }
      return
    }
    if (free && (name === 'MH_WALK' || name === 'MH_RUN' || name === '1H_Melee_Attack_Chop')) {
      working = name === '1H_Melee_Attack_Chop'
      moving = true
      time = -1
      pos.copy(root.position)
      pelvis.copy(hips.position)
      pelvisQ.copy(hips.quaternion)
      // support 剛移過根節點，骨架世界矩陣仍是補高前的位置。
      shift
        .setFromMatrixPosition(root.matrixWorld)
        .negate()
        .add(v.copy(root.position).applyMatrix4(root.parent.matrixWorld))
      first = left.mark() > right.mark() ? 0 : 1
      return
    }
    if (!free || (name !== 'MH_IDLE0' && name !== 'MH_IDLE' && name !== 'Sword_Idle' && name !== 'Idle'))
      return reset()
    if (moving) {
      moving = false
      time = 0
    }
    if (time < 0) return
    time += dt
    if (time >= 0.36) {
      time = -1
      return
    }
    // 急停先收騰空腳，再換支撐。腳跟的目標在世界座標，不跟隨骨盆回正。
    nodes[3].updateWorldMatrix(true, false)
    nodes[6].updateWorldMatrix(true, false)
    const early = Math.min(1, time / (working ? 0.245 : 0.2)),
      late = Math.max(0, (time - (working ? 0.115 : 0.16)) / (working ? 0.245 : 0.2))
    left.plan(first ? late : early)
    right.plan(first ? early : late)
    const keep = 1 - ease(time, working ? 0.02 : 0.08, working ? 0.35 : 0.29)
    backup.copy(hips.position)
    clean = false
    root.position.lerp(pos, keep)
    hips.position.lerp(pelvis, keep)
    hips.quaternion.slerp(pelvisQ, keep)
    nodes[3].updateWorldMatrix(true, false)
    nodes[6].updateWorldMatrix(true, false)
    left.place()
    right.place()
  }
  return {
    restore,
    reset,
    apply,
    get harvesting() {
      return working && (moving || time >= 0)
    },
  }
}
