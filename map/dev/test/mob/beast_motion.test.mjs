// 野獸動作品質：用離線舞台（stage.mjs）跑正式的播放流程，逐格量姿勢。數字是製作人看得出好壞的界線，不是現值照抄。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stage, probe, THREE as T } from './stage.mjs'
import { leap, LEAPS } from './leap_shape.mjs'
import { battle, measure, FIGHTS } from './battle.mjs'

const flat = await stage()
const aim = (S, m, d) => {
  S.P.X = m.X + Math.sin(m.head) * d
  S.P.Y = m.Y + Math.cos(m.head) * d
}
// 遊走：照 stepMobs 自己走，前 pre 格不量
async function walk(S, sp, n, seen, pre = 100) {
  const m = await S.spawn(sp),
    p = probe(m, S.ground)
  S.env.window.RC_SAFE = true
  m.st = 'walk'
  m.t = 99
  m.tx = m.X
  m.ty = m.Y + 60
  for (let i = 0; i < pre + n; i++) {
    aim(S, m, -11)
    S.tick()
    if (i >= pre) seen(p.read(), m, p)
  }
}

test('夜鉤猞站立與走路：骨盆不低於 1.65 m，前腿大致伸直，不再肘腕折平跪著走', async () => {
  // 前腿＝上臂骨到腕，骨長合計 1.07 m。原本骨盆 1.51～1.62 m、前腿只剩 0.56～0.85 m
  const leg = (p, s) => p.bone('frontUpr' + s).getWorldPosition(new T.Vector3()).distanceTo(p.bone('frontHorselink' + s).getWorldPosition(new T.Vector3()))
  const S = flat,
    m = await S.spawn('lynx'),
    p = probe(m)
  S.env.window.RC_SAFE = true
  aim(S, m, 12)
  for (let i = 0; i < 120; i++) {
    S.tick()
    if (i < 40) continue
    assert.ok(p.read().hip.y > 1.65, '待機骨盆 ' + p.read().hip.y)
    assert.ok(leg(p, 'L') > 0.95 && leg(p, 'R') > 0.95, '待機前腿 ' + leg(p, 'L'))
  }
  const span = []
  await walk(S, 'lynx', 90, (r, m, p) => {
    assert.ok(r.hip.y > 1.65, '走路骨盆 ' + r.hip.y)
    assert.ok(Math.min(...r.feet) < 0.04, '四掌全離地')
    span.push(leg(p, 'L'), leg(p, 'R'))
  })
  assert.ok(Math.min(...span) > 0.74, '走路前腿最短 ' + Math.min(...span))
})

test('坡地走路：前掌落在坡面上，整隻不被墊高（原本夜鉤猞上坡離地 6～16 公分）', async () => {
  for (const k of [0.25, -0.25]) {
    const S = await stage({ ground: (x, z) => -z * k })
    for (const sp of ['lynx', 'wolf', 'boar'])
      await walk(S, sp, 60, (r) => assert.ok(Math.min(...r.feet) < 0.04, `${sp} 坡度 ${k} 離地 ${Math.min(...r.feet)}`))
  }
})

// 受擊結束切回走跑、以及走跑切進受擊之後：吻端與四掌相對身體的單格位移
test('受擊接回走跑：前三格單格位移有上限，不再瞬移（原本野豬四蹄 45、灰狼吻端 39、夜鉤猞頭 50 公分）', async () => {
  const cap = { wolf: 0.2, boar: 0.15, lynx: 0.24 }
  const S = flat
  for (const sp in cap)
    for (const dur of [0.2, 0.6])
      for (const run of [false, true]) {
        const m = await S.spawn(sp),
          p = probe(m),
          c = m.cb
        S.env.window.RC_SAFE = false
        c.agg = true
        c.st = 'chase'
        const step = () => {
          c.cd = 99
          aim(S, m, run ? 7 : 3.2)
          S.tick()
        }
        for (let i = 0; i < 60; i++) step()
        S.mobStagger(m, dur)
        let last = null, seen = 0
        for (let i = 0; i < 60 && seen < 3; i++) {
          const was = c.st
          step()
          const now = p.local(p.read())
          if (c.st === 'chase') {
            seen++
            for (const k in now) {
              const d = Math.hypot(...now[k].map((v, j) => v - last[k][j]))
              assert.ok(d < cap[sp], `${sp} 硬直 ${dur} ${run ? '奔跑' : '站立'} 接回第 ${seen} 格 ${k} 跳 ${(d * 100).toFixed(0)} 公分`)
            }
          } else assert.equal(was, 'stag')
          last = now
        }
        assert.equal(seen, 3)
      }
})

test('死亡一中刀就倒：髖部 0.8 秒內落地，左右都會倒，近景遠景都算；揚塵對上落地，屍體留在原地', async () => {
  const S = flat
  for (const sp of ['wolf', 'boar', 'deer', 'ibex'])
    for (const far of [false, true]) {
      const side = []
      for (const pick of [0.1, 0.9]) {
        const m = await S.spawn(sp),
          p = probe(m),
          what = `${sp} ${far ? '遠景' : '近景'} ${pick < 0.5 ? '左' : '右'}`
        S.env.window.RC_SAFE = true
        aim(S, m, far ? 40 : 6)
        for (let i = 0; i < 20; i++) S.tick()
        S.falls.length = 0
        const from = p.read().hip.y,
          random = Math.random
        Math.random = () => pick
        S.mobDie(m, 0)
        Math.random = random
        const hip = []
        let r, last, jump = 0
        for (let i = 0; i < 150; i++) {
          S.tick()
          r = p.read(1 / 60, i === 149)
          hip.push(r.hip.y)
          const now = p.local(r)
          // 混合兩段時後腿曾經中途換邊，單格甩 1 公尺
          if (last && i > 6) for (const k in now) jump = Math.max(jump, Math.hypot(...now[k].map((v, j) => v - last[k][j])))
          last = now
        }
        assert.equal(!!m.rig?.on, !far && !!m.rig, what)
        const end = hip.at(-1),
          down = hip.findIndex((h) => h < end + 0.08) / 60,
          half = hip.findIndex((h) => h < (from + end) / 2) / 60
        // 岩羊片段本來就在 0.8 秒倒下
        assert.ok(half < (sp === 'ibex' ? 0.8 : 0.67) && down < 0.85, `${what} 半倒 ${half} 落地 ${down}`)
        assert.ok(end < 0.55 && r.low > -0.02 && r.low < 0.05, `${what} 末格髖 ${end} 最低點 ${r.low}`)
        assert.ok(jump < 0.45, `${what} 單格甩 ${jump}`)
        assert.equal(S.falls.length, 1)
        assert.ok(Math.abs(S.falls[0] - down) < 0.17, `${what} 揚塵 ${S.falls[0]} 落地 ${down}`)
        assert.ok(Math.hypot(r.hip.x - m.g.position.x, r.hip.z - m.g.position.z) < 1.05, what + ' 屍體離開原地')
        side.push(p.local(r).crown[1])
      }
      assert.ok(side[0] * side[1] < 0, `${sp} 左右倒向相同 ${side}`)
    }
})

