// 追擊與攻擊前轉身的普查。node run.mjs 地圖資料.json.gz [--html 舊版index.html] [--n 每種地形幾場] [--seed 1] [--only 地形或物種] [--trace 編號] [--out 檔.json]
// 每場 20 秒、每秒 60 格。玩家在樹、石頭、柵欄、建物牆角、攤位、橋頭、斜坡、灌木之間繞圈、衝刺、翻滾、貼牆；不受傷。
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadMap, compile, build, rng } from './world.mjs'

const DT = 1 / 60, ang = (a) => Math.atan2(Math.sin(a), Math.cos(a))
export const TAGS = ['樹', '石頭', '柵欄', '牆角', '攤位', '橋頭', '斜坡', '灌木']
export const KINDS = [['wolf', 1], ['boar', 1], ['ibex', 1], ['lynx', 1], ['marsh', 1], ['wolf', 3], ['boar', 2]]
export const NAME = { wolf: '灰狼', boar: '野豬', ibex: '岩羊', lynx: '夜鉤猞', marsh: '沼背獸' }
const inTown = (x, y) => x > 482 && x < 640 && y > 164 && y < 328

// 依地形挑場地：同一份地圖資料＋同一顆種子＝同一批場地，修前修後逐場可比
export function scenes(map, factory, n, seed) {
  const W = build(factory, map, { town: false }), rand = rng(seed * 977 + 5), list = []
  const stand = (x, y) => !W.blocked(x, y, W.gridH(x, y), true) && W.slopeAt(x, y) < 0.65 && W.waterAt(x, y) <= W.gridH(x, y)
  const cols = new Set(), all = { 樹: [], 石頭: [], 柵欄: [], 牆角: [], 攤位: [], 橋頭: [], 斜坡: [], 灌木: [] }
  for (const l of map.COLS.values()) for (const c of l) cols.add(c)
  for (const c of cols) {
    const x = c.x ?? c.X, y = c.y ?? c.Y
    if (c.mesh) { const s = Math.max(c.sx, c.sz) * c.k; (s < 6 ? all.攤位 : all.牆角).push([x + (rand() - 0.5) * s, y + (rand() - 0.5) * s]) }
    else if (c.tree) { if (rand() < 0.2) all.樹.push([x, y]) }
    else if (!c.circle) (Math.min(c.hl, c.hw) < 0.4 ? all.柵欄 : all.牆角).push([x + (rand() < 0.5 ? 1 : -1) * c.hl * c.c, y + (rand() < 0.5 ? 1 : -1) * c.hl * c.s])
  }
  for (const l of map.rockGrid.values()) for (const e of l) if (e.radius > 0.7) all.石頭.push([e.x, e.y])
  for (const l of map.CVG.values()) for (const e of l) if (e.t === 'sb' && rand() < 0.1) all.灌木.push([e.x, e.y])
  for (const w of map.WALK) if (w.hl > 3) for (const s of [-1, 1]) all.橋頭.push([w.x + s * w.hl * w.c, w.y + s * w.hl * w.s])
  for (let k = 0; k < 4000; k++) { const x = 180 + rand() * 780, y = 130 + rand() * 780; if (W.slopeAt(x, y) > 0.35 && W.slopeAt(x, y) < 0.62) all.斜坡.push([x, y]) }
  let id = 0
  for (const tag of TAGS) for (let i = 0; i < n; i++) {
    const [sp, count] = KINDS[(i + TAGS.indexOf(tag)) % KINDS.length], num = id++
    for (let t = 0; t < 4000; t++) {
      const [cx, cy] = all[tag][Math.floor(rand() * all[tag].length)] || []
      if (cx === undefined || cx < 60 || cx > 1100 || cy < 100 || cy > 1000 || (inTown(cx, cy) && tag !== '攤位')) continue
      const a = rand() * 6.283, b = a + Math.PI + (rand() - 0.5) * 2, d = 5 + rand() * 6, e = 1.2 + rand() * 1.5
      const px = cx + Math.sin(a) * e, py = cy + Math.cos(a) * e, x = cx + Math.sin(b) * d, y = cy + Math.cos(b) * d
      if (!stand(px, py) || !stand(x, y)) continue
      W.MOBS.length = 0
      const mobs = []
      for (let k = 0; k < count; k++) {
        const u = x + k * 2.6 * Math.cos(b), v = y - k * 2.6 * Math.sin(b), m = W.spawn(sp, u, v, rand() * 6.283)
        if (!stand(u, v) || !W.mobFree(u, v, m, m.head, W.gridH(u, v) + 0.4)) break
        mobs.push([u, v, m.head])
      }
      if (mobs.length < count) continue
      // 玩家站的地方附近要有空間可走，不挑封死的小洞
      let free = 0
      for (let k = 0; k < 16; k++) if (stand(px + 3 * Math.sin(k * 0.3927), py + 3 * Math.cos(k * 0.3927))) free++
      if (free < 7) continue
      list.push({ id: num, seed, tag, sp, mobs, px, py, cx, cy })
      break
    }
  }
  return list
}

