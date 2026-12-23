// 六場真實戰鬥逐格量：灰狼一隻、灰狼三隻、野豬、野鹿、岩羊、夜鉤猞。選招、瞄準、出招、挨刀、死亡全走正式流程。
//   node map/dev/test/mob/battle.mjs [場次] [亂數種子,…] [--list]
// 主角照固定腳本打：貼近、連砍兩三刀、退開；中途繞到背後一次、出招時側閃一次；最後打死。同一顆種子每次結果相同。
// 要和舊版比，把這支與 stage.mjs 複製到舊版的同一個資料夾再跑。
import { stage, probe } from './stage.mjs'

export const FIGHTS = {
  wolf: { sp: 'wolf', n: 1, name: '灰狼一隻' },
  pack: { sp: 'wolf', n: 3, name: '灰狼三隻' },
  boar: { sp: 'boar', n: 1, name: '野豬' },
  deer: { sp: 'deer', n: 1, name: '野鹿' },
  ibex: { sp: 'ibex', n: 1, name: '岩羊' },
  lynx: { sp: 'lynx', n: 1, name: '夜鉤猞' },
}
const LEN = { wolf: 2.87, boar: 2.55, lynx: 4.4, ibex: 1.5, deer: 1.7 }
const PART = { wolf_bite: ['snout', 'pawL', 'pawR'], wolf_leap: ['snout', 'pawL', 'pawR'], wolf_snap: ['snout'], boar_charge: ['snout'], boar_spin: ['snout'], boar_kick: ['hindL', 'hindR'], tiger_swipe: ['pawR', 'pawL', 'snout'], tiger_lunge: ['pawL', 'pawR', 'snout'], tiger_pounce: ['pawL', 'pawR', 'snout'], ibex_butt: ['crown', 'snout'], ibex_ram: ['crown', 'snout'], deer_kick: ['hindL', 'hindR'], deer_charge: ['crown', 'snout'] }

export async function battle(id, seed = 11, seconds = 16) {
  const { sp, n } = FIGHTS[id],
    random = Math.random
  let s = seed
  Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647
  try {
    const S = await stage({ fight: true, crowd: process.env.CROWD !== '0' }),
      { P } = S,
      len = LEN[sp],
      far = sp === 'deer' ? 5 : sp === 'ibex' ? 7 : 12
    P.X = 600
    P.Y = 550
    const herd = []
    for (let i = 0; i < n; i++) {
      const m = await S.spawn(sp, 600 + far, 550 + (i - (n - 1) / 2) * 3, -Math.PI / 2)
      m.hx = 600 + far
      m.hy = 550
      herd.push(m)
    }
    S.MOBS.length = 0
    S.MOBS.push(...herd)
    S.env.window.RC_SAFE = false
    for (const m of herd) Object.assign(m.cb, { cd: 0.5, agg: sp !== 'wolf' })
    // 野鹿平常只逃。量戰鬥時讓牠留下來打：血量壓到會角頂的線以下，每次打完就能再頂
    const list = herd.map((m) => {
        // 皮膚取樣：身上每 1/400 取一點，量眼睛真正看得到的跳動（骨頭換算方式變了但外形沒動不算）
        const p = probe(m), all = p.names.length
        return { m, p, log: [], ids: Array.from({ length: 400 }, (_, i) => Math.floor((i * all) / 400)) }
      }),
      hits = []
    let next = 50 + (seed % 23), k = seed % 5
    const side = seed % 2 ? 1 : -1, gap = 85 + (seed % 17)
    const end = seconds * 60,
      kill = herd.map((_, i) => end - 130 - (n - 1 - i) * 90)
    for (let i = 0; i < end; i++) {
      const live = herd.filter((m) => m.cb.st !== 'dead'),
        m = live.sort((a, b) => Math.hypot(a.X - P.X, a.Y - P.Y) - Math.hypot(b.X - P.X, b.Y - P.Y))[0]
      const cut = new Set()
      if (m) {
        const c = m.cb,
          D = Math.hypot(m.X - P.X, m.Y - P.Y) || 1,
          ux = (m.X - P.X) / D, uy = (m.Y - P.Y) / D,
          reach = 2 + (c.capF || 0.8) * 0.75
        P.head = Math.atan2(ux, uy) // 面向最近的那隻，狼群依主角面向挑出手的
        if (sp === 'deer') {
          c.hp = Math.min(c.hp, c.max * 0.5)
          if (c.st === 'chase' && c.cd < -1.2) c.rammed = false
        }
        // 8～9.5 秒繞到背後；出招時每三次側閃一次
        const flank = i > 480 && i < 570,
          dodge = c.st === 'strike' && c.t < 0.3 && k % 3 === 1
        if (flank) (P.X += -uy * 0.09 * side), (P.Y += ux * 0.09 * side)
        else if (dodge) (P.X += -uy * 0.13), (P.Y += ux * 0.13)
        if (D > reach) (P.X += ux * 0.077), (P.Y += uy * 0.077)
        if (D < reach + 0.6 && i >= next && i < end - 130) {
          k++
          const big = k % 5 === 0
          next = i + (k % 3 ? 27 : gap)
          cut.add(m)
          c.hp -= 0.5
          c.agg = true
          c.rcP = Math.max(c.rcP, big ? 0.6 : 0.25)
          c.hitN = (c.hitN || 0) + 1 // 和 feelHit 一樣記第幾下、多大力，受力反應才會動
          c.hitK = big ? 0.79 : 0.33
          c.rcX = ux
          c.rcY = uy
          if (c.immune <= 0) S.mobStagger(m, big ? 0.6 : 0.18)
        }
      }
      herd.forEach((o, j) => {
        if (i === kill[j] && o.cb.st !== 'dead') (cut.add(o), S.mobDie(o, 0))
      })
      S.hits.length = 0
      S.tick()
      for (const o of list) {
        if (!o.m.g.children[0].visible) continue // 屍體退場已整隻隱藏
        const r = o.p.read(),
          c = o.m.cb
        const sn = Math.sin(o.m.head), cs = Math.cos(o.m.head)
        const w = o.ids.map((q) => o.p.vertex(q))
        const v = w.map((u) => {
          const x = u.x - (o.m.X - 600), z = u.z - (550 - o.m.Y)
          return [x * sn - z * cs, x * cs + z * sn, u.y]
        })
        o.log.push({ i, v, w, at: o.p.local(r), feet: r.feet, slip: r.slip, q: r.q, x: r.hip.x, y: r.hip.y, z: r.hip.z, mx: o.m.X - 600, mz: 550 - o.m.Y, yaw: o.m.g.rotation.y, head: o.m.head, st: c.st, mv: c.mv, t: c.t, an: c.anim, cut: cut.has(o.m), va: o.m.va })
        for (const h of S.hits) if (h.m === o.m && PART[c.mv]) hits.push({ i, mv: c.mv, d: Math.min(...PART[c.mv].map((q) => Math.hypot(r.at[q].x - (P.X - 600), r.at[q].z - (550 - P.Y)))) })
      }
    }
    return { id, sp, len, bones: list[0].p.bones.map((b) => b.name), on: list[0].ids.map((q) => list[0].p.names[q]), logs: list.map((o) => o.log), hits }
  } finally {
    Math.random = random
  }
}

