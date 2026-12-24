// 離線舞台：把正式地圖 index.html 與 combat.js 的野獸段落原封不動搬來，配真正的模型、片段與動作模組，
// 不開瀏覽器就能逐格量姿勢。只換掉碰撞、特效、聲音與介面（一律當成沒有東西），動作路徑和遊戲相同。
// 近景（35 公尺內的修正播放器）與遠景（舊播放器）都可以量。
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const require = createRequire(import.meta.url)
const url = (p) => new URL(p, import.meta.url)
const text = (p) => readFileSync(url('../../../' + p), 'utf8')
const json = (p) => JSON.parse(text(p))
const T = (globalThis.THREE = require(process.env.THREE || 'three'))
globalThis.window ??= globalThis
globalThis.matchMedia ??= () => ({ matches: false })
for (const f of ['loaders/GLTFLoader.js', 'utils/SkeletonUtils.js'])
  require(process.env.THREE ? process.env.THREE + '/examples/js/' + f : 'three/examples/js/' + f)
const decoder = require(url('../../../cc/meshopt_decoder.js').pathname)
export { T as THREE }

const page = text('index.html'),
  originalFight = text('dev/combat/combat.js')
const cut = (src, a, b) => {
  const i = src.indexOf(a),
    j = src.indexOf(b, i + a.length)
  assert.ok(i >= 0 && j > i, a)
  return src.slice(i, j)
}
const line = (src, a) => cut(src, a, '\n')

async function gltf(sp) {
  const j = json('g/' + sp + '.json')
  for (const b of j.buffers)
    if (b.uri && !b.uri.startsWith('data:'))
      b.uri = 'data:application/octet-stream;base64,' + readFileSync(url('../../../g/' + b.uri)).toString('base64')
  for (const k of ['images', 'textures', 'materials']) delete j[k]
  for (const m of j.meshes) for (const p of m.primitives) delete p.material
  return new Promise((ok, no) => new T.GLTFLoader().setMeshoptDecoder(decoder).parse(JSON.stringify(j), '', ok, no))
}

