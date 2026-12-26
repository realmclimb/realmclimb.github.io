import { backFit } from './weapon_back.mjs'
import { twinBack } from './twin_back.mjs'
import { assets, staffGrade } from './weapon_gear.mjs'
import { fingers } from './weapon_grip.mjs'
import { player } from './weapon_pose.mjs'
import { BODY, drawPace, grabAt, playback } from './weapon_play.mjs'
import { SLANT, blend, slantOf } from './weapon_slant.mjs'
const SWORD = 24 / 54 // 單手劍握住的進度，和戰鬥程式的 DRAW_GRIP 相同（weapon_swap.test.mjs 會核對）
const labels = new Map([
  ['', '原本裝備'],
  ['gs', '雙手劍'],
  ['sh', '劍盾'],
  ['bo', '弓'],
  ['st', '法杖'],
  ['tw', '雙刀'],
])
export const valid = (x) => (labels.has(x) ? x : '')
// 連線資料 → 種類與法杖款式。款式可以是另一欄的 0～2，也可以寫在一起（'st:2'）；缺欄位或不認得就是漂流木
export function look(x, grade) {
  const [kind, tail] = typeof x === 'string' ? x.split(':') : ['']
  return { kind: valid(kind), grade: valid(kind) === 'st' ? staffGrade(tail === undefined ? grade : tail === '' ? 0 : +tail) : 0 }
}

function* hands(T, root, bones, sex, kind, body) {
  const make = fingers(T, { root, bones, sex }),
    { position, normal, skinIndex } = body.geometry.attributes,
    out = []
  for (const [j, side] of ['Left', 'Right'].entries()) {
    const hand = yield* make(side, j ? -1 : 1)
    const radius = !j && kind === 'sh' ? 0.016 : 0.02
    yield* hand.curl(0)
    const idx = [],
      open = []
    for (let i = 0; i < position.count; i++) {
      if (!body.skeleton.bones[skinIndex.getX(i)].name.includes(side + 'Hand')) continue
      for (let a = 3 * i; a < 3 * i + 3; a++) {
        idx.push(a)
        open.push(position.array[a], normal.array[a])
      }
    }
    const wrap = kind === 'st' ? 'staff' : kind === 'gs' && !!j // 拇指繞過柄扣住，不豎著
    yield* hand.curl(radius, wrap)
    const take = () => idx.flatMap((i) => [position.array[i], normal.array[i]])
    const closed = take()
    // 斜握另解一份握拳形狀：握柄從食指根斜到掌根，手指照樣包住，不會被刀柄穿過
    const angles = slantOf(SLANT[kind]), solve = function* (a) { yield* hand.curl(radius, wrap, a, kind === 'tw'); return take() }
    const slanted = angles ? yield* solve(angles[0]) : closed, steep = angles && angles[1] > angles[0] ? yield* solve(angles[1]) : slanted
    let last = NaN,
      tilt = NaN
    out.push((t, lean = 0) => {
      hand.articulate(t)
      const shape = (k) => blend(closed[k], slanted[k], steep[k], lean)
      if (Math.abs(last - t) < 1e-4 && Math.abs(tilt - lean) < 0.01) return
      last = t
      tilt = lean
      for (let j = 0; j < idx.length; j++) {
        const i = idx[j],
          k = 2 * j
        position.array[i] = open[k] + t * (shape(k) - open[k])
        normal.array[i] = open[k + 1] + t * (shape(k + 1) - open[k + 1])
      }
      position.needsUpdate = normal.needsUpdate = true
    })
  }
  return out
}

