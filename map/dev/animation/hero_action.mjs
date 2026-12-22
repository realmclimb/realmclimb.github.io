import { times, stride } from './hero_stride_keys.mjs'
import { parts, minem, minef, ropem, ropef, rollm, rollf } from './hero_action_keys.mjs'

// 建立片段時用同一條烘焙曲線處理在地與遠端角色。保留 alignRoll 在收腳時加的提髖量。
export function prepareBase(T, clip, sex) {
  const roll = clip.name === 'MH_ROLL'
  if (!roll) {
    // prepareRun 的 121 鍵版把腳掌的相位和髖部分開拉快，右腳還在前擺就觸地。
    // 用各自的反綁定重建雙腿，再將整身時間一起換算到播放端 v/5.4 的時基。
    // 4.08 × 0.6333 公尺一周期。相位、遊戲座標和速度都由原控制器驅動。
    if (
      clip.name !== 'MH_RUN' ||
      !stride[sex] ||
      !clip.tracks.some((t) => t.name === 'mixamorigLeftLeg.quaternion' && t.times.length === 121)
    )
      return
    const k = 4.08 / 5.4
    for (const tr of clip.tracks) {
      const keys = stride[sex][tr.name.slice(9, -11)]
      if (keys && tr.name.endsWith('.quaternion')) tr.values = Float32Array.from(keys)
      tr.times = Float32Array.from(keys ? times : tr.times, (t) => t * k)
    }
    clip.duration *= k
    return
  }
  const track = clip.tracks.find((t) => t.name === 'mixamorigHips.position')
  if (!track) return
  const v = track.values,
    rollY = sex === 'f' ? rollf : rollm
  if (v.length !== 3 * rollY.length) return
  const scale = v[1] / rollY[0]
  for (let i = 1; i < 24; i++) v[i * 3 + 1] = rollY[i] * scale
}

// Blender 的局部四元數用預先配置的暫存向量解碼，播放期間不建立暫存物件。
export function baseAction(T, root, skin) {
  const hips = root.getObjectByName('mixamorigHips')
  const hipIndex = skin.skeleton.bones.indexOf(hips)
  if (!hips || hipIndex < 0) return null
  // 兩套 CC 反綁定矩陣的髖高約 0.732、0.796；不讀目前姿勢或角色外觀。
  const female = -skin.skeleton.boneInverses[hipIndex].elements[13] > 0.765
  const mine = female ? minef : minem,
    rope = female ? ropef : ropem
  const nodes = parts.map((n) => root.getObjectByName('mixamorig' + n))
  if (nodes.some((n) => !n)) return null
  const legs = parts.map((name) => /Leg|Foot/.test(name))
  const raw = nodes.map((o) => o.quaternion.clone()),
    prev = nodes.map((o) => o.quaternion.clone())
  const start = hips.position.clone(),
    last = start.clone(),
    v = start.clone(),
    w = v.clone(),
    a = new T.Quaternion(),
    b = a.clone()
  let active = false,
    mode = '',
    age = 0,
    t = 0,
    leaving = 0,
    recorded = false,
    catching = false
  function restore() {
    if (!active) return
    for (let j = 0; j < nodes.length; j++) nodes[j].quaternion.copy(raw[j])
    hips.position.copy(start)
    active = false
  }
  function reset() {
    restore()
    mode = ''
    leaving = 0
    recorded = catching = false
  }
  function sample(dt, P, c, n, enabled) {
    const climb = Number.isFinite(P.climb?.t) && P.climb.dur > 0 ? P.climb : null
    const mining = n === '1H_Melee_Attack_Chop' && !c.atk && !c.cast && !c.hurt
    const jump = n === 'MH_JUMP_START' || n === 'MH_JUMP_AIR' || n === 'MH_JUMP_LAND'
    const next = climb ? 'rope' : mining ? 'mine' : jump ? 'jump' : ''
    if (
      !enabled ||
      c.dead ||
      P.swim ||
      c.atk ||
      c.cast ||
      c.hurt ||
      c.dodge ||
      c.guard ||
      c.charge ||
      c.stun > 0 ||
      c.hop
    ) {
      reset()
      return
    }
    if (next !== mode) {
      leaving = !next && (mode === 'mine' || mode === 'rope') ? 0.2 : 0
      mode = next
      age = t = 0
    }
    age += dt
    const writing = next || leaving > 0 || catching
    catching = false
    if (writing) {
      active = true
      start.copy(hips.position)
      for (let j = 0; j < nodes.length; j++) raw[j].copy(nodes[j].quaternion)
    }
    if (next === 'rope' || next === 'mine') {
      const rows = climb ? rope : mine
      const mn = globalThis.__mine?.MN
      t = climb ? climb.t * (climb.up ? 1.45 : -1.6) : mn?.on ? mn.t : t + dt
      const phase = (t - Math.floor(t)) * rows.length,
        i = phase | 0,
        f = phase - i
      const l = rows[i],
        r = rows[(i + 1) % rows.length]
      const weight =
        T.MathUtils.smoothstep(age, 0, 0.155) *
        (climb ? T.MathUtils.smoothstep(climb.dur - climb.t, 0, 0.21) : 1)
      hips.position.lerp(v.fromArray(l).lerp(w.fromArray(r), f).multiplyScalar(0.0001), weight)
      for (let j = 0; j < nodes.length; j++) {
        const offset = 3 + j * 4
        a.fromArray(l, offset).normalize()
        b.fromArray(r, offset).normalize()
        nodes[j].quaternion.slerp(a.slerp(b, f), weight)
      }
    } else if (leaving > 0) {
      leaving = Math.max(0, leaving - dt)
      const k = leaving / (leaving + dt)
      hips.position.lerp(last, k)
      for (let j = 0; j < nodes.length; j++) nodes[j].quaternion.slerp(prev[j], k)
    }
    if (recorded && writing) {
      for (let j = 0; j < nodes.length; j++) {
        if (jump && legs[j]) continue
        const q = nodes[j].quaternion,
          d = q.angleTo(prev[j])
        const limit = (jump ? 22 : 16) * dt
        if (d > limit) {
          q.slerp(prev[j], 1 - limit / d)
          catching = true
        }
      }
    }
    for (let j = 0; j < nodes.length; j++) prev[j].copy(nodes[j].quaternion)
    last.copy(hips.position)
    recorded = true
  }
  function face(group, P) {
    const r = P.climb
    if (mode !== 'rope' || !r || !Number.isFinite(r.ex - r.sx + r.ey - r.sy)) return
    const dir = Math.atan2(r.ex - r.sx, r.ey - r.sy) + (r.up ? 0 : Math.PI)
    const yaw = P.head - dir
    const w = T.MathUtils.smoothstep(r.t, 0, 0.36) * T.MathUtils.smoothstep(r.dur - r.t, 0, 0.36)
    group.rotation.y += Math.atan2(Math.sin(yaw), Math.cos(yaw)) * w
  }
  return { sample, restore, reset, face }
}
