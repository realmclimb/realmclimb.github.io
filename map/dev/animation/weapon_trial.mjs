import { assets } from './weapon_gear.mjs'
import { fingers } from './weapon_grip.mjs'
import { player } from './weapon_pose.mjs'
import { playback } from './weapon_play.mjs'
const labels = new Map([
  ['', '原本裝備'],
  ['gs', '雙手劍'],
  ['sh', '劍盾'],
  ['bo', '弓'],
  ['st', '法杖'],
  ['tw', '雙刀'],
])
export const valid = (x) => (labels.has(x) ? x : '')

function hands(T, root, bones, sex, kind, body, tilt) {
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
    hand.curl(radius, kind === 'gs' && !!j, tilt)
    const closed = idx.flatMap((i) => [position.array[i], normal.array[i]])
    let last = 1
    return (t) => {
      hand.articulate(t)
      if (last === t) return
      last = t
      for (let j = 0; j < idx.length; j++) {
        const i = idx[j],
          k = 2 * j
        position.array[i] = open[k] + t * (closed[k] - open[k])
        normal.array[i] = open[k + 1] + t * (closed[k + 1] - open[k + 1])
      }
      position.needsUpdate = normal.needsUpdate = true
    }
  })
}

function attach(T, owner, root, sex, kind, clip) {
  const bones = {},
    changed = []
  root.traverse((o) => {
    if (!o.isBone) return
    const name = o.name.replace(/^mixamorig/, '')
    bones[name] = o
    if (/^(Left|Right)(Shoulder|Arm|ForeArm|Hand)/.test(name)) changed.push([o, o.quaternion.clone()])
  })
  const body = root.getObjectByName('Mesh_0'),
    base = body?.geometry
  if (!body?.skeleton || !bones.Spine2 || !bones.RightHandIndex1) throw Error('此角色沒有試用所需的手指骨')
  const parts = clip.objects.map((g, i) => {
    const o = g.clone()
    o.name = 'trial-' + clip.gear[i]
    return o
  })
  const hip = clip.balance && bones.Hips
  const savedHip = hip?.position.clone()
  if (hip) {
    const names = new Set(Object.values(clip.balance).flatMap(row => Object.keys(row.local)))
    for (const name of names) if (bones[name]) changed.push([bones[name], bones[name].quaternion.clone()])
  }
  const save = () => {
    if (hip) savedHip.copy(hip.position)
    for (const [b, q] of changed) q.copy(b.quaternion)
  }
  let active = false,
    sw,
    on
  function restore() {
    if (!active) return
    active = false
    for (const [b, q] of changed) b.quaternion.copy(q)
    if (hip) hip.position.copy(savedHip)
    sw.visible = on
  }
  let play, custom
  try {
    const palms = hands(T, root, bones, sex, kind, body, clip.tilt)
    custom = body.geometry
    play = clip.pose === 2 ? playback(T, clip, bones, parts, palms) : player(T, kind, clip, bones, parts, palms, root, sex)
  } catch (e) {
    if (body.geometry !== base) {
      body.geometry.dispose()
      body.geometry = base
    }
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
  function dispose() {
    for (const material of shine) material.dispose()
    restore()
    for (const o of parts) o.parent?.remove(o)
    if (body.geometry === custom) body.geometry = base
    custom.dispose()
    delete owner.weaponFX
  }
  return {
    restore,
    dispose,
    step(dt, p, n, act, charging, hide) {
      sw = owner.sword
      if (!sw || !sw.parent || sw.userData.pick || hide || !sw.visible) {
        for (const o of parts) o.visible = false
        delete owner.weaponFX
        return
      }
      save()
      on = sw.visible
      sw.visible = false
      active = true
      for (const o of parts) o.visible = true
      play(p, n, act, dt, charging)
      for (const material of shine) {
        const src = sw.children[0]?.material?.emissive
        if (src && material.emissive) material.emissive.copy(src)
      }
      owner.weaponFX = fx[kind === 'tw' && (n === 'MH_A2' || n.endsWith('Horizontal')) ? 1 : 0]
    },
  }
}

// 外觀只存活於該次頁面。不同角色可共用模型，手指幾何與過渡狀態不可共用。
export function trial(T, local, notify) {
  const slots = new WeakMap()
  let choice = '',
    problem = ''
  function drop(actor) {
    const s = slots.get(actor)
    slots.delete(actor)
    s?.rig?.dispose()
  }
  function restore(actor) {
    slots.get(actor)?.rig?.restore()
  }
  function update(actor, root, sex, kind, dt, p, n, act, charging, hide = false) {
    let s = slots.get(actor)
    if (s && (root !== s.root || s.kind !== kind)) {
      drop(actor)
      s = null
    }
    if (!kind || !root || !actor.sword) return
    if (!s) {
      s = { root, kind }
      slots.set(actor, s)
      assets(T, kind, sex).then(
        (data) => {
          s.data = data
        },
        (e) => fail(s, actor, e),
      )
    }
    if (!s.data || s.failed) return
    try {
      s.rig ??= attach(T, actor, root, sex, kind, s.data)
      s.rig.step(dt, p, n || '', act, charging, hide)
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
  if (!mount()) {
    const observer = new MutationObserver(() => {
      if (mount()) observer.disconnect()
    })
    observer.observe(document.body, { subtree: true, childList: true })
  }
  return {
    restore,
    drop,
    get choice() {
      return choice
    },
    remote(r, p, dt) {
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
      if (choice || slots.has(local)) update(local, root, sex, choice, dt, p, n, act, charging, hide)
    },
  }
}