// 在頭髮原有的重力、慣性與肩頸避讓之後才處理劍。沿髮根所在側平順推開，
// 不逐點選最近側，避免同一片髮束的三角形分到劍的兩側。座標為劍身公尺。
const strandGuard = `
  vec3 gsP = (rcToBlade * vec4(transformed,1.)).xyz;
  if (gsP.z > -.48 && gsP.z < 1.59 && dot(gsP.xy,gsP.xy) < .36) {
    vec2 n = rcHairSide;
    float across = abs(dot(gsP.xy,vec2(-n.y,n.x)));
    float depth = dot(gsP.xy,n);
    float guard = smoothstep(.00,.09,gsP.z)*(1.-smoothstep(.27,.40,gsP.z));
    float halfWidth = .045 + .035*smoothstep(.01,.08,gsP.z) + .094*guard;
    vec2 extent = abs(n);
    float r = dot(extent,vec2(halfWidth,.050));
    float w = dot(extent.yx,vec2(halfWidth,.050));
    float edge = smoothstep(-.48,-.33,gsP.z)*(1.-smoothstep(1.44,1.59,gsP.z));
    float skirt = (1.-smoothstep(w+.04,w+.20,across))*(1.-smoothstep(.29,.45,-depth));
    float lift = max(0.,r+.026-depth);
    transformed += mat3(rcFromBlade)*vec3(n*(edge*skirt*lift),0.);
  }
`

// 同一個角色從頭到尾用同一份：收起來只把推開的方向歸零（rest），不拆掉。每次拆裝都會讓頭髮的著色器重編一次，換手就頓一下
const guards = new WeakMap()
function hairClearance(T, head) {
  if (guards.has(head)) return guards.get(head)
  const to = new T.Matrix4(), from = new T.Matrix4(), side = new T.Vector2(), root = new T.Vector3()
  let hair, restore
  const find = () => { if (!hair || hair.parent !== head) bind(head.children.find(o => o.isMesh && (o.userData.sway || o.userData.f1))) }
  function detach() {
    restore?.()
    restore = hair = null
  }
  function bind(h) {
    detach()
    if (!h) return
    hair = h
    const m = h.material, compile = m.onBeforeCompile, cache = m.customProgramCacheKey
    const originalKey = m.customProgramCacheKey()
    const key = () => originalKey + ':gs-strands1'
    function hook(shader, renderer) {
      compile.call(this, shader, renderer)
      const mark = '#include <project_vertex>'
      if (shader.uniforms.rcToBlade || !shader.vertexShader.includes(mark)) return
      shader.uniforms.rcToBlade = { value: to }
      shader.uniforms.rcFromBlade = { value: from }
      shader.uniforms.rcHairSide = { value: side }
      shader.vertexShader = 'uniform mat4 rcToBlade, rcFromBlade; uniform vec2 rcHairSide;\n'
        + shader.vertexShader.replace(mark, strandGuard + mark)
    }
    m.onBeforeCompile = hook
    m.customProgramCacheKey = key
    m.needsUpdate = true
    restore = () => {
      side.set(0, 0)
      if (m.onBeforeCompile === hook) m.onBeforeCompile = compile
      if (m.customProgramCacheKey === key) m.customProgramCacheKey = cache
      m.needsUpdate = true
    }
  }
  const guard = { bind: find, rest: () => void side.set(0, 0), detach() { detach(); guards.delete(head) }, update(blade) {
    find()
    if (!hair) return
    hair.updateWorldMatrix(true, false)
    to.copy(blade.matrixWorld).invert().multiply(hair.matrixWorld)
    from.copy(to).invert()
    root.set(0,1.37,0).applyMatrix4(to)
    side.set(root.x,root.y).normalize()
  } }
  guards.set(head, guard)
  return guard
}

// 久久才更新一次的角色（遠方、掉格）：交接、讓開都照固定的小步走，最後的姿勢才會和每格更新的一樣。
// back＝把手臂骨頭還原成動作片段的姿勢；每一小步都從那裡重新疊
export function steady(play, back) {
  const still = { act: null, time: 0, timeScale: 1, getClip: () => still.act.getClip() } // 小步用的時間，不動到真正的動作
  let last = 0, was = ''
  return (p, n, act, dt, charging, restart) => {
    if (restart) last = p
    // 交接、拔收中照每秒 60 格切；平常放寬，遠方一群人站著走著不必多算
    const hot = n !== was || play.busy?.(), count = play.touch ? Math.min(8, Math.max(1, hot && dt > 0.028 ? Math.round(dt * 60) : Math.floor(dt * 30))) : 1
    was = n
    if (count <= 1 || !act) play(p, n, act, dt, charging)
    else {
      const span = act.getClip().duration || 1, rate = act.timeScale ?? 1, loops = act.loop !== 2200 // 2200＝只播一次
      still.act = act
      still.timeScale = rate
      for (let i = 1; i <= count; i++) {
        if (i > 1) back()
        const t = act.time - ((count - i) * dt * rate) / count
        still.time = t >= 0 ? t : loops ? ((t % span) + span) % span : 0
        play(last + ((p - last) * i) / count, n, still, dt / count, charging)
      }
    }
    last = p
  }
}