const turn = (a, b) => {
  const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])
  return (2 * Math.acos(Math.min(1, d)) * 180) / Math.PI
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const pick = (a, k) => (a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))] : 0)

// 皮膚位移取「相對地面」與「相對身體」較小的：身體衝出去時踩住的腳、跟著身體平移的背，都不算跳。
// 跳：單格變化超過門檻，而且是前後格的 2.2 倍以上（連續的快動作不算）
export function measure(B) {
  const out = { jumps: [], skin: 0, root: 0, joint: [], slip: [], still: 0, shake: 0, dull: 0, cuts: 0, moves: 0, dead: 0, short: B.hits.filter((h) => h.d > 1.1).length, hits: B.hits.length }
  for (const L of B.logs) {
    const N = L.length, skin = [], rot = [], root = [], spin = []
    let still = 0
    for (let i = 1; i < N; i++) {
      const a = L[i - 1], b = L[i]
      skin[i] = b.v.map((v, j) => Math.min(b.w[j].distanceTo(a.w[j]), Math.hypot(v[0] - a.v[j][0], v[1] - a.v[j][1], v[2] - a.v[j][2])))
      out.skin = Math.max(out.skin, ...skin[i])
      rot[i] = b.q.map((q, j) => turn(q, a.q[j]))
      // 髖部位移，扣掉遊戲規則給的位移（衝刺第一格就是全速）取較小的
      const dy = b.y - a.y
      root[i] = Math.min(Math.hypot(b.x - a.x, dy, b.z - a.z), Math.hypot(b.x - a.x - b.mx + a.mx, dy, b.z - a.z - b.mz + a.mz))
      spin[i] = Math.abs(wrap(b.yaw - a.yaw)) * 57.3
      out.root = Math.max(out.root, root[i])
      out.joint.push(Math.max(...rot[i]))
      if (b.st !== 'dead') {
        out.slip.push(...b.slip)
        still = Math.max(root[i], ...skin[i]) < 0.004 * B.len ? still + 1 : 0
        out.still = Math.max(out.still, still)
      }
      // 抖：身體朝向一格往左、一格往右來回（兩邊都超過半度）
      const z = L[i - 2]
      if (z && b.st !== 'dead') {
        const p1 = wrap(a.yaw - z.yaw) * 57.3, p2 = wrap(b.yaw - a.yaw) * 57.3
        if (p1 * p2 < 0 && Math.min(Math.abs(p1), Math.abs(p2)) > 0.5) out.shake++
      }
      if (b.st === 'strike' && a.st === 'wind') out.moves++
    }
    const seam = (i) => [L[i - 1], L[i]].map((o) => o.st + ('wind strike recover'.includes(o.st) ? ':' + o.mv : '') + '|' + o.an).join(' → ')
    for (let i = 2; i < N - 1; i++) {
      const add = (kind, k, v, near, bar) => v > bar && v > 2.2 * near && out.jumps.push({ kind, k, i: L[i].i, v, near, bar: v / bar, st: L[i].st, t: L[i].t, cut: L[i].cut || L[i - 1].cut || L[Math.max(0, i - 2)].cut, seam: seam(i) })
      // 同一格只記跳最大的那一點
      let top = -1
      skin[i].forEach((v, j) => {
        if (v > 0.05 * B.len && v > 2.2 * Math.max(skin[i - 1][j], skin[i + 1][j]) && (top < 0 || v > skin[i][top])) top = j
      })
      if (top >= 0) add('皮膚', B.on[top], skin[i][top], Math.max(skin[i - 1][top], skin[i + 1][top]), 0.05 * B.len)
      rot[i].forEach((v, j) => add('關節', B.bones[j], v, Math.max(rot[i - 1][j], rot[i + 1][j]), 20))
      add('位移', 'root', root[i], Math.max(root[i - 1], root[i + 1]), 0.12)
      add('轉身', 'yaw', spin[i], Math.max(spin[i - 1], spin[i + 1]), 9)
      if (L[i].cut && L[i].st !== 'dead') {
        out.cuts++
        if (Math.max(...['snout', 'crown'].map((k) => Math.hypot(...L[i + 1].at[k].map((v, j) => v - L[i - 1].at[k][j])))) < 0.012 * B.len) out.dull++
      }
    }
  }
  return { ...out, jointMax: Math.max(...out.joint), joint99: pick(out.joint, 0.99), slip50: pick(out.slip, 0.5), slip95: pick(out.slip, 0.95) }
}

