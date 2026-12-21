// 測試瀏覽器專用。每段清空戰鬥狀態並放回同一塊空地，輸入走原本的戰鬥函式。
const d = __dbg,
  hz = 60,
  dt = 1 / hz,
  Y = 180
let X = 450
const all = MOBS.slice()
const names = ['combo', 'roll', 'hurt', 'turn', 'pack', 'charge', 'pounce', 'deer', 'gait']
// 遊戲內也有依真實毫秒切片的工作。在每格隨呼叫固定推進 0.1 ms，消除主機負載差異。
const realNow = performance.now.bind(performance)
let clock = performance.now()
const startTime = clock
performance.now = () => {
  clock += 0.1
  return clock
}
let packAudit, id, i, enemy, stats, track, sounds, lastYaw, lastArm
// 僅測顯示層的 CPU 時間。場景與取樣所用的模擬時間不受此計時影響。
if (motion) {
  const layer = motion.wildlife,
    show = layer.show,
    restore = layer.restore
  if (layer.contact) {
    const contact = layer.contact
    layer.contact = (P, root) => {
      if (!stats?.displayMs.length || !MOBS.length) return contact(P, root)
      if (window.pass != null) performance.mark('rcC.' + window.pass + '.' + i)
      const t = realNow()
      contact(P, root)
      stats.displayMs[stats.displayMs.length - 1] += realNow() - t
      if (window.pass != null) performance.mark('rcD.' + window.pass + '.' + i)
    }
  }
  let cost = 0
  layer.restore = () => {
    const t = realNow()
    restore()
    cost = realNow() - t
  }
  layer.show = (mobs, player, dt, floor, cell) => {
    if (window.pass != null && mobs.length) performance.mark('rcS.' + window.pass + '.' + i)
    const t = realNow()
    show(mobs, player, dt, floor, cell)
    if (stats && mobs.length) stats.displayMs.push(cost + realNow() - t)
    if (window.pass != null && mobs.length) performance.mark('rcE.' + window.pass + '.' + i)
  }
}
const arm = heroRoot.getObjectByName('mixamorigRightArm')
const body = heroRoot.getObjectByName('Mesh_0')
const sample = new THREE.Vector3()
const active = []
// 與播放器獨立，直接取蒙皮頂點。統計連續兩格都在 2 cm 內的同一點。
function probe(group, skin, human) {
  const { position, skinWeight, skinIndex } = skin.geometry.attributes
  const { bones, boneInverses } = skin.skeleton
  const matrices = bones.map(() => new THREE.Matrix4())
  const parts = []
  const idx = skinIndex.array,
    w = skinWeight.array
  for (let i = 0; i < position.count; i++) {
    const k = 4 * i
    let b = k
    for (let j = k + 1; j < k + 4; j++) if (w[j] > w[b]) b = j
    const foot = /Foot|Toe/.test(bones[idx[b]].name)
    parts.push({
      foot,
      torso:
        human && window.bladeProbe && /Spine|Neck|Head/.test(bones[idx[b]].name) ? new THREE.Vector3() : null,
      k,
      v: new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix),
      x: 0,
      z: 0,
      h: Infinity,
    })
  }
  // 用劍根到尖端的有限線段逐三角面測試。主權重屬於軀幹、頸部或頭部才列入。
  const triangles = []
  const ray = new THREE.Ray(),
    point = new THREE.Vector3()
  if (human && window.bladeProbe) {
    const indices = skin.geometry.index?.array
    for (let k = 0; k < (indices?.length ?? position.count); k += 3) {
      const a = parts[indices?.[k] ?? k].torso
      const b = parts[indices?.[k + 1] ?? k + 1].torso
      const c = parts[indices?.[k + 2] ?? k + 2].torso
      if (a && b && c) triangles.push(a, b, c)
    }
    if (!triangles.length) throw Error('無軀幹三角面可測')
  }
  const v = new THREE.Vector3(),
    world = new THREE.Matrix4()
  return (moving, full) => {
    group.updateMatrixWorld(true)
    world.multiplyMatrices(skin.matrixWorld, skin.bindMatrixInverse)
    bones.forEach((b, i) => matrices[i].multiplyMatrices(world, b.matrixWorld).multiply(boneInverses[i]))
    let sum = 0,
      n = 0,
      min = Infinity
    for (const s of parts) {
      if (!full && !s.foot) continue
      v.setScalar(0)
      let weight = 0
      for (let j = s.k; j < s.k + 4; j++)
        if (w[j]) {
          v.addScaledVector(sample.copy(s.v).applyMatrix4(matrices[idx[j]]), w[j])
          weight += w[j]
        }
      v.divideScalar(weight)
      s.torso?.copy(v)
      const h = v.y - soleGround(v.x, v.z)
      min = Math.min(h, min)
      if (moving && s.foot && h <= 0.02 && s.h <= 0.02) {
        sum += Math.hypot(v.x - s.x, v.z - s.z)
        n++
      }
      s.x = v.x
      s.z = v.z
      s.h = moving ? h : Infinity
    }
    if (full && triangles.length) {
      const sword = CB.sword
      if (!sword || sword.userData.pick) throw Error('測試角色未持劍')
      sword.updateWorldMatrix(true, false)
      ray.origin.set(0, sword.userData.baseY, 0).applyMatrix4(sword.matrixWorld)
      ray.direction.set(0, sword.userData.tipY, 0).applyMatrix4(sword.matrixWorld).sub(ray.origin)
      const length = ray.direction.length()
      if (!(length > 0.1)) throw Error('劍長無效')
      ray.direction.normalize()
      stats.bladeFrames++
      if (CB.dodge?.kind === 'roll') {
        let low = Infinity
        for (let j = 0; j <= 10; j++) {
          ray.at((length * j) / 10, point)
          low = Math.min(low, point.y - soleGround(point.x, point.z))
        }
        stats.rollSword.push([i, low * 1000])
      }
      if (heroCur === 'MH_A1') {
        const tip = hero.worldToLocal(v.set(0, sword.userData.tipY, 0).applyMatrix4(sword.matrixWorld))
        stats.firstCut.push([i, tip.x, tip.y, tip.z])
      }
      for (let k = 0; k < triangles.length; k += 3) {
        if (
          ray.intersectTriangle(triangles[k], triangles[k + 1], triangles[k + 2], false, point) &&
          point.distanceTo(ray.origin) <= length
        ) {
          stats.bladeHits.push([i, heroCur, bladeState.p])
          break
        }
      }
    }
    const out = human ? stats.hero : stats.mob
    if (n) {
      out.slip.push((sum / n) * 1000)
      out.slipAt.push(i)
    }
    if (full) out.depth.push(Math.max(0, -min * 1000))
  }
}
const measureHero = probe(hero, body, true)
function place(m, dx, dy) {
  const x = X + dx,
    y = Y + dy
  Object.assign(m, {
    X: x,
    Y: y,
    hx: x,
    hy: y,
    px: x,
    py: y,
    y: gridH(x, y),
    head: Math.atan2(-dx, -dy),
    v1: 0,
    va: 0,
    hide: false,
    st: 'idle',
    t: 20,
    uT: 1,
    net: null,
  })
  m.g.visible = true
  const c = m.cb
  Object.assign(c, {
    hp: c.max,
    st: 'chase',
    t: 0,
    cd: 0.65,
    agg: true,
    immune: 0,
    rcP: 0,
    rcV: 0,
    vy: 0,
    vx: 0,
    lift: 0,
    lp: 0,
    sink: 0,
    hitDone: false,
    returning: false,
    mcd: {},
    route: null,
    force: null,
    guard: false,
    posed: false,
  })
  hideTel(m)
  mobAnim(m, c.idle, 0.1)
  return m
}
function add(sp, x, y) {
  const m = all
    .filter((o) => o.sp === sp && !MOBS.includes(o))
    .at(id === 'charge' ? -1 : id === 'hurt' ? 1 : 0)
  MOBS.push(m)
  active.push(probe(m.g, m.g.getObjectByProperty('isSkinnedMesh', true), false))
  return place(m, x, y)
}
function reset(sceneId) {
  packAudit = null
  id = sceneId
  i = 0
  // 實景的兩條長直線東移六公尺，避開會遮腳的矮灌木。
  X = window.field && (id === 'turn' || id === 'roll') ? 456 : 450
  window.reseed(7014 + names.indexOf(id))
  active.length = 0
  for (const m of all) {
    m.g.visible = false
    if (m.cb) hideTel(m)
  }
  window.RC_MODAL = false
  CB.dead = false
  reviveBox.close()
  MOBS.length = 0
  PACK = PACK_NEXT = null
  PACK_T = PACK_WAIT = 0
  Object.assign(CB, {
    hp: D.maxHp,
    mp: D.maxMp,
    st: D.maxSt,
    engagedT: 0,
    atk: null,
    cast: null,
    charge: null,
    dodge: null,
    guardHeld: false,
    guard: false,
    blkT: 0,
    stun: 0,
    combo: 0,
    comboT: 0,
    queued: null,
    hurt: null,
    hs: 0,
    shake: 0,
    iframe: 0,
    dodgeI: 0,
    kx: 0,
    ky: 0,
    lock: null,
    target: null,
    visYaw: 0,
    counter: 0,
    dashWin: 0,
    hop: 0,
  })
  CB.log.length = 0
  CB.kick.setScalar(0)
  Object.assign(bladeState, { dir: 0, p: 0, idle: 0, request: '', drawCue: '' })
  for (const k of Object.keys(keys)) keys[k] = false
  teleport(X, Y)
  cam.yaw = P.head = 0
  heroMix.stopAllAction()
  heroCur = ''
  heroPlay('Idle')
  for (let k = 0; k < 35; k++) d.frame(1, dt)
  enemy = null
  if (id === 'combo' || id === 'hurt') {
    enemy = add('boar', 0, 2.15)
    enemy.cb.st = 'stag'
    enemy.cb.stagD = 15
    enemy.cb.immune = 1.8
  }
  if (id === 'gait') {
    enemy = add('wolf', -2.8, 3.5)
    enemy.cb.agg = false
    enemy.cb.hostile = false
    enemy.cb.aggro = 0
    enemy.cb.st = 'roam'
    enemy.head = Math.PI / 2
    enemy.t = 20
  }
  if (id === 'pack') {
    enemy = add('wolf', 0, 6)
    add('wolf', -4, 3)
    add('wolf', 4, 3)
  }
  if (id === 'charge' || id === 'pounce') {
    enemy = add(id === 'charge' ? 'boar' : 'lynx', 0, 8)
    enemy.cb.force = [id === 'charge' ? 'boar_charge' : 'tiger_pounce']
  }
  if (id === 'deer') {
    enemy = add('deer', 0, 2)
    enemy.head = 0
    enemy.cb.cd = 0
  }
  stats = {
    displayMs: [],
    rollSword: [],
    firstCut: [],
    bladeFrames: 0,
    bladeHits: [],
    hero: { slip: [], slipAt: [], depth: [] },
    mob: { slip: [], slipAt: [], depth: [] },
    pose: [],
    yaw: [],
    arm: [],
    holds: [],
    actions: [],
    moves: [],
    camera: [],
  }
  track = []
  sounds = []
  lastYaw = undefined
  lastArm = arm.quaternion.clone()
}
// 固定時間的錄影只記錄送到音效系統的事件。音檔另以遊戲 cue 表混音。
RCA = {
  ready: true,
  play(event, volume = 1, rate = 1) {
    if (sounds) sounds.push([i, event, volume, rate])
    return true
  },
  stop() {},
  focus() {},
  tick() {},
  startMusic() {},
}
const has = (a, b) => i >= a && i < b
function input() {
  if (id === 'gait') {
    if (i === 78 || i === 198) {
      Object.assign(enemy, {
        t: 12,
        st: 'walk',
        v: i === 78 ? 1.7 : 6.5,
        tx: X + (i === 78 ? 3.4 : -14),
        ty: Y + (i === 78 ? 3.5 : 1),
        back: 0,
        wblk: 0,
      })
      fade(enemy, enemy.spec.clips[1])
    }
  }
  if (id === 'combo') {
    if ([25, 68, 94, 198, 244, 274].includes(i)) tryAttack()
    if (i === 362) tryHeavy()
    if (i === 409) releaseHeavy()
  }
  if (id === 'roll') {
    keys.forward = has(15, 57) || has(157, 201) || has(302, 339) || has(451, 492)
    if ([37, 180, 322, 476].includes(i)) tryDodge()
    if (i === 363) tryAttack()
    if (i === 104 || i === 254 || i === 405) cam.yaw += Math.PI
  }
  if (id === 'hurt') {
    if (i === 142 || i === 277) cbPress('block')
    if (i === 240 || i === 335) cbPress('unblock')
    if ([55, 198, 282, 394, 508].includes(i)) hurtHero(9, enemy, i === 394)
  }
  if (id === 'turn') {
    keys.forward = has(20, 115) || has(156, 252) || has(311, 385) || has(410, 475)
    keys.sprint = has(65, 105) || has(168, 207)
    if ([81, 146, 232, 297, 397, 495, 548].includes(i)) cam.yaw += Math.PI * 0.96
  }
  if (id === 'deer' && i === 300) {
    place(enemy, 0, 5)
    enemy.cb.hp = Math.floor(enemy.cb.max * 0.5)
    enemy.cb.cd = 0
  }
  if (id === 'pounce' && (i === 180 || i === 360)) {
    place(enemy, 0, 8)
    enemy.cb.force = ['tiger_pounce']
  }
  if (id === 'pounce') {
    if ([85, 267, 448].includes(i)) {
      keys.right = true
      tryDodge()
      keys.right = false
    }
    if (i === 179 || i === 359) {
      teleport(X, Y)
      P.head = 0
    }
  }
  if (id === 'pack' || id === 'charge') {
    if (i === 185 || i === 418) cbPress('block')
    if (i === 248 || (i === 471 && id !== 'pack')) cbPress('unblock')
    if (i === 332) tryAttack()
    if (i === 20 && id === 'pack') cbPress('block')
    if (i === 125 && id === 'pack') cbPress('unblock')
  }
}
function tick(timing) {
  clock = startTime + ((names.indexOf(id) * 700 + i) * 1000) / hz
  window.reseed(7014000 + i)
  const h = CB.hs
  input()
  compose()
  // 固定兩次取時，保持與錄影基準的計時呼叫順序相同。
  performance.now()
  d.frame(1, dt)
  performance.now()
  if (id === 'pack' && !timing) {
    if (!packAudit) {
      packAudit = auditPack()
      stats.gaps = packAudit.rows
    }
    packAudit.check()
  }
  stats.camera.push(camera.position.distanceTo(E(...view.p)) * 1000)
  const c = enemy?.cb
  const yaw = hero.rotation.y
  if (lastYaw !== undefined) stats.yaw.push((Math.abs(ang(yaw - lastYaw)) * hz * 180) / Math.PI)
  lastYaw = yaw
  stats.arm.push((lastArm.angleTo(arm.quaternion) * hz * 180) / Math.PI)
  lastArm.copy(arm.quaternion)
  if (CB.hs > h + 1e-7) stats.holds.push([i, CB.hs * 1000])
  if (stats.actions.at(-1)?.[1] !== heroCur) stats.actions.push([i, heroCur])
  if (c && stats.moves.at(-1)?.[1] !== c.st) stats.moves.push([i, c.st, c.mv])
  track.push([
    P.X,
    P.Y,
    P.head,
    CB.hp,
    CB.st,
    CB.hs,
    CB.dodgeI,
    CB.atk?.t,
    ...MOBS.flatMap((m) => [m.X, m.Y, m.head, m.cb.hp, m.cb.st, m.cb.t]),
  ])
  // 每格記錄所有個體。用顯示骨架看是否停住，用實際狀態窗算雙攻與等待。
  stats.pose.push(
    MOBS.map((m) => {
      const c = m.cb,
        node = m.g.getObjectByName('head')
      m.g.updateMatrixWorld(true)
      const head = node?.getWorldPosition(new THREE.Vector3()).sub(m.g.position)
      if (head) head.y += m.g.position.y - m.y
      return [
        c.st,
        c.mv,
        m.head,
        m.va || 0,
        head?.x,
        head?.y,
        head?.z,
        m.g.rotation.y,
        c.v2Feint || 0,
        c.v2Dmg ?? 1,
        c.hitDone ? 1 : 0,
        m.g.children[0].rotation.z,
        m.g.getObjectByProperty('isSkinnedMesh', true)?.morphTargetInfluences?.[0] ?? null,
      ]
    }),
  )
  // 獨立計時模式略過昂貴的逐頂點驗收，仍記錄同一批戰鬥與骨架事件。
  if (!timing) {
    measureHero(keys.forward && !CB.dodge && !CB.atk, true)
    for (let j = 0; j < active.length; j++) {
      const m = MOBS[j]
      active[j]((m.cb.st === 'chase' || id === 'gait') && m.va > 0.3, true)
    }
  }
  i++
}
// 攝影棚沿用地圖高度與三角形切線。只畫受測角色、預警和特效，地面每格一公尺。
const stageScene = window.field ? scene : new THREE.Scene()
if (!window.field) {
  stageScene.background = new THREE.Color(0x263743)
  stageScene.fog = new THREE.FogExp2(0x25343f, 0.055)
  const geo = new THREE.PlaneGeometry(100, 100, 40, 40)
  geo.rotateX(-Math.PI / 2)
  geo.translate(X - 600, 0, 550 - Y)
  const pos = geo.attributes.position
  for (let j = 0; j < pos.count; j++) pos.setY(j, soleGround(pos.getX(j), pos.getZ(j)))
  geo.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({ color: 0x394650, roughness: 0.95 })
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader =
      'varying vec3 wp;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=position;')
    sh.fragmentShader =
      'varying vec3 wp;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `
    vec2 pt=wp.xz-vec2(-150.,370.);
    vec2 lin=abs(fract(pt-.5)-.5)/max(fwidth(pt),vec2(.001));
    float grid=1.-min(min(lin.x,lin.y),1.);
    float speck=fract(sin(dot(floor(pt*100.),vec2(12.9898,78.233)))*43758.545);
    diffuseColor.rgb*=.98+.055*speck+.16*grid;
    float r=length(pt);
    float ring=abs(r-3.);
    float ticks=step(.87,fract(atan(pt.y,pt.x)*19.0986));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.66,.56,.37),.48*(1.-smoothstep(.009,.018,ring))+.3*ticks*(1.-smoothstep(.06,.07,ring)));
  `,
      )
  }
  const deck = new THREE.Mesh(geo, mat)
  deck.receiveShadow = true
  const key = new THREE.DirectionalLight(0xffedce, 1.15),
    rim = new THREE.DirectionalLight(0xa1d6ff, 0.74)
  rim.position.set(-5, 3, -4)
  key.castShadow = true
  key.shadow.mapSize.set(512, 512)
  Object.assign(key.shadow.camera, { left: -6, right: 6, bottom: -6, top: 6, near: 0.2, far: 32 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00035
  key.shadow.normalBias = 0.012
  stageScene.add(deck, key, key.target, rim, new THREE.HemisphereLight(0xe1f2ff, 0xd3a780, 0.78))
  const objects = [
    hero,
    trail,
    sparks,
    skillFX.group,
    ...scene.children.filter((o) => o.geometry?.attributes?.tint && o.material?.isShaderMaterial),
    ...FL.map((f) => f.s),
    ...DUST.map((f) => f.s),
    ...RINGS.map((f) => f.m),
  ]
  for (const m of all) if (m.cb) objects.push(m.g, ...Object.values(m.cb.tel))
  for (const obj of objects) stageScene.add(obj)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.BasicShadowMap
  window.keyLight = key
}
renderer.setPixelRatio(1)
renderer.setSize(640, 512, false)
if (window.field) camera.far = 90
camera.aspect = 640 / 512
camera.fov = 38
camera.updateProjectionMatrix()
FOV0 = 38
const view = { p: [0, 0, 0], t: [0, 0, 0] }
let focusX, focusY, distance
function compose() {
  const solo = id === 'roll' || id === 'turn' || id === 'hurt',
    wide = id === 'pack',
    follow = id === 'deer' || id === 'gait'
  const tx = solo ? P.X : follow ? enemy.X : (P.X + enemy.X) * 0.5
  const ty = solo ? P.Y : follow ? enemy.Y : (P.Y + enemy.Y) * 0.5
  const len = solo || follow ? 0 : Math.hypot(P.X - enemy.X, P.Y - enemy.Y)
  const target = wide
    ? 10
    : solo
      ? 4.25
      : follow
        ? id === 'gait'
          ? 7
          : 5.15
        : Math.max(5.5, 2.9 + len * 1.32)
  if (!i) {
    focusX = tx
    focusY = ty
    distance = target
  }
  focusX += (tx - focusX) * 0.23
  focusY += (ty - focusY) * 0.23
  distance += (target - distance) * 0.057
  const a = wide ? -0.22 : id === 'pounce' ? -1.05 : solo ? -1.98 : -1.34,
    h = wide
      ? 0.89
      : id === 'pounce'
        ? 0.62
        : solo
          ? window.field
            ? 0.44
            : 0.34
          : window.field
            ? 0.47
            : 0.38
  if (id === 'pounce') {
    distance = Math.max(13.9, distance)
    focusX = X + 1.3
    focusY = Y + 1.2
  }
  if (wide) {
    focusX = X
    focusY = Y + 0.6
    distance = 13.6
  }
  view.t = [focusX, focusY, soleGround(focusX - 600, 550 - focusY) + (follow ? 0.7 : 0.91)]
  view.p = [
    focusX - Math.sin(a) * distance * Math.cos(h),
    focusY - Math.cos(a) * distance * Math.cos(h),
    view.t[2] + Math.sin(h) * distance,
  ]
  d.shot = view
  const key = window.keyLight
  if (key) key.target.position.copy(E(...view.t))
  if (key) key.position.copy(key.target.position).add(new THREE.Vector3(-6, 11, 5))
}
const detail = camera.clone()
function closeup() {
  const solo = id === 'turn' || id === 'roll' || id === 'hurt'
  const group = id === 'pack'
  const cat = id === 'pounce'
  const chase = cat || id === 'charge' || id === 'deer' || id === 'gait'
  const x = group ? X : chase ? enemy.X : P.X
  const y = group ? Y : chase ? enemy.Y : P.Y
  const h = solo ? 0.9 : group ? 0.73 : cat ? 1.32 + (enemy.cb.lift || 0) * 0.68 : chase ? 0.67 : 0.93
  const z = soleGround(x - 600, 550 - y) + h
  const a = group ? -0.38 : solo ? 1.58 : id === 'gait' ? 2.85 : cat ? -1.68 : -1.25
  const d = group ? 9.2 : solo ? 3.18 : cat ? 8.05 : id === 'gait' ? 5.1 : chase ? 4.15 : 3.75
  const pitch = group ? 0.72 : cat ? 0.56 : 0.51
  detail.position.copy(
    E(x - Math.sin(a) * d * Math.cos(pitch), y - Math.cos(a) * d * Math.cos(pitch), z + Math.sin(pitch) * d),
  )
  detail.lookAt(E(x, y, z))
  return render(detail)
}
function render(lens = camera) {
  renderer.render(stageScene, lens)
  if (i === 1)
    console.log(
      '繪製',
      id,
      JSON.stringify(renderer.info.render),
      renderer.domElement.width,
      renderer.domElement.height,
    )
  return renderer.domElement.toDataURL('image/jpeg', 0.95).split(',')[1]
}
window.begin = reset
window.advance = (end, mode) => {
  const pictures = []
  while (i < end) {
    const show =
      mode === 'film' || mode === 'direct'
        ? i % 2 === 0
        : mode === 'proof' &&
          [
            12, 66, 95, 100, 101, 102, 103, 104, 108, 140, 141, 142, 143, 144, 145, 146, 153, 246, 390, 501,
            535,
          ].includes(i)
    tick(mode === 'timing')
    if (show) pictures.push([(i - 1) / 2, render()])
    if (mode === 'direct' || (mode === 'proof' && show)) pictures.push([i - 1, closeup(), true])
  }
  return { pictures, result: i === 600 ? { stats, track, sounds } : null }
}

// 額外技能回歸只在獨立瀏覽器內執行。借用連段的目標，每招重置，讓正常拔劍佇列接手。
window.checkSkills = () => {
  const result = {}
  GROW.sk = SK_KEYS.slice()
  for (const name of SK_KEYS) {
    reset('combo')
    CB.gcd = 0
    CB.skCd[name] = 0
    const rows = []
    let start, impact
    for (i = 0; i < 150; i++) {
      clock = startTime + ((SK_KEYS.indexOf(name) * 200 + i) * 1000) / hz
      window.reseed(7014000 + i)
      if (!i && !trySkill(name)) throw Error('無法施放 ' + name)
      const hp = enemy.cb.hp
      d.frame(1, dt)
      if (CB.cast?.id === name) start ??= i
      if (hp !== enemy.cb.hp) impact ??= i
      const values = [
        P.X,
        P.Y,
        P.head,
        CB.hp,
        CB.mp,
        CB.st,
        CB.hs,
        CB.skCd[name],
        CB.gcd,
        CB.cast?.t ?? -1,
        CB.cast?.hitN ?? -1,
        enemy.X,
        enemy.Y,
        enemy.cb.hp,
      ]
      if (!values.every(Number.isFinite)) throw Error('戰鬥數值無效 ' + name)
      hero.updateMatrixWorld(true)
      if (!body.skeleton.bones.every((b) => b.matrixWorld.elements.every(Number.isFinite)))
        throw Error('骨架矩陣無效 ' + name)
      rows.push([...values, heroCur])
    }
    if (start == null || impact == null || CB.cast) throw Error('未完成施放和命中 ' + name)
    result[name] = { start, impact, rows }
  }
  return result
}

// 同一套輸入、不同出生角度，額外檢查不擋、照腳本擋及持續防禦。
// 不補血。若倒地，分開記錄存活時間，避免只看封頂傷害。
// 另算顯示後的世界座標，不讀解算器或它的取樣表。每格同類只記一次最深值。
// 八條軸投影整隻狼的全部頂點，凸包有重疊不一定真的穿模，分離則足以排除互穿。
function auditPack() {
  const axes = Array.from({ length: 8 }, (_, j) => [Math.cos((j * Math.PI) / 8), Math.sin((j * Math.PI) / 8)])
  const limit = () => new Float64Array(16)
  const player = limit()
  const upper = ['Hips', 'Spine2', 'Head', 'HeadTop_End'].map((s) =>
    heroRoot.getObjectByName('mixamorig' + s),
  )
  function addPoint(bounds, x, z, r) {
    for (let j = 0; j < 8; j++) {
      const d = x * axes[j][0] + z * axes[j][1]
      if (d + r > bounds[j]) bounds[j] = d + r
      if (r - d > bounds[j + 8]) bounds[j + 8] = r - d
    }
  }
  function margin(a, b) {
    let gap = -Infinity
    for (let j = 0; j < 8; j++) gap = Math.max(gap, -a[j] - b[j + 8], -a[j + 8] - b[j])
    return gap
  }
  const wolves = MOBS.map((m) => {
    const skin = m.g.getObjectByProperty('isSkinnedMesh', true)
    const { bones, boneInverses } = skin.skeleton
    const { position, skinWeight, skinIndex } = skin.geometry.attributes
    const matrices = bones.map(() => new THREE.Matrix4())
    const points = Array.from({ length: position.count }, (_, j) =>
      new THREE.Vector3().fromBufferAttribute(position, j).applyMatrix4(skin.bindMatrix),
    )
    const probes = ['head', 'jaw', 'chest'].map((s) => m.g.getObjectByName(s))
    return {
      m,
      skin,
      bones,
      boneInverses,
      matrices,
      points,
      ears: null,
      w: skinWeight.array,
      idx: skinIndex.array,
      probes,
      bounds: limit(),
    }
  })
  const v = new THREE.Vector3(),
    u = new THREE.Vector3(),
    world = new THREE.Matrix4()
  const rows = []
  return {
    rows,
    check() {
      hero.updateMatrixWorld(true)
      const x = P.X - 600,
        z = 550 - P.Y
      player.fill(-Infinity)
      addPoint(player, x, z, HERO_R)
      for (const node of upper) {
        v.setFromMatrixPosition(node.matrixWorld)
        addPoint(player, v.x, v.z, 0.28)
      }
      let head = Infinity,
        chest = Infinity,
        mesh = Infinity,
        heroGap = Infinity,
        pairGap = Infinity
      // 半徑按標準灰狼尺寸定義。沿主角膠囊的垂直軸截到兩端圓心。
      function distance(p, r) {
        const h = p.y - P.y
        return Math.hypot(p.x - x, p.z - z, h - Math.max(HERO_R, Math.min(1.45, h))) - HERO_R - r
      }
      for (const a of wolves) {
        a.m.g.updateMatrixWorld(true)
        const scale = a.m.g.scale.x / 1.52
        head = Math.min(
          head,
          distance(v.setFromMatrixPosition(a.probes[0].matrixWorld), 0.26 * scale),
          distance(v.setFromMatrixPosition(a.probes[1].matrixWorld), 0.16 * scale),
        )
        chest = Math.min(chest, distance(v.setFromMatrixPosition(a.probes[2].matrixWorld), 0.34 * scale))
        world.multiplyMatrices(a.skin.matrixWorld, a.skin.bindMatrixInverse)
        a.bones.forEach((b, j) =>
          a.matrices[j].multiplyMatrices(world, b.matrixWorld).multiply(a.boneInverses[j]),
        )
        // 耳尖使用相對形變。顯示層可能在第一格才建立形變資料。
        const morph = a.skin.geometry.morphAttributes.position
        if (morph && !a.ears) {
          a.ears = []
          for (let j = 0; j < a.points.length; j++)
            for (let k = 0; k < morph.length; k++) {
              u.fromBufferAttribute(morph[k], j)
              if (!u.lengthSq()) continue
              const rest = a.points[j].clone()
              const delta = u.applyMatrix3(new THREE.Matrix3().setFromMatrix4(a.skin.bindMatrix)).clone()
              a.ears.push({ j, k, rest, delta })
            }
        }
        if (a.ears)
          for (const { j, k, rest, delta } of a.ears)
            a.points[j].copy(rest).addScaledVector(delta, a.skin.morphTargetInfluences[k])
        a.bounds.fill(-Infinity)
        for (let j = 0; j < a.points.length; j++) {
          v.setScalar(0)
          let sum = 0
          for (let k = 4 * j; k < 4 * j + 4; k++)
            if (a.w[k]) {
              v.addScaledVector(u.copy(a.points[j]).applyMatrix4(a.matrices[a.idx[k]]), a.w[k])
              sum += a.w[k]
            }
          v.divideScalar(sum)
          addPoint(a.bounds, v.x, v.z, 0)
          if (Math.abs(v.x - x) < 1 && Math.abs(v.z - z) < 1) mesh = Math.min(mesh, distance(v, 0))
        }
        heroGap = Math.min(heroGap, margin(player, a.bounds))
      }
      for (let j = 1; j < wolves.length; j++)
        for (let k = 0; k < j; k++) pairGap = Math.min(pairGap, margin(wolves[j].bounds, wolves[k].bounds))
      const gaps = [head, chest, mesh, heroGap, pairGap]
      if (!gaps.every((n, j) => Number.isFinite(n) || (j === 2 && n === Infinity)))
        throw Error('狼群距離無效')
      rows.push(gaps.map((n) => (n === Infinity ? null : +(n * 1000).toFixed(4))))
    },
  }
}

window.packTrial = (n, k, kind) => {
  reset('pack')
  if (n < 3) {
    MOBS.pop().g.visible = false
    active.pop()
  }
  if (n > 3) add('wolf', 0, -5)
  for (let j = 0; j < n; j++) {
    const m = MOBS[j],
      h = [0, -0.97, 0.97, Math.PI][j] + k * 0.31,
      r = (j ? 5 : 6) - k * 0.13
    place(m, Math.sin(h) * r, Math.cos(h) * r)
    Object.assign(m.cb, { waitT: 0, v2Time: 0, v2Feint: 0, v2Dmg: 1, aimTime: 0, jam: 0, searchT: 0 })
  }
  let peak = 0,
    double = 0,
    attack = 0,
    start = 0,
    guard = 0,
    stuck = 0,
    damage = 0,
    actual = 0,
    death = null
  const audit = auditPack()
  const still = MOBS.map(() => 0),
    prev = MOBS.map(() => null),
    opens = [],
    hits = []
  for (i = 0; i < 600; i++) {
    // 固定試驗時鐘原點。若沿用進場時刻，0.1 ms 的浮點累加會讓
    // 2 ms 工作切片在 65536 ms 前後分別跑 21 或 20 次，改變接近的那一步。
    clock = 65536 + ((k * 1000 + i) * 1000) / hz
    window.reseed(7014000 + 137 * k + i)
    if (kind === 1) input()
    if (kind === 2 && !i) cbPress('block')
    const hp = CB.hp
    d.frame(1, dt)
    audit.check()
    if (CB.hp < hp) {
      damage += hp - CB.hp
      hits.push([i, hp - CB.hp])
      actual++
    }
    if (CB.dead) {
      death = i
      break
    }
    let count = 0,
      swipes = 0
    for (let j = 0; j < n; j++) {
      const m = MOBS[j],
        c = m.cb
      if (c.st === 'wind' && prev[j] !== 'wind') {
        start++
        opens.push([i, j, c.mv])
      }
      prev[j] = c.st
      if (c.st === 'wind' || c.st === 'strike') count++
      if (c.st === 'strike') swipes++
      still[j] = c.st === 'chase' && m.va < 0.15 ? still[j] + 1 : 0
      stuck = Math.max(stuck, still[j])
    }
    peak = Math.max(peak, count)
    if (count >= 2) double++
    if (swipes >= 2) attack++
  }
  return {
    gaps: audit.rows,
    n,
    k,
    kind,
    peak,
    double,
    attack,
    start,
    stuck,
    damage,
    actual,
    death,
    opens,
    hits,
  }
}
