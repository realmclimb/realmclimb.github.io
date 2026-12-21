// 12-21 弓箭動作檢視工具（?bowlab）：給 Astra 與 Claude 逐格看弓箭片段、招式組合、男女兩種身體。
// 只在本機與預覽站能開：正式網域一進頁面就被參數閘門（index.html 的 rcParamGate）清掉參數，不會走到這裡。
// 開了這個參數就不進遊戲（不載地圖、不連線、不讀寫存檔），只載三樣東西：c/hero_bow.json、bow_cuts.json、創角底模（男、女）。
// 畫面上的弓和箭是「暫代」：簡單幾何，只用來看握持位置與射向，不是遊戲素材。
import { BOW_FPS, bowClips, femaleLifts, moveSteps } from './hero_bow.mjs'
import { femaleMeshyParser } from './hero_retarget.mjs'

// 遊戲裡的頭部縮放（cc.js：HEADK×RF/頭殼半寬，頭部大小滑桿 1）。不縮頭會低估穿頭。
const HEAD = { m: 0.921, f: 0.854 }
// 暫代弓的固定掛點（左手骨局部座標，評估 §2.4）：axis＝上弓臂方向，front＝箭飛方向，grip＝握點偏移（公尺）
const MOUNT = {
  m: { axis: [0.139, 0.094, 0.986], front: [-0.343, 0.936, -0.074], grip: [-0.003, 0.054, 0.002] },
  f: { axis: [0.058, 0.197, 0.979], front: [-0.293, 0.932, -0.215], grip: [-0.005, 0.058, -0.001] },
}
const BOW_LEN = 1.16, BRACE = 0.16, ARROW_LEN = 0.85
const VIEWS = { 斜前: [0.7, 0.18, 3.2], 正面: [0, 0.12, 3.2], 側面: [Math.PI / 2, 0.12, 3.2], 背面: [Math.PI, 0.15, 3.2], 俯視: [Math.PI, 1.3, 3.2] }
const CSS = `#bowlab{position:fixed;inset:0;z-index:99999;background:#c9ced3;font:13px/1.45 "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif;color:#1d2228}
#bowlab canvas{position:absolute;inset:0;display:block}
#bowlab .side{position:absolute;left:8px;top:8px;bottom:8px;width:280px;overflow:auto;background:rgba(250,250,247,.93);border-radius:8px;padding:10px 12px;box-shadow:0 2px 8px rgba(0,0,0,.18)}
#bowlab h1{font-size:15px;margin:0 0 6px}#bowlab h2{font-size:12px;margin:10px 0 4px;color:#5a6470}
#bowlab button{font:inherit;color:#1d2228;margin:2px 3px 2px 0;padding:3px 8px;border:1px solid #9aa4ae;border-radius:5px;background:#fff;cursor:pointer;text-shadow:none}
#bowlab input[type=number]{font:inherit;color:#1d2228;background:#fff;border:1px solid #9aa4ae;border-radius:4px;padding:1px 4px}
#bowlab button.on{background:#2f6f4f;color:#fff;border-color:#2f6f4f}
#bowlab .list button{display:block;width:100%;text-align:left;margin:2px 0}
#bowlab .todo{margin:4px 0 0;padding-left:16px;color:#8a3b12;font-size:12px}
#bowlab .tag{position:absolute;left:50%;top:10px;transform:translateX(-50%);background:#8a3b12;color:#fff;padding:5px 14px;border-radius:6px;font-weight:bold;letter-spacing:.5px}
#bowlab .hud{position:absolute;right:10px;bottom:10px;background:rgba(20,24,28,.82);color:#f1f3f5;border-radius:8px;padding:8px 12px;font-size:13px;min-width:300px;white-space:pre}
#bowlab .hud b{color:#ffd27a}#bowlab input[type=range]{width:100%}
#bowlab label{margin-right:8px;white-space:nowrap}`