// ground(x,z)：渲染座標的地面高度
// fight＝連選招、瞄準也用正式的（多隻實戰），否則由測試用 cb.force 指定招式
// crowd＝身體碰撞、互相讓位（mobSep）與畫面分離（wildlife.contact）也用正式的；多隻圍攻一定要開，不然量不到牠們互相推擠
export async function stage({ ground = () => 0, motion = true, fight: real = false, crowd = false, separation = false, fightSource = originalFight } = {}) {
  const fight=fightSource
  await decoder.ready
  const mod = (n) => import('../../animation/' + n + '.mjs')
  const [R, L, Pn, S, MM, V2, deer, HO, FC, SH] = await Promise.all(
    ['wolf_rig', 'locomotion', 'pounce', 'species', 'mob_motion', 'motion_v2', 'deer', 'handoff', 'fall_clip', 'show'].map(mod),
  )
  // 舊版沒有片段平滑模組時照原樣播，才能拿同一支舞台比新舊
  const CV = await mod('curve').catch(() => null),
    fine = (c) => (CV ? CV.smoothClip(T, c) : c)
  const P = { X: 0, Y: 0, y: 0, head: 0 },
    CB = { hp: 1e9, shake: 0 },
    MOBS = [],
    hits = [],
    falls = []
  const none = () => {}
  const env = {
    THREE: T, window: { RC_SAFE: false }, P, CB, MOBS, capyHerds: new Map(), R: 8,
    location: { search: '' }, console, motion: motion ? V2.motionV2(T) : null,
    COLS: new Map(), CVG: new Map(), CVS: 16, CELL: 8, gridH: (X, Y) => ground(X - 600, 550 - Y), walkTop: (X, Y) => ground(X - 600, 550 - Y),
    soleGround: ground, slopeAt: () => 0, waterAt: () => -99,
    skillFX: { feedback: (k) => k === 'fall' && falls.push(MOBS[0].cb.t) }, dmgLayer: { appendChild: none },
    document: { createElement: () => ({ hidden: true }) },
    makeTel: () => ({ visible: false, position: new T.Vector3(), rotation: {}, userData: {}, material: { uniforms: { uF: {}, uA: {} } } }),
    hit: (m) => hits.push(m),
  }
  env.makeTel2 = env.warningMesh = env.makeTel
  if (separation) {
    P.onG = true
    env.heroFloor = env.gridH
    env.tryMove = (x, y) => { P.X=x; P.Y=y; return true }
  }
  const scope = new Proxy(env, {
    has: () => true,
    get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : k in globalThis ? globalThis[k] : none),
    set: (o, k, v) => ((o[k] = v), true),
  })
  const code = [
    line(page, 'const L=(a,b,t)'), line(page, 'const CL='), line(page, 'const E='),
    'const ' + cut(page, 'SPEC={boar:', '\n/* 12-21 岩羊改成野外'),
    cut(page, 'function skipBareBones(', '// 12-14 灰狼新動作'),
    cut(page, 'let mobFloor;', 'async function wolfModInit('),
    cut(page, 'function wolfRigMake(', '// 主線 01～04 目標'),
    cut(page, 'function restLook(', '// ===================== Meshy 模型'),
    line(fight, 'const AI={'), cut(fight, 'const WHIFF=', '// ---------- 小工具'), line(fight, 'const ang='), line(fight, 'function shortMove('),
    cut(fight, 'let PACK=null', '// 用挑選時的等待秒數'), line(fight, 'const _hp='),
    cut(fight, 'function packReady(', '// 直線追擊與出招共用'),
    cut(fight, '// 共用 chase 網路狀態', 'function mobHits('),
    separation ? cut(fight,'function heroGapAt(', '// 12-14 Codex #4') +
      (fight.includes('function beginYield(')?'':'function beginYield(){}') :
      // 真實選招必須經過正式戰鬥時鐘，否則輪攻交棒後 bossGap 不會遞減。
      real ? cut(fight, 'function cbMobBody(', '// 12-14 Codex #4') : 'function cbMobBody(m,dt){return cbMob(m,dt)}',
    'function roamStep(){return true}function roamClear(){return true}function mobFree(){return true}function mobTurn(m,d){m.head+=d}function mobClipN(){return 0}function mobUnstick(){}function mobHits(m,M){hit({m,M})}function mobCry(){}',
    'function placeTel(){}function lastFoe(){}function goodMove(m,k){return k}function headroom(){return .9}',
    // 12-22 轉身加減速、提前避讓（mobFace、steer）
    cut(fight, 'const badGround=', 'function shortMove('), cut(fight, 'const TURN_ACC=', '// 預警前與爪擊'),
    real ? cut(fight, 'function tryAimTurn(', '\n// 準備轉身時') + cut(fight, 'const moveOptions=[]', 'function placeTel(') + 'function contactClear(){return true}function chaseClear(){return true}' : 'function chooseMove(m){return m.cb.force?.[0]}function aimMove(){return true}',
    crowd
      ? cut(fight, 'const SEGP=', '// 先測再轉。') + cut(fight, 'function mobTurn(m,delta){', '// 主角身體（半徑') + line(fight, 'function heroGapAt(') + '\n' +
        cut(fight, 'function bodyFix(m', '// 12-14 Codex #4') +
        cut(fight, 'const SEPA=[]', 'function cbUpdate(') + 'function mobFree(x,y,m,h){return !(m&&mobBodyBlock(m,x,y,h===undefined?m.head:h))}'
      : 'function mobSep(){}',
    'function packStep(dt){mobSep();PACK_T-=dt;packPick()}',
    'function setMods(o,f){WOLFMOD=o;mobFloor=f}',
    'return {beginYield:typeof beginYield==="function"?beginYield:null,chargeLow,SPEC,QSP,MOBCB,prepModel,wolfRigMake,wolfDrive,mobInit,mobAnim,mobStagger,mobDie,stepMobs,setMods,packStep,STRIDE,capGap,locoAnim}',
  ].join('\n')
  const G = new Function('__env', 'with(__env){return (function(){' + code + '})()}')(scope)
  const mods = { CV, R, L, Pn, S, MM, HO, FC, SH, sp: {} }
  for (const [sp, q] of Object.entries(G.QSP)) {
    const ms = json(q.ms),
      sup = json(q.sup)
    mods.sp[sp] = {
      ms, clips: sup.clips, gait: sup.gait || null, alias: q.alias || null, fall: q.fall || null, cower: q.cower || null,
      species: sup.species ? { ...(q.base && S[q.base]), ...sup.species } : null,
      idle: sup.idle ? sup.idle.name : sup.species?.clips?.idle || q.idle,
    }
  }
  G.setMods(mods, ground)
  const retime = new Function('cbClips', 'sp', 'chargeLow', 'WOLFMOD', 'THREE', cut(page, "if(sp==='deer')for(const clip of cbClips)", "const base=await loadGLB("))
  async function spawn(sp, X = 600, Y = 550, head = 0) {
    const spec = G.SPEC[sp],
      base = await gltf(sp)
    const { g, k } = G.prepModel({ scene: base.scene }, spec)
    const cbx = spec.cbx ? json('c/' + spec.cbx + '.json') : null,
      moves = json('c/' + sp + '.json')
    const extra = cbx ? Object.values(cbx).map((j) => T.AnimationClip.parse(j)) : []
    retime(extra, sp, G.chargeLow, mods, T)
    const clips = {}
    for (const c of spec.all ? Object.keys(moves) : spec.clips) if (moves[c]) clips[c] = fine(T.AnimationClip.parse(moves[c]))
    if (sp === 'deer')
      for (const [n, j] of Object.entries(deer.deerClips(json('c/deer_meshy.json'), k))) clips[n] = fine(T.AnimationClip.parse(j))
    const rig = mods.sp[sp] ? G.wolfRigMake(g, cbx, sp) : null
    const mix = new T.AnimationMixer(g.children[0]),
      acts = {}
    // 鍵名照遊戲：野鹿小跑的片段本名是 ibex_trot，用本名當鍵會找不到，步態混合整段不會跑
    for (const c in clips) acts[c] = mix.clipAction(clips[c])
    for (const c of extra) acts[c.name] = mix.clipAction(c)
    const m = {
      g, mix, acts, spec, sp, X, Y, hx: X, hy: Y, y: ground(X - 600, 550 - Y), rad: 8, head, st: 'idle', t: 1e3, uT: 1e3,
      v: spec.v * k, r: Math.max(0.4, spec.len * 0.3), o: true, rig, hide: false,
    }
    G.mobInit(m)
    Object.assign(m.cb, { cd: 9, noRespawn: true })
    MOBS.length = 0
    MOBS.push(m)
    G.mobAnim(m, m.cb.idle, 0.01)
    return m
  }
  // 一格：順序照 index.html frame()——還原顯示層 → 遊走、戰鬥、近景播放 → 顯示層
  function tick(dt = 1 / 60) {
    env.motion?.wildlife.restore()
    if (separation || crowd) G.beginYield?.()
    G.stepMobs(dt)
    if (real) (env.motion?.pack.prepare(dt, MOBS, P, false), G.packStep(dt))
    env.motion?.wildlife.show(MOBS, P, dt, ground, 8)
    if (crowd) env.motion?.wildlife.contact(P)
    for (const m of MOBS) m.g.updateMatrixWorld(true)
  }
  function start(m, mv) {
    const c = m.cb,
      M = c.moves[mv]
    Object.assign(c, { agg: true, st: 'wind', t: 0, mv, wind: Math.max(0.4, M.wind), hitDone: false, miss: false })
    if (M.shape === 'leap') Object.assign(c, { lx: P.X, ly: P.Y })
    G.mobAnim(m, M.clip, 0.1, true, 1, M.off || 0)
  }
  return { ...G, P, CB, MOBS, hits, falls, env, ground, spawn, tick, start }
}