function skeleton(root) {
  const bones = {},
    changed = []
  root.traverse((o) => {
    if (!o.isBone) return
    const name = o.name.replace(/^mixamorig/, '')
    bones[name] = o
    if (/^(Left|Right)(Shoulder|Arm|ForeArm|Hand)/.test(name)) changed.push([o, o.quaternion.clone()])
  })
  return { bones, changed, body: root.getObjectByName('Mesh_0') }
}

// 握拳的手指形狀要解十幾萬次邊長，一口氣解完會頓一下。同一個身體、同一種武器只解一次，最多留兩種（主、副武器）；
// work() 每格只做幾毫秒，解好之前先不換手；get() 是急著要的時候，把剩下的一次做完。
// 身體網格換掉就作廢；dispose 之後不可再用。
export function gripStore(solve = hands) {
  let body, base, job = null
  const made = new Map()
  const free = (kind) => {
    made.get(kind)?.geometry.dispose()
    made.delete(kind)
  }
  const quit = () => {
    if (job?.geometry && job.geometry !== base) job.geometry.dispose()
    job = null
  }
  // 解一小段。每段都從原本的網格與手指骨出發，做完還給畫面上正穿著的，中間隔幾格都不影響外觀
  function slice(b) {
    const worn = b.geometry
    b.geometry = job.geometry ?? base
    for (const c of job.changed) c[1] = c[0].quaternion.clone()
    let r
    try {
      job.steps ??= job.start()
      r = job.steps?.next ? job.steps.next() : { done: true, value: job.steps }
    } finally {
      job.geometry = b.geometry
      b.geometry = worn
      for (const [o, q] of job.changed) o.quaternion.copy(q)
    }
    if (!r.done) return
    const { kind, geometry } = job
    job = null
    made.set(kind, { palms: r.value, geometry })
    for (const k of [...made.keys()]) if (made.size > 2 && k !== kind && made.get(k).geometry !== worn) free(k)
  }
  // 做到 until 這個時刻為止；解好了回傳 true
  function work(T, root, sex, kind, until = Infinity) {
    const b = root.getObjectByName('Mesh_0'), worn = b?.geometry
    if (b !== body || worn !== base && ![...made.values()].some((m) => m.geometry === worn)) {
      dispose()
      body = b
      base = worn
    }
    if (made.has(kind)) return true
    if (job?.kind !== kind) {
      quit()
      const { bones, changed } = skeleton(root)
      if (!b?.skeleton || !bones.Spine2 || !bones.RightHandIndex1) throw Error('此角色沒有試用所需的手指骨')
      job = { kind, changed, start: () => solve(T, root, bones, sex, kind, b) }
    }
    try {
      do slice(b)
      while (job && performance.now() < until)
    } catch (e) {
      quit()
      throw e
    }
    return made.has(kind)
  }
  function get(T, root, sex, kind) {
    work(T, root, sex, kind)
    return made.get(kind)
  }
  function dispose() {
    quit()
    for (const k of [...made.keys()]) free(k)
    body = base = null
  }
  return { get, work, warm: work, dispose, has: (k) => made.has(k) }
}