test('岩羊重受擊：用製作人補的縮身片段，頭閃開、身體後坐，和輕受擊看得出差別；一直有蹄踩地', async () => {
  const S = flat,
    out = {}
  for (const [k, dur] of [['輕', 0.18], ['重', 0.6]]) {
    const m = await S.spawn('ibex'),
      p = probe(m),
      c = m.cb
    S.env.window.RC_SAFE = true
    aim(S, m, 8)
    for (let i = 0; i < 30; i++) S.tick()
    const a = p.local(p.read()),
      hip = p.read().hip
    S.mobStagger(m, dur)
    c.rcP = 0.6
    if (dur >= 0.35) assert.equal(c.anim, 'ibex_cower')
    let head = 0, sink = 0
    while (c.st === 'stag') {
      S.tick()
      const r = p.read(),
        b = p.local(r)
      head = Math.max(head, Math.hypot(...b.snout.map((v, j) => v - a.snout[j])))
      sink = Math.max(sink, r.hip.distanceTo(hip))
      assert.ok(Math.min(...r.feet) < 0.04)
    }
    out[k] = { head, sink }
  }
  assert.ok(out.重.head > 0.6 && out.重.head > 1.6 * out.輕.head, JSON.stringify(out))
  assert.ok(out.重.sink > 0.3 && out.重.sink > 1.6 * out.輕.sink, JSON.stringify(out))
})

test('判傷那一格，攻擊部位在主角身上：口鼻、角、爪的水平距離與高度', async () => {
  // [物種, 招式, 主角距離, 部位, 離主角中心最多, 高度下限, 高度上限]。主角高 1.55 m
  const list = [
    ['wolf', 'wolf_bite', 4, 'snout', 0.95, 0.75, 1.4],
    ['wolf', 'wolf_bite', 5, 'snout', 0.95, 0.9, 1.4],
    ['wolf', 'wolf_bite', 6, 'snout', 0.95, 0.9, 1.45],
    ['deer', 'deer_charge', 4, 'crown', 0.6, 0.9, 1.5],
    ['deer', 'deer_charge', 5.5, 'crown', 0.6, 0.9, 1.5],
    ['ibex', 'ibex_ram', 5, 'crown', 0.7, 0.9, 1.4],
    ['ibex', 'ibex_ram', 8, 'crown', 0.7, 0.9, 1.4],
    ['lynx', 'tiger_swipe', 3.4, 'pawR', 0.6, 0.9, 1.55],
    ['lynx', 'tiger_swipe', 4, 'pawR', 1, 0.9, 1.55],
  ]
  const S = flat
  for (const [sp, mv, d, part, reach, lo, hi] of list) {
    const m = await S.spawn(sp),
      p = probe(m),
      c = m.cb
    S.env.window.RC_SAFE = false
    c.agg = true
    c.st = 'chase'
    for (let i = 0; i < 20; i++) {
      c.cd = 99
      aim(S, m, d)
      S.tick()
    }
    S.hits.length = 0
    S.start(m, mv)
    const M = c.moves[mv]
    let r, top = -1, n = 0
    while (!c.hitDone && n++ < 200) {
      S.tick()
      r = p.read()
    }
    const what = `${sp} ${mv} 距離 ${d}`
    assert.equal(S.hits.length, 1, what + ' 沒打中')
    // 判傷時間不變：有 at 的照表，沒有的在出手段內
    if (M.at) assert.ok(Math.abs(n / 60 - c.wind - M.at) < 0.035, what + ' 判傷時間 ' + n / 60)
    const v = r.at[part],
      far = Math.hypot(v.x - (S.P.X - 600), v.z - (550 - S.P.Y)),
      h = v.y - r.y0
    assert.ok(far < reach, `${what} ${part} 離主角 ${far.toFixed(2)} m`)
    assert.ok(h > lo && h < hi, `${what} ${part} 高 ${h.toFixed(2)} m`)
    // 野鹿、岩羊撞到之後才上挑
    if (part === 'crown') {
      for (let i = 0; i < 14; i++) {
        S.tick()
        r = p.read()
        top = Math.max(top, r.at.crown.y - r.y0)
      }
      assert.ok(top > h + 0.12, `${what} 沒有上挑 ${h} → ${top}`)
    }
  }
})

test('野豬甩牙旋身：身體真的轉滿一圈，甩牙最快的那格對準判傷，四蹄輪流踩地換步；遠景也轉', async () => {
  const S = flat
  for (const far of [false, true]) {
    const m = await S.spawn('boar'),
      p = probe(m),
      c = m.cb
    S.env.window.RC_SAFE = false
    c.agg = true
    c.st = 'chase'
    for (let i = 0; i < 20; i++) {
      c.cd = 99
      aim(S, m, far ? 40 : 2.4)
      S.tick()
    }
    S.hits.length = 0
    S.start(m, 'boar_spin')
    const M = c.moves.boar_spin,
      chest = p.bone('chest'),
      hips = p.bone('hips'),
      a = new T.Vector3(),
      b = new T.Vector3(),
      face = () => (chest.getWorldPosition(a).sub(hips.getWorldPosition(b)), Math.atan2(a.x, a.z))
    let yaw = face(), sum = 0, most = 0, fast = 0, hit = 0, held = 0, turning = 0
    const toes = ['frontToeL', 'frontToeR', 'rearToeL', 'rearToeR'].map((n) => p.bone(n))
    let last = toes.map((o) => o.getWorldPosition(new T.Vector3()))
    const head = m.head
    for (let i = 1; i <= Math.round((M.wind + M.strike + M.recover) * 60); i++) {
      c.cd = 99
      S.tick()
      const y = face(),
        d = Math.atan2(Math.sin(y - yaw), Math.cos(y - yaw))
      yaw = y
      sum += d
      if (d > most) [most, fast] = [d, i]
      if (!hit && c.hitDone) hit = i
      const now = toes.map((o) => o.getWorldPosition(new T.Vector3()))
      if (d > 0.12) {
        turning++
        // 整隻平轉時四蹄位移都等於轉角乘半徑；有踩地換步，至少一蹄幾乎不動
        const ratio = Math.min(...now.map((v, j) => Math.hypot(v.x - last[j].x, v.z - last[j].z) / (d * Math.hypot(v.x - m.g.position.x, v.z - m.g.position.z))))
        if (ratio < 0.35) held++
      }
      last = now
    }
    assert.ok(Math.abs(sum - 2 * Math.PI) < 0.35, `${far ? '遠景' : '近景'} 只轉了 ${sum.toFixed(2)} 弧度`)
    assert.ok(Math.abs(fast - hit) <= 2, `最快在第 ${fast} 格，判傷第 ${hit} 格`)
    assert.ok(Math.abs(hit / 60 - c.wind - M.at) < 0.035)
    assert.ok(Math.abs(m.head - head) < 0.2, '判定用的朝向不能跟著轉')
    if (!far) assert.ok(turning > 8 && held / turning > 0.6, `換步 ${held}/${turning}`)
    S.hits.length = 0
  }
})

