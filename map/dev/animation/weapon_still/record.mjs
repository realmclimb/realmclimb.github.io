export function cameras(T, ex) {
  const { motion: m, model, scene, camera: c } = ex
  const r = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true })
  r.outputEncoding = T.sRGBEncoding
  const W = 352,
    H = 400
  r.setSize(W * 4, H)
  r.setScissorTest(true)
  scene.background = new T.Color(0x334857)
  const sheet = document.createElement('canvas')
  sheet.width = W * 4
  sheet.height = H + 38
  const ctx = sheet.getContext('2d', { willReadFrequently: true })
  const v = (...a) => new T.Vector3(...a),
    D = v(),
    target = v(),
    q = new T.Quaternion()
  const k = m.kind,
    big = k === 'gs',
    left = k === 'sh' || k === 'bo'
  const towardElbow = v()
  const title = { gs: '雙手劍', sh: '劍盾', bo: '弓', tw: '雙刀', st: '法杖' }[k]
  // 拔收時肩膀會擋住腕部。只在第四欄保留雙前臂與道具，其他三欄及量測仍用完整網格。
  const body = model.root.getObjectByName('Mesh_0'),
    whole = body.geometry,
    arms = new T.BufferGeometry()
  for (const [name, attr] of Object.entries(whole.attributes)) arms.setAttribute(name, attr)
  const bones = body.skeleton.bones,
    idx = whole.index?.array,
    ids = whole.attributes.skinIndex,
    triangles = []
  const arm = (i) => /Hand|ForeArm/.test(bones[ids.getX(i)].name)
  for (let i = 0; i < (idx?.length ?? ids.count); i += 3) {
    const face = idx ? [idx[i], idx[i + 1], idx[i + 2]] : [i, i + 1, i + 2]
    if (face.some(arm)) triangles.push(...face)
  }
  arms.setIndex(triangles)
  const hidden = []
  function isolate() {
    model.root.traverse((o) => {
      if (o.isMesh && o.visible && o !== body) {
        hidden.push(o)
        o.visible = false
      }
    })
    body.geometry = arms
  }
  function restore() {
    body.geometry = whole
    for (const o of hidden) o.visible = true
    hidden.length = 0
  }
  return function frame(id, t, dt) {
    const state = m.play(id, t, dt)
    const { label, stats, pack } = state
    const inspect = id === 'draw' || id === (k === 'bo' ? 'sling' : 'stow')
    const flying = id === 'jump',
      strike = ex.moves.findIndex((o) => o[0] === id) >= 14
    const wide = ['draw', 'stow', 'sling', 'roll', 'flank', 'down'].includes(id)
    const span = big
      ? pack
        ? 1.25
        : wide
          ? 1.96
          : strike
            ? 1.835
            : 1.424
      : flying || wide || strike
        ? 1.47
        : 1.069
    const h = flying ? 1.23 : big && !pack ? 1.125 : id === 'rain' ? 1.16 : 0.922
    const split = k !== 'st'
    for (let j = 0; j < (split ? 5 : 4); j++) {
      const close = j > 2,
        first = j === 3,
        L = j === 4,
        sp = close ? (split ? 0.228 : 0.18) : span
      target.set(0, h, big && !pack ? 0.21 : 0)
      D.set(j === 1 ? (left ? 6 : -6) : 0, 0.68, j === 1 ? 0 : j === 2 ? -6 : 6)
      if (inspect && first) isolate()
      if (close) {
        const hand = model.bones[(L ? 'Left' : 'Right') + 'Hand']
        target.set(L ? 0.046 : -0.046, 0.084, -0.017).applyMatrix4(hand.matrixWorld)
        D.set(L ? 1 : -1, 0.25, 0.31).applyQuaternion(hand.getWorldQuaternion(q))
        if (L && k === 'sh') D.set(-1, 0.86, 0.24).applyQuaternion(m.props.shield.quaternion)
        if (inspect && k === 'sh') {
          // 解開背盾時要從內面看掌心，避免攝影機沿手肘方向正對前臂。
          if (L) D.set(0.39, 0.87, -1.15).applyQuaternion(m.props.shield.quaternion)
          const elbow = model.bones[(L ? 'Left' : 'Right') + 'ForeArm']
          elbow.getWorldPosition(towardElbow).sub(target).normalize()
          D.normalize().addScaledVector(towardElbow, -Math.max(0, D.dot(towardElbow) - 0.16))
        }
      }
      const short = close && split,
        width = W,
        height = short ? H / 2 : H
      c.left = -sp
      c.right = sp
      c.top = (sp * height) / W
      c.bottom = -c.top
      c.near = close && !inspect ? 4.87 : 0.1
      c.far = 25
      c.position.copy(D.normalize().multiplyScalar(5)).add(target)
      c.lookAt(target)
      c.updateProjectionMatrix()
      c.updateMatrixWorld()
      r.setViewport(Math.min(3, j) * W, short && first ? height : 0, width, height)
      r.setScissor(Math.min(3, j) * W, short && first ? height : 0, width, height)
      r.render(scene, c)
    }
    if (inspect) restore()
    ctx.drawImage(r.domElement, 0, 0)
    ctx.fillStyle = '#10202b'
    ctx.fillRect(0, H, W * 4, 38)
    ctx.textAlign = 'center'
    ctx.font = 'bold 18px sans-serif'
    for (let j = 0; j < 4; j++) {
      ctx.fillStyle = '#172934'
      ctx.fillRect(W * j, 0, 2, H)
      ctx.fillStyle = j ? '#d3e6eb' : '#ffda99'
      ctx.fillText(
        [
          (model.sex === 'm' ? '男角' : '女角') + '・' + title + '　' + label,
          '側面',
          '背面',
          (inspect ? '前臂特寫　' : '') + (split ? '右手在上　左手在下' : '右手'),
        ][j],
        W * (j + 0.5),
        H + 25,
      )
    }
    if (split) {
      ctx.fillStyle = '#172934'
      ctx.fillRect(3 * W, H / 2, W, 2)
    }
    const reach = model.bones.LeftHand.getWorldPosition(v()).z - model.bones.RightHand.getWorldPosition(v()).z
    return [sheet.toDataURL('image/jpeg', 0.927).split(',')[1], stats, reach]
  }
}
