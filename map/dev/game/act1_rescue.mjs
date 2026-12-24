// 04「守燈，還是救人」的現場與演出：斷木壓著蓋文、露米跪在他前面拉著他的手 → 二選一 → 演完、兩人走遠 → 夜鉤猞才出場。
// 骨頭怎麼動在 dev/animation/rescue_motion.mjs；這裡管流程、鏡頭、字幕、斷木與讀檔還原。每一步都只看任務進度與這裡的時鐘：
//   時鐘只加遊戲每格的時間 → 切到背景時整段停住，回來從同一格接著演，鏡頭也不會先跑掉；
//   選完才存檔到第 4 步 → 演到一半重新整理不會重演，直接是「兩人已經進城、斷木躺在地上」。
// 救人：主角從燈旁衝過去 → 抬起斷木 → 露米把蓋文拖出來、拉起身 → 鏡頭切到主角背後，看露米攙著他往城裡走。
// 守燈：鏡頭看對岸再亮三下（這段時間露米把他拖出來）→ 切回來看她把蓋文拉起身 → 同樣攙著走。
// 人物、斷木都只在自己的畫面，不同步給其他玩家。

// 演出座標的原點與 +z 朝向（three 的水平轉角）。觀測台西側的平地，斷木往東南躺；北邊的斷台、東邊的河與第一盞燈都在鏡頭裡
export const SITE = Object.freeze({ x: 581.3, y: 348.7, yaw: -Math.PI / 4 })
const S0 = Math.sin(SITE.yaw), C0 = Math.cos(SITE.yaw)
// 演出座標（x, z）↔ 遊戲座標（X 往東、Y 往北）
export const toWorld = (x, z) => [SITE.x + x * C0 + z * S0, SITE.y + x * S0 - z * C0]
export const toStage = (X, Y) => { const u = X - SITE.x, v = Y - SITE.y; return [u * C0 + v * S0, u * S0 - v * C0] }
// 兩人走的路：現場 → 北門裡面
export const ROUTE = [[577.4, 340], [575.6, 326], [575, 306]]
// 夜鉤猞出場的時機：兩人走出這麼遠，或最多等這麼久
export const AWAY = { dist: 9, wait: 12 }
// 斷木上比木身高出來的地方（實測 BM1）：沿木頭的起、迄、高出多少。圓帽、中段鐵箍、另一端圓帽
const BANDS = [[-0.58, -0.38, 0.025], [1.8, 1.98, 0.05], [2.24, 2.42, 0.055]]
// 鏡頭（演出座標：眼睛、看哪裡）。choice＝抉擇對話開著時（人要落在畫面上半，下半是對話框）
const LOOK = 3.4   // 送行鏡頭的秒數
export const VIEWS = Object.freeze({
  choice: { eye: [-2.5, 1.3, 2.9], at: [0.75, -0.1, 0.35] },
  lift: { eye: [-2.48, 0.63, 1.36], at: [0.32, 0.51, 0.12] },
  pull: { eye: [-1.68, 1.13, 2.94], at: [0.83, 0.74, 1.46] },
})