test('奔跑：野豬不再整段飄著，野鹿、岩羊的蹄子踩得住', async () => {
  const S = flat
  async function run(sp, flee) {
    const m = await S.spawn(sp),
      p = probe(m),
      c = m.cb,
      slip = []
    let air = 0
    S.env.window.RC_SAFE = false
    c.agg = true
    c.st = 'chase'
    c.hpSeen = c.hp
    c.flee = sp === 'ibex'
    for (let i = 0; i < 210; i++) {
      c.cd = 99
      if (flee) {
        // 逃跑選路要整張地圖，這裡直接給正前方的出口
        S.env.navLine = S.env.navTurnClear = () => true
        aim(S, m, -9)
        Object.assign(c, { t: 0.5, escapeT: 1e9, fromX: S.P.X, fromY: S.P.Y, exitX: m.X + Math.sin(m.head) * 9, exitY: m.Y + Math.cos(m.head) * 9 })
      } else aim(S, m, 7.5)
      S.tick()
      if (i < 70) continue
      const r = p.read()
      slip.push(...r.slip)
      if (Math.min(...r.feet) > 0.045) air++
    }
    assert.ok(m.va > 0.9 * c.speed, sp + ' 沒有跑起來 ' + m.va)
    slip.sort((a, b) => a - b)
    return { air: air / 140, slip: slip[slip.length >> 1], most: slip[Math.floor(slip.length * 0.9)] }
  }
  const boar = await run('boar', false)
  assert.ok(boar.air < 0.1 && boar.slip < 0.5, JSON.stringify(boar))
  // 第九串：起播相位是亂數，種子 10 的岩羊滑 1.66 公尺／秒。每蹄著地只有兩三格，沒釘住就看運氣
  for (const sp of ['deer', 'ibex']) for (const seed of [2, 10, 14, 7919]) {
    const old = Math.random
    let x = seed
    Math.random = () => (x = (x * 16807) % 2147483647) / 2147483647
    const r = await run(sp, true).finally(() => (Math.random = old))
    // 野鹿落蹄改用 Blender 重烘：最糟的一成從每秒 10.5 公尺降到 2.5。每一下都踩著地之後，一般滑移在每秒九公尺的奔跑裡是 0.6（一格一公分）
    assert.ok(r.slip < (sp === 'deer' ? 0.75 : 0.3) && r.most < (sp === 'ibex' ? 3 : 4), sp + ' 種 ' + seed + JSON.stringify(r))
  }
})

test('夜鉤猞登場：三秒內演完，踏地那格吼聲揚塵震動一次，咆哮時眼睛看前方，不傷人、不穿地', async () => {
  const S = flat,
    m = await S.spawn('lynx'),
    p = probe(m),
    c = m.cb
  S.env.window.RC_SAFE = false
  aim(S, m, 14)
  // 照 __demo.lynx 的設定
  Object.assign(c, { st: 'roam', agg: false, introT: 2.9, show: 'roar', showT: 0 })
  S.falls.length = S.hits.length = 0
  S.CB.shake = 0
  const chin = p.bone('head'),
    dir = new T.Vector3(),
    q = new T.Quaternion()
  // 靜止姿勢頭部的正前方，換到頭骨座標，之後每格轉回來看俯仰
  const rest = await S.spawn('lynx')
  rest.rig.skin.skeleton.pose()
  rest.g.rotation.set(0, 0, 0)
  rest.g.updateMatrixWorld(true)
  const face = new T.Vector3(0, 0, 1).applyQuaternion(probe(rest).bone('head').getWorldQuaternion(q).invert())
  S.MOBS.length = 0
  S.MOBS.push(m)
  let frames = 0
  const pitch = [] // 待機 4～20 度；原片咆哮 50～60 度
  while (c.introT > 0 && frames < 400) {
    S.tick()
    frames++
    const r = p.read(1 / 60, true)
    assert.ok(r.low > -0.03 && r.low < 0.08, `第 ${frames} 格離地 ${r.low}`)
    if (frames / 60 > 0.95 && frames / 60 < 2.1) pitch.push((Math.asin(dir.copy(face).applyQuaternion(chin.getWorldQuaternion(q)).y) * 180) / Math.PI)
  }
  assert.ok(frames / 60 > 2 && frames / 60 <= 3, '總長 ' + frames / 60)
  assert.equal(c.st, 'chase')
  assert.equal(c.show, null)
  assert.equal(S.hits.length, 0)
  assert.equal(S.falls.length, 1)
  assert.ok(S.CB.shake > 0)
  pitch.sort((a, b) => a - b)
  assert.ok(pitch[0] > 0 && pitch.at(-1) < 32, `咆哮時頭部俯仰 ${pitch[0].toFixed(0)}～${pitch.at(-1).toFixed(0)} 度`)
})

