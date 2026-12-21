({ rate = 60, choose = null, step = 1 }) => {
  const { model, player, moves } = ex,
    { hero, root } = model,
    { rig } = player
  const V = THREE.Vector3,
    M = THREE.Matrix4,
    b = root.getObjectByName('Mesh_0')
  const sections = [b, root.userData.cloak.mesh].map((o) => {
    const { position, skinIndex, skinWeight } = o.geometry.attributes,
      sk = o.skeleton,
      bones = sk.bones
    const mats = bones.map(() => new M()),
      vs = []
    for (let i = 0; i < position.count; i += step) {
      let start = 4 * i,
        k = start
      for (let j = 1; j < 4; j++) if (skinWeight.array[start + j] > skinWeight.array[k]) k = start + j
      const tag = o === b ? bones[skinIndex.array[k]].name.slice(9) : 'cloak'

      const pos = new V().fromBufferAttribute(position, i).applyMatrix4(o.bindMatrix)
      const skin = []
      for (let j = 0; j < 4; j++) {
        const a = skinWeight.array[start + j]
        if (a) skin.push({ m: mats[skinIndex.array[start + j]], a })
      }
      vs.push({ tag, pos, skin })
    }
    return { o, sk, mats, vs }
  })
  const tools = Object.entries(rig.gear).map(([name, obj]) => {
    const m = obj.children[0].children[0],
      attr = m.geometry.attributes.position
    m.updateWorldMatrix(true, false)
    const local = obj.matrixWorld.clone().invert().multiply(m.matrixWorld)
    return { name, obj, attr, local, inv: new M(), world: new M() }
  })
  const { arrow, bag } = rig.gear,
    { R, L } = rig
  const V0 = new V(),
    v = new V(),
    w = new V(),
    p = new V(),
    a = new V(),
    rel = new M(),
    proj = new M(),
    tip = new V(),
    prevTip = new V(),
    prevNock = new V()
  const report = {}
  function segment(v, a, b) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z,
      x = v.x - a.x,
      y = v.y - a.y,
      z = v.z - a.z
    const f = Math.min(1, Math.max(0, (dx * x + dy * y + dz * z) / (dx * dx + dy * dy + dz * dz)))
    const hx = x - f * dx,
      hy = y - f * dy,
      hz = z - f * dz
    return Math.sqrt(hx * hx + hy * hy + hz * hz)
  }
  const { knot, top, bottom, hand, metrics } = player.bow
  for (const row of moves) {
    const [id, , , duration] = row
    if (choose && !choose.includes(id)) continue
    const bo = id.startsWith('bo-'),
      S = (report[id] = {})
    let minBody, frame
    const support = id === 'tw-chain'
    const ankles = ['Left', 'Right'].map((side) => ({
      foot: model.bones[side + 'Foot'],
      axis: new V(),
      start: new V(),
      planted: false,
      steps:
        side === 'Left'
          ? [
              [0.031, 0.155],
              [0.66, 0.795],
            ]
          : [
              [0.307, 0.438],
              [0.86, 0.973],
            ],
    }))
    const soles = [Infinity, Infinity]
    const hit = (k, x, tag = '') => {
      if (!isFinite(x)) throw Error(id + k)
      if (!S[k] || S[k][0] < x) S[k] = [x, +frame.toFixed(4), tag]
    }
    const fail = (k, x, tag = '') => {
      if (x > 0) hit(k, x, tag)
    }
    // 每格比較掛點與角度。出弦後的彈道不受手部速度上限拘束。
    const last = new Map()
    const rot = new THREE.Quaternion()
    const lim = Math.ceil(duration * rate)
    for (let j = 0; j <= lim; j++) {
      const t = (frame = Math.min(j / rate, duration))
      const state = player.play(row, t, 1 / rate)
      hero.updateMatrixWorld(true)
      const active = tools.filter((tool) => tool.obj.visible)
      const flight = state.release > 0 && t > state.release
      const cams = [0, 1].map((i) => {
        const c = ex.positionCamera(row, i)
        return new M().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)
      })
      for (const { obj, inv, attr, world, local, name } of active) {
        if (!(flight && name === 'arrow')) {
          w.setFromMatrixPosition(obj.matrixWorld)
          obj.getWorldQuaternion(rot)
          const prev = last.get(name)
          if (prev) {
            hit('travel', w.distanceTo(prev.point), name)
            hit('rotation', rot.angleTo(prev.rot), name)
            prev.point.copy(w)
            prev.rot.copy(rot)
          } else last.set(name, { point: w.clone(), rot: rot.clone() })
        }
        inv.copy(obj.matrixWorld).invert()
        world.multiplyMatrices(obj.matrixWorld, local)
        let low = 99,
          clip = -1
        for (let i = 0; i < attr.count; i += step) {
          w.fromBufferAttribute(attr, i).applyMatrix4(world)
          low = Math.min(low, w.y)
          if (!(flight && name === 'arrow'))
            for (const view of cams) {
              p.copy(w).applyMatrix4(view)
              clip = Math.max(clip, Math.abs(p.x) - 1, p.y - 247 / 300, -259 / 300 - p.y)
            }
        }
        hit('floor', -low, name)
        fail('clip', clip, name)
      }
      hit('grip', Math.max(R.error(), L.error()))
      if (id.startsWith('tw-')) {
        const { left, right } = rig.gear
        if (
          left.children[0].matrixWorld.determinant() >= 0 ||
          right.children[0].matrixWorld.determinant() <= 0
        )
          throw Error('雙刀鏡射方向')
        for (let ia = 0; ia <= 32; ia++) {
          const za = ia * 0.018 - 0.071
          a.set(-1.1 * Math.max(0, za - 0.3) ** 2, 0, za).applyMatrix4(left.matrixWorld)
          for (let ib = 0; ib <= 32; ib++) {
            const zb = ib * 0.018 - 0.071
            w.set(1.1 * Math.max(0, zb - 0.3) ** 2, 0, zb).applyMatrix4(right.matrixWorld)
            fail('pair', (ia === 8 ? 0.036 : 0.021) + (ib === 8 ? 0.036 : 0.021) - a.distanceTo(w))
          }
        }
      }
      if (bo) {
        tip.set(0, 0, 0.75).applyMatrix4(arrow.matrixWorld)
        if (j && !flight) {
          hit('dn', prevNock.distanceTo(arrow.position))
          hit('dtip', prevTip.distanceTo(tip))
        }
        prevTip.copy(tip)
        prevNock.copy(arrow.position)
        if (['take', 'charge'].includes(state.key) && state.ready <= 0.43) {
          a.copy(tip).applyMatrix4(proj.copy(bag.matrixWorld).invert())
          fail('rim', Math.hypot(a.x, a.z) - 0.031)
        }
        if (['take', 'charge'].includes(state.key) && state.ready >= 0.426 && state.ready < 0.442) {
          const local = a.copy(tip).applyMatrix4(proj.copy(bag.matrixWorld).invert())
          hit('mouth', 0.236 - local.y, 'QV1')
        }
        if (metrics.contact) {
          hit('nock', arrow.position.distanceTo(knot))
          hit('line', segment(hand, arrow.position, tip))
          hit('pull', metrics.draw)
        }
        if (
          !flight &&
          ['take', 'nock', 'charge', 'quick', 'rain', 'pierce', 'loose'].includes(state.key) &&
          state.ready >= 0.225
        )
          hit('carry', segment(hand, arrow.position, tip))
      }
      soles.fill(Infinity)
      minBody = 99
      for (const { o, sk, mats, vs } of sections) {
        rel.multiplyMatrices(o.matrixWorld, o.bindMatrixInverse)
        for (let k = 0; k < mats.length; k++)
          mats[k].multiplyMatrices(rel, sk.bones[k].matrixWorld).multiply(sk.boneInverses[k])
        for (let k = 0; k < vs.length; k++) {
          const { tag, pos, skin } = vs[k]
          v.setScalar(0)
          for (let l = 0; l < skin.length; l++)
            v.addScaledVector(a.copy(pos).applyMatrix4(skin[l].m), skin[l].a)
          if (support && o === b && /Foot|Toe/.test(tag)) {
            const ix = tag.includes('Left') ? 0 : 1
            soles[ix] = Math.min(soles[ix], v.y)
          }
          if (o === b) minBody = Math.min(minBody, v.y)
          if (bo) {
            if (tag === 'Head') {
              fail('knuckle', 0.059 - hand.distanceTo(v))
              hit('chin', -hand.distanceTo(v))
            }
            if (!tag.includes('Hand')) {
              if (arrow.visible) fail('shaft', 0.01 - segment(v, arrow.position, tip), tag)
              fail('string', 0.002 - Math.min(segment(v, knot, top), segment(v, knot, bottom)), tag)
            }
          }
          if (tag.includes('Hand')) continue
          for (const tool of active) {
            const { name, inv } = tool
            if (name === 'arrow') continue
            p.copy(v).applyMatrix4(inv)
            const x = p.x,
              y = p.y,
              z = p.z
            let depth = -1
            if (name === 'bow') {
              const bend = player.bow.metrics.flex || 0
              const H = Math.abs(y) / (0.60526 * (1 - 0.067 * bend))
              if (H < 0.95) {
                const A =
                  H < 0.24
                    ? 0.004
                    : H < 0.44
                      ? 0.004 - 0.094 * (H - 0.24)
                      : H < 0.6
                        ? -0.015 - 0.42 * (H - 0.44)
                        : H < 0.78
                          ? -0.082 - 0.66 * (H - 0.6)
                          : -0.2
                const D = Taper((H - 0.21) / 0.67)
                depth = (H < 0.29 ? 0.032 : 0.024) - Math.hypot(x, z - A + 0.057 * bend * D)
              }
            }
            if (name === 'bag') depth = Math.min(0.05 - Math.hypot(x, z), 0.27 - Math.abs(y + 0.034))
            if (name === 'staff')
              depth = Math.max(
                Math.min(0.026 - Math.hypot(x, y), z + 0.566, 0.625 - z),
                0.068 - Math.hypot(x, y, z - 0.531),
              )
            if (name === 'left' || name === 'right') {
              const t = Math.max(0, z - 0.3)
              depth = Math.max(
                Math.min(0.016 - Math.hypot(x, y), z + 0.073, 0.069 - z),
                Math.min(0.034 - Math.abs(x), 0.015 - Math.abs(y), 0.086 - z, z - 0.056),
                Math.min(
                  0.019 - Math.abs(x - (name === 'left' ? -1 : 1) * 1.1 * t * t),
                  0.006 - Math.abs(y),
                  z - 0.08,
                  0.509 - z,
                ),
              )
            }
            if (depth > 0) hit(name, depth, tag + ' ' + [x, y, z].map((x) => Math.round(x * 1000)).join(','))
          }
        }
      }
      if (support) {
        for (let i = 0; i < 2; i++) {
          const { foot, axis, start, steps } = ankles[i]
          const fixed = !steps.some(([a, b]) => t / duration > a && t / duration < b)
          if (fixed) {
            axis.setFromMatrixPosition(foot.matrixWorld)
            if (!ankles[i].planted) start.copy(axis)
            hit('drift', Math.hypot(axis.x - start.x, axis.z - start.z), foot.name)
            hit('air', soles[i] - 0.008, foot.name)
          }
          ankles[i].planted = fixed
        }
      }
      hit('body', -minBody)
    }
  }
  // 放箭前後跨越一微秒，確認拖動時間軸也會取到同一個發射點與方向。
  for (const row of moves) {
    const id = row[0],
      sample = report[id]
    if (!sample || !id.startsWith('bo-')) continue
    const at = player.play(row, 0, 0).release
    if (at <= 0) continue
    player.play(row, at, 0)
    const atRelease = arrow.position.clone(),
      rotation = arrow.quaternion.clone()
    player.play(row, at + 0.000001, 0)
    sample.releaseShift = [atRelease.distanceTo(arrow.position), at, 'm']
    sample.releaseTurn = [rotation.angleTo(arrow.quaternion), at, 'rad']
  }
  // 拆拍的兩段也要在同一姿勢交接，同時驗證箭尾與方向。
  if (report['bo-take'] && report['bo-nock']) {
    const from = moves.find((m) => m[0] === 'bo-take')
    const to = moves.find((m) => m[0] === 'bo-nock')
    player.play(from, from[3], 0)
    const pos = arrow.position.clone(),
      rot = arrow.quaternion.clone()
    player.play(to, 0, 0)
    report['bo-nock'].carryShift = [pos.distanceTo(arrow.position), 0, 'm']
    report['bo-nock'].carryTurn = [rot.angleTo(arrow.quaternion), 0, 'rad']
  }
  function Taper(u) {
    u = Math.min(1, Math.max(0, u))
    return u * u * (3 - 2 * u)
  }
  return report
}