export function createRescue(env) {
  const { T, P, CB, cam, CINE, toast, play } = env
  const st = { mode: 'off', t: 0, wait: 0, reply: null, then: null, log: 'none', s: 0, v: 0, halt: 0, n: 0, warm: 0, warmT: 0 }
  const stage = { matrix: new T.Matrix4(), quat: new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), SITE.yaw) }
  stage.matrix.compose(env.E(SITE.x, SITE.y, 0), stage.quat, new T.Vector3(1, 1, 1))
  const world = { matrix: new T.Matrix4(), quat: new T.Quaternion() }
  const o0 = env.E(0, 0, 0)   // three 座標與遊戲座標的平移
  const Gs = (x, z) => { const [X, Y] = toWorld(x, z); return env.ground(X, Y) }
  const Gw = (x, z) => env.ground(x - o0.x, o0.z - z)
  let M = null, log = null, beam = null, hp = null, gp = null, lp = null, path = null, loading = null, failed = false
  const smooth = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u) }
  const face = (yaw) => Math.PI - yaw   // three 的朝向 → 主角的 head（北為 0、順時針）

  function load() {
    if (M || failed) return
    env.log()   // 斷木跟著先載，撞台那一刻才不會空著
    loading ??= env.load().then((m) => { M = m }).catch((e) => { failed = true; console.log('rescue load fail', e.message) })
  }
  const walker = (n) => env.walker(n)
  const both = () => walker('gavin') && walker('lumi')
  function puppets() {
    if (!M || !both()) return false
    const make = (old, root, k) => { if (old && old.root === root) return old; old?.restore(); return new M.Puppet(T, root, k) }
    try {
      gp = make(gp, walker('gavin').g, 1)
      lp = make(lp, walker('lumi').g, 1)
      return true
    } catch (e) { failed = true; M = null; console.log('rescue rig fail', e.message); return false }
  }
  function heroRig() {
    const r = env.hero()
    if (!M || !r) return null
    try { if (!hp || hp.root !== r) hp = new M.Puppet(T, r, r.scale.x) } catch (e) { hp = null; console.log('rescue hero fail', e.message) }
    if (hp) hp.scale = r.scale.x
    return hp
  }
  // ---- 斷木 ----
  function logShow(tan) {
    if (!M) return
    if (!log) { log = env.log(M); if (!log) return }
    const x1 = M.LOG.x1, y = Gs(x1, 0) + M.logY(x1, tan)
    // 兩端照各自的地面高低再傾斜一點，躺平時才會貼地
    const lie = tan < 0.02 ? (Gs(M.LOG.x0, 0) - Gs(x1, 0)) / (x1 - M.LOG.x0) : 0
    log.position.set(x1, y, 0).applyMatrix4(stage.matrix)
    log.position.y = y
    log.rotation.set(0, SITE.yaw, -Math.atan(tan + lie), 'YXZ')
    log.visible = true
    beam = { y: y - M.LOG.r, lie }
  }
  // ---- 人的位置（名牌、碰撞、對話都看 w.X／w.Y） ----
  const v = new T.Vector3()
  function seat(w, p, m, yaw) {
    v.copy(p.at.Hips).applyMatrix4(m)
    w.X = v.x - o0.x
    w.Y = o0.z - v.z
    w.y = env.ground(w.X, w.Y)
    w.rot = yaw
    w.held = true
    w.g.position.set(v.x, w.y, v.z)
    w.g.rotation.y = yaw
    w.m.X = w.X
    w.m.Y = w.Y
    if (w.lab) { w.lab.X = w.X; w.lab.Y = w.Y; w.lab.y = w.y + w.lift }
  }
  const POSE = Math.PI + SITE.yaw
  function drawPair(t, wait = 0) {
    M.pairPose(gp, lp, t, Gs, wait)
    seat(walker('gavin'), gp, stage.matrix, SITE.yaw)
    seat(walker('lumi'), lp, stage.matrix, POSE)
    gp.apply(stage)
    lp.apply(stage)
  }
  function drawWalk(dt) {
    const g = walker('gavin'), l = walker('lumi'), c = path.at(st.s, {})
    // 玩家擋在正前方就停下來等，讓開了再走
    const px = P.X + o0.x - c.x, pz = o0.z - P.Y - c.z, al = px * Math.sin(c.yaw) + pz * Math.cos(c.yaw), sd = Math.abs(px * Math.cos(c.yaw) - pz * Math.sin(c.yaw))
    const stop = (al > 0 && al < 1.5 && sd < 1) || st.s >= path.length - 0.4
    st.halt = Math.max(0, Math.min(1, st.halt + (stop && st.v < 0.25 ? dt / 0.4 : -dt / 0.35)))
    const want = stop || st.join < M.TIME.walk ? 0 : (M.GAIT.stride / M.GAIT.cycle) * (st.halt > 0.3 ? 0 : 1)
    st.v += (want - st.v) * Math.min(1, dt * 4)
    st.s = Math.min(path.length, st.s + st.v * dt)
    M.supportPose(gp, lp, st.s, path, Gw, st.join, st.halt)
    // 攙行時各往外側偏頭，肩和腰的握點不變。
    gp.turn('Neck', 0.23, -0.1, 0.58).turn('Head', 0.32, -0.18, 0.51)
    lp.turn('Neck', 0.09, 0.14, -0.56).turn('Head', -0.06, 0.26, -0.48)
    const yaw = path.at(st.s, {}).yaw
    seat(g, gp, world.matrix, yaw)
    seat(l, lp, world.matrix, yaw)
    gp.apply(world)
    lp.apply(world)
  }
  function letGo() {
    for (const [n, p] of [['gavin', gp], ['lumi', lp]]) { p?.restore(); const w = walker(n); if (w) w.held = false }
  }
  // 鏡頭：演出座標的眼睛與焦點，直接寫進過場鏡頭；時間由這裡推，不看牆上的時鐘
  function aim(e, a, cut) {
    const [X, Y] = toWorld(a[0], a[2]), [ex, ey] = toWorld(e[0], e[2]), g = env.ground(SITE.x, SITE.y)
    if (cut || CINE.shot !== 'a1') { Object.assign(CINE, { t: cut ? 0.7 : 0, dur: 1e9, shot: 'a1', start: 0, from: [0, 0, 0] }) }
    CINE.X = X; CINE.Y = Y; CINE.z = g + a[1]
    CINE.from[0] = ex; CINE.from[1] = ey; CINE.from[2] = Math.max(g + e[1], env.ground(ex, ey) + 0.48)
  }
  // 鏡頭滑過去（不是跳過去）：從抉擇對話那個鏡頭接著移，全程不會穿過觀測台
  function glide(view, dt, rate = 2.6, cut = false) {
    if (cut || !st.eye) { st.eye = [...view.eye]; st.at = [...view.at] }
    const u = 1 - Math.exp(-dt * rate)
    for (let i = 0; i < 3; i++) { st.eye[i] += (view.eye[i] - st.eye[i]) * u; st.at[i] += (view.at[i] - st.at[i]) * u }
    aim(st.eye, st.at, cut)
    if (CINE.shot === 'a1') CINE.t = Math.min(CINE.t + dt, 1e6)
  }
  // 送行：站在主角右後方，主角在畫面左邊，兩人在中間偏右往城裡走
  function farewell(dt, cut) {
    const g = walker('gavin'), l = walker('lumi'), mx = (g.X + l.X) / 2, my = (g.Y + l.Y) / 2, d = Math.hypot(mx - P.X, my - P.Y) || 1, ux = (mx - P.X) / d, uy = (my - P.Y) / d
    const e = [P.X - ux * 2.5 + uy * 1.9, P.Y - uy * 2.5 - ux * 1.9], z = P.y + 1.95
    if (cut) { Object.assign(CINE, { shot: 'a1', t: 0.7, dur: 0.7 + LOOK, start: 0, from: [e[0], e[1], z], X: mx, Y: my, z: g.y + 0.95 }) }
    const u = cut ? 1 : Math.min(1, dt * 4)
    CINE.X += (mx - CINE.X) * u; CINE.Y += (my - CINE.Y) * u; CINE.z += (g.y + 0.95 - CINE.z) * u
    CINE.from[0] += (e[0] - CINE.from[0]) * u; CINE.from[1] += (e[1] - CINE.from[1]) * u; CINE.from[2] = z
    // 交還給玩家的跟隨鏡頭也看得到他們：往左偏 40 度，鏡頭才不會退到觀測台旁邊、被柱子擋住半個畫面
    if (st.watch !== 'free') P.head = Math.atan2(ux, uy)
    st.yaw = cam.yaw = Math.atan2(ux, uy) - 0.7
  }
  function hold(on) { env.hold(on) }

  // ---- 進度 → 現場。讀檔、重新整理、切換分頁都走這裡 ----
  function sync(q) {
    const on4 = q?.quest === '04', s = q?.step ?? 0
    if (on4) load()
    if (busy()) return
    if (on4 && s === 3) { if (st.mode !== 'pinned') { st.mode = 'pinned'; st.wait = 0 } st.log = 'rest'; return }
    if (st.mode === 'pinned') { st.mode = 'off'; letGo() }
    // 斷木留到進城報信說完話（對白才說它後來整個滑下山坡），那時玩家在藥草屋，看不到它收走
    st.log = on4 && s >= 4 ? 'flat' : 'none'
  }
  const busy = () => !['off', 'pinned', 'leave'].includes(st.mode)
  // 抉擇：then＝兩人走遠、夜鉤猞可以出場
  function start(reply, then) {
    load()
    Object.assign(st, { mode: 'load', t: 0, reply, then, n: 0, s: 0, v: 0, halt: 0, join: 0, home: false })
    env.busy(true)
    hold(true)
    // 換裝置、離線很久再回來，或在別處倒下：接回信號柱旁再演
    if (Math.hypot(P.X - 585, P.Y - 348) > 25) { env.teleport(584, 346.5); cam.yaw = P.head = Math.atan2(-5, 3.3) }
    ready()
  }
  function ready() {
    if (failed || !puppets() || !env.place()) return
    st.t = 0
    st.log = 'rest'
    if (st.reply === 'partial') { st.mode = 'run'; toast('你鬆開燈柄衝過去，把蓋文從斷木底下拖了出來。'); glide(VIEWS.choice, 0, 1, true) }
    else { st.mode = 'lamp'; toast('你穩住燈柄。對岸又閃了三下，燈盤上的刻針跟著劃出三道痕。'); env.lampShot() }
  }
  // 演出結束（或中斷）：把操作、鏡頭、介面全部還給玩家
  function finish() {
    hold(false)
    env.cut(0)
    if (CINE.shot === 'a1') { if (st.mode === 'leave' && !CB.dead) { CINE.t = Math.max(CINE.t, CINE.dur - 0.7); st.fade = true } else { CINE.shot = null; CINE.t = CINE.dur = 0 } }
    env.busy(false)
    const f = st.then, y0 = cam.yaw
    st.then = null
    f?.()
    // 夜鉤猞從另一頭出場：鏡頭用半秒轉過去，不要一格跳過去
    if (cam.yaw !== y0) { st.turn = { to: cam.yaw, t: 0.6 }; cam.yaw = y0 }
  }
  function depart(cut) {
    st.mode = 'leave'
    st.join = 0
    st.s = st.v = st.halt = 0
    st.log = 'flat'
    const [X, Y] = toWorld(0.93, 1.6), at = (x, y) => [x + o0.x, o0.z - y]
    path = M.walkPath(T, [at(X, Y), ...ROUTE.map(([x, y]) => at(x, y))], SITE.yaw + 0.25)
    env.leave(true)
    st.watch = cut
    if (cut) {
      toast('露米：「我先帶他回城！你自己小心，那東西還在附近！」')
    }
  }
  // 主角倒下、模型載不到：兩人照樣離場，不留在戰場上
  function abort() {
    hp?.restore()
    if (M && gp && lp && both()) { if (st.mode !== 'leave') depart(false); st.join = 9 } else { letGo(); st.mode = 'off'; st.log = 'flat'; env.leave(false) }
    finish()
  }

  function tick(dt) {
    // 送行鏡頭用 0.7 秒滑回跟隨鏡頭
    if (st.fade && ((CINE.t += dt) >= CINE.dur || CINE.shot !== 'a1' || CB.dead)) { st.fade = false; if (CINE.shot === 'a1') { CINE.shot = null; CINE.t = CINE.dur = 0 } }
    if (st.turn) {
      const d = st.turn.to - cam.yaw
      cam.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * 9)
      if ((st.turn.t -= dt) <= 0) st.turn = null
    }
    if (st.mode === 'off' && st.log === 'none') { if (log?.visible && !env.seen(SITE.x, SITE.y)) log.visible = false; return }
    if (!M) { load(); if (busy()) { st.t += dt; if (failed || st.t > 12) abort() } return }
    if (busy() && CB.dead) return abort()
    st.t += dt
    st.wait += dt
    const TM = M.TIME
    if (st.mode === 'load') { ready(); if (st.mode === 'load' && st.t > 12) return abort() }
    if (st.mode === 'pinned') {
      if (puppets() && env.place()) drawPair(0, st.wait)
      logShow(M.logTan(0))
      // 人和斷木都擺好半秒後，趁玩家在看對話，每 0.1 秒往一個方向先畫一格
      if (log && gp && st.warm < 4 && st.wait > 0.5 && (st.warmT += dt) > 0.1) { st.warmT = 0; if (env.warm?.(st.warm)) st.warm++ }
      return
    }
    if (st.mode === 'off') { if (st.log === 'flat') logShow(0); return }
    if (st.mode === 'load') return
    if (busy()) env.guard()   // 演出中不會被路過的野獸打斷

    if (st.mode === 'lamp') {
      if (st.n < 3 && st.t > 0.35 + st.n * 0.5) { st.n++; env.lampFlash() }
      drawPair(0, st.wait)
      logShow(M.logTan(0))
      if (st.t > 1.95) env.cut(1)
      // 鏡頭還看著對岸：黑一下，露米已經把他從斷木底下拖出來，正要拉他起身
      if (st.t > 2.15) { st.mode = 'pull'; st.t = TM.kneel - 0.1; glide(VIEWS.pull, 0, 1, true); env.cut(0) }
      return
    }
    if (st.mode === 'run') {
      drawPair(0, st.wait)
      logShow(M.logTan(0))
      const [tx, ty] = toWorld(0, -1.45), dx = tx - P.X, dy = ty - P.Y, D = Math.hypot(dx, dy)
      cam.yaw = Math.atan2(dx, dy)
      glide(VIEWS.lift, dt)
      // 路被擋住（0.3 秒沒有更靠近）或跑太久就黑一下直接接到斷木旁，不讓他對著柱子空跑
      if (st.near == null || D < st.near - 0.1) { st.near = D; st.nt = st.t }
      const stuck = st.t > 1.6 || st.t - st.nt > 0.3
      if (D > 0.45 && !stuck && !st.black) { env.run(true); return }
      env.run(false)
      if (D > 0.45 && !st.black) { st.black = st.t; env.cut(1); return }
      if (st.black && st.t - st.black < 0.2) return
      if (st.black) { env.teleport(tx, ty); env.cut(0) }
      st.jump = !!st.black
      st.near = st.nt = st.black = null
      st.mode = 'lift'
      st.t = 0
      st.from = [P.X, P.Y]
      return
    }
    if (st.mode === 'lift' || st.mode === 'pull') {
      const t = st.t, me = st.mode === 'lift'
      drawPair(t, st.wait)
      logShow(me ? M.logTan(t) : 0)
      if (me) {
        const h = heroRig()
        // 頭 0.22 秒從跑步接進動作，最後 0.35 秒交還待機
        const w = (st.jump ? 1 : smooth(0, 0.22, t)) * (1 - smooth(TM.stood - 0.2, TM.cut - 0.02, t))
        if (h) {
          M.heroPose(h, t, Gs)
          v.copy(h.at.Hips).applyMatrix4(stage.matrix)
          const u = st.jump ? 1 : smooth(0, 0.3, t), X = v.x - o0.x, Y = o0.z - v.z
          P.X = st.from[0] + (X - st.from[0]) * u
          P.Y = st.from[1] + (Y - st.from[1]) * u
          P.head = face(SITE.yaw)
          env.heroAt()
          h.apply(stage, w)
        }
        cam.yaw = face(SITE.yaw)
        if (st.n < 1 && t > TM.try1) { st.n = 1; play('mine', 0.25) }
        if (st.n < 2 && t > TM.thud) { st.n = 2; env.thud(...toWorld(-0.1, 0)) }
      }
      // 先貼低看雙手托木，沿著木頭抬起的方向升高，再跟著露米往後退。
      if (me && t < TM.up) {
        const k = smooth(TM.try1, TM.up, t)
        glide({ eye: [-2.48 - 0.31*k, 0.63 + 0.59*k, 1.36 + 0.45*k], at: [0.32, 0.51 + 0.38*k, 0.12 + 0.29*k] }, dt, 4)
      } else glide(VIEWS.pull, dt, me ? 1.7 : 1)
      if (t >= TM.cut) { hp?.restore(); depart(true); drawWalk(0); farewell(0, true) }
      return
    }
    // ---- 兩人往城裡走 ----
    st.join += dt
    drawWalk(dt)
    logShow(0)
    if (!st.then) return
    if (st.watch === true) {
      if (CINE.shot === 'a1') { CINE.t += dt; farewell(dt) }
      if (CINE.shot !== 'a1' || CINE.t >= CINE.dur - 0.7) { st.watch = CINE.shot === 'a1' ? 'free' : false; st.px = P.X; st.py = P.Y; hold(false) }
    } else if (st.watch === 'free') {
      // 操作已經還給玩家。鏡頭先留在送行的取景（主角緊貼觀測台，跟隨鏡頭會被台子擋掉半邊），玩家一走動、一轉視角就滑回去
      if (CINE.shot !== 'a1' || Math.hypot(P.X - st.px, P.Y - st.py) > 0.12 || Math.abs(cam.yaw - st.yaw) > 0.004) { st.watch = false; st.fade = CINE.shot === 'a1' } else farewell(dt)
    }
    if (st.s >= AWAY.dist || st.join >= AWAY.wait) return finish()
    // 鏡頭還給玩家之後不能像沒事發生：露米回頭喊、草叢裡傳來低吼（牠還沒出場，只有聲音）
    if (st.n < 20 && st.join > 4) { st.n = 20; env.tracker(); toast('露米回頭喊：「撞台子的那隻還沒走！你先把劍拔出來！」') }
    else if (st.n === 20 && st.join > 6.6) { st.n = 21; env.growl(); toast('觀測台另一頭的草叢裡，傳來一聲低吼。') }
  }

  return {
    st, tick, sync, start, load,
    // 躺平的斷木踩得上去：主角在 (X, Y) 該踩多高（沒碰到回傳負無限大）。腳寬約 0.18 m，先用腳側去碰圓木，再往外 0.15 m 緩緩降到地面，不會一下子跳高
    floor(X, Y) {
      if (st.log !== 'flat' || !log?.visible || !beam) return -Infinity
      const { x0, x1, r } = M.LOG, dx = X - SITE.x, dy = Y - SITE.y
      if (dx * dx + dy * dy > 16) return -Infinity
      const [x, z] = toStage(X, Y), s = Math.hypot(Math.max(0, x0 - x, x - x1), z) - 0.18
      if (s >= r + 0.15) return -Infinity
      const u = Math.max(x0, Math.min(x1, x)), k = s <= 0 ? 1 : s < r ? (1 + Math.sqrt(1 - (s * s) / (r * r))) / 2 : (r + 0.15 - s) / 0.3
      let top = 2 * r
      // 腳掌前後約 0.12 公尺，走到鐵箍前就先抬
      for (const [a, b, up] of BANDS) top += up * (1 - Math.max(0, Math.min(1, (Math.max(a - u, u - b) - 0.1) / 0.1)))
      return beam.y + (x1 - u) * beam.lie + top * k
    },
    // 每格更新動畫之前：把骨頭還給原本的動作
    restore() { hp?.restore(); gp?.restore(); lp?.restore() },
    // 兩人已經走到北門裡、或畫面外：收進照護廊之前先放手
    release() { if (st.mode === 'leave') st.mode = 'off'; letGo() },
    get busy() { return busy() },
    // 送行鏡頭還留著、但操作已經是玩家的：轉視角要收得到
    get free() { return st.watch === 'free' || !!st.fade },
    get leaving() { return st.mode === 'leave' },
    get arrived() { return st.mode === 'leave' && !!path && st.s >= path.length - 0.5 },
    get pinned() { return st.mode === 'pinned' && !!M },
    get parts() { return { M, gp, lp, hp, log, path } },
    // 抉擇對話開著時的鏡頭：固定看著被壓住的蓋文和露米（讀檔進來也一樣）
    choiceView() {
      const g = env.ground(SITE.x, SITE.y), { eye, at } = VIEWS.choice, [ex, ey] = toWorld(eye[0], eye[2]), [ax, ay] = toWorld(at[0], at[2]), [X, Y] = toWorld(0.7, 0.9)
      return { X, Y, eye: [ex, ey, g + eye[1]], at: [ax, ay, g + at[1]] }
    },
  }
}