test('夜鉤猞重受擊：縮身撐住再站回來，硬直結束不瞬移；輕受擊維持原片', async () => {
  const S = flat
  for (const dur of [0.4, 0.6, 1.3]) {
    const m = await S.spawn('lynx'),
      p = probe(m),
      c = m.cb
    S.env.window.RC_SAFE = false
    c.agg = true
    c.st = 'chase'
    for (let i = 0; i < 20; i++) ((c.cd = 99), aim(S, m, 5), S.tick())
    const y = p.read().at.crown.y
    S.mobStagger(m, dur)
    let low = 9, last, jump = 0
    for (let i = 0; i < dur * 60 + 6; i++) {
      c.cd = 99
      S.tick()
      const now = p.local(p.read())
      if (c.st === 'stag') {
        assert.equal(m.rig.os.n, 'L_leopard_sesuo')
        low = Math.min(low, now.crown[2])
      } else for (const k in now) jump = Math.max(jump, Math.hypot(...now[k].map((v, j) => v - last[k][j])))
      last = now
    }
    assert.ok(low < y - 0.7, `硬直 ${dur} 頭只低了 ${y - low}`)
    assert.ok(jump < 0.3, `硬直 ${dur} 接回跳 ${jump}`)
    S.mobStagger(m, 0.2)
    S.tick()
    assert.equal(m.rig.os.n, 'L_hitL')
  }
})

test('狼對峙側移：身體朝著玩家，四掌往移動方向踏步，不再播往前走卻橫著滑', async () => {
  const S = flat,
    m = await S.spawn('wolf'),
    p = probe(m),
    c = m.cb
  S.env.window.RC_SAFE = false
  c.agg = true
  c.st = 'chase'
  const toes = ['frontToeL', 'frontToeR', 'rearToeL', 'rearToeR'].map((n) => p.bone(n)),
    side = toes.map(() => []),
    front = toes.map(() => []),
    slip = []
  for (let i = 0; i < 160; i++) {
    // 往正右方 1.8 m/s 走，頭一直朝北看玩家
    c.introT = 99
    m.head = 0
    m.X += 1.8 / 60
    S.P.X = m.X
    S.P.Y = m.Y + 4
    S.tick()
    if (i < 50) continue
    slip.push(...p.read().slip)
    toes.forEach((o, k) => {
      const v = o.getWorldPosition(new T.Vector3()).sub(m.g.position)
      side[k].push(v.x)
      front[k].push(v.z)
    })
  }
  c.introT = 0
  const span = (a) => Math.max(...a) - Math.min(...a)
  slip.sort((a, b) => a - b)
  for (let k = 0; k < 4; k++) assert.ok(span(side[k]) > 0.3 && span(side[k]) > 0.9 * span(front[k]), `第 ${k} 腳 左右 ${span(side[k]).toFixed(2)} 前後 ${span(front[k]).toFixed(2)}`)
  assert.ok(slip[slip.length >> 1] < 0.45, '滑移 ' + slip[slip.length >> 1])
})

// 12-22：灰狼的片段來自兩批，根骨前後差 52 公分；站→走→小跑→受擊每次換手整隻滑半公尺，腿跟著亂掃
test('灰狼各片段的身體都在同一個前後位置，換片段不滑半公尺', async () => {
  const S = await stage(), m = await S.spawn('wolf'), r = m.rig, hips = r.root.getObjectByName('hips'), v = new T.Vector3()
  S.tick()
  const at = (n) => (r.sample(n, 0, n, 0, 1), r.root.worldToLocal(hips.getWorldPosition(v)).z * r.root.scale.z)
  const want = at('M_wolf_idle')
  for (const n of ['M_wolf_walk_forward', 'M_wolf_walk_fight_forward', 'wolf_trot', 'M_wolf_run_fight_forward', 'wolf_snap', 'wolf_hit1', 'wolf_hitHeavy', 'M_leopard_sesuo', 'wolf_deathL', 'wolf_deathR'])
    assert.ok(Math.abs(at(n) - want) < 0.12, `${n} 差 ${((at(n) - want) * 100).toFixed(0)} 公分`)
})

// 三狼繞圈的根因：側移、後退、轉身時步相倒著走、腳被拖到極限才整排彈回。改成每隻腳從抬起點擺到新落點
test('灰狼繞圈：前進、側移換邊、後退、原地轉身、停步連著走，踩著的腳不滑、抬著的腳不跳', async () => {
  // [秒, 往前公尺／秒, 往右, 轉身弧度／秒]
  const path = [[0.6, 1.6, 0, 0], [0.8, 0, 1.9, 0.5], [0.8, 0, -1.9, -0.5], [0.7, -1.3, 0.6, 0], [0.8, 0, 0, 3.2], [0.5, 0, 0, 0], [0.7, 0, 0, -4], [0.6, 1.4, -1.2, -1], [0.5, 0, 0, 0]]
  for (const hz of [30, 60]) {
    const S = await stage(), m = await S.spawn('wolf'), p = probe(m), c = m.cb
    S.env.window.RC_SAFE = false
    Object.assign(c, { agg: true, st: 'chase' })
    const on = [], names = p.names
    for (let i = 0; i < names.length; i += 3) if (/^(front|rear)(Toe|Foot|Horselink|Lwr)/.test(names[i])) on.push(i)
    let last = null, i = 0, planted = [], worst = 0
    const steps = [], where = []
    for (const [secs, f, side, w] of path)
      for (let k = 0; k < secs * hz; k++, i++) {
        c.introT = 99
        m.head += w / hz
        const sn = Math.sin(m.head), cs = Math.cos(m.head)
        m.X += (f * sn + side * cs) / hz
        m.Y += (f * cs - side * sn) / hz
        Object.assign(S.P, { X: m.X + sn * 4, Y: m.Y + cs * 4 })
        S.tick(1 / hz)
        const now = on.map((j) => p.vertex(j)), g = m.g.position, a = m.g.rotation.y, local = now.map((q) => { const x = q.x - g.x, z = q.z - g.z; return [x * Math.cos(a) - z * Math.sin(a), q.y, x * Math.sin(a) + z * Math.cos(a)] })
        if (last && i > 0.3 * hz) {
          let big = 0
          now.forEach((q, j) => {
            const b = last.now[j], u = local[j], l = last.local[j], d = Math.min(q.distanceTo(b), Math.hypot(u[0] - l[0], u[1] - l[1], u[2] - l[2]))
            big = Math.max(big, d)
            if (q.y < 0.015 && b.y < 0.015) planted.push(q.distanceTo(b) * hz)
          })
          steps.push(big)
          where.push(`${f},${side},${w} 第 ${k} 格`)
        }
        last = { now, local }
      }
    // 單格突跳：比前後格大兩倍以上，而且超過每秒 9 公尺的腳速
    const jumps = steps.flatMap((d, k) => (k && k < steps.length - 1 && d > 9 / hz && d > 2 * Math.max(steps[k - 1], steps[k + 1]) ? [where[k] + ' ' + (d * 100).toFixed(0) + ' 公分'] : []))
    worst = Math.max(...steps)
    planted.sort((x, y) => x - y)
    const mid = planted[planted.length >> 1], most = planted[Math.floor(planted.length * 0.8)]
    assert.deepEqual(jumps, [], `每秒 ${hz} 格`)
    assert.ok(worst < 16 / hz, `每秒 ${hz} 格，單格最大 ${(worst * 100).toFixed(0)} 公分`)
    assert.ok(mid < 0.2 && most < 0.6, `每秒 ${hz} 格，踩著的腳滑 ${mid.toFixed(2)}／${most.toFixed(2)} 公尺／秒`)
  }
})