export function play(map, factory, S, { seconds = 20, trace, steps, real, world, before, after } = {}) {
  const old = Math.random
  Math.random = rng(S.seed * 7919 + S.id * 31 + 1)
  try {
    const W = build(factory, map, { town: S.tag !== '攤位' && !S.open, steps, real }), { P } = W, go = rng(S.seed * 131 + S.id)
    world?.(W)
    Object.assign(P, { X: S.px, Y: S.py, y: S.pz ?? W.gridH(S.px, S.py), head: 0 })
    const mobs = S.mobs.map(([x, y, h, z]) => { const m = W.spawn(S.sp, x, y, h); if (z !== undefined) m.y = z; return m })
    // 出生點放在場地中央：量的是追擊動線，不是離家放棄
    for (const m of mobs) (m.hx = S.cx), (m.hy = S.cy)
    // 站在路上不動的其他野獸
    for (const [x, y, h] of S.herd || []) { const o = W.spawn('boar', x, y, h); Object.assign(o.cb, { st: 'roam', agg: false, aggro: 0 }); Object.assign(o, { st: 'idle', t: 1e9, restFor: 1 }) }
    // 照腳本跑的可以上橋、上棧道；原本的隨機走位只在平地
    const land = (x, y) => { const g = W.gridH(x, y), t = W.walkTop(x, y, P.y + 0.05); return !W.blocked(x, y, t, true) && (t > g + 0.3 || (W.slopeAt(x, y) < 0.7 && W.waterAt(x, y) - g < 0.45)) }
    const free = S.path ? land : (x, y) => !W.blocked(x, y, W.walkTop(x, y, P.y + 0.05), true) && !W.blocked(x, y, W.gridH(x, y), true) && W.slopeAt(x, y) < 0.7 && W.waterAt(x, y) - W.gridH(x, y) < 0.3 && Math.hypot(x - S.cx, y - S.cy) < 15
    const step = (dir, v) => {
      for (const o of [0, 0.4, -0.4, 0.9, -0.9, 1.5, -1.5]) {
        const x = P.X + Math.sin(dir + o) * v * DT, y = P.Y + Math.cos(dir + o) * v * DT
        if (!free(x, y) || W.mobBlockHero(x, y, P.y)) continue
        P.X = x; P.Y = y; P.y = W.walkTop(x, y, P.y + 0.05)
        return true
      }
      return false
    }
    const out = { id: S.id, seed: S.seed, tag: S.tag, sp: S.sp, n: mobs.length, stall: 0, stallN: 0, aimStop: 0, jitter: 0, flip: 0, crab: 0, turn: 0, spin: 0, halt: 0, clip: 0, over: 0, wind: 0, hit: 0, err: [], far: 0, chase: 0, detour: 0, detourN: 0, first: 0, guard: 0, ms: 0, msMax: 0 }
    const st = mobs.map(() => ({ w: 0, v: 0, slow: 0, sign: 0, signT: 9, flip: -99, aim: 0, blind: 0, st: 'chase', h: 0 })), rows = []
    let mode = 0, left = 0, side = 1, roll = 0, rollDir = 0, wx = P.X, wy = P.Y, leg = 0, held = 0
    for (let i = 0; i < seconds * 60; i++) {
      // 玩家：0 繞場地中央的障礙物跑、1 直線衝刺、2 站著打、3 貼著障礙物慢走
      left -= DT
      if (S.path) {
        // 照腳本跑：每段 [x, y, 速度]，跑完停在終點；追鹿時改成一直往鹿跑
        const hop = S.path[Math.min(leg, S.path.length - 1)]
        if (!S.hunt && hop[3] && leg < S.path.length && Math.hypot(hop[0] - P.X, hop[1] - P.Y) < 0.4 && (held += DT) < hop[3]);   // 第四欄：到了站幾秒
        else {
        const [tx, ty, v] = S.hunt ? [mobs[0].X, mobs[0].Y, i % 420 < 240 ? 9.9 : 5.04] : S.path[Math.min(leg, S.path.length - 1)], D = Math.hypot(tx - P.X, ty - P.Y)
        if (D > (S.hunt ? 3.6 : 0.3)) { if (!step(Math.atan2(tx - P.X, ty - P.Y), Math.min(v, D / DT)) && !S.hunt) { leg++; held = 0 } } else if (!S.hunt) { leg++; held = 0 }
        }
        P.head = Math.atan2(mobs[0].X - P.X, mobs[0].Y - P.Y)
        for (const m of mobs) (m.hx = m.X), (m.hy = m.Y)   // 量的是動線，不讓牠半路放棄
      }
      const near = mobs.reduce((a, b) => (Math.hypot(a.X - P.X, a.Y - P.Y) < Math.hypot(b.X - P.X, b.Y - P.Y) ? a : b))
      if (S.path) roll = 0
      else if (left < 0) { mode = Math.floor(go() * 4); left = [3, 2, 2.2, 2.5][mode] * (0.6 + go() * 0.8); side = go() < 0.5 ? 1 : -1
        for (let k = 0; k < 30; k++) { const a = go() * 6.283, d = 6 + go() * 7, x = P.X + Math.sin(a) * d, y = P.Y + Math.cos(a) * d; if (free(x, y)) { wx = x; wy = y; break } } }
      if (S.path);
      else if (roll > 0) { roll -= DT; step(rollDir, 7.75) }
      else {
        // 出招快打到時有六成機會往側面翻滾
        if (near.cb.st === 'wind' && near.cb.t + DT >= near.cb.wind - 0.1 && near.cb.t < near.cb.wind - 0.1 && go() < 0.6) { roll = 0.56; rollDir = Math.atan2(P.X - near.X, P.Y - near.Y) + side * 1.4 }
        else if (mode === 0 || mode === 3) { const a = Math.atan2(P.X - S.cx, P.Y - S.cy), r = Math.hypot(P.X - S.cx, P.Y - S.cy), R = mode ? 1.2 : 2.6; if (!step(a + side * (Math.PI / 2 + Math.max(-0.7, Math.min(0.7, (r - R) * 0.5))), mode ? 2.4 : 5.2)) side = -side }
        else if (mode === 1) { if (Math.hypot(wx - P.X, wy - P.Y) < 0.6 || !step(Math.atan2(wx - P.X, wy - P.Y), 7)) left = 0 }
        P.head = Math.atan2(near.X - P.X, near.Y - P.Y)
      }
      const b = mobs.map((m) => [m.X, m.Y, m.head, m.cb.st])
      W.log.length = 0
      const t0 = process.hrtime.bigint()
      before?.()
      W.step(DT)
      after?.(i, mobs, DT)
      const ms = Number(process.hrtime.bigint() - t0) / 1e6
      out.ms += ms; out.msMax = Math.max(out.msMax, ms)
      out.hit += roll > 0.18 ? 0 : W.log.length
      mobs.forEach((m, k) => {
        const c = m.cb, q = st[k], dx = P.X - m.X, dy = P.Y - m.Y, d = Math.hypot(dx, dy), v = Math.hypot(m.X - b[k][0], m.Y - b[k][1]) / DT, w = ang(m.head - b[k][2]) / DT, face = ang(Math.atan2(dx, dy) - m.head)
        const chase = c.st === 'chase' && b[k][3] === 'chase' && !c.returning, want = Math.max(2.2, c.capF + c.capW + 0.36) + 0.35
        const mark = []
        if (W.mobClipN(m.X, m.Y, m, m.head)) out.clip++, mark.push('穿模')
        if (!(c.lift > 0.3) && W.capGap(m, m.X, m.Y, P) < -0.12) out.over++
        if (c.st === 'wind' && b[k][3] === 'chase') {
          out.wind++; out.first ||= i * DT
          const M = c.moves[c.mv]; if (M.shape !== 'circle') out.err.push(Math.abs(ang(face - (M.dir || 0))))
        }
        if (c.st !== 'dead') out.turn = Math.max(out.turn, Math.abs(w * DT) * 57.3)
        // 側滑：身體朝一邊、整隻往另一邊移（狼群對峙時本來就是側身踏步，另外算）
        if (chase && v > 0.6 && !(c.v2Go && mobs.length > 1) && Math.abs(ang(Math.atan2(m.X - b[k][0], m.Y - b[k][1]) - m.head)) > 0.35) out.crab += DT
        // 轉身角速度突跳：一格（1/60 秒）改變超過 3 弧度／秒。攻擊中也算
        if (c.st !== 'dead' && Math.abs(w - q.w) > 3) out.spin++, mark.push('轉跳')
        if (chase) {
          out.chase += DT
          const still = v < 0.3
          q.slow = still ? q.slow + DT : 0
          // 站在打得到的距離等冷卻是正常的；離玩家還遠卻不動，或輪到出招了還釘在原地轉，都算卡頓
          // 站在出招距離、已經面向玩家，只是等下一次出招，不算卡；正在原地轉過來另外記在「定住轉身」
          const wait = d <= want + 0.3 && (c.cd > 0 || Math.abs(face) < 0.4), turning = Math.abs(w) > 0.8
          const bad = q.slow > 0.2 && !turning && (c.timid ? d < 7 : !c.guard && !wait)
          if (c.guard) out.guard += DT
          if (bad) { if (!q.bad) { out.stallN++; out.stall += 0.2 } out.stall += DT; mark.push('卡') }
          q.bad = bad
          if (still && c.cd <= 0 && Math.abs(w) > 0.5) out.aimStop += DT
          if (q.v > 2.5 && v < q.v * 0.35 && d > want + 0.5) out.halt++, mark.push('急停')
          // 0.6 秒內往左、往右、又往左才算抖；單純跟著玩家換方向不算
          const sg = Math.abs(w) > 1.5 ? Math.sign(w) : 0
          q.signT += DT
          if (sg) { if (q.sign && sg !== q.sign && q.signT < 0.04) out.flip++
            if (q.sign && sg !== q.sign && q.signT < 0.25) { if (i - q.flip < 36) { out.jitter++; mark.push('抖') } q.flip = i } q.sign = sg; q.signT = 0 }
          const blind = !W.chaseClear(m, m.X, m.Y, P.X, P.Y)
          if (blind) { out.detour += DT; if (!q.blind) out.detourN++ }
          q.blind = blind
        } else q.slow = q.bad = 0
        if (trace) rows.push({ i, k, x: m.X, y: m.Y, h: m.head, v, w, d, face, st: c.st, mv: c.mv, cd: c.cd, r: c.route ? (c.route.flank ? '側' : '路') + (c.route.job ? '算' : '') + (c.route.points.length - c.route.i) / 2 : '', jam: c.jam || 0, act: c.man ? `動${c.man.v},${c.man.w}` : c.slip > 0 ? '滑出' : '', off: c.off || 0, to: [c.vx1, c.vy1], px: P.X, py: P.Y, mode, mark: mark.join('') })
        q.w = w; q.v = v
      })
    }
    out.err = out.err.length ? { mean: out.err.reduce((a, b) => a + b) / out.err.length, max: Math.max(...out.err), n: out.err.length } : { mean: 0, max: 0, n: 0 }
    if (trace) out.rows = rows
    return out
  } finally { Math.random = old }
}
export const KEYS = ['chase', 'stallN', 'stall', 'aimStop', 'halt', 'jitter', 'flip', 'spin', 'crab', 'detour', 'detourN', 'guard', 'clip', 'over', 'wind', 'hit']
const LABEL = { chase: '追擊秒', stallN: '卡住次', stall: '卡住秒', aimStop: '定住轉身秒', halt: '急停', jitter: '左右來回抖', spin: '轉速突跳', flip: '一格反轉', crab: '側滑秒', detour: '繞路秒', detourN: '繞路次', guard: '守候秒', clip: '穿模格', over: '疊到玩家格', wind: '出招', hit: '命中' }
export function sum(rows) { const o = { n: rows.length, turn: Math.max(...rows.map((r) => r.turn)) }; for (const k of KEYS) o[k] = rows.reduce((a, r) => a + r[k], 0); const e = rows.filter((r) => r.err.n); o.err = e.reduce((a, r) => a + r.err.mean * r.err.n, 0) / Math.max(1, e.reduce((a, r) => a + r.err.n, 0)); o.errMax = Math.max(0, ...e.map((r) => r.err.max)); o.ms = rows.reduce((a, r) => a + r.ms, 0) / rows.length / 1200; o.msMax = Math.max(...rows.map((r) => r.msMax)); return o }
export const line = (name, o) => `${name} ${o.n}場｜` + KEYS.map((k) => LABEL[k] + ' ' + (Number.isInteger(o[k]) ? o[k] : o[k].toFixed(1))).join('｜') + `｜起手偏角 平均${(o.err * 57.3).toFixed(1)}度 最大${(o.errMax * 57.3).toFixed(0)}度｜每格 ${o.ms.toFixed(3)} 毫秒`

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1] }
  const map = loadMap(process.argv[2]), html = arg('html', fileURLToPath(new URL('../../../../index.html', import.meta.url)))
  // 場地一律用目前這版的碰撞函式挑，兩版才會是同一批
  const base = compile(readFileSync(arg('pick', html), 'utf8')), factory = compile(readFileSync(html, 'utf8'))
  let list = []
  for (const s of arg('seed', '1').split(',')) list.push(...scenes(map, base, +arg('n', 14), +s))
  const only = arg('only'), trace = arg('trace')
  if (only) list = list.filter((s) => s.tag === only || s.sp === only)
  if (trace) list = list.filter((s) => s.id === +trace)
  const rows = list.map((s) => play(map, factory, s, { trace: !!trace, steps: +arg('steps', 120) }))
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify(rows))
  if (trace) for (const r of rows) { const { rows: l, ...o } = r; for (const q of l) console.log(q.i, q.k, q.st, q.mv || '', `(${q.x.toFixed(2)},${q.y.toFixed(2)}) 向${q.h.toFixed(2)} 差${q.face.toFixed(2)} 距${q.d.toFixed(1)} 速${q.v.toFixed(1)} 轉${q.w.toFixed(1)} 冷${q.cd.toFixed(2)} ${q.r} ${q.mark}`); console.log(JSON.stringify(o)) }
  else {
    for (const t of TAGS) { const l = rows.filter((r) => r.tag === t); if (l.length) console.log(line(t, sum(l))) }
    for (const [sp, n] of KINDS) { const l = rows.filter((r) => r.sp === sp && r.n === n); if (l.length) console.log(line(NAME[sp] + (n > 1 ? '×' + n : ''), sum(l))) }
    console.log(line('合計', sum(rows)))
    console.log('最差', rows.map((r) => [r.seed + ':' + r.id, r.tag, NAME[r.sp] + r.n, +(r.stall * 2 + r.halt * 0.3 + r.jitter * 0.3 + r.spin * 0.1).toFixed(1)]).sort((a, b) => b[3] - a[3]).slice(0, 12).map((r) => r.join(' ')).join('｜'))
  }
}
