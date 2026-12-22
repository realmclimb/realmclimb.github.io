import { drill } from './drill.mjs'
// 桌面動作校樣。每頁只試一個武器組，沿用該組原本的招式、步伐、取箭與放箭時間。
import { sweep } from './sweep.mjs'
import { straps } from './straps.mjs'
export function rehearsal(T, ex, still, params, ember) {
  const kind = params.get('motion'),
    cm = Number(params.get('cm') || 60)
  const { model, player, moves } = ex,
    { rig } = player,
    { root, bones, hero } = model
  if (params.get('cloak') === '0') model.cloak.apply(root, model.sex, false)
  const sword = !!rig.great,
    great = kind === 'gs',
    shield = kind === 'sh',
    bow = kind === 'bo',
    twin = kind === 'tw'
  if (!(sword ? ['gs', 'sh'] : ['bo', 'tw', 'st']).includes(kind)) throw Error('未知試裝組合')
  const V = T.Vector3,
    Q = T.Quaternion,
    v = (...n) => new V(...n),
    up = v(0, 1, 0),
    Z = v(0, 0, 1),
    X = v(1, 0, 0)
  const S = (a, b, t) => T.MathUtils.smoothstep(t, a, b)
  const rows = sword
    ? moves
        .filter((r) => r[0] !== (great ? 'bash' : 'fire'))
        .map((r) => [r[0], r[1], ex.playTime(r, great), r])
    : moves.filter((r) => r[0].startsWith(kind + '-')).map((r) => [r[0].slice(3), r[1], r[3], r])
  if (!sword) {
    if (bow) {
      rows.find((r) => r[0] === 'stow')[1] = '放低弓身'
      rows.push(['hit', '持弓受擊', 1.56], ['roll', '持弓翻滾', 1.6], ['rack', '背弓行走', 3])
    }
    if (twin) rows.find((r) => r[0] === 'back')[1] = '腰後交叉行走'
    rows.push(['draw', '取下武器', 2.2], [bow ? 'sling' : 'stow', '收回武器', 2.2])
  }
  // 背負與持械使用同一走速和鏡像跑步片段。弓的 back 是持弓倒退。
  const walk = model.actions.WALK.getClip()
  const pace = (walk.duration * walk.stepRate * root.scale.y) / 3.05
  if (!sword) rows.push(['backrun', '背負跑步', 0])
  rows.push(['backroll', '背負翻滾', rows.find((r) => r[0] === 'roll')[2]])
  for (const r of rows) {
    if (r[0] === 'walk' || r[0] === (bow ? 'rack' : 'back')) r[2] = pace * 3
    if (r[0] === 'run' || r[0] === 'backrun') r[2] = model.actions.RUN.getClip().duration * 4
  }
  // 各取一次放鬆與持械的實際校正網格。只在裝備切換期間插值有變化的手部頂點。
  const bodies = [],
    original = []
  hero.traverse((o) => {
    if (o.isMesh) original.push([o, o.geometry])
    bodies.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone(), o.visible])
  })
  const lights = ex.scene.children.filter((o) => o.isLight).map((o) => [o, o.intensity])
  const body = root.getObjectByName('Mesh_0')
  const stowed = still(T, ex, kind, true, cm)
  root.userData.cloak?.fit()
  straps(T, stowed, kind, true)
  const armature = twin ? bones.Hips : bones.Spine1
  const base = armature.matrixWorld.clone().invert()
  const open = body.geometry.attributes
  const saved = {}
  for (const [k, obj] of Object.entries(stowed.props))
    saved[k] = { p: obj.position.clone(), q: obj.quaternion.clone() }
  model.mix.stopAllAction()
  for (const [o, g] of original) o.geometry = g
  for (const [o, p, q, s, on] of bodies) {
    o.position.copy(p)
    o.quaternion.copy(q)
    o.scale.copy(s)
    o.visible = on
  }
  for (const [o, k] of lights) o.intensity = k
  const f = still(T, ex, kind, false, cm),
    { props, hands } = f
  if (bow) {
    // 拉弦手收成勾指。弦的受力點在指腹前緣，不能沿用刀把的掌心。
    f.R.curl(0.014)
    const mesh = body
    const inv = bones.RightHand.matrixWorld.clone().invert()
    let reach = 0
    const { position, skinIndex } = mesh.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      if (!mesh.skeleton.bones[skinIndex.getX(i)].name.includes('RightHand')) continue
      const p = v()
      mesh.boneTransform(i, p)
      reach = Math.max(reach, p.applyMatrix4(mesh.matrixWorld).applyMatrix4(inv).y)
    }
    f.R.tip = v(-0.046, reach + 0.006, -0.018)
  }
  const ref = {}
  for (const [k, o] of Object.entries(props))
    ref[k] = { p: o.position.clone().sub(f.center), q: o.quaternion.clone() }
  const forms = []
  for (const side of ['Left', 'Right']) {
    const palm = side === 'Left' ? f.L : f.R
    const a = side === 'Left' ? rig.L : rig.R
    if (hands[side]) a.palm.copy(palm.palm)
    const { position, normal, skinIndex } = body.geometry.attributes,
      idx = []
    for (let i = 0; i < position.count; i++) {
      const bone = body.skeleton.bones[skinIndex.getX(i)].name
      if (!bone.includes(side)) continue
      for (let j = i * 3; j < i * 3 + 3; j++)
        if (position.array[j] !== open.position.array[j] || normal.array[j] !== open.normal.array[j])
          idx.push(j)
    }
    const hold = idx.map((j) => [position.array[j], normal.array[j]])
    let last = 1
    forms.push((amount) => {
      palm.articulate(amount)
      if (amount === last) return
      last = amount
      for (let i = 0; i < idx.length; i++) {
        const j = idx[i]
        position.array[j] = open.position.array[j] * (1 - amount) + hold[i][0] * amount
        normal.array[j] = open.normal.array[j] * (1 - amount) + hold[i][1] * amount
      }
      normal.needsUpdate = position.needsUpdate = true
    })
  }
  if (sword) rig.fitHands()
  if (bow) {
    player.bow.refit()
    rig.R.palm.copy(f.R.tip)
    rig.bagPose = () => {
      anchor()
      follow('bag')
    }
  }
  model.mix.stopAllAction()
  const rigging = stowed.harness
  if (shield) {
    // SH1 收起時的掛點在舊皮帶。把盾心換算回同一個世界座標。
    saved.shield.p.add(
      v(0.2, 0, 0.215)
        .multiplyScalar(cm / 190)
        .applyQuaternion(saved.shield.q),
    )
  }
  const rotation = new T.Matrix4(),
    frame = new T.Matrix4(),
    spin = new Q(),
    tmp = v()
  const snap = {},
    mount = {}
  for (const k of Object.keys(saved)) snap[k] = { p: v(), q: new Q() }
  function anchor() {
    frame.copy(hero.matrixWorld).invert().multiply(armature.matrixWorld).multiply(base)
    spin.setFromRotationMatrix(rotation.extractRotation(frame))
    for (const [k, { p, q }] of Object.entries(saved)) {
      snap[k].p.copy(p).applyMatrix4(frame)
      snap[k].q.copy(spin).multiply(q)
    }
    rigging.matrixAutoUpdate = false
    rigging.matrix.copy(frame)
    rigging.matrixWorldNeedsUpdate = true
  }
  function follow(k, amount = 1) {
    props[k].position.lerp(snap[k].p, amount)
    props[k].quaternion.slerp(snap[k].q, amount)
  }
  function hand(arm, p, q, w = 1, flare = 0.18) {
    arm.reach(p, q)
    arm.shorten(p)
    arm.reach(p, q)
    arm.solve(w, 0, flare)
  }
  function raise(point, rot, w = 1) {
    const axis = up.clone().applyQuaternion(rot)
    const dir = v(-1, 0, 0.51).applyQuaternion(rot)
    hand(rig.L, point, f.basis(axis, dir), w, 0.32)
    props.shield.position.copy(point).addScaledVector(tmp.copy(Z).applyQuaternion(rot), 0.0635)
    props.shield.quaternion.copy(rot)
  }
  function fasten() {
    const board = props.shield
    for (const k of ['upper', 'lower', 'grip']) {
      const inv = ref.shield.q.clone().invert()
      props[k].position
        .copy(ref[k].p)
        .sub(ref.shield.p)
        .applyQuaternion(inv)
        .applyQuaternion(board.quaternion)
        .add(board.position)
      props[k].quaternion.copy(board.quaternion).multiply(inv).multiply(ref[k].q)
    }
  }
  const parts = great
    ? ['sword']
    : shield
      ? ['sword', 'shield']
      : bow
        ? ['bow']
        : twin
          ? ['left', 'right']
          : ['staff']
  const c = rig.center
  // 右手抽劍。先離開背掛再轉動，以劍軸控制劍尖走外弧。
  const from = v(),
    to = v(),
    axis = v(),
    align = new Q()
  function unsling(o, st, end, t, c) {
    const lift = S(0.135, 0.34, t) * (1 - S(0.34, 0.585, t))
    const open = S(0.145, 0.43, t) * (1 - S(0.535, 0.89, t))
    const front = S(0.32, 0.85, t)
    o.position.copy(st.p).lerp(tmp.copy(end.p).add(c), front)
    o.position.x -= 0.29 * open + (model.sex === 'f' ? 0.084 * front : 0)
    o.position.y += 0.142 * lift - 0.085 * open
    o.position.z -= 0.055 * open + 0.032 * S(0.078, 0.154, t) * (1 - S(0.25, 0.34, t))
    const a = S(0.226, 0.56, t),
      b = S(0.48, 0.884, t)
    from.copy(Z).applyQuaternion(st.q)
    to.copy(Z).applyQuaternion(end.q)

    axis
      .copy(from)
      .lerp(tmp.set(-0.87, -0.24, -0.67), a)
      .lerp(to, b)
    if (model.sex === 'f') axis.z += 0.18 * b
    axis.z -= 0.48 * Math.sin(a * Math.PI)
    axis.normalize()
    align.setFromUnitVectors(from, axis)
    o.quaternion.copy(st.q).premultiply(align)
    // 保持柄的滾轉連續，末段才把護手轉回雙手握姿。
    align.setFromUnitVectors(to, axis).multiply(end.q)
    o.quaternion.slerp(align, S(0.32, 0.84, t))
  }
  function pass(k, t) {
    const o = props[k],
      st = snap[k],
      end = ref[k],
      left = k === 'shield' || k === 'left' || k === 'bow'
    const s = left ? 1 : -1
    const a = left ? rig.L : rig.R
    const dir = great || k === 'sword' || k === 'staff' ? 1 : 0
    if (great) unsling(o, st, end, t, c)
    else {
      const u = S(0.125, 0.91, t),
        arc = Math.sin(u * Math.PI)
      o.position.copy(st.p).lerp(tmp.copy(end.p).add(c), u)
      o.position.x += s * (k === 'shield' ? 0.46 : bow ? 0.45 : twin ? 0.25 : 0.286) * arc
      o.position.y += arc * (dir ? 0.116 : k === 'shield' ? 0.022 : twin ? -0.009 : 0.01)
      o.position.z -= 0.045 * Math.sin(2 * Math.PI * u)
      const mid =
        k === 'sword'
          ? f.basis(v(-0.8, -0.42, -0.46).normalize(), up)
          : k === 'staff'
            ? new Q().setFromUnitVectors(Z, up)
            : k === 'shield'
              ? new Q().setFromAxisAngle(up, 1.55)
              : k === 'bow'
                ? new Q().setFromAxisAngle(up, 1.53)
                : f.basis(v(-s * 0.45, 0.6, -0.66).normalize(), up)
      const turn = S(0.135, 0.85, t)
      o.quaternion.copy(st.q).slerp(mid, turn).slerp(mid.clone().slerp(end.q, turn), turn)
    }
    // 劍盾順勢把劍尖留在身後。護手繞過右肘後，再讓刃面追上轉身。
    if (shield && k === 'sword') {
      o.position.z -= 0.122 * S(0.051, 0.147, t) * (1 - S(0.272, 0.42, t))
      o.quaternion.premultiply(align.setFromAxisAngle(X, 0.94 * S(0.115, 0.218, t) * (1 - S(0.3, 0.465, t))))
    }
    if (k === 'staff') o.position.z -= 0.023 * S(0.1, 0.22, t) * (1 - S(0.335, 0.5, t))
    if (bow) {
      // 先移離披肩外緣，再翻正弓臂。掌心跟隨同一握點。
      o.position.x += 0.014 * S(0.24, 0.279, t) * (1 - S(0.29, 0.33, t))
      const turnAway = S(0.22, 0.324, t) * (1 - S(0.37, 0.49, t))
      o.quaternion.premultiply(align.setFromAxisAngle(Z, -0.555 * turnAway))
    }
    const wrist = hands[left ? 'Left' : 'Right'],
      inv = end.q.clone().invert()
    const q = o.quaternion.clone().multiply(inv).multiply(wrist.rot)
    // 繞劍軸翻腕，讓護手從前臂外側通過。
    if (great)
      q.premultiply(
        align.setFromAxisAngle(
          tmp.copy(Z).applyQuaternion(o.quaternion),
          1.25 * S(0.04, 0.205, t) * (1 - S(0.35, 0.59, t)),
        ),
      )
    // 右掌從杖身外側扣入，轉到肩側後才旋回持杖腕姿。
    if (k === 'staff') q.multiply(align.setFromAxisAngle(Z, -3.1 * (1 - S(0.3, 0.62, t))))
    if (bow) q.multiply(align.setFromAxisAngle(Z, 1.87 * (1 - S(0.26, 0.55, t))))
    const p = wrist.point
      .clone()
      .sub(f.center)
      .sub(end.p)
      .applyQuaternion(inv)
      .applyQuaternion(o.quaternion)
      .add(o.position)

    if (k === 'shield') {
      // 掌心從盾板內側扣入。握緊後才讓盾面轉向前方。
      q.premultiply(
        new Q().setFromAxisAngle(up.clone().applyQuaternion(o.quaternion), 2.53 * (1 - S(0.46, 0.81, t))),
      )
    }
    // 先將空手帶到握把外側，收攏後才沿長軸抽出。
    const free = k === 'shield' ? 1 - S(0.356, 0.46, t) : 1 - S(0.24, 0.345, t)
    p.addScaledVector(tmp.set(left ? -1 : 1, 0, 0).applyQuaternion(q), 0.079 * free)
    if (k === 'shield') {
      // 盾從左肩外側繞前。手臂先待在內側，盾轉到手肘旁才向前抓住握把。
      p.lerp(tmp.copy(c).add(v(0.213, -0.161, 0.231)), 1 - S(0.286, 0.351, t))
    }
    if (k === 'sword') {
      // 掌心由護手外側滑入。先走到柄尾側再內收，避開橫置的護手。
      const advance = 1 - S(0.18, 0.24, t)
      if (shield) {
        p.z -= 0.1 * (1 - S(0.141, 0.199, t))
        p.x -= 0.1 * (1 - S(0.131, 0.193, t))
      }
      p.addScaledVector(tmp.copy(Z).applyQuaternion(q), -0.13 * advance)
      p.addScaledVector(tmp.copy(X).applyQuaternion(q), 0.044 * advance)
    }
    if (twin) {
      p.z += 0.272 * (1 - S(0.12, 0.234, t))
      p.x += s * 0.172 * (1 - S(0.14, 0.234, t))
      // 左刀在外層，手掌從刀柄下方繞入，避開柄尾。
      if (left) p.y -= 0.15 * (1 - S(0.116, 0.233, t))
    }
    // 手腕先繞到弓臂外側，通過下弓臂再向握把靠攏。
    if (bow) {
      p.addScaledVector(tmp.set(-1, 0, 0).applyQuaternion(q), 0.06 * (1 - S(0.155, 0.237, t)))
      p.z -= 0.112 * (1 - S(0.169, 0.223, t))
      const around = S(0.13, 0.201, t) * (1 - S(0.21, 0.246, t))
      p.addScaledVector(tmp.set(-0.07, -0.12, 0).applyQuaternion(q), around)
      p.x += 0.36 * (1 - S(0.177, 0.244, t))
      p.addScaledVector(tmp.copy(X).applyQuaternion(o.quaternion), 0.16 * (1 - S(0.155, 0.228, t)))
    }
    // 劍盾反手取劍。先在同一座標系內旋腕，再一次解出上臂和前臂。
    // 分別混合父節點和腕骨時，兩者在不同格切到另一側短弧，會突然翻腕。
    if (shield && k === 'sword' && t < 0.207) {
      const w = S(0.026, 0.201, t)
      const freeWrist = bones.RightHand
      p.lerp(tmp.copy(a.palm).applyMatrix4(freeWrist.matrixWorld), 1 - w)
      p.x -= 0.16 * Math.sin(w * Math.PI)
      p.y += 0.24 * Math.sin(w * Math.PI)
      p.z += 0.15 * Math.sin(w * Math.PI)
      const mid = align.set(0.37, 0.17, 0.74, 0.53).normalize()
      if (w < 0.5) q.copy(freeWrist.getWorldQuaternion(new Q())).slerp(mid, w * 2)
      else q.slerp(mid, 2 * (1 - w))
    }
    if (bow && t < 0.219) {
      // 取弓時空手和握把方向接近半圈，先在世界座標經過掌心向背的姿勢。
      const w = S(0.068, 0.219, t)
      const wrist = bones.LeftHand
      p.lerp(tmp.copy(a.palm).applyMatrix4(wrist.matrixWorld), 1 - w)
      if (model.sex === 'f') p.x += 0.031 * S(0.073, 0.134, t) * (1 - S(0.14, 0.2, t))
      const mid = align.set(-0.57, -0.14, 0.695, 0.408).normalize()
      if (w < 0.5) q.copy(wrist.getWorldQuaternion(new Q())).slerp(mid, w * 2)
      else q.slerp(mid, 2 * (1 - w))
    }
    const approach = p.clone()
    hand(
      a,
      p,
      q,
      k === 'shield'
        ? S(0.13, 0.34, t)
        : bow || shield
          ? 1
          : great
            ? S(0, model.sex === 'm' ? 0.264 : 0.238, t)
            : S(0.015, 0.094, t),
      0.58,
    )
    o.position.addScaledVector(
      p.sub(approach),
      great
        ? S(0.234, 0.34, t)
        : k === 'shield'
          ? S(0.336, 0.365, t)
          : bow
            ? S(0.218, 0.238, t)
            : shield
              ? S(0.197, 0.222, t)
              : k === 'staff'
                ? S(0.212, 0.3, t)
                : S(0.065, 0.105, t),
    )
    if (great) {
      const off = hands.Left.point
        .clone()
        .sub(hands.Right.point)
        .applyQuaternion(inv)
        .applyQuaternion(o.quaternion)
      const aux = o.quaternion.clone().multiply(inv).multiply(hands.Left.rot)
      const endGrip = hands.Right.point
        .clone()
        .sub(f.center)
        .sub(end.p)
        .applyQuaternion(inv)
        .applyQuaternion(o.quaternion)
        .add(o.position)
      hand(
        rig.L,
        endGrip
          .add(off)
          .addScaledVector(tmp.set(-1, 0, 0).applyQuaternion(aux), 0.095 * (1 - S(0.83, 0.93, t))),
        aux,
        S(0.715, 0.826, t),
      )
    }
  }
  function slack() {
    const o = props.bow,
      [a, b] = player.bow.strings
    b.visible = false
    a.visible = true
    a.scale.y = (2 * 0.878 * 1.15) / 1.9
    a.position
      .set(0, 0, (-0.322 * 1.15) / 1.9)
      .applyQuaternion(o.quaternion)
      .add(o.position)
    a.quaternion.copy(o.quaternion)
  }
  if (bow) {
    props.thread = player.bow.strings[1]
    props.arrow = rig.gear.arrow
  }
  const test = sweep(T, f)
  // 背負翻身時以整套裝備的最低頂點決定離地高度，身體和掛架一起轉動。
  const floorMeshes = []
  for (const k of [...parts, ...(bow ? ['bag', 'string'] : [])]) {
    props[k].traverse((o) => {
      if (o.isMesh) floorMeshes.push(o)
    })
  }
  function rollFloor() {
    let low = 0.004
    for (const mesh of floorMeshes) {
      if (!mesh.visible && !bow) continue
      const p = mesh.geometry.attributes.position,
        e = mesh.matrixWorld.elements
      for (let i = 0; i < p.count; i++)
        low = Math.min(low, p.getX(i) * e[1] + p.getY(i) * e[5] + p.getZ(i) * e[9] + e[13])
    }
    hero.position.y = 0.004 - low
    hero.updateMatrixWorld(true)
  }
  function play(key, t, dt = 1 / 24, read = params.has('manual')) {
    if (key === 'drill') return continuous.sample(t, dt, read)
    hero.position.y = 0
    hero.updateMatrixWorld(true)
    const [, label, sec, r] = rows.find((x) => x[0] === key)
    const u = t / sec
    const tumble = key === 'backroll'
    const pack = key === (bow ? 'rack' : 'back') || key === 'backrun' || tumble
    const transition = key === 'draw' || key === (bow ? 'sling' : 'stow')
    const phase = pack ? 0 : transition ? (key === 'draw' ? u : 1 - u) : 1
    const count = key === 'run' ? 4 : key === 'walk' ? 3 : 2
    const pulse = Math.sin(Math.PI * 2 * u * count)
    let row = r
    if (sword) {
      if (tumble) row = moves.find((o) => o[0] === 'roll')
      player.play(row, great, u * ex.playTime(row, great), dt)
      ember(row, u)
    } else {
      if (!r) {
        const src = pack ? (tumble ? 'roll' : key === 'backrun' ? 'run' : 'back') : transition ? 'idle' : key
        row = moves.find((o) => o[0] === (bow && !transition ? 'st' : kind) + '-' + src)
      }
      player.play(row, u * row[3], dt)
      if (bow && !r) {
        for (const o of Object.values(rig.gear)) o.visible = o === props.bag || o === props.bow
      }
    }
    hero.updateMatrixWorld(true)
    // 只約束騰空後腳的收腿，不動觸地前半步與 5.4 m/s 的步週期。
    if (key === 'backrun' || (bow && key === 'run')) {
      for (const side of ['Left', 'Right']) {
        const knee = bones[side + 'Leg'],
          foot = bones[side + 'Foot']
        const ankle = tmp.setFromMatrixPosition(foot.matrixWorld)
        const limit = shield ? 0.362 : twin ? 0.38 : 0.356
        if (ankle.y <= limit || ankle.z > 0) continue
        const base = from.setFromMatrixPosition(knee.matrixWorld)
        const y = ankle.y - base.y,
          z = ankle.z - base.z
        const drop =
          Math.asin(T.MathUtils.clamp((limit - base.y) / Math.max(1e-6, Math.hypot(y, z)), -1, 1)) -
          Math.atan2(y, -z)
        const gain = S(0.0, 0.14, -ankle.z)
        knee.rotateOnAxis(
          tmp.copy(X).transformDirection(rotation.copy(knee.matrixWorld).invert()),
          Math.max(-1.28, drop) * gain,
        )
        knee.updateMatrixWorld(true)
      }
    }
    anchor()
    if (key === 'backrun' && great) {
      // 劍首離開後腦，劍尖不往小腿收。
      snap.sword.p.addScaledVector(tmp.copy(up).applyQuaternion(spin), -0.074)
      snap.sword.q.premultiply(align.setFromAxisAngle(X, -0.136))
    }
    if (kind === 'st' && pack && !tumble) {
      snap.staff.q.premultiply(align.setFromAxisAngle(X, -0.265))
      snap.staff.p.addScaledVector(tmp.copy(X).applyQuaternion(spin), -0.076)
      if (key === 'backrun') snap.staff.p.addScaledVector(tmp.copy(Z).applyQuaternion(snap.staff.q), 0.175)
    }
    if (shield) {
      snap.shield.p.addScaledVector(tmp.copy(up).applyQuaternion(spin), key === 'backrun' ? -0.114 : -0.13)
      if (key === 'backrun') {
        snap.sword.p.addScaledVector(tmp, -0.074)
        snap.shield.q.premultiply(align.setFromAxisAngle(X, -0.22))
      }
    }
    if (bow && (key === 'backrun' || key === 'run')) {
      tmp.copy(up).applyQuaternion(spin)
      snap.bag.p.addScaledVector(tmp, 0.035)
      snap.bag.q.premultiply(align.setFromAxisAngle(X, key === 'run' ? -0.37 : -0.15))
      snap.bow.q.premultiply(align.setFromAxisAngle(X, -0.16))
    }
    const stowed = phase <= 0.125
    rigging.visible = stowed
    let L = hands.Left ? 1 : 0,
      R = hands.Right ? 1 : 0
    for (const name of Object.keys(mount)) delete mount[name]
    if (bow) {
      if (key === 'scan') snap.bag.q.premultiply(align.setFromAxisAngle(X, -0.41))
      follow('bag')
      mount.bag = true
      const state = player.state
      const after = state.release > 0 ? S(state.release, state.release + 0.1, t) : 0
      if (r && !['walk', 'back', 'idle', 'run', 'stow'].includes(key)) {
        const pickup = ['charge', 'take', 'nock'].includes(key)
        R = (pickup ? S(0.05, 0.21, state.ready) : 1) * (1 - after)
      }
      if (!r || ['walk', 'back', 'idle', 'run', 'stow'].includes(key)) rig.gear.arrow.visible = false
    }
    if (stowed) for (const k of parts) mount[k] = true
    if (pack || transition) {
      // 擺臂與步伐反相，後擺時抬肘，手腕留在腰後掛具的外側。
      const jog = key === 'backrun'

      for (const side of [-1, 1]) {
        const a = side === 1 ? rig.L : rig.R
        if (tumble) {
          const pos = v(side * 0.26, -0.09, 0.34)
            .applyQuaternion(spin)
            .add(c)
          const q = spin
            .clone()
            .multiply(new Q().setFromAxisAngle(X, 1.7))
            .multiply(new Q().setFromAxisAngle(up, Math.PI))
          hand(a, pos, q, 1, 0.12)
          continue
        }
        const foot = side === 1 ? bones.RightFoot : bones.LeftFoot
        const stride = tmp.setFromMatrixPosition(foot.matrixWorld).z - c.z
        const dz = pack ? T.MathUtils.clamp(stride * 0.59, jog ? -0.225 : -0.166, jog ? 0.268 : 0.186) : 0
        const pos = v(side * (twin ? 0.342 : 0.295), -(jog ? 0.228 : 0.331) + 0.55 * dz * dz, 0.049 + dz)
        // 左腰後方要讓開劍刃和盾緣。重武器背負時由肩帶動擺幅，後擺提肘。
        if (side === 1 && sword && pack) {
          const rear = S(0.009, 0.19, -dz)
          pos.z += 0.093 + (shield && jog ? 0.095 : 0.025) * rear
          pos.y += 0.045 * rear
        }
        if (twin && pack) {
          const rear = S(0, 0.21, -dz)
          pos.z += 0.065 + rear * 0.095
          pos.x += side * 0.047 * rear
        }
        const rot = new Q().setFromAxisAngle(X, Math.PI - dz * 2.4 - (jog ? 0.47 : 0))
        rot.multiply(new Q().setFromAxisAngle(up, Math.PI))
        if (kind === 'st' && side === 1) rot.setFromAxisAngle(X, 1.89 - dz * 1.22)
        hand(a, pos.add(c), rot, 1, 0.2)
      }
    }
    if (pack) {
      for (const k of parts) follow(k)
      L = R = 0
      if (bow) slack()
    } else if (transition) {
      for (const k of parts) pass(k, phase)
      R *= S(0.24, 0.345, phase)
      L *= great ? S(0.83, 0.93, phase) : shield ? S(0.356, 0.46, phase) : S(0.24, 0.345, phase)
      if (bow) slack()
    } else if (sword) {
      if (great) {
        L = player.p.cast ? 1 - player.p.cast : player.p.left
        if (player.p.carry > 0) L = player.p.curl
        else if (L > 0 && L < 1) {
          // 翻身、倒地和放火球前先在劍柄座標展指，再交還左臂原片段。
          const rot = rig.frame.clone().multiply(new Q().setFromAxisAngle(Z, -0.78))
          const weight = S(0.052, 0.37, L)
          L = S(0.54, 1, L)
          const target = rig.grip.clone().addScaledVector(rig.axis, -0.148)
          target.addScaledVector(tmp.set(-1, 0, 0).applyQuaternion(rot), 0.095 * (1 - L))
          hand(rig.L, target, rot, weight)
        }
      }
      if (shield) {
        const keyPose = ['idle', 'walk', 'run', 'sprint', 'guard', 'parry', 'bash', 'hit', 'jump'].includes(
          key,
        )
        let press = 0
        if (['guard', 'parry', 'bash'].includes(key)) press = S(0.06, 0.31, u) * (1 - S(0.68, 0.97, u))
        const knock = key === 'parry' ? S(0.28, 0.355, u) * (1 - S(0.36, 0.56, u)) : 0
        const hit = key === 'hit' ? S(0.035, 0.21, u) * (1 - S(0.22, 0.85, u)) : 0
        const side = keyPose ? 0 : S(0, 0.19, u) * (key === 'down' ? 1 : 1 - S(0.78, 1, u))
        const thrust = key === 'bash' ? S(0.25, 0.47, u) * (1 - S(0.5, 0.72, u)) : 0
        const run = key === 'run' || key === 'sprint'
        const pos = hands.Left.point.clone().sub(f.center).add(c)
        pos.x += 0.025 * pulse + 0.09 * hit - 0.085 * press
        pos.y += 0.012 * pulse + 0.07 * press - 0.05 * knock
        pos.z += (run ? 0.075 : 0.015) + 0.127 * press - 0.07 * knock + 0.126 * thrust
        pos.lerp(tmp.copy(c).add(v(0.46, 0.038, 0.082)), side)
        if (key === 'roll') {
          pos.x += 0.19 * (1 - S(0, 0.31, u))
          pos.y -= 0.16 * (1 - S(0.14, 0.31, u))
        }
        pos.y = Math.max(0.332, pos.y)
        const rot = ref.shield.q.clone().slerp(new Q(), press * 0.88)
        rot.premultiply(new Q().setFromAxisAngle(up, 0.28 * hit))
        rot.slerp(new Q().setFromAxisAngle(up, 1.49), side)
        raise(pos, rot)
        if (keyPose) {
          const n = bones.Neck
          n.quaternion.premultiply(
            new Q().setFromAxisAngle(
              X.clone().transformDirection(n.parent.matrixWorld.clone().invert()),
              -0.17,
            ),
          )
        }
      }
    } else if (bow && ['idle', 'walk', 'run', 'hit', 'roll', 'back'].includes(key)) {
      const o = props.bow,
        io = ref.bow
      const roll = key === 'roll' ? S(0.04, 0.25, u) * (1 - S(0.75, 0.95, u)) : 0
      const hit = key === 'hit' ? S(0.05, 0.2, u) * (1 - S(0.23, 0.87, u)) : 0
      const pace = key === 'idle' ? 0.012 : 0.064
      o.position.copy(c).add(io.p)
      o.position.x += 0.243 * roll + 0.06 * hit
      o.position.z += pace * pulse
      o.position.y += 0.204 * roll + 0.058 * hit
      o.quaternion
        .copy(io.q)
        .premultiply(new Q().setFromAxisAngle(X, -1.56 * roll + 0.14 * hit + pace * pulse))
      o.quaternion.premultiply(align.setFromAxisAngle(Z, 0.388 * roll))
      hand(
        rig.L,
        o.position,
        o.quaternion
          .clone()
          .multiply(io.q.clone().invert())
          .multiply(hands.Left.rot)
          .multiply(align.setFromAxisAngle(Z, 1.87 * roll)),
      )
      slack()
    }
    if (shield) {
      fasten()
      for (const k of ['grip', 'upper', 'lower']) props[k].visible = !stowed
    }
    forms[0](L)
    forms[1](R)
    if (transition || great) {
      if (L > 0 && L < 1) f.L.wrap(L, great ? 0.095 : 0.079, hands.Left.radius)
      if (R > 0 && R < 1) f.R.wrap(R, 0.079, hands.Right.radius)
    }
    hero.updateMatrixWorld(true)
    root.userData.cloak?.fit()
    const stats = test(
      mount,
      (k, offset) => {
        props[k].position.addScaledVector(tmp.copy(Z).applyQuaternion(spin), offset)
        if (k === 'bow') {
          slack()
          props.string.updateMatrixWorld(true)
        }
      },
      read,
    )
    if (tumble || (bow && key === 'roll')) rollFloor()
    return { stats, label, key, sec, u, phase, stowed, pack, L, R }
  }
  const continuous = drill(T, model, kind, rows, props, rig, play, (L, R, read) => {
    forms[0](L)
    forms[1](R)
    if (great && L > 0 && L < 1) f.L.wrap(L, 0.095, hands.Left.radius)
    if (shield) fasten()
    if (bow) slack()
    hero.updateMatrixWorld(true)
    root.userData.cloak?.fit()
    if (read) return test(mount, null, true)
    return { cross: [], back: {} }
  })
  const api = { continuous, kind, rows, play, mount, props, fit: f }
  if (!params.has('manual')) {
    const choose = document.createElement('select'),
      pause = document.createElement('button')
    for (const [k, title] of rows) choose.add(new Option(title, k))
    if (rows.some((r) => r[0] === params.get('clip'))) choose.value = params.get('clip')
    document.getElementById('tools').replaceChildren(choose, pause)
    document.getElementById('info').textContent =
      '桌面試裝　·　' + kind + '　·　' + (model.sex === 'm' ? '男角' : '女角')
    pause.textContent = '暫停'
    let t = 0,
      last = 0
    // 從當前步相直接接招，重播同一個接點可用網址指定起步相位。
    if (great && player.setPhase) {
      const attack = document.createElement('button')
      const startPhase = Number(params.get('phase'))
      player.setPhase(Number.isFinite(startPhase) ? startPhase - Math.floor(startPhase) : 0)
      attack.textContent = '步行中出劍'
      attack.disabled = choose.value !== 'walk'
      attack.onclick = () => {
        const stride = rows.find((r) => r[0] === 'walk')[2] / 3
        player.setPhase((t / stride) % 1)
        choose.value = 'link'
        duration()
        t = stride * 2
        attack.disabled = true
        pause.textContent = '暫停'
      }
      choose.addEventListener('change', () => {
        attack.disabled = choose.value !== 'walk'
      })
      document.getElementById('tools').append(attack)
    }
    // 接觸表之外，可直接以 60 Hz 格號定位，逐格重看同一個接點。
    const scrub = document.createElement('input')
    scrub.type = 'range'
    scrub.setAttribute('aria-label', '演練格號')
    const frameLabel = document.createElement('output')
    const tools = document.getElementById('tools')
    let redraw = true,
      shown = 0
    function seek(i) {
      pause.textContent = '播放'
      const n = Number.isFinite(i) ? Math.max(0, Math.min(+scrub.max, Math.round(i))) : 0
      t = n / 60
      redraw = true
    }
    function duration() {
      scrub.max = String(Math.ceil(rows.find((r) => r[0] === choose.value)[2] * 60) - 1)
    }
    duration()
    if (params.has('frame')) seek(Number(params.get('frame')))
    scrub.oninput = () => seek(+scrub.value)
    for (const d of [-1, 1]) {
      const btn = document.createElement('button')
      btn.textContent = d < 0 ? '上一格' : '下一格'
      btn.onclick = () => seek(shown + d)
      tools.append(btn)
    }
    tools.append(scrub, frameLabel)
    choose.addEventListener('change', duration)
    choose.onchange = () => {
      t = 0
      redraw = true
      last = 0
    }
    pause.onclick = () => (pause.textContent = pause.textContent === '暫停' ? '播放' : '暫停')
    const r = ex.renderer,
      camera = ex.camera
    r.setScissorTest(false)
    r.setSize(1080, 650)
    document.getElementById('screen').replaceChildren(r.domElement)
    function tick(now) {
      if (redraw || pause.textContent === '暫停') {
        const dt = redraw || !last ? 1 / 60 : Math.min(0.08, (now - last) / 1000),
          s = play(choose.value, t, dt)
        shown = Math.min(+scrub.max, Math.round(t * 60))
        scrub.value = String(shown)
        frameLabel.textContent =
          '第 ' + shown + ' 格' + (s.clip ? ' · ' + rows.find((r) => r[0] === s.clip)[1] : '')
        redraw = false
        if (pause.textContent === '暫停') t = (t + dt) % s.sec
        camera.left = -2.8
        camera.right = 2.8
        camera.top = 1.69
        camera.bottom = -1.69
        camera.updateProjectionMatrix()
        camera.position.set(3, 1.95, 5.5)
        camera.lookAt(0, 1, 0)
        r.render(ex.scene, camera)
      }
      last = now
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }
  return api
}