test('狼群發現玩家：帶頭嚎叫、同伴壓低，兩秒內結束且不出招；挨打立刻中斷；三十秒內不重播', async () => {
  const S = flat
  async function pack(d) {
    const l = []
    for (const dx of [0, 2.5, -2.5]) {
      const m = await S.spawn('wolf', 600 + dx, 550)
      m.hx = 600
      m.hy = 550
      l.push(m)
    }
    S.MOBS.length = 0
    S.MOBS.push(...l)
    S.env.window.RC_SAFE = false
    S.P.X = 600
    S.P.Y = 550 + d
    return l
  }
  let l = await pack(12)
  S.tick()
  assert.deepEqual(l.map((m) => m.cb.show), ['howl', 'low', 'low'])
  let n = 1, up = 0, down = 9
  const p = l.map((m) => probe(m))
  while (l.some((m) => m.cb.show) && n++ < 200) {
    S.tick()
    for (const m of l) assert.ok(!m.cb.show || (m.cb.st !== 'wind' && Math.hypot(m.X - m.hx, m.Y - m.hy) < 2.7))
    if (n > 40 && n < 90) {
      up = Math.max(up, p[0].read().at.snout.y)
      down = Math.min(down, p[1].read().at.snout.y)
    }
  }
  assert.ok(n / 60 > 1.5 && n / 60 <= 2, '總長 ' + n / 60)
  assert.ok(up > 1 && down < 0.5, `嚎叫吻高 ${up}、同伴吻高 ${down}`)
  for (let i = 0; i < 30; i++) S.tick()
  assert.ok(l.some((m) => m.cb.st === 'chase'))
  // 同一群馬上再遇到：直接開打
  l = await pack(12)
  S.tick()
  assert.ok(l.every((m) => !m.cb.show))
  // 演到一半挨打
  const c = l[0].cb
  Object.assign(c, { show: 'howl', showT: 0.2, showHp: c.hp })
  c.hp -= 5
  S.tick()
  assert.equal(c.show, null)
})

test('野豬衝撞：判傷那格獠牙壓低、伸到最前，撞到才上挑；重受擊往後踉蹌；奔跑用重烘的落蹄片段', async () => {
  const S = flat,
    m = await S.spawn('boar'),
    p = probe(m),
    c = m.cb
  assert.ok(m.rig.actions.B_gallop)
  S.env.window.RC_SAFE = false
  c.agg = true
  c.st = 'chase'
  for (let i = 0; i < 20; i++) ((c.cd = 99), aim(S, m, 8), S.tick())
  S.start(m, 'boar_charge')
  const run = []
  let hit = 0
  for (let i = 1; i < 110; i++) {
    c.cd = 99
    S.tick()
    const r = p.read(),
      at = p.local(r)
    if (c.st === 'strike' || (hit && i < hit + 14)) run.push([i, at.snout[0], at.snout[2]])
    if (!hit && c.hitDone) hit = i
  }
  const now = run.find((x) => x[0] === hit),
    before = run.filter((x) => x[0] < hit),
    after = run.filter((x) => x[0] > hit)
  assert.ok(now[2] < 0.75, '判傷格吻高 ' + now[2])
  assert.ok(now[1] > Math.max(...before.map((x) => x[1])) - 0.12, `判傷格吻端前伸 ${now[1]}`)
  assert.ok(Math.max(...after.map((x) => x[2])) > now[2] + 0.2, '撞到後沒有上挑')
  S.mobStagger(m, 0.6)
  S.tick()
  assert.equal(m.rig.os.n, 'B_reel')
})

