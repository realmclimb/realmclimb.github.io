import { createEmber } from './ember.mjs'
import { actor } from './actor.mjs'
import { moves, createPlayer, playTime, isAttack } from './moves.mjs'
const T = window.THREE,
  renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false })
const w = 1080,
  h = 600,
  half = w / 2
renderer.setSize(w, h)
renderer.outputEncoding = T.sRGBEncoding
const get = (id) => document.getElementById(id)
const params = new URLSearchParams(location.search)
const sex = params.get('sex') === 'f' ? 'f' : 'm'
const model = await actor(T, renderer, sex)
const player = createPlayer(T, model, params.get('motion') === 'gs')
const scene = new T.Scene(),
  camera = new T.OrthographicCamera(-1.35, 1.35, 1.5, -1.5, 0.1, 40)
scene.add(model.hero)
const ember = createEmber(T, scene, player.rig)
scene.background = new T.Color(0x142331)
scene.add(new T.HemisphereLight(0xfff8f3, 0xe0dbfa, 0.82))
function light(color, intensity, x, y, z) {
  const l = new T.DirectionalLight(color, intensity)
  l.position.set(x, y, z)
  scene.add(l)
  return l
}
const key = light(0xffecd8, 1.07, -3, 6, 3)
light(0xc2e6ff, 1.24, 1, 3, -4)
light(0xffd489, 0.31, 4, 2, 1)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
key.castShadow = true
key.shadow.mapSize.set(512, 512)
Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 18 })
key.shadow.bias = -0.0007
key.shadow.normalBias = 0.012
model.root.traverse((o) => {
  if (o.isMesh) {
    o.frustumCulled = false
    o.castShadow = true
  }
})
const surface = new T.Mesh(new T.PlaneGeometry(40, 40), new T.ShadowMaterial({ opacity: 0.42 }))
surface.rotation.x = -Math.PI / 2
surface.receiveShadow = true
scene.add(surface)
const output = document.createElement('canvas')
get('screen').append(output)
output.width = w
output.height = h
const ctx = output.getContext('2d', { willReadFrequently: true })
const floor = document.createElement('canvas')
floor.width = w
floor.height = h
const bg = floor.getContext('2d', { willReadFrequently: true })
for (let j = 0; j < 2; j++) {
  const x = half * (j + 0.5)
  const g = bg.createRadialGradient(x, 300, 5, x, 255, 388)
  g.addColorStop(0, '#526875')
  g.addColorStop(0.74, '#263d49')
  g.addColorStop(1, '#172c36')
  bg.fillStyle = g
  bg.fillRect(j * half, 0, half, h)
}
bg.fillStyle = '#ceb68670'
bg.fillRect(half, 58, 1, h - 109)
const texture = new T.CanvasTexture(floor)
texture.encoding = T.sRGBEncoding
texture.repeat.set(0.5, 1)
scene.background = texture
const menu = get('act'),
  seek = get('seek')
for (const dual of [true, false])
  for (const [i, m] of moves.entries()) {
    if (dual ? m[0] === 'bash' : m[0] === 'fire') continue
    const o = document.createElement('option')
    o.textContent = (dual ? '雙手劍' : '劍盾') + '　' + m[1]
    o.value = (dual ? 'gs-' : 'sh-') + m[0]
    menu.add(o)
  }
let detail = false,
  reverse = false,
  rear = false,
  paused = false,
  scale = 1,
  time = 0
let zoom = 1,
  viewY = 0.92
function positionCamera(row, dual, i) {
  const back = rear
  const size = (dual ? 1.31 : 1.13) / zoom
  const strike = isAttack(row)
  const cy = row[0] === 'jump' ? 1.25 : strike && dual ? 1.12 : viewY
  const floorPose = row[0] === 'down' || row[0] === 'roll'
  const radius = detail
    ? 0.398
    : floorPose && i
      ? size * (dual ? 1.34 : 1.28)
      : strike
        ? (dual ? 1.79 : 1.3) / zoom
        : size *
          (dual
            ? ['draw', 'stow'].includes(row[0])
              ? 1.43
              : row[0] === 'jump'
                ? 1.35
                : 1.12
            : row[0] === 'jump'
              ? 1.3
              : 1.1)
  camera.left = -radius
  camera.right = radius
  camera.bottom = (-radius * h) / half
  camera.top = (radius * h) / half
  camera.updateProjectionMatrix()
  const x = i === 0 ? 0 : dual !== reverse ? -1 : 1,
    z = i === 0 ? (back ? -1 : 1) : 0
  if (detail) {
    const target = i && !dual ? player.rig.shield.position : player.rig.grip
    camera.position.set(target.x + x * 5 + z * 1.8, target.y + 2.1, target.z + z * 5 - x * 1.8)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    return camera
  }
  camera.position.set(x * 6, cy + 1.03, z * 6)
  const shift = strike
    ? i
      ? dual
        ? 0.425
        : 0.2
      : 0
    : dual
      ? row[0] === 'back' || row[0] === 'backrun'
        ? 0
        : row[0] === 'draw' || row[0] === 'stow'
          ? i
            ? 0
            : -0.29
          : i
            ? 0.35
            : -0.12
      : 0
  if (i) camera.position.z += shift
  else camera.position.x += shift
  camera.lookAt(i ? 0 : shift, cy, i ? shift : 0)
  camera.updateMatrixWorld()
  return camera
}
function draw(id, t, dt = 1 / 30) {
  const dual = id.startsWith('gs-'),
    row = moves.find((m) => m[0] === id.slice(3))
  const result = player.play(row, dual, t, dt)
  ember(row, t / playTime(row, dual))
  const back = rear
  renderer.setScissorTest(true)
  for (let i = 0; i < 2; i++) {
    positionCamera(row, dual, i)
    texture.offset.x = i * 0.5
    renderer.setViewport(half * i, 0, half, h)
    renderer.setScissor(half * i, 0, half, h)
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = !i
    if (!i) {
      model.hero.updateMatrixWorld(true)
      model.cloak.render(renderer, scene, camera)
    }
    renderer.render(scene, camera)
  }
  ctx.drawImage(renderer.domElement, 0, 0)
  ctx.fillStyle = '#101d26e0'
  ctx.fillRect(0, 0, w, 53)
  ctx.fillRect(0, h - 41, w, 41)
  ctx.fillStyle = '#e2b575'
  ctx.font = '600 20px sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(dual ? '雙手劍' : '劍 ＋ 盾', 24, 34)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffeed0'
  ctx.font = 'bold 24px sans-serif'
  ctx.fillText(row[1], half, 35)
  ctx.font = '16px sans-serif'
  ctx.fillStyle = '#bed2d9'
  ctx.fillText(detail ? '劍 柄' : back ? '背 面' : '正 面', half / 2, h - 15)
  ctx.fillText(
    detail ? (dual ? '握 把 側 視' : '左 盾') : dual !== reverse ? '右 側' : '左 側',
    half * 1.5,
    h - 15,
  )
  ctx.textAlign = 'right'
  ctx.fillText('登 界    /    武 器 演 練', w - 24, 34)
  ctx.fillStyle = '#f6c37f'
  ctx.fillRect(0, h - 3, (w * t) / playTime(row, dual), 3)
  return result
}
const current = () => moves.find((row) => row[0] === menu.value.slice(3))
const seconds = () => playTime(current(), menu.value.startsWith('gs-'))
const clock = get('clock'),
  hold = get('hold')