export async function bowLab(win) {
  const THREE = win.THREE, doc = win.document
  for (const el of doc.body.children) el.style.display = 'none'
  const ui = doc.createElement('div')
  ui.id = 'bowlab'
  ui.innerHTML = `<style>${CSS}</style><div class="tag" hidden>暫代弓・暫代箭：簡單幾何，只用來看握持與射向，不是遊戲素材</div>
<div class="side"><h1>弓箭動作檢視（開發用）</h1><div class="load">載入中…</div></div><div class="hud"></div>`
  doc.body.appendChild(ui)
  const $ = (s) => ui.querySelector(s)
  const api = { ready: false }
  win.__bowlab = api
  try {
    await start(THREE, win, ui, $, api)
  } catch (e) {
    $('.side').textContent = '載入失敗：' + e.message
    api.error = e.message
    throw e
  }
}

async function start(THREE, win, ui, $, api) {
  const get = (u) => fetch(u, { cache: 'no-store' }).then((r) => {
    if (!r.ok) throw Error(`${u} HTTP ${r.status}`)
    return r
  })
  const [bowJson, cuts, mText, fText] = await Promise.all([
    get('c/hero_bow.json').then((r) => r.json()),
    get('dev/assets_src/hero_bow/bow_cuts.json').then((r) => r.json()),
    get('cc/base_m.json').then((r) => r.text()),
    get('cc/base_f.json').then((r) => r.text()),
  ])

  const V = () => new THREE.Vector3()
  // ---------- 場景 ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.outputEncoding = THREE.sRGBEncoding
  renderer.setClearColor(0xc9ced3, 1)
  ui.prepend(renderer.domElement)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 50)
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f96, 0.75))
  const sun = new THREE.DirectionalLight(0xffffff, 0.85)
  sun.position.set(2, 4, 3)
  scene.add(sun)
  scene.add(new THREE.GridHelper(6, 24, 0x59616a, 0x99a1a9))
  // 地上的綠箭頭＝角色正前方（+Z）。射向轉正後，拉滿時的箭應該跟它同向。俯視鏡頭從角色背後往下看，正前方朝畫面上方。
  scene.add(new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0.003, 0), 1.6, 0x2f8f4f, 0.18, 0.1))

  // ---------- 身體 ----------
  const loader = new THREE.GLTFLoader()
  loader.setMeshoptDecoder(win.MeshoptDecoder)
  const parse = (text) => new Promise((ok, no) => loader.parse(text, 'cc/', ok, no))
  const [gm, gf] = await Promise.all([parse(mText), parse(fText)])
  const female = femaleMeshyParser(THREE, JSON.parse(mText), JSON.parse(fText))
  const bodies = {}
  for (const [sex, gltf] of [['m', gm], ['f', gf]]) {
    const root = gltf.scene, bones = {}
    let mesh = null
    root.traverse((o) => {
      if (o.isBone || o.name === 'headfront') bones[o.name] = o
      if (o.isSkinnedMesh) mesh = o
      if (o.isMesh) o.frustumCulled = false
    })
    if (!mesh || !bones.mixamorigHips || !bones.mixamorigHead || !bones.headfront) throw Error('底模缺骨架')
    const hipY = bones.mixamorigHips.position.y
    const clips = bowClips(THREE, bowJson, sex === 'm' ? { sex, hipY } : { sex, female, liftF: femaleLifts(cuts) })
    // 腳底頂點：主權重在 Foot／Toe 骨（同 hero_contact.mjs 的選法）
    const sw = mesh.geometry.attributes.skinWeight.array, si = mesh.geometry.attributes.skinIndex.array, feet = []
    for (let i = 0; i < sw.length / 4; i++) {
      let k = 4 * i
      for (let j = k + 1; j < 4 * i + 4; j++) if (sw[j] > sw[k]) k = j
      if (/Foot|Toe/.test(mesh.skeleton.bones[si[k]].name)) feet.push(i)
    }
    root.visible = false
    scene.add(root)
    bodies[sex] = { sex, root, bones, mesh, clips, feet, mixer: new THREE.AnimationMixer(root), steps: [], actions: [], bow: makeBow(sex, bones) }
  }

  // ---------- 狀態 ----------
  const S = { sex: 'm', mode: 'move', item: cuts.moves[0].id, playing: true, loop: true, speed: 1, reps: 1, bow: true, ray: true, g: 0, view: '斜前' }
  const cam = { yaw: VIEWS.斜前[0], pitch: VIEWS.斜前[1], dist: VIEWS.斜前[2] }
  let plan = [], total = 1, curAct = null

  function item() {
    if (S.mode === 'move') return cuts.moves.find((m) => m.id === S.item) || cuts.moves[0]
    const seg = cuts.segments[S.item] || Object.values(cuts.segments)[0]
    return { id: S.item, name: S.item, steps: [{ seg: S.item, f0: 0, f1: seg.f1 - seg.f0, speed: 1, hold: seg.loop }], todo: [seg.use].concat(seg.todo || []) }
  }
  function select() {
    const mv = item()
    for (const b of Object.values(bodies)) {
      b.mixer.stopAllAction()
      for (const a of b.actions) b.mixer.uncacheAction(a.getClip())
      b.steps = moveSteps(THREE, b.clips, cuts, mv)
      b.actions = b.steps.map((s) => b.mixer.clipAction(s.clip))
    }
    curAct = null
    let at = 0
    plan = bodies.m.steps.map((s, i) => {
      const len = s.frames * (s.hold ? S.reps : 1)
      const p = { i, start: at, len, s }
      at += len
      return p
    })
    total = at
    S.g = 0
    renderPanel()
  }
  // 全域格位置 g（原片格數）→ 第幾步、步內第幾格
  function locate(g) {
    let p = plan[plan.length - 1]
    for (const q of plan) if (g < q.start + q.len) { p = q; break }
    let local = Math.min(g - p.start, p.len)
    if (p.s.hold) local = local < p.len ? local % p.s.frames : p.s.frames
    return { p, local }
  }
  function pose() {
    const b = bodies[S.sex]
    const { p, local } = locate(S.g)
    const act = b.actions[p.i]
    if (curAct !== act) {
      for (const a of b.actions) if (a !== act) a.stop()
      act.reset().play()
      curAct = act
    }
    act.time = Math.min(local / BOW_FPS, act.getClip().duration)
    b.mixer.update(0)
    b.bones.mixamorigHead.scale.setScalar(HEAD[S.sex])
    b.root.updateMatrixWorld(true)
    const released = p.s.release >= 0 && local >= p.s.release - 1e-6
    return { p, local, m: measure(b, released) }
  }

  // ---------- 量測（角色站在原點、面向 +Z） ----------
  const t1 = V(), t2 = V(), nock = V(), rest = V(), grip = V(), dir = V(), head = V(), sk = V(), up = new THREE.Vector3(0, 1, 0)
  const wp = (b, n, out) => b.bones[n].getWorldPosition(out)
  function measure(b, released) {
    wp(b, 'mixamorigRightHandIndex2', t1); wp(b, 'mixamorigRightHandMiddle2', t2); nock.addVectors(t1, t2).multiplyScalar(0.5)
    wp(b, 'mixamorigLeftHandIndex1', t1); wp(b, 'mixamorigLeftHandThumb2', t2); rest.addVectors(t1, t2).multiplyScalar(0.5)
    wp(b, 'mixamorigLeftHand', t1); wp(b, 'mixamorigLeftHandMiddle1', t2); grip.addVectors(t1, t2).multiplyScalar(0.5)
    dir.subVectors(rest, nock)
    const pull = grip.distanceTo(nock)
    const yaw = THREE.MathUtils.radToDeg(Math.atan2(dir.x, dir.z))
    const pitch = THREE.MathUtils.radToDeg(Math.atan2(dir.y, Math.hypot(dir.x, dir.z)))
    const anchor = nock.distanceTo(b.bones.headfront.getWorldPosition(head))
    let sole = Infinity
    for (const i of b.feet) sole = Math.min(sole, b.mesh.boneTransform(i, sk).applyMatrix4(b.mesh.matrixWorld).y)
    const drawn = pull > 0.35 && anchor < 0.25
    updateBow(b, released)
    return { yaw, pitch, pull, anchor, sole, drawn }
  }

  // ---------- 暫代弓 ----------
  function makeBow(sex, bones) {
    const M = MOUNT[sex], g = new THREE.Group()
    const front = new THREE.Vector3().fromArray(M.front)
    const y = new THREE.Vector3().fromArray(M.axis).normalize()
    const z = front.clone().addScaledVector(y, -front.dot(y)).normalize()
    const x = new THREE.Vector3().crossVectors(y, z)
    g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
    g.position.fromArray(M.grip)
    const h = BOW_LEN / 2
    const top = new THREE.Vector3(0, h * 0.97, -BRACE), bot = new THREE.Vector3(0, -h * 0.97, -BRACE)
    const curve = new THREE.CatmullRomCurve3([top, new THREE.Vector3(0, h * 0.55, -0.02), new THREE.Vector3(0, 0, 0.03), new THREE.Vector3(0, -h * 0.55, -0.02), bot])
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.011, 6, false), new THREE.MeshLambertMaterial({ color: 0x8b5a2b })))
    const string = new THREE.Line(new THREE.BufferGeometry().setFromPoints([top, top.clone(), bot]), new THREE.LineBasicMaterial({ color: 0x222222 }))
    g.add(string)
    const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, ARROW_LEN, 5), new THREE.MeshLambertMaterial({ color: 0xd9a441 }))
    const ray = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V()]), new THREE.LineDashedMaterial({ color: 0xe0642a, dashSize: 0.08, gapSize: 0.05 }))
    arrow.visible = ray.visible = false
    scene.add(arrow, ray)
    bones.mixamorigLeftHand.add(g)
    return { g, string, arrow, ray, local: V(), d: V() }
  }
  function hideBows() {
    for (const b of Object.values(bodies)) if (b.sex !== S.sex) b.bow.arrow.visible = b.bow.ray.visible = false
  }
  function updateBow(b, released) {
    const B = b.bow
    B.g.visible = S.bow
    const n = B.g.worldToLocal(B.local.copy(nock))
    // 弦手在弓後方、靠近弓平面、拉距合理時，弦掛在搭箭點；放箭後弦彈回直線
    const on = !released && n.z < -0.08 && n.z > -0.8 && Math.abs(n.x) < 0.1 && Math.abs(n.y) < 0.25
    const pos = B.string.geometry.attributes.position
    pos.setXYZ(1, on ? n.x : 0, on ? n.y : 0, on ? n.z : -BRACE)
    pos.needsUpdate = true
    const drawn = on && n.z < -0.3
    B.arrow.visible = S.bow && drawn
    B.ray.visible = S.ray && drawn
    if (drawn) {
      const d = B.d.copy(dir).normalize()
      B.arrow.position.copy(nock).addScaledVector(d, ARROW_LEN / 2)
      B.arrow.quaternion.setFromUnitVectors(up, d)
      const rp = B.ray.geometry.attributes.position
      rp.setXYZ(0, nock.x, nock.y, nock.z)
      rp.setXYZ(1, nock.x + d.x * 4, nock.y + d.y * 4, nock.z + d.z * 4)
      rp.needsUpdate = true
      B.ray.computeLineDistances()
    }
    $('.tag').hidden = !S.bow
  }

  // ---------- 面板 ----------
  const side = $('.side')
  function renderPanel() {
    const mv = item()
    const btn = (on, data, text) => `<button class="${on ? 'on' : ''}" ${data}>${text}</button>`
    side.innerHTML = `<h1>弓箭動作檢視（開發用）</h1>
<h2>身體</h2>${btn(S.sex === 'm', 'data-sex="m"', '男')}${btn(S.sex === 'f', 'data-sex="f"', '女（經 hero_retarget 轉接）')}
<h2>看什麼</h2>${btn(S.mode === 'move', 'data-mode="move"', '招式組合')}${btn(S.mode === 'seg', 'data-mode="seg"', '單一片段')}
<div class="list">${S.mode === 'move'
      ? cuts.moves.map((m) => btn(m.id === S.item, `data-item="${m.id}"`, m.name)).join('')
      : Object.entries(cuts.segments).map(([k, s]) => btn(k === S.item, `data-item="${k}"`, `${k}　${s.clip} f${s.f0}–${s.f1}`)).join('')}</div>
<h2>播放（空白鍵播放／暫停，左右鍵逐格）</h2>${btn(S.playing, 'data-act="play"', S.playing ? '暫停' : '播放')}${btn(false, 'data-act="prev"', '上一格')}${btn(false, 'data-act="next"', '下一格')}${btn(false, 'data-act="home"', '回開頭')}
<div><label><input type="checkbox" data-k="loop" ${S.loop ? 'checked' : ''}>整組循環</label><label><input type="checkbox" data-k="bow" ${S.bow ? 'checked' : ''}>暫代弓</label><label><input type="checkbox" data-k="ray" ${S.ray ? 'checked' : ''}>射向線</label></div>
<div>整體倍速 <b class="spd">${S.speed.toFixed(2)}</b><input type="range" min="0.1" max="2" step="0.05" value="${S.speed}" data-k="speed"></div>
<div>循環段重複 <input type="number" min="1" max="9" value="${S.reps}" data-k="reps" style="width:44px"> 次</div>
<div>時間軸<input type="range" min="0" max="${total}" step="0.01" value="${S.g}" data-k="g"></div>
<h2>鏡頭（拖曳旋轉、滾輪遠近）</h2>${Object.keys(VIEWS).map((v) => btn(v === S.view, `data-view="${v}"`, v)).join('')}
<h2>${mv.name}：步驟</h2><ol class="todo" style="color:#1d2228">${bodies.m.steps.map((s) => `<li>${s.seg} 段內 f${s.f0}–${s.f1}（原片 ${s.src} f${s.srcF0}–${s.srcF0 + s.frames}）×${s.speed}${s.hold ? '，循環' : ''}${s.release >= 0 ? `，第 ${s.release} 格放箭` : ''}</li>`).join('')}</ol>
<h2>待修（留給 Astra）</h2><ul class="todo">${(mv.todo || []).map((t) => `<li>${t}</li>`).join('')}</ul>`
  }
  function setSex(sex) {
    bodies[S.sex].root.visible = false
    S.sex = sex
    bodies[S.sex].root.visible = true
    curAct = null
    hideBows()
  }
  function stepFrame(k) {
    S.playing = false
    S.g = Math.max(0, Math.min(total, Math.round(S.g) + k))
    renderPanel()
  }
  side.addEventListener('click', (e) => {
    const t = e.target.closest('button')
    if (!t) return
    const d = t.dataset
    if (d.sex) { setSex(d.sex); renderPanel() }
    if (d.mode) { S.mode = d.mode; S.item = d.mode === 'move' ? cuts.moves[0].id : Object.keys(cuts.segments)[0]; select() }
    if (d.item) { S.item = d.item; select() }
    if (d.view) setView(d.view)
    if (d.act === 'play') { S.playing = !S.playing; renderPanel() }
    if (d.act === 'prev') stepFrame(-1)
    if (d.act === 'next') stepFrame(1)
    if (d.act === 'home') { S.g = 0; renderPanel() }
  })
  side.addEventListener('input', (e) => {
    const k = e.target.dataset.k
    if (!k) return
    if (k === 'loop' || k === 'bow' || k === 'ray') S[k] = e.target.checked
    if (k === 'speed') { S.speed = +e.target.value; $('.spd').textContent = S.speed.toFixed(2) }
    if (k === 'reps') { S.reps = Math.max(1, Math.min(9, +e.target.value || 1)); select() }
    if (k === 'g') { S.g = +e.target.value; S.playing = false }
  })
  win.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type === 'number') return
    if (e.key === ' ') { S.playing = !S.playing; renderPanel(); e.preventDefault() }
    if (e.key === 'ArrowRight') stepFrame(1)
    if (e.key === 'ArrowLeft') stepFrame(-1)
  })

  // ---------- 鏡頭 ----------
  function setView(v) { S.view = v; [cam.yaw, cam.pitch, cam.dist] = VIEWS[v]; renderPanel() }
  let drag = null
  renderer.domElement.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY] })
  win.addEventListener('pointerup', () => { drag = null })
  win.addEventListener('pointermove', (e) => {
    if (!drag) return
    cam.yaw -= (e.clientX - drag[0]) * 0.01
    cam.pitch = Math.max(-0.3, Math.min(1.45, cam.pitch + (e.clientY - drag[1]) * 0.01))
    drag = [e.clientX, e.clientY]
  })
  renderer.domElement.addEventListener('wheel', (e) => { cam.dist = Math.max(0.8, Math.min(8, cam.dist * (e.deltaY > 0 ? 1.1 : 0.9))); e.preventDefault() }, { passive: false })

  // ---------- 主迴圈 ----------
  const hud = $('.hud')
  let last = performance.now(), info = null
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (S.playing && !api.manual) {
      const { p } = locate(S.g)
      S.g += dt * BOW_FPS * p.s.speed * S.speed
      if (S.g > total) {
        if (S.loop) S.g %= total
        else { S.g = total; S.playing = false; renderPanel() }
      }
    }
    if (!api.manual) draw()
    win.requestAnimationFrame(frame)
  }
  function draw() {
    info = pose()
    const w = win.innerWidth, h = win.innerHeight
    if (renderer.domElement.width !== w || renderer.domElement.height !== h) { renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix() }
    const c = Math.cos(cam.pitch)
    camera.position.set(Math.sin(cam.yaw) * c * cam.dist, 0.95 + Math.sin(cam.pitch) * cam.dist, Math.cos(cam.yaw) * c * cam.dist)
    camera.lookAt(0, 0.85, 0)
    renderer.render(scene, camera)
    const { p, local, m } = info, s = p.s, f = Math.round(local)
    hud.innerHTML = `<b>${S.sex === 'm' ? '男身' : '女身'}　${item().name}</b>
步驟 ${p.i + 1}/${plan.length}　${s.seg}　段內第 ${f}/${s.frames} 格（×${s.speed}）
原片 ${s.src} 第 ${s.srcF0 + f} 格${s.release >= 0 && local >= s.release ? '　（已放箭）' : ''}
射向 ${m.drawn ? `<b>${m.yaw.toFixed(1)}°</b>（0＝正前方）　仰角 ${m.pitch.toFixed(1)}°` : '—（沒拉弓）'}
拉距 ${(m.pull * 100).toFixed(1)} cm　錨點距 ${(m.anchor * 100).toFixed(1)} cm
鞋底最低 <b>${(m.sole * 100).toFixed(1)} cm</b>（0＝貼地，負＝陷地）`
    const r = side.querySelector('[data-k="g"]')
    if (r && S.playing) r.value = S.g
  }

  // ---------- 給自動截圖、量測用（window.__bowlab） ----------
  Object.assign(api, {
    set(o = {}) {
      if (o.sex && o.sex !== S.sex) setSex(o.sex)
      if (o.reps) S.reps = o.reps
      if (o.mode || o.item) { S.mode = o.mode || S.mode; S.item = o.item || S.item; select() }
      if (o.view) setView(o.view)
      for (const k of ['bow', 'ray', 'loop', 'speed', 'playing']) if (k in o) S[k] = o[k]
      if ('g' in o) { S.g = o.g; S.playing = false }
      if (o.cam) Object.assign(cam, o.cam)
      renderPanel()
      draw()
      return api.state()
    },
    state: () => ({ sex: S.sex, mode: S.mode, item: S.item, g: S.g, total, step: info && info.p.i, local: info && info.local, m: info && info.m }),
    // 逐格量整段（不畫面），回傳每格 { g, step, local, yaw, pitch, pull, anchor, sole, drawn }
    scan(o) {
      const was = api.manual
      api.manual = true
      api.set(o)
      const out = []
      for (let g = 0; g <= total + 1e-6; g++) {
        S.g = g
        const { p, local, m } = pose()
        out.push({ g, step: p.i, local, ...m })
      }
      api.manual = was
      return out
    },
  })
  bodies[S.sex].root.visible = true
  select()
  api.ready = true
  win.requestAnimationFrame(frame)
}