test('連續打一場：選招、瞄準、出招、挨刀打斷都走正式流程，接點不甩頭、不發呆，挨刀兩格內有反應，近身招真的碰到人', async () => {
  const LEN = { wolf: 2.87, boar: 2.55, lynx: 4.4, ibex: 1.5 },
    part = { wolf_bite: ['snout', 'pawL', 'pawR'], wolf_snap: ['snout'], boar_charge: ['snout'], boar_kick: ['hindL', 'hindR'], tiger_swipe: ['pawR', 'pawL', 'snout'], tiger_pounce: ['pawL', 'pawR', 'snout'], ibex_butt: ['crown', 'snout'], ibex_ram: ['crown', 'snout'] }
  const random = Math.random
  let seed = 11, total = 0
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  try {
    for (const sp of ['wolf', 'boar', 'lynx', 'ibex']) {
      // 出手名額記在舞台裡，每場各開一個
      const S = await stage({ fight: true }),
        { P } = S
      P.X = 600
      P.Y = 550
      const m = await S.spawn(sp, sp === 'ibex' ? 607 : 610, 550, -1),
        p = probe(m),
        c = m.cb
      Object.assign(c, { cd: 0.5, agg: true, st: 'chase' })
      S.env.window.RC_SAFE = false
      const log = []
      let next = 60, n = 0, still = 0, reached = 0, short = 0
      for (let i = 0; i < 780; i++) {
        const D = Math.hypot(m.X - P.X, m.Y - P.Y),
          ux = (m.X - P.X) / D, uy = (m.Y - P.Y) / D,
          reach = 2.2 + (c.capF || 0.8) * 0.75
        if (D > reach) (P.X += ux * 0.077), (P.Y += uy * 0.077)
        let cut = false
        if (D < reach + 0.5 && i >= next) {
          cut = true
          n++
          const big = n % 6 === 0
          next = i + (n % 3 ? 26 : 85)
          c.rcP = Math.max(c.rcP, big ? 0.6 : 0.25)
          c.hitN = (c.hitN || 0) + 1 // 和 feelHit 一樣記第幾下、多大力，受力反應才會動
          c.hitK = big ? 0.79 : 0.33
          c.rcX = ux
          c.rcY = uy
          if (c.immune <= 0) S.mobStagger(m, big ? 0.4 : 0.18)
        }
        S.hits.length = 0
        S.tick()
        const r = p.read(),
          at = p.local(r)
        log.push({ at, cut, X: m.X, Y: m.Y, st: c.st })
        const a = log.at(-2)
        if (a) {
          const move = Math.max(Math.hypot(m.X - a.X, m.Y - a.Y), ...Object.keys(at).map((k) => Math.hypot(...at[k].map((v, j) => v - a.at[k][j]))))
          still = move < 0.004 * LEN[sp] ? still + 1 : 0
          assert.ok(still < 60, `${sp} 第 ${i} 格起站著不動超過一秒`)
        }
        // 主角在正前（後蹬是正後）方時，判傷格的部位要碰得到
        if (S.hits.length && part[c.mv]) {
          const M = c.moves[c.mv],
            off = Math.atan2(P.X - m.X, P.Y - m.Y) - m.head - (M.dir || 0)
          if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.35) {
            const d = Math.min(...part[c.mv].map((k) => Math.hypot(r.at[k].x - (P.X - 600), r.at[k].z - (550 - P.Y))))
            reached++
            if (d > 1.1) short++
          }
        }
      }
      const step = (i, k) => Math.hypot(...log[i].at[k].map((v, j) => v - log[i - 1].at[k][j]))
      let jumps = 0, cuts = 0, dull = 0
      for (let i = 2; i < log.length - 3; i++) {
        if (log[i].cut) {
          cuts++
          if (Math.max(...['snout', 'crown'].map((k) => Math.hypot(...log[i + 1].at[k].map((v, j) => v - log[i - 1].at[k][j])))) < 0.012 * LEN[sp]) dull++
        }
        if (log[i].cut || log[i - 1].cut || log[i - 2].cut) continue
        for (const k of ['snout', 'crown']) {
          const d = step(i, k)
          if (d > 0.07 * LEN[sp] && d > 2.2 * Math.max(step(i - 1, k), step(i + 1, k))) jumps++
        }
      }
      assert.ok(jumps <= 5, `${sp} 頭部單格甩動 ${jumps} 次`)
      assert.ok(cuts > 8 && dull <= 1, `${sp} 挨 ${cuts} 刀，${dull} 刀沒有反應`)
      total += reached
      assert.ok(short <= Math.max(1, reached * 0.34), `${sp} 正面打中 ${reached} 次，${short} 次隔空`)
    }
    assert.ok(total >= 4, '四場正面只打中 ' + total)
  } finally {
    Math.random = random
  }
})

test('野鹿、岩羊低頭嗅聞：嘴低到草上、頭不伸到前腿底下、四蹄踩地；重受擊用縮身片段', async () => {
  const S = flat
  for (const [sp, name, hit, reach, hoof] of [['deer', 'deer_graze', 'deer_cower', 0.25, 0.1], ['ibex', 'ibex_graze', 'ibex_cower', 0.4, 0.12]]) {
    const m = await S.spawn(sp),
      p = probe(m)
    S.env.window.RC_SAFE = true
    aim(S, m, 15)
    Object.assign(m, { st: 'idle', t: 9, restFor: 9, graze: true })
    S.mobAnim(m, name, 0.35, true, m.acts[name].getClip().duration / 2.6)
    let nose = 9
    for (let i = 0; i < 150; i++) {
      S.tick()
      const r = p.read(1 / 60, true),
        b = p.local(r)
      nose = Math.min(nose, r.at.snout.y)
      if (i > 25) assert.ok(r.low > -0.03 && Math.max(...r.feet) < hoof, `${sp} 第 ${i} 格最低 ${r.low.toFixed(3)} 蹄 ${r.feet.map((x) => x.toFixed(2))}`)
      // 製作人退過：原片低到最底時頭折進前腿下面
      const back = Math.max(b.pawL[0], b.pawR[0]) - b.snout[0]
      assert.ok(back < 0.15, `${sp} 第 ${i} 格吻端落到前蹄後面 ${back.toFixed(2)}`)
    }
    assert.ok(nose < reach, `${sp} 吻端沒有低到草上 ${nose}`)
    S.mobStagger(m, 0.6)
    S.tick()
    assert.equal(m.cb.anim, hit)
  }
})

test('連續換動作：前一次還沒混完又換手，每段權重都從當下接著走，總和維持 1（野鹿、岩羊）', async () => {
  const S = flat
  for (const sp of ['deer', 'ibex']) {
    const m = await S.spawn(sp),
      c = m.cb
    const mix = () => Object.fromEntries(Object.entries(m.acts).map(([k, a]) => [k, a.isRunning() ? a.getEffectiveWeight() : 0]))
    S.mobAnim(m, c.run, 0.01)
    for (let i = 0; i < 30; i++) m.mix.update(1 / 60)
    let last = mix()
    for (const [name, frames] of [[c.idle, 5], [c.trot, 3], [c.idle, 2], [c.run, 12]]) {
      S.mobAnim(m, name, 0.2)
      for (let i = 0; i < frames; i++) {
        m.mix.update(1 / 60)
        const now = mix()
        for (const k in now) assert.ok(Math.abs(now[k] - last[k]) < 0.09, `${sp} 換到 ${name} 第 ${i} 格 ${k} ${last[k].toFixed(2)}→${now[k].toFixed(2)}`)
        const sum = Object.values(now).reduce((a, b) => a + b)
        assert.ok(Math.abs(sum - 1) < 0.02, `${sp} 權重總和 ${sum}`)
        last = now
      }
    }
  }
})