function freeze(value) {
  paused = value
  hold.textContent = paused ? '播放' : '暫停'
}
function show(t, dt) {
  const end = seconds()
  time = Math.max(0, Math.min(end, t))
  seek.value = (1000 * time) / end
  clock.textContent = time.toFixed(2) + ' / ' + end.toFixed(2)
  draw(menu.value, time, dt)
}
function step(dt) {
  show((time + dt) % seconds(), dt)
}
menu.onchange = () => show(0, 0)
hold.onclick = () => freeze(!paused)
for (const [id, delta] of [
  ['prev', -1 / 30],
  ['next', 1 / 30],
]) {
  get(id).onclick = () => {
    freeze(true)
    show(time + delta, 0)
  }
}
get('speed').onclick = (e) => {
  scale = scale === 1 ? 0.5 : 1
  e.target.textContent = scale === 1 ? '半速' : '原速'
}
get('detail').onclick = (e) => {
  detail = !detail
  e.target.textContent = detail ? '看全身' : '看握把'
  show(time, 0)
}
get('side').onclick = () => {
  reverse = !reverse
  show(time, 0)
}
get('rear').onclick = (e) => {
  rear = !rear
  e.target.textContent = rear ? '看正面' : '看背面'
  show(time, 0)
}
const initial = params.get('move')
if ([...menu.options].some((o) => o.value === initial)) menu.value = initial
get('body').onclick = () => {
  const u = new URL(location.href)
  u.searchParams.set('move', menu.value)
  u.searchParams.set('sex', sex === 'm' ? 'f' : 'm')
  location.href = u
}
seek.oninput = () => {
  freeze(true)
  show((Number(seek.value) * seconds()) / 1000, 0)
}
get('info').textContent = '單機動作預覽　·　不寫入角色存檔'
window.ex = {
  positionCamera,
  draw,
  playTime,
  model,
  renderer,
  output,
  player,
  moves: player.rows,
  scene,
  camera,
  zoom: (f, y = 0.92) => {
    zoom = f
    viewY = y
  },
  rear: (v) => {
    rear = v
  },
}
let last = 0
function tick(t) {
  if (!paused) step(Math.min(0.05, (t - last) * 0.001) * scale)
  last = t
  requestAnimationFrame(tick)
}
// 獨立試裝頁只解一次靜態姿勢。原本的演練片段不套這批握持與掛點。
if (params.has('motion')) {
  const [{ still }, { rehearsal }] = await Promise.all([
    import('./still.mjs'),
    import('../animation/weapon_still/rehearsal.mjs'),
  ])
  window.ex.motion = rehearsal(T, window.ex, still, params, ember)
} else if (params.has('still')) {
  const id = params.get('still')
  if (!['gs', 'sh'].includes(id)) throw Error('未知武器')
  const back = params.get('pose') === 'back',
    cm = Number(params.get('cm') || 60)
  const [{ still }, { portrait }] = await Promise.all([
    import('./still.mjs'),
    import('../animation/weapon_still/portrait.mjs'),
  ])
  const fit = still(T, window.ex, id, back, cm)
  const sheet = portrait(T, window.ex, fit, id, back, cm)
  sheet.style.width = 'min(100vw, 226vh)'
  get('screen').replaceChildren(sheet)
  get('tools').remove()
  get('info').textContent = '靜態試裝　·　僅限桌面演練'
  window.ex.sheet = sheet
  if (params.has('measure')) {
    const { measure } = await import('../animation/weapon_still/measure.mjs')
    window.ex.report = measure(T, fit)
  }
} else if (!params.has('manual')) requestAnimationFrame(tick)
