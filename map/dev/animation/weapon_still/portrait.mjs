import { straps } from './straps.mjs'
export function portrait(T, ex, fit, id, back, cm) {
  const { model, renderer: r, scene, camera: c } = ex,
    { v, hands, center } = fit
  const width = 620,
    height = 740,
    bar = 80
  const canvas = document.createElement('canvas'),
    g = canvas.getContext('2d')
  canvas.width = width * 3
  canvas.height = height + bar
  g.fillStyle = '#10202b'
  g.fillRect(0, 0, canvas.width, canvas.height)
  const names = { sh: '劍盾', gs: '雙手劍', bo: '弓與箭袋', st: '法杖', tw: '雙刀' }
  g.fillStyle = '#ffe0ab'
  g.font = 'bold 31px sans-serif'
  g.fillText(
    names[id] + (id === 'sh' ? '　' + cm + ' 公分' : '') + '　 /　' + (back ? '收起' : '持武器待機'),
    30,
    52,
  )
  g.textAlign = 'right'
  g.font = '24px sans-serif'
  g.fillStyle = '#add0d4'
  g.fillText('登 界　 /　靜態試裝　 /　' + (model.sex === 'f' ? '女角' : '男角'), canvas.width - 30, 51)
  r.setSize(width, height)
  r.setScissorTest(false)
  r.setViewport(0, 0, width, height)
  const bg = document.createElement('canvas')
  bg.width = width
  bg.height = height
  const b = bg.getContext('2d'),
    grad = b.createRadialGradient(width * 0.5, height * 0.43, 5, width * 0.5, height * 0.42, 505)
  grad.addColorStop(0, '#607a89')
  grad.addColorStop(1, '#243847')
  b.fillStyle = grad
  b.fillRect(0, 0, width, height)
  scene.background = new T.CanvasTexture(bg)
  scene.background.encoding = T.sRGBEncoding
  const multi = hands.Left && hands.Right && !back
  function view(index, target, dir, span, title, second = false) {
    const small = index === 2 && multi,
      h = small ? height / 2 : height
    c.left = -span
    c.right = span
    c.bottom = (-span * height) / width
    c.top = -c.bottom
    c.near = 0.1
    c.far = 30
    c.updateProjectionMatrix()
    c.position.copy(dir).normalize().multiplyScalar(6).add(target)
    c.lookAt(target)
    c.updateMatrixWorld(true)
    model.hero.updateMatrixWorld(true)
    model.cloak.render(r, scene, c)
    if (!index) straps(T, fit, id, back)
    r.render(scene, c)
    const x = index * width,
      y = bar + (second ? h : 0)
    g.drawImage(r.domElement, 0, (height - h) / 2, width, h, x, y, width, h)
    g.fillStyle = '#101f2bcc'
    g.fillRect(x + 15, y + 15, 98, 39)
    g.font = 'bold 21px sans-serif'
    g.textAlign = 'center'
    g.fillStyle = '#fff0dc'
    g.fillText(title, x + 64, y + 42)
    g.fillStyle = '#132630'
    g.fillRect(x, y, 2, h)
    if (second) g.fillRect(x, y, width, 2)
  }
  const big = id === 'gs',
    left = id === 'bo' || id === 'sh'
  const Y = back ? 0.885 : big ? 1.058 : 0.9
  view(
    0,
    v(big && !back ? -0.24 : big ? 0.17 : id === 'sh' && !back ? -0.196 : 0, Y, 0),
    v(0, 0.54, 6),
    big && !back ? 0.97 : 0.842,
    '正 面',
  )
  view(
    1,
    v(0, Y, back ? -0.057 : big ? 0.13 : 0.127),
    v(left ? 6 : -6, 0.55, 0),
    big && !back ? 1.04 : 0.842,
    left ? '左 側' : '右 側',
  )
  if (back) view(2, v(big ? 0.17 : id === 'sh' && !back ? -0.196 : 0, Y, 0), v(0, 0.53, -6), 0.842, '背 面')
  else {
    for (const side of ['Right', 'Left']) {
      const hand = hands[side]
      if (!hand) continue
      const l = side === 'Left'
      let dir = v(l ? 1 : -1, 0.19, 0.36).applyQuaternion(hand.rot)
      if (id === 'sh' && l) dir = v(-1, 0.86, 0.24)
      if (id === 'sh' && !l) dir = v(-0.24, 0.28, 1)
      if (big) dir = v(l ? -0.7 : 1, l ? -0.6 : 0.15, 0.89)
      view(2, hand.point, dir, multi ? 0.197 : 0.179, l ? '左 手' : '右 手', multi && l)
    }
  }
  return canvas
}