test('野豬慢走中開始原地轉身：走路姿勢漸漸換成站姿，頭不甩', async () => {
  const S = flat,
    m = await S.spawn('boar'),
    p = probe(m),
    c = m.cb
  S.env.window.RC_SAFE = false
  Object.assign(c, { agg: true, st: 'chase' })
  let last, worst = 0
  for (let i = 0; i < 90; i++) {
    Object.assign(c, { cd: 9, introT: 99, t: 1 })
    const v = i < 60 ? 0.012 : 0.007
    m.X += Math.sin(m.head) * v
    m.Y += Math.cos(m.head) * v
    if (i >= 60) m.head += 0.1
    aim(S, m, 6)
    S.tick()
    const at = p.local(p.read())
    if (i > 50) worst = Math.max(worst, Math.hypot(...at.snout.map((x, j) => x - last.snout[j])))
    last = at
  }
  assert.ok(worst < 0.1, `吻端單格甩 ${(worst * 100).toFixed(0)} 公分`)
})

test('撲擊全程不直立、脖子不往後折、胸毛不被扯長（製作人：灰狼在撲擊的時候怎麼變那麼詭異）', async () => {
  // 整片伸長＝頸胸皮膚拉得最長的四分之一，和站姿比。狼的蒙皮光是奔跑就到 1.62，撲擊不可以比奔跑更長；夜鉤猞不可以超過 1.35。
  // 舊版撲咬：頸 85 度、整片 1.95；夜鉤猞低撲：臉仰 36 度，玩家只看得到下巴
  for (const [sp, mv, dist] of LEAPS) {
    const { rows } = await leap(sp, mv, dist)
    for (const r of rows) {
      const at = `${mv} 第 ${r.i} 格（${r.st} ${r.t.toFixed(2)}）`
      assert.ok(Math.abs(r.pitch) < 45, `${at}軀幹仰角 ${r.pitch.toFixed(0)}`)
      assert.ok(r.neck < 45, `${at}頸部仰角 ${r.neck.toFixed(0)}`)
      assert.ok(r.face < 30, `${at}臉仰 ${r.face.toFixed(0)} 度`)
      assert.ok(r.wide < (sp === 'wolf' ? 1.7 : 1.35), `${at}頸胸伸長 ${r.wide.toFixed(2)}`)
    }
  }
})

test('六場實戰逐格：整張皮的單格突跳、關節單格轉角、髖部位移都有上限；沒有發呆，每一刀都有反應', async () => {
  // 突跳＝單格超過體長 5% 而且是前後格的 2.2 倍以上，挨刀後兩格不算。舊版同一顆種子：灰狼 39、三狼 154、野豬 43、野鹿 34、岩羊 9、夜鉤猞 56
  const cap = { wolf: 3, pack: 26, boar: 16, deer: 10, ibex: 8, lynx: 24 }
  for (const id in FIGHTS) {
    const r = measure(await battle(id, 11)),
      n = r.jumps.filter((j) => j.kind === '皮膚' && !j.cut).length
    assert.ok(n <= cap[id], `${FIGHTS[id].name}皮膚突跳 ${n} 次`)
    // 鹿和羊：換步交還給走跑、走跑互換的那一刻，單次不超過 12 公分
    if (id === 'deer' || id === 'ibex')
      for (const j of r.jumps)
        if (j.kind === '皮膚' && !j.cut && j.st === 'chase') assert.ok(j.v < 0.135, `${FIGHTS[id].name}第 ${j.i} 格 ${j.k} 跳 ${(j.v * 100).toFixed(0)} 公分（${j.seam}）`)
    assert.ok(r.joint99 < 62, `${FIGHTS[id].name}關節單格轉角 99% ${r.joint99.toFixed(0)} 度`)
    assert.ok(r.root < 0.32, `${FIGHTS[id].name}髖部單格位移 ${(r.root * 100).toFixed(0)} 公分`)
    assert.ok(r.still < 60, `${FIGHTS[id].name}站著不動 ${r.still} 格`)
    assert.equal(r.dull, 0, `${FIGHTS[id].name}有 ${r.dull} 刀沒反應`)
  }
})

test('野鹿、岩羊站在 10～20 度的側坡上：四蹄都落在腳下的地面，和平地一樣，不再整排懸空（原本 15～23 公分）', async () => {
  for (const sp of ['deer', 'ibex']) {
    const feet = async (deg, dir) => {
      const k = Math.tan((deg * Math.PI) / 180), ground = (x, z) => k * (x * Math.sin(dir) + z * Math.cos(dir))
      const S = await stage({ ground }), m = await S.spawn(sp), p = probe(m, ground)
      Object.assign(S.P, { X: m.X + 20, Y: m.Y })
      for (let i = 0; i < 60; i++) S.tick()
      return p.read().feet
    }
    const flat = await feet(0, 0)
    for (const [deg, dir] of [[10, 1.57], [15, -1.57], [20, 1.57], [20, 4]])
      (await feet(deg, dir)).forEach((h, k) => assert.ok(h > -0.02 && h < flat[k] + 0.03, `${sp} ${deg} 度第 ${k} 腳離地 ${(h * 100).toFixed(0)} 公分，平地 ${(flat[k] * 100).toFixed(0)}`))
  }
})