if (process.argv[1]?.endsWith('battle.mjs')) {
  const [which = '', seeds = '11,29,47'] = process.argv.slice(2).filter((a) => !a.startsWith('--')),
    list = process.argv.includes('--list')
  for (const id of which ? which.split(',') : Object.keys(FIGHTS)) {
    const all = []
    for (const s of seeds.split(',')) all.push({ s, ...measure(await battle(id, +s)) })
    const sum = (f) => all.reduce((a, o) => a + f(o), 0),
      max = (f) => Math.max(...all.map(f))
    const J = all.flatMap((o) => o.jumps.map((j) => ({ s: o.s, ...j }))),
      seen = J.filter((j) => !j.cut)
    const of = (k) => seen.filter((j) => j.kind === k).length
    console.log(`${FIGHTS[id].name}｜出招 ${sum((o) => o.moves)}｜皮膚跳 ${of('皮膚')}｜關節跳 ${of('關節')}｜位移跳 ${of('位移')}｜轉身跳 ${of('轉身')}｜左右抖 ${sum((o) => o.shake)}｜挨刀那兩格 ${J.length - seen.length}｜單格位移最大 ${(100 * max((o) => o.root)).toFixed(0)}cm｜皮膚單格最大 ${(100 * max((o) => o.skin)).toFixed(0)}cm｜關節單格 99% ${max((o) => o.joint99).toFixed(0)}° 最大 ${max((o) => o.jointMax).toFixed(0)}°｜滑移 中位 ${max((o) => o.slip50).toFixed(2)} 95% ${max((o) => o.slip95).toFixed(2)} m/s｜站著不動最長 ${(max((o) => o.still) / 60).toFixed(2)}s｜挨刀沒反應 ${sum((o) => o.dull)}/${sum((o) => o.cuts)}｜隔空 ${sum((o) => o.short)}/${sum((o) => o.hits)}`)
    if (list) for (const j of J.sort((a, b) => b.bar - a.bar).slice(0, +(process.env.TOP || 25))) console.log(`   ${j.cut ? '刀' : '　'} 種${j.s} 第${j.i}格 ${j.kind} ${j.k} ${j.kind === '皮膚' || j.kind === '位移' ? (j.v * 100).toFixed(0) + 'cm' : j.v.toFixed(0) + '°'} 鄰 ${j.kind === '皮膚' || j.kind === '位移' ? (j.near * 100).toFixed(0) : j.near.toFixed(0)}  t${j.t.toFixed(2)} ${j.seam}`)
  }
}
