// 12-21 支線 02〈風口上的巡守旗〉的羊群演出（製作人：只影響自己的存檔與畫面）。
// 走到風口高處（herdSeen）時：5～7 隻岩羊從風口西南排成一列走進來，帶頭那隻走到旗子原位停下、左右張望（警戒），
// 後面的跟著停；張望完帶隊往東北走出風口，一隻一隻淡出，演完整組拆掉。
// 只在自己畫面：複製地圖上岩羊的模型與動作，不是戰鬥怪（打不到、不進碰撞、不在多人同步名單），其他玩家看不到。
// 地圖上還沒有岩羊（例如載入失敗）就不演，純靠對白。

// 路線（地圖座標 X 東、Y 北）：入口 → 旗子原位 → 出口。旗子原位照支線目標 s02_flag。
export const HERD = {
  // 風口是一條東南→西北的淺谷（地面高 15～16 m，兩側坡往上），旗子在谷底；羊群順著谷底穿過去
  from: [518, 447], // 東南谷口（入口）
  flag: [505, 470], // 旗子原位：帶頭的停在這裡張望
  to: [494, 482], // 往西北出谷，上北坡（離旗子 16 m）
  lead: 6, // 開演時帶頭離旗子幾公尺
  gap: 2.4, // 隊伍間距（公尺）
  speed: 1.1, // 走路速度（公尺／秒）
  stride: 0.88, // 走路片段 1 倍速時的步速（同 combat.js STRIDE.I_fawn_walk02）：播放速度＝speed ÷ stride，蹄子才不會滑
  look: 4.2, // 帶頭張望秒數
  fadeIn: 1.2, // 開演淡入秒數
  fadeOut: 2.5, // 過了出口前幾公尺開始淡出（公尺）
  min: 5,
  max: 7,
  cam: [517, 479], // 演出鏡頭位置（谷的東北側坡上、風口高處那一邊，從側面看整排經過旗子）
  camUp: 4.5, // 鏡頭離地高度
  camFor: 14, // 鏡頭停留秒數（帶頭走到旗子、張望完、開始帶隊離開再交還）
}

const seg = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])
// 沿路線 s 公尺處的位置與朝向（head：同 index.html，atan2(東, 北)）
export function herdPoint(s, H = HERD) {
  const a = seg(H.from, H.flag),
    b = seg(H.flag, H.to)
  let p, q, u
  if (s <= a) [p, q, u] = [H.from, H.flag, Math.max(0, s) / a]
  else [p, q, u] = [H.flag, H.to, Math.min(1, (s - a) / b)]
  const x = p[0] + (q[0] - p[0]) * u,
    y = p[1] + (q[1] - p[1]) * u
  return { x, y, head: Math.atan2(q[0] - p[0], q[1] - p[1]) }
}

// 演出時間軸：第 t 秒時第 i 隻（0＝帶頭）在路線上的位置、要播的動作與不透明度。純函式，給測試用。
export function herdState(t, i, n, H = HERD) {
  const a = seg(H.from, H.flag),
    total = a + seg(H.flag, H.to)
  const s0 = a - H.lead, // 帶頭的起點
    reach = H.lead / H.speed // 帶頭走到旗子的時間
  // 帶頭：走到旗子 → 停 look 秒 → 繼續走；後面的保持間距，帶頭停下時一起停
  const lead = t < reach ? s0 + t * H.speed : t < reach + H.look ? a : a + (t - reach - H.look) * H.speed
  const s = lead - i * H.gap
  const stop = t >= reach && t < reach + H.look
  const role = stop ? (i === 0 ? 'alert' : 'idle') : 'walk'
  let alpha = Math.min(1, t / H.fadeIn)
  const out = total - s
  if (out < H.fadeOut) alpha = Math.min(alpha, Math.max(0, out / H.fadeOut))
  return { s, role, alpha, done: out <= 0 }
}
export const herdLength = (n, H = HERD) => {
  const a = seg(H.from, H.flag),
    total = a + seg(H.flag, H.to)
  return H.lead / H.speed + H.look + (total - a + (n - 1) * H.gap) / H.speed
}

// ctx：THREE、scene、E(X,Y,h)、ground(X,Y)、mobs()（地圖上的野獸）
export function mountHerd(ctx, H = HERD) {
  const { THREE, scene, E, ground } = ctx
  let show = null,
    hold = false // 錄影、測試用：hold 時每幀的自動推進略過，只接受 update(dt, true)
  function source() {
    return ctx.mobs?.().find((m) => m.sp === 'ibex' && m.g && m.cb && m.acts?.[m.cb.walk] && m.acts?.[m.cb.idle])
  }
  function play(rand = Math.random) {
    stop()
    const src = source()
    if (!src || !THREE.SkeletonUtils) return false
    const n = H.min + Math.floor(rand() * (H.max - H.min + 1))
    const c = src.cb
    const clip = (k) => src.acts[k]?.getClip()
    const roles = { walk: clip(c.walk), idle: clip(c.idle), alert: clip(c.alert) || clip(c.idle) }
    const herd = []
    for (let i = 0; i < n; i++) {
      const g = THREE.SkeletonUtils.clone(src.g)
      const mats = []
      g.traverse((o) => {
        if (!o.isMesh) return
        o.material = [].concat(o.material).map((m) => {
          const k = m.clone()
          k.transparent = true
          mats.push(k)
          return k
        })
        if (o.material.length === 1) o.material = o.material[0]
        o.frustumCulled = false
      })
      g.name = 'side:s02_herd'
      g.visible = false
      const mixer = new THREE.AnimationMixer(g.children[0])
      const acts = {}
      for (const [k, cl] of Object.entries(roles)) acts[k] = mixer.clipAction(cl)
      // 每隻錯開步伐，不要整排同步
      acts.walk.timeScale = H.speed / H.stride
      acts.walk.play()
      acts.walk.time = (i * 0.37) % acts.walk.getClip().duration
      scene.add(g)
      herd.push({ g, mats, mixer, acts, role: 'walk' })
    }
    show = { t: 0, n, herd, len: herdLength(n, H) }
    return true
  }
  function stop() {
    if (!show) return
    for (const a of show.herd) {
      scene.remove(a.g)
      a.mixer.stopAllAction()
      for (const m of a.mats) m.dispose()
    }
    show = null
  }
  function update(dt, step = false) {
    if (!show || (hold && !step)) return
    show.t += dt
    let alive = 0
    for (let i = 0; i < show.n; i++) {
      const a = show.herd[i],
        st = herdState(show.t, i, show.n, H)
      if (st.done) {
        a.g.visible = false
        continue
      }
      alive++
      const p = herdPoint(st.s, H)
      a.g.position.copy(E(p.x, p.y, ground(p.x, p.y)))
      a.g.rotation.set(0, Math.PI - p.head, 0)
      a.g.visible = st.alpha > 0.01
      for (const m of a.mats) m.opacity = st.alpha
      if (st.role !== a.role) {
        a.acts[st.role].reset().fadeIn(0.3).play()
        a.acts[a.role].fadeOut(0.3)
        a.role = st.role
      }
      a.mixer.update(dt)
    }
    if (!alive && show.t > 1) stop()
  }
  return {
    play,
    stop,
    update,
    state: () => (show ? { t: show.t, n: show.n, len: show.len, roles: show.herd.map((a) => a.role) } : null),
    destroy: stop,
    hold: (v) => (hold = !!v),
  }
}