function attach(T, owner, root, sex, kind, clip, grips) {
  const { bones, changed, body } = skeleton(root),
    base = body?.geometry,
    { palms, geometry: custom } = grips.get(T, root, sex, kind)
  const parts = clip.objects.map((g, i) => {
    const o = g.clone()
    o.name = 'trial-' + clip.gear[i]
    return o
  })
  const save = () => {
    for (const [b, q] of changed) q.copy(b.quaternion)
  }
  const torso = BODY.map((k) => [bones[k], new T.Quaternion()]),
    pelvis = new T.Vector3()
  let active = false,
    bent = false,
    sw,
    on
  const shown = (hide) => {
    sw = owner.sword
    return sw && sw.parent && !sw.userData.pick && !hide && sw.visible
  }
  function restore() {
    if (bent) {
      bent = false
      for (const [b, q] of torso) b.quaternion.copy(q)
      bones.Hips.position.copy(pelvis)
    }
    if (!active) return
    active = false
    for (const [b, q] of changed) b.quaternion.copy(q)
    sw.visible = on
  }
  let play, bend, paused = true, advance
  try {
    body.geometry = custom
    play = clip.pose === 2 ? playback(T, clip, bones, parts, palms, SLANT[kind]) : player(T, kind, clip, bones, parts, palms, root, sex)
    bend = play.body
    advance = steady(play, () => { for (const [b, q] of changed) b.quaternion.copy(q) })
  } catch (e) {
    body.geometry = base
    throw e
  } finally {
    for (const [b, q] of changed) b.quaternion.copy(q)
  }
  for (const o of parts) bones.Spine2.add(o)
  const fx = parts.map((o) => o.getObjectByName('weaponFX'))
  // 蓄力滿與反擊的金色閃光只屬於本機，不共用其他角色的發光材質。
  const shine = owner.blade
    ? fx.filter(Boolean).map((socket) => {
        const mesh = socket.children[0]
        mesh.material = mesh.material.clone()
        return mesh.material
      })
    : []
  const rack = clip.pose !== 2 ? null : kind === 'tw' ? twinBack(T, sex, clip, bones, parts, play.held, grabAt(clip)) : backFit(T,kind,sex,parts,root,grabAt(clip))
  const clearance = kind === 'gs' && clip.ranges.pivot && bones.Head ? hairClearance(T, bones.Head) : null
  function dispose() {
    clearance?.rest()
    rack?.dispose?.()
    for (const material of shine) material.dispose()
    restore()
    for (const o of parts) o.parent?.remove(o)
    if (body.geometry === custom) body.geometry = base
    delete owner.weaponFX
  }
  return {
    restore,
    dispose,
    busy: () => !!play.busy?.(),
    far(on) { if (play.touch) play.touch.cheap = on },
    // 站姿與前傾要在貼地之前套上，腳掌才會落在地面
    body(dt, p, n, act, hide) {
      if (!bend || !shown(hide)) return
      for (const [b, q] of torso) q.copy(b.quaternion)
      pelvis.copy(bones.Hips.position)
      bent = bend(p, n, act, dt, root.parent)
    },
    step(dt, p, n, act, charging, hide) {
      if (!shown(hide)) {
        // 藏起來的期間身體可能換了地方、換了動作：釘地、讓開、交接的狀態都作廢，再出現時直接就位
        if (!paused) play.reset?.()
        paused = true
        for (const o of parts) o.visible = false
        clearance?.rest()
        delete owner.weaponFX
        return
      }
      save()
      on = sw.visible
      sw.visible = false
      active = true
      for (const o of parts) o.visible = true
      rack?.restore()
      advance(p, n, act, dt, charging, paused)
      rack?.update(dt,p,n,paused)
      paused = false
      clearance?.update(parts[0])
      for (const material of shine) {
        const src = sw.children[0]?.material?.emissive
        if (src && material.emissive) material.emissive.copy(src)
      }
      owner.weaponFX = fx[kind === 'tw' && (n === 'MH_A2' || n.endsWith('Horizontal')) ? 1 : 0]
    },
  }
}