test('野鹿、岩羊原地轉身逃跑：四蹄輪流提起換位，貼地的蹄子釘住不橫滑；每秒 20、24、30、60 格、平地與 10～20 度坡都一樣，開始轉的第一格也算', async () => {
  // 第九串：角頂後轉身，右後蹄貼地每格橫移 15 公分（每秒 20 格），四蹄都沒有提起來。舊版每秒 60 格低蹄橫滑 80 次、貼地皮膚 23 次
  const random = Math.random
  try {
    for (const sp of ['deer', 'ibex'])
      for (const hz of [20, 24, 30, 60])
        for (const [seed, deg = 0, dir = 0] of [[7919], [31337], [10], [143], [7919, 10], [31337, 15, 2.1], [10, 20, 4]]) {
          const k = Math.tan((deg * Math.PI) / 180), ground = (x, z) => k * (x * Math.sin(dir) + z * Math.cos(dir))
          // 片段起播相位是亂數，固定種子，兩顆都要過
          let s = seed
          Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647
          const S = await stage({ ground }), m = await S.spawn(sp), c = m.cb, p = probe(m, ground), dt = 1 / hz, tag = `${sp} 每秒 ${hz} 格 種 ${seed} 坡 ${deg}`
          Object.assign(S.env, { navLine: () => true, navTurnClear: () => true })
          S.env.window.RC_SAFE = false
          aim(S, m, 2)
          const hoof = [['front', 'L'], ['front', 'R'], ['rear', 'L'], ['rear', 'R']].map(([a, b]) => {
            const re = new RegExp('^' + a + '(Toe|Foot|Horselink)' + b)
            return p.names.flatMap((n, i) => (re.test(n) ? [i] : []))
          })
          const at = () => hoof.map((l) => {
            const v = l.map((i) => p.vertex(i))
            return { v, h: Math.min(...v.map((q) => q.y - ground(q.x, q.z))), x: v.reduce((a, q) => a + q.x, 0) / v.length, z: v.reduce((a, q) => a + q.z, 0) / v.length }
          })
          // 收招站定，再換成逃跑：玩家在正前方，要轉一百八十度
          Object.assign(c, { agg: true, st: 'recover', rec: 9, t: 1, mv: Object.keys(c.moves).at(-1), flee: sp === 'ibex' })
          S.mobAnim(m, c.idle, 0.1)
          for (let i = 0; i < hz * 0.4; i++) ((c.t = 1), S.tick(dt))
          Object.assign(c, { st: 'chase', t: 0 })
          let last = at(), slide = 0, yaw = m.g.rotation.y, turned = 0
          const lifted = new Set()
          for (let i = 0; i < hz * 0.45; i++) {
            c.cd = 99
            const x = m.X, y = m.Y
            S.tick(dt)
            const now = at(), d = m.g.rotation.y - yaw
            turned += Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))
            yaw = m.g.rotation.y
            if (Math.hypot(m.X - x, m.Y - y) / dt < 1.5) {
              assert.ok(Math.min(...now.map((f) => f.h)) < 0.04, `${tag}，第 ${i} 格四蹄全離地 ${now.map((f) => (f.h * 100).toFixed(0))}`)
              now.forEach((f, k) => {
                const q = last[k]
                if (f.h > 0.05) lifted.add(k)
                if (f.h < 0.04 && q.h < 0.04 && Math.hypot(f.x - q.x, f.z - q.z) / dt > 0.8) slide++
                // 真正踩在地上的皮：同一點兩格都貼地，就不可以橫移。第九串第二輪：第一格也要量，每秒 60 格時野鹿曾滑 2.3 公尺／秒
                let n = 0, move = 0
                f.v.forEach((w, j) => {
                  if (w.y - ground(w.x, w.z) < 0.012 && q.v[j].y - ground(q.v[j].x, q.v[j].z) < 0.012) (n++, (move += Math.hypot(w.x - q.v[j].x, w.z - q.v[j].z)))
                })
                if (n) assert.ok(move / n / dt < 0.8, `${tag}，第 ${i} 格第 ${k} 腳貼地橫滑 ${(move / n / dt).toFixed(1)} 公尺／秒`)
              })
            }
            last = now
          }
          assert.ok(turned > 1.5, `${tag}只轉了 ${turned.toFixed(1)} 弧度`)
          assert.equal(lifted.size, 4, `${tag}只有 ${lifted.size} 隻蹄提起來`)
          // 起腳、落腳那一格離地不到四公分，本來就會動
          assert.ok(slide <= 9, `${tag}，低蹄橫移 ${slide} 次`)
        }
  } finally {
    Math.random = random
  }
})

// 12-23：三隻一起圍人時的突跳。根因是「規則給的速度一格內反向、起停」「步態一換檔承重窗就挪、半空的腳被判成該落地」「踩著的掌跟著身體在地上擰」
test('三隻灰狼圍攻：互相讓位、換邊、換檔時腿不單格甩（含身體碰撞與畫面分離；原本三場 31 次、最大 32 公分）', async () => {
  const B = await battle('pack', 29), M = measure(B)
  const seen = M.jumps.filter((j) => j.kind === '皮膚' && !j.cut && j.st === 'chase')
  assert.ok(seen.length <= 6 && Math.max(0, ...seen.map((j) => j.v)) < 0.24, seen.map((j) => `第 ${j.i} 格 ${j.k} ${(j.v * 100).toFixed(0)} 公分`).join('、'))
  // 撲咬撞上正在後退的主角那一格，規則位移三十幾公分、畫面上再被主角身體頂回來，淨差十三公分；衝刺中看不出來，只准這一種
  const shift = M.jumps.filter((j) => j.kind === '位移' && !j.cut)
  assert.ok(shift.every((j) => j.st === 'strike' && j.v < 0.14) && shift.length <= 1, JSON.stringify(shift))
  assert.ok(M.shake <= 1, '左右抖 ' + M.shake)
})

test('野鹿、岩羊吃草：嘴真的到草尖或地面，臉朝下、角不戳地；灰狼平常站直，備戰才壓低', async () => {
  const S = await stage()
  S.env.window.RC_SAFE = true
  for (const sp of ['deer', 'ibex'])
    for (const bite of [0, 0.16]) {
      const m = await S.spawn(sp), p = probe(m), P = p.skin.geometry.attributes.position
      aim(S, m, 12)
      m.restFor = m.t = 2.6
      Object.assign(m, { graze: true, bite })
      S.mobAnim(m, sp + '_graze', 0.35, true, m.acts[sp + '_graze'].getClip().duration / 2.6)
      const skull = p.names.flatMap((n, i) => (/^(neck|head|jaw)/.test(n) ? [i] : [])), tip = skull.reduce((a, b) => (P.getZ(b) > P.getZ(a) ? b : a))
      let n = 0, sum = 0
      for (let i = 0; i < 130; i++) {
        S.tick()
        if (i < 45 || i > 118) continue
        n++
        sum += p.vertex(tip).y
        assert.ok(Math.min(...skull.map((k) => p.vertex(k).y)) > -0.03, sp + ' 頭或角插進地面')
      }
      const y = sum / n
      assert.ok(bite ? y > 0.12 && y < 0.24 : y > 0.04 && y < 0.11, `${sp} 草高 ${bite} 嘴離地 ${y.toFixed(2)}`)
    }
  // 前腿（肩到腕）偏離鉛直：放鬆站著不超過 18 度
  const m = await S.spawn('wolf'), p = probe(m)
  m.restFor = m.t = 1000
  aim(S, m, 12)
  for (let i = 0; i < 60; i++) S.tick()
  for (const s of ['L', 'R']) {
    const a = p.bone('frontUpr' + s).getWorldPosition(new T.Vector3()), b = p.bone('frontToe' + s).getWorldPosition(new T.Vector3()), d = (Math.atan2(Math.hypot(a.x - b.x, a.z - b.z), a.y - b.y) * 180) / Math.PI
    assert.ok(d < 22, `灰狼 ${s} 前腿斜 ${d.toFixed(0)} 度`)
  }
})
