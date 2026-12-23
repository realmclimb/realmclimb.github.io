import { assets, setStaff } from './weapon_gear.mjs'
import { fingers } from './weapon_grip.mjs'
import { player } from './weapon_pose.mjs'
import { BODY, SLANT, playback } from './weapon_play.mjs'
const labels = new Map([
  ['', '原本裝備'],
  ['gs', '雙手劍'],
  ['sh', '劍盾'],
  ['bo', '弓'],
  ['st', '法杖'],
  ['tw', '雙刀'],
])
export const valid = (x) => (labels.has(x) ? x : '')

function hands(T, root, bones, sex, kind, body) {
  const make = fingers(T, { root, bones, sex })
  return ['Left', 'Right'].map((side, j) => {
    const hand = make(side, j ? -1 : 1)
    const { position, normal, skinIndex } = body.geometry.attributes
    const radius = kind === 'tw' || (!j && kind === 'sh') ? 0.016 : 0.02
    hand.curl(0)
    const idx = [],
      open = []
    for (let i = 0; i < position.count; i++) {
      if (!body.skeleton.bones[skinIndex.getX(i)].name.includes(side + 'Hand')) continue
      for (let a = 3 * i; a < 3 * i + 3; a++) {
        idx.push(a)
        open.push(position.array[a], normal.array[a])
      }
    }
    hand.curl(radius, kind === 'gs' && !!j)
    const take = () => idx.flatMap((i) => [position.array[i], normal.array[i]])
    const closed = take()
    // 斜握另解一份握拳形狀：握柄從食指根斜到掌根，手指照樣包住，不會被刀柄穿過
    if (SLANT[kind]) hand.curl(radius, kind === 'gs' && !!j, SLANT[kind])
    const slanted = SLANT[kind] ? take() : closed
    let last = NaN,
      tilt = NaN
    return (t, lean = 0) => {
      hand.articulate(t)
      if (Math.abs(last - t) < 1e-4 && Math.abs(tilt - lean) < 0.01) return
      last = t
      tilt = lean
      for (let j = 0; j < idx.length; j++) {
        const i = idx[j],
          k = 2 * j
        position.array[i] = open[k] + t * (closed[k] + lean * (slanted[k] - closed[k]) - open[k])
        normal.array[i] = open[k + 1] + t * (closed[k + 1] + lean * (slanted[k + 1] - closed[k + 1]) - open[k + 1])
      }
      position.needsUpdate = normal.needsUpdate = true
    }
  })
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

function hairClearance(T, head, blade) {
  const to = new T.Matrix4(), from = new T.Matrix4(), side = new T.Vector2(), root = new T.Vector3()
  let hair, restore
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
  return { detach, update() {
    if (!hair || hair.parent !== head) bind(head.children.find(o => o.isMesh && (o.userData.sway || o.userData.f1)))
    if (!hair) return
    hair.updateWorldMatrix(true, false)
    to.copy(blade.matrixWorld).invert().multiply(hair.matrixWorld)
    from.copy(to).invert()
    root.set(0,1.37,0).applyMatrix4(to)
    side.set(root.x,root.y).normalize()
  } }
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

// 握拳的手指形狀要解十幾萬次邊長，換手當格才算會頓一下。同一個身體、同一種武器只解一次，
// 最多留兩種（主、副武器）。身體網格換掉就作廢；dispose 之後不可再用。
export function gripStore(solve = hands) {
  let body, base
  const made = new Map()
  const free = (kind) => {
    made.get(kind)?.geometry.dispose()
    made.delete(kind)
  }
  // 呼叫前身體要是原本的網格；做完也還是原本的網格
  function get(T, root, sex, kind, worn = null) {
    const { bones, changed, body: b } = skeleton(root)
    if (!b?.skeleton || !bones.Spine2 || !bones.RightHandIndex1) throw Error('此角色沒有試用所需的手指骨')
    if (b !== body || b.geometry !== base) dispose()
    body = b
    base = b.geometry
    if (!made.has(kind)) {
      try {
        const palms = solve(T, root, bones, sex, kind, b)
        made.set(kind, { palms, geometry: b.geometry })
      } finally {
        if (!made.has(kind) && b.geometry !== base) b.geometry.dispose()
        b.geometry = base
        for (const [o, q] of changed) o.quaternion.copy(q)
      }
      for (const k of [...made.keys()]) if (made.size > 2 && k !== kind && made.get(k).geometry !== worn) free(k)
    }
    return made.get(kind)
  }
  function dispose() {
    for (const k of [...made.keys()]) free(k)
    body = base = null
  }
  // 趁沒事先解好另一把的。手上那把正穿著它自己的網格，先換回原本的再解
  function warm(T, root, sex, kind) {
    if (made.has(kind)) return
    const b = root.getObjectByName('Mesh_0'), worn = b?.geometry
    const own = [...made.values()].some((m) => m.geometry === worn)
    if (own) b.geometry = base
    try {
      get(T, root, sex, kind, worn)
    } finally {
      if (own) b.geometry = worn
    }
  }
  return { get, warm, dispose, has: (k) => made.has(k) }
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
  let play, bend
  try {
    body.geometry = custom
    play = clip.pose === 2 ? playback(T, clip, bones, parts, palms, SLANT[kind]) : player(T, kind, clip, bones, parts, palms, root, sex)
    bend = play.body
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
  const clearance = kind === 'gs' && clip.ranges.pivot && bones.Head ? hairClearance(T, bones.Head, parts[0]) : null
  function dispose() {
    clearance?.detach()
    for (const material of shine) material.dispose()
    restore()
    for (const o of parts) o.parent?.remove(o)
    if (body.geometry === custom) body.geometry = base
    delete owner.weaponFX
  }
  return {
    restore,
    dispose,
    // 站姿與前傾要在貼地之前套上，腳掌才會落在地面
    body(dt, p, n, act, hide) {
      if (!bend || !shown(hide)) return
      for (const [b, q] of torso) q.copy(b.quaternion)
      pelvis.copy(bones.Hips.position)
      bent = bend(p, n, act, dt, root.parent)
    },
    step(dt, p, n, act, charging, hide) {
      if (!shown(hide)) {
        for (const o of parts) o.visible = false
        clearance?.detach()
        delete owner.weaponFX
        return
      }
      save()
      on = sw.visible
      sw.visible = false
      active = true
      for (const o of parts) o.visible = true
      play(p, n, act, dt, charging)
      clearance?.update()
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
export function trial(T, local, notify) {
  const slots = new WeakMap(),
    grips = new WeakMap(), // 每個角色解好的握拳手形
    broken = new Set(), // 這一頁載不到的：先用原本的劍，不要每格重試
    ready = new Map() // 已經載好的：換手那一格就裝上。等下一格才裝，兩把都不是單手劍時會先閃出一格單手劍
  let choice = '',
    problem = ''
  let tier = 0,
    next = '' // 載好、還沒先解手形的另一把
  function load(kind, sex) {
    const at = tier
    return assets(T, kind, sex).then((data) => {
      if (at === tier) ready.set(kind + sex, data)
      return data
    })
  }
  const gripsOf = (actor) => (grips.has(actor) || grips.set(actor, gripStore()), grips.get(actor))
  // 只換武器：手形留著，換回來不用重解
  function stow(actor) {
    const s = slots.get(actor)
    slots.delete(actor)
    s?.rig?.dispose()
  }
  function drop(actor) {
    stow(actor)
    grips.get(actor)?.dispose()
    grips.delete(actor)
  }
  function restore(actor) {
    slots.get(actor)?.rig?.restore()
  }
  function update(actor, root, sex, kind, dt, p, n, act, charging, hide = false) {
    let s = slots.get(actor)
    if (s && (root !== s.root || s.kind !== kind)) {
      if (root !== s.root) drop(actor)
      else stow(actor)
      s = null
    }
    if (!kind || !root || !actor.sword) return
    if (!s) {
      s = { root, kind, data: ready.get(kind + sex) }
      slots.set(actor, s)
      if (!s.data)
        load(kind, sex).then(
          (data) => {
            s.data = data
          },
          (e) => fail(s, actor, e),
        )
    }
    if (!s.data || s.failed) return
    try {
      s.rig ??= attach(T, actor, root, sex, kind, s.data, gripsOf(actor))
      s.rig.step(dt, p, n || '', act, charging, hide)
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
  function fail(s, actor, e) {
    if (slots.get(actor) !== s) return
    console.warn('試用裝備回復原樣', e)
    s.rig?.dispose()
    s.rig = null
    s.failed = true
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
    // 換階就把手上這支拆掉，下一幀用新的模型重裝
    staff(n) {
      setStaff(n)
      tier++
      for (const k of ready.keys()) if (k.startsWith('st')) ready.delete(k)
      drop(local)
    },
    choose,
    restore,
    drop,
    use,
    // 裝上時就先載，戰鬥中換手不用等
    preload(k, sex) {
      if (valid(k)) load(k, sex).then(() => (next = k)).catch(() => {})
    },
    get choice() {
      return choice
    },
    body(dt, p, n, act, hide) {
      body(local, dt, p, n || '', act, hide)
    },
    remote(r, p, dt) {
      body(r, dt, p, r.anim.n || '', r.cur, r.mining)
      update(
        r,
        r.root,
        r.sex,
        valid(r.trialWeapon),
        dt,
        p,
        r.anim.n,
        r.cur,
        !r.anim.once && r.anim.n === 'MH_HV',
        r.mining,
      )
    },
    tick(root, sex, dt, p, n, act, charging, hide) {
      // 另一把載好了就先把手形解好。手上那把還在載的時候不搶
      if (next && root && ready.has(next + sex) && (!choice || slots.get(local)?.rig)) {
        const k = next
        next = ''
        try {
          gripsOf(local).warm(T, root, sex, k)
        } catch (e) {
          console.warn('先解手形失敗，換手時再解', e)
        }
      }
      if (choice || slots.has(local)) update(local, root, sex, choice, dt, p, n, act, charging, hide)
    },
  }
}