// 12-23 手上拿哪一種由 use() 決定（主武器、副武器，見 dev/game/weapon_swap.mjs）。按鈕列只留給動作測試（網址加 ?weapons=1）。
// 不同角色可共用模型，手指幾何與過渡狀態不可共用。
// kit 只給測試換假的載入與裝配
export function trial(T, local, notify, wait = 15000, kit = { assets, attach }) {
  const slots = new WeakMap(),
    grips = new WeakMap(), // 每個角色解好的握拳手形
    broken = new Set(), // 這一頁載不到的：先用原本的劍，不要每格重試
    ready = new Map(), // 已經載好的：換手那一格就裝上
    bad = new Set(), // 載入失敗或太久沒回應的，才用原本的劍頂著
    asked = new Set()
  let choice = '',
    rank = 0, // 自己拿的法杖款式
    problem = '',
    who = 'm',
    body0 = null, // 自己現在的身體
    spare = '', // 另一把（副手那格）
    next = '', // 載好、手形還沒解完的另一把
    worn = false, // 進遊戲後裝上過新武器了沒
    rough = false // 這個身體解不了手形，不要每格重試
  // 載好的模型先把貼圖傳上去、著色器編好（一格一件，由頁面給的 polish 做），第一次拿出來那一格才不會頓
  const chores = []
  let polish = null
  function primed(data) {
    if (!polish) return data
    const maps = new Set()
    for (const o of data.objects) o.traverse((m) => { for (const v of m.isMesh ? Object.values(m.material) : []) if (v?.isTexture) maps.add(v) })
    return new Promise((ok) => chores.push(...[...maps, ...data.objects].map((x) => () => polish(x)), () => ok(data)))
  }
  const mine = (k) => (k === 'st' ? rank : 0),
    id = (kind, sex, grade) => kind + sex + grade
  function load(kind, sex, grade) {
    const key = id(kind, sex, grade)
    asked.add(key)
    const late = setTimeout(() => bad.add(key), wait) // 一直沒回應也算載不到，不能讓人永遠換不了手
    return Promise.all([kit.assets(T, kind, sex, grade), globalThis.__rcSkillPack?.(kind)?.catch(e=>console.warn('技能動作載入失敗',e))]).then(([data])=>primed(data)).then(
      (data) => {
        ready.set(key, data)
        bad.delete(key)
        broken.delete(kind)
        return data
      },
      (e) => {
        bad.add(key)
        asked.delete(key)
        throw e
      },
    ).finally(() => clearTimeout(late))
  }
  // 換成另一把時，兩手從原本那把的位置順過去，不在一格內跳到新的位置。只在武器都還在背上的那一小段做；
  // 新的那把快要握住時一定已經到位（at＝現在的進度、grab＝握住的進度）
  const flows = new WeakMap(), FLOW = 0.075
  function calmArms(actor) {
    const f = flows.get(actor)
    if (f?.bent) { f.bent = false; f.arms.forEach((b, j) => b.quaternion.copy(f.base[j])) }
  }
  function flow(actor, root, dt, at, hide) {
    let f = flows.get(actor)
    if (f?.root !== root) {
      f = null
      if (root?.traverse) { const arms = skeleton(root).changed.map(([b]) => b).filter((b) => /(Shoulder|Arm|Hand)$/.test(b.name)); if (arms.length === 8) { const Q = () => arms.map(() => new T.Quaternion()); f = { root, arms, base: Q(), last: Q(), from: Q(), t: FLOW, low: 0, kind: null, bent: false } } }
      f ? flows.set(actor, f) : flows.delete(actor)
    }
    if (!f) return
    const s = slots.get(actor), kind = s?.rig ? s.kind : ''
    if (hide) return void (f.kind = null)
    if (f.kind !== null && f.kind !== kind) { f.t = 0; f.low = at; f.arms.forEach((_, j) => f.from[j].copy(f.last[j])) }
    f.kind = kind
    const grab = kind ? grabAt(s.data) : SWORD
    if (f.t < FLOW && at < grab) {
      f.t += dt
      const x = Math.min(1, Math.max(f.t / FLOW, (at - f.low) / Math.max(0.01, grab - f.low))), w = 1 - 0.5 * (x + x * x * (3 - 2 * x)) // 只有四、五格，兩頭只放軟一半，每格才走得平均
      f.bent = true
      f.arms.forEach((b, j) => { f.base[j].copy(b.quaternion); b.quaternion.slerp(f.from[j], w) })
    } else f.t = FLOW
    f.arms.forEach((b, j) => f.last[j].copy(b.quaternion))
  }
  // 別人：已經收到、還沒換到畫面上的那一把，手形還沒解好
  const coming = (r) => !!r.root && r.armIn !== undefined && r.armIn !== r.trialWeapon && !!look(r.armIn).kind && !grips.get(r)?.has(look(r.armIn).kind)
  const gripsOf = (actor) => (grips.has(actor) || grips.set(actor, gripStore(kit.hands)), grips.get(actor))
  // 解手形每格合計最多花 SOLVE 毫秒（掉格時放寬到這一格的一成半，不然要等好幾秒），所有角色共用。解不了的（骨架不合）回傳 true，讓裝配那一步照原規則處理
  const SOLVE = 3, HURRY = 8 // HURRY：玩家已經按了換手在等，多花一點讓他少等
  let left = 0, filled = -1e9, rush = -1e9
  function shaped(actor, root, sex, kind) {
    if (grips.get(actor)?.has(kind)) return true
    const now = performance.now()
    if (now - filled > 8) { left = Math.min(25, Math.max(now - rush < 100 ? HURRY : SOLVE, (now - filled) * 0.15)); filled = now }
    if (left <= 0) return false
    try {
      return gripsOf(actor).work(T, root, sex, kind, now + left)
    } catch {
      return true
    } finally {
      left -= performance.now() - now
    }
  }
  // 只換武器：手形留著，換回來不用重解
  function unmask(actor) {
    const s=slots.get(actor)
    if(s?.masked){s.masked.visible=true;s.masked=null}
  }
  function stow(actor) {
    unmask(actor)
    const s = slots.get(actor)
    slots.delete(actor)
    s?.rig?.dispose()
  }
  function drop(actor) {
    calmArms(actor)
    flows.delete(actor)
    const head = slots.get(actor)?.root?.getObjectByName?.('mixamorigHead')
    stow(actor)
    guards.get(head)?.detach()
    grips.get(actor)?.dispose()
    grips.delete(actor)
  }
  function restore(actor) {
    unmask(actor)
    calmArms(actor)
    slots.get(actor)?.rig?.restore()
  }
  // 決定這一格身上是哪一把。要在算站姿、手臂之前呼叫，換手當格的站姿、手形、武器才會是同一把。
  // 新的那把還沒載好就繼續拿原本那把；載入失敗才用原本的劍頂著，不會中間閃出第三把
  function seat(actor, root, sex, kind, grade = 0) {
    let s = slots.get(actor)
    if (s?.lost) { // 等太久先用劍頂著的別人：後來載到了就換上，真的失敗的隔二十秒再要一次
      const key = id(s.kind, s.sex, s.grade)
      if (ready.has(key)) { stow(actor); s = null }
      else if (!asked.has(key) && performance.now() - s.lost > 20000) { s.lost = performance.now(); load(s.kind, s.sex, s.grade).catch(() => {}) }
    }
    if (s && root !== s.root) {
      drop(actor)
      s = null
    }
    if (s && (s.kind !== kind || kind && (s.grade !== grade || s.sex !== sex))) {
      const key = kind && id(kind, sex, grade)
      if (kind && root && s.rig && !ready.has(key) && !bad.has(key)) {
        if (!asked.has(key)) load(kind, sex, grade).catch(() => {})
        return s
      }
      stow(actor)
      s = null
    }
    if (!kind || !root || !actor.sword) return null
    if (!s) {
      const key = id(kind, sex, grade)
      s = { root, kind, sex, grade, n: '', data: ready.get(key), calm: actor === local ? !worn : !flows.has(actor) }
      slots.set(actor, s)
      if (!s.data)
        if (bad.has(key)) fail(s, actor, Error('載不到 ' + kind), true)
        else
          load(kind, sex, grade).then(
            (data) => {
              s.data = data
            },
            (e) => fail(s, actor, e, true),
          )
    }
    // 剛進畫面的人（和自己剛進遊戲）手形分格解，未就緒時隱藏佔位劍。畫面上換武器時一定當格換上，不能閃出別把：
    // 手形在 waits()／remote() 就先解了，沒解完的這一格補完
    if (s.data && !s.failed && !s.rig && (!s.calm || shaped(actor, root, sex, kind)))
      try {
        if (actor === local) worn = true
        s.rig = kit.attach(T, actor, root, sex, kind, s.data, gripsOf(actor))
      } catch (e) {
        fail(s, actor, e)
      }
    return s
  }
  function update(actor, root, sex, kind, grade, dt, p, n, act, charging, hide = false) {
    const s = seat(actor, root, sex, kind, grade)
    if (!s?.rig) {
      if (s && !s.failed && actor.sword?.visible && !actor.sword.userData?.pick) {
        s.masked=actor.sword
        s.masked.visible=false
      }
      return
    }
    try {
      s.rig.step(dt, p, n || '', act, charging, hide)
      s.n = n || ''
    } catch (e) {
      fail(s, actor, e)
    }
  }
  function body(actor, ...a) {
    const s = slots.get(actor)
    if (!s?.rig) return
    try {
      s.rig.body(...a)
    } catch (e) {
      fail(s, actor, e)
    }
  }
  function fail(s, actor, e, lost) {
    if (slots.get(actor) !== s) return
    console.warn('試用裝備回復原樣', e)
    s.rig?.dispose()
    s.rig = null
    s.failed = true
    if (lost && actor !== local) s.lost = performance.now()
    if (actor === local) {
      broken.add(s.kind)
      problem = '試用外觀載入失敗，已還原'
      notify(problem)
      choose('')
    }
  }
  function choose(k) {
    choice = valid(k)
    paint()
    window.dispatchEvent(new Event('rc:trial-weapon'))
  }
  function use(k) {
    k = broken.has(k) ? '' : valid(k)
    if (k !== choice) choose(k)
  }
  const bar = document.createElement('div')
  bar.id = 'weaponTrial'
  bar.style.cssText =
    'display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:10px 0;color:#efd6a6;font-size:14px'
  const title = document.createElement('strong')
  title.textContent = '武器試用'
  bar.append(title)
  const buttons = []
  for (const [k, label] of labels) {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.trial = k
    b.textContent = label
    b.onclick = (e) => {
      e.stopPropagation()
      problem = ''
      choose(k)
    }
    buttons.push(b)
    bar.append(b)
  }
  const msg = document.createElement('small')
  msg.style.flexBasis = '100%'
  msg.setAttribute('role', 'status')
  bar.append(msg)
  function paint() {
    for (const b of buttons) {
      const on = b.dataset.trial === choice
      b.setAttribute('aria-pressed', String(on))
      b.style.cssText =
        'padding:6px 10px;border-radius:5px;cursor:pointer;border:1px solid ' +
        (on ? '#ffe4aa;background:#71552e;color:white' : '#786345;background:#24212a;color:#ecd9b9')
    }
    msg.textContent = problem || '只換造型與握姿，弓與法杖也使用近戰。關閉分頁即還原。'
  }
  paint()
  // 裝備面板每次更新金錢或道具都會重建。只觀察面板本身，關閉時不輪詢。
  function mount() {
    const panel = document.getElementById('rcPanel')
    if (!panel) return false
    const render = () => {
      const eq = panel.querySelector('.eqv')
      if (eq && eq.nextElementSibling !== bar) eq.after(bar)
    }
    new MutationObserver(render).observe(panel, { childList: true })
    render()
    return true
  }
  const manual = /[?&]weapons=1\b/.test(globalThis.location?.search || '')
  if (manual && !mount()) {
    const observer = new MutationObserver(() => {
      if (mount()) observer.disconnect()
    })
    observer.observe(document.body, { subtree: true, childList: true })
  }
  return {
    // 換款只影響自己：新的那支載好才換上，手上原本那支先留著
    staff(n) {
      rank = staffGrade(n)
    },
    get grade() {
      return mine(choice)
    },
    // 正在拔收、出招交接或剛換動作：遠方角色這段時間要更新得密一點（mp.js）
    hot(r) {
      const s = slots.get(r)
      if (!s || s.failed) return false
      // 正在分格解手形的也算：每次更新只解一點，更新太疏會拖很久才換上
      return !!(s.rig ? s.n !== (r.anim.n || '') || s.rig.busy() || coming(r) : s.data)
    },
    choose,
    restore,
    drop,
    use,
    // 頁面給的預熱：收貼圖或整組模型
    set polish(fn) {
      polish = fn
    },
    // 這一把拔出到多少才握住。單手劍由戰鬥程式自己的 DRAW_GRIP 決定
    grab(k, sex = who) {
      const w = look(k),
        d = w.kind && ready.get(id(w.kind, sex, sex === who && w.kind === k ? mine(k) : w.grade))
      return d ? grabAt(d) : SWORD
    },
    // 換手時拔收進度要照什麼節奏走
    pace(k) {
      const d = k && ready.get(id(k, who, mine(k)))
      return d ? (d.pace ??= drawPace(T, d)) : null
    },
    // 換手當格、算姿勢之前呼叫：先換上這一格該拿的那把
    hold(root, sex) {
      who = sex === 'f' ? 'f' : 'm'
      if (root !== body0) rough = false
      body0 = root
      if (choice || slots.has(local)) seat(local, root, who, choice, mine(choice))
    },
    // 另一把載好了沒。還沒就順便去載；載不到的不等（會用原本的劍頂著）
    // hurry：玩家已經按了，正在等
    waits(k, hurry) {
      if (!valid(k) || broken.has(k)) return false
      const key = id(k, who, mine(k))
      if (bad.has(key)) return false
      // 檔案到了、手形還沒解完：再等幾格，換手那一格才不會頓
      if (hurry) rush = performance.now()
      if (ready.has(key)) return !!body0 && next === k && !grips.get(local)?.has(k)
      if (!asked.has(key)) load(k, who, mine(k)).catch(() => {})
      return true
    },
    // 裝上時就先載，戰鬥中換手不用等
    prepare(k, sex) {
      if (valid(k) && !asked.has(id(k,sex,mine(k)))) return load(k,sex,mine(k))
    },
    preload(k, sex) {
      spare = valid(k)
      if (spare) load(k, sex, mine(k)).then(() => (next = k)).catch(() => {})
    },
    get choice() {
      return choice
    },
    body(dt, p, n, act, hide) {
      body(local, dt, p, n || '', act, hide)
    },
    // 旁觀端：r.trialWeapon（種類:款式）由 mp.js 跟著動作取樣一起換
    remote(r, p, dt) {
      p = r.showBlade ?? p // 換手中的姿勢進度（mp.js 的 remoteBlade）
      const { kind, grade } = look(r.trialWeapon, r.trialStaff)
      // 收到的新武器比畫面早 0.15 秒以上：先載、先解手形，畫面換到那一刻就不用等
      if (coming(r)) {
        const to = look(r.armIn), key = id(to.kind, r.sex, to.grade)
        if (ready.has(key)) shaped(r, r.root, r.sex, to.kind)
        else if (!asked.has(key) && !bad.has(key)) load(to.kind, r.sex, to.grade).catch(() => {})
      }
      seat(r, r.root, r.sex, kind, grade)?.rig?.far?.(r.size < 512)
      body(r, dt, p, r.anim.n || '', r.cur, r.mining)
      update(r, r.root, r.sex, kind, grade, dt, p, r.anim.n, r.cur, !r.anim.once && r.anim.n === 'MH_HV', r.mining)
      flow(r, r.root, dt, p, r.mining)
    },
    tick(root, sex, dt, p, n, act, charging, hide) {
      who = sex === 'f' ? 'f' : 'm'
      if (root !== body0) rough = false
      body0 = root
      if (chores.length) try { chores.shift()() } catch (e) { console.warn('武器改由第一次畫的時候載入', e) }
      // 另一把載好了就先把手形解好，一格做一點。手上那把還在載的時候不搶；身體換過要重解
      if (!next && spare && spare !== choice && grips.has(local) && !grips.get(local).has(spare) && !rough) next = spare
      if (next && root && (!choice || slots.get(local)?.rig) && ready.has(id(next, who, mine(next)))) {
        const k = next
        if (shaped(local, root, who, k)) {
          rough = !grips.get(local)?.has(k)
          const head = k === 'gs' && root.getObjectByName('mixamorigHead')
          if (head?.isBone) hairClearance(T, head).bind() // 頭髮避讓的著色器也先編好
          next = ''
        }
      }
      if (choice || slots.has(local)) update(local, root, who, choice, mine(choice), dt, p, n, act, charging, hide)
      flow(local, root, dt, p, hide)
    },
  }
}