// 量測：腳掌離地、髖高、各部位位置、關節。部位點取靜止姿勢最外側的頂點。
export function probe(m, ground = () => 0) {
  const skin = m.g.getObjectByProperty('isSkinnedMesh', true),
    { position: pos, skinIndex, skinWeight } = skin.geometry.attributes
  const { bones, boneInverses } = skin.skeleton
  const si = skinIndex.array, w = skinWeight.array
  const main = (i) => {
    let b = 4 * i
    for (let j = b + 1; j < 4 * i + 4; j++) if (w[j] > w[b]) b = j
    return bones[si[b]].name
  }
  const names = Array.from({ length: pos.count }, (_, i) => main(i))
  const far = (re, f) => {
    let k = -1, best = -Infinity
    for (let i = 0; i < pos.count; i++) {
      if (!re.test(names[i])) continue
      const v = f(pos.getX(i), pos.getY(i), pos.getZ(i))
      if (v > best) [k, best] = [i, v]
    }
    return k
  }
  const foot = (a, s) => new RegExp('^' + a + '(Toe|Foot|Horselink)' + s)
  const at = {
    snout: far(/head|jaw|neck/, (x, y, z) => z), crown: far(/head|ear|neck/, (x, y) => y),
    pawL: far(foot('front', 'L'), (x, y, z) => z), pawR: far(foot('front', 'R'), (x, y, z) => z),
    hindL: far(foot('rear', 'L'), (x, y, z) => -z), hindR: far(foot('rear', 'R'), (x, y, z) => -z),
  }
  const pads = [['front', 'L'], ['front', 'R'], ['rear', 'L'], ['rear', 'R']].map(([a, s]) => {
    const re = foot(a, s), l = []
    for (let i = 0; i < pos.count; i++) if (re.test(names[i])) l.push(i)
    return l
  })
  const p = new T.Vector3(), q = new T.Vector3(), out = new T.Vector3()
  function vertex(i) {
    out.setScalar(0)
    p.fromBufferAttribute(pos, i).applyMatrix4(skin.bindMatrix)
    let sum = 0
    for (let j = 4 * i; j < 4 * i + 4; j++) {
      if (!w[j]) continue
      q.copy(p).applyMatrix4(boneInverses[si[j]]).applyMatrix4(bones[si[j]].matrixWorld)
      out.addScaledVector(q, w[j])
      sum += w[j]
    }
    return out.divideScalar(sum).clone()
  }
  const bone = (n) => bones.find((b) => b.name === n)
  const hips = bone('hips'), head = bone('head')
  let last = null
  function read(dt = 1 / 60, full = false) {
    const y0 = ground(m.g.position.x, m.g.position.z)
    const r = { t: m.cb.t, st: m.cb.st, hip: hips.getWorldPosition(new T.Vector3()), head: head.getWorldPosition(new T.Vector3()), y0, at: {}, feet: [], slip: [], hit: !!m.cb.hitDone }
    for (const k in at) if (at[k] >= 0) r.at[k] = vertex(at[k])
    const now = new Map()
    pads.forEach((ids, f) => {
      let low = Infinity, s = 0, n = 0
      for (const i of ids) {
        const v = vertex(i), h = v.y - ground(v.x, v.z)
        now.set(i, [v.x, v.z, h])
        low = Math.min(low, h)
        const b = last?.get(i)
        if (b && h < 0.025 && b[2] < 0.025) (s += Math.hypot(v.x - b[0], v.z - b[1])), n++
      }
      r.feet.push(low)
      if (n) r.slip.push(s / n / dt)
      ;(r.slide ||= []).push(n ? s / n : 0) // 每隻腳這一格貼著地移了多少公尺
    })
    last = now
    if (full) {
      r.low = Infinity
      for (let i = 0; i < pos.count; i += 3) { const v = vertex(i); r.low = Math.min(r.low, v.y - ground(v.x, v.z)) }
    }
    r.q = bones.map((b) => b.quaternion.toArray())
    return r
  }
  // 部位相對身體（前、右、上），用來找單格跳動
  function local(r) {
    const s = Math.sin(m.head), c = Math.cos(m.head), o = {}
    for (const k in r.at) {
      const x = r.at[k].x - m.g.position.x, z = r.at[k].z - m.g.position.z
      o[k] = [x * s - z * c, x * c + z * s, r.at[k].y - r.y0]
    }
    return o
  }
  // 關節夾角（度，180＝伸直）
  function angle(a, b, c) {
    const A = bone(a), B = bone(b), C = bone(c)
    if (!A || !B || !C) return NaN
    const v = B.getWorldPosition(new T.Vector3())
    return (A.getWorldPosition(new T.Vector3()).sub(v).angleTo(C.getWorldPosition(new T.Vector3()).sub(v)) * 180) / Math.PI
  }
  return { read, local, vertex, angle, bones, names, bone, skin }
}
