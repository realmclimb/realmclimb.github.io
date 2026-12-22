// 追擊模擬配上真正的骨架：動線由正式尋路與戰鬥程式決定，姿勢由正式的近景播放器算，逐格量腳底滑動與身體跳動。
// node rig.mjs 地圖資料.json.gz [--only 路線] [--sp 物種] [--sites 場地.json] [--out 檔.json]
// 沼背獸是頭目，模型不在離線舞台裡，只量動線。
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { stage, probe, THREE as T } from '../stage.mjs'
import { loadMap, compile } from './world.mjs'
import { play } from './run.mjs'
import { COURSES, TEAMS, course, team } from './course.mjs'

const PAD = 0.025
export async function rigged() {
  const S = await stage({ fight: true, ground: (x, z) => ground.at(x, z) }), ground = { at: () => 0 }, pool = new Map()
  // 同物種的模型只解一次，跑下一場時重用
  async function need(sp, n) {
    const l = pool.get(sp) || pool.set(sp, []).get(sp)
    while (l.length < n) l.push(await S.spawn(sp))
    return l
  }
  return {
    S,
    async run(map, factory, scene, opt = {}) {
      const bodies = await need(scene.sp, scene.mobs.length), other = scene.herd ? await need('boar', scene.herd.length + (scene.sp === 'boar' ? scene.mobs.length : 0)) : []
      const used = { [scene.sp]: 0 }
      let W
      const real = {
        P: S.P, CB: Object.assign(S.CB, { mode: true, hp: 1e9, dead: false, shake: 0, stats: {}, iframe: 0 }), motion: S.env.motion, THREE: T, wolfDrive: S.wolfDrive, E: (x, y, z) => new T.Vector3(x - 600, z, 550 - y),
        body(sp) {
          const q = (sp === scene.sp ? bodies : other)[used[sp] = (used[sp] || 0) + 1, used[sp] - 1]
          q.rig && Object.assign(q.rig, { nb: null, floor: null, ha: null, px_: null, on: false, mode: null, os: null })
          S.mobAnim(q, q.cb.idle, 0.01)
          return { g: q.g, rig: q.rig, acts: q.acts, mix: q.mix, la: q.la, pp: 0, pl: 0 }
        },
      }
      const probes = new Map(), rows = [], out = { slip: 0, slipAll: 0, turnSlip: 0, step: 0, yaw: 0, jerk: 0, frames: 0 }
      const res = play(map, factory, scene, {
        ...opt, real,
        world(w) {
          W = w
          ground.at = (x, z) => w.gridH(x + 600, 550 - z)
          Object.assign(S.env, { walkTop: w.walkTop, walkNear: w.walkNear, slopeAt: w.slopeAt, waterAt: w.waterAt, MOBS: w.MOBS })
          S.env.window.RC_SAFE = false
        },
        before: () => S.env.motion.wildlife.restore(),
        after(i, mobs, dt) {
          S.env.motion.wildlife.show(W.MOBS, S.P, dt, S.ground, 8)
          mobs.forEach((m, k) => {
            m.g.updateMatrixWorld(true)
            let o = probes.get(m)
            if (!o) probes.set(m, (o = { p: probe(m, (x, z) => W.walkTop(x + 600, 550 - z, m.y + 0.4)), yaw: null, w: 0 }))
            const near = Math.hypot(m.X - S.P.X, m.Y - S.P.Y) < 24, r = o.p.read(dt), yaw = m.g.rotation.y
            if (near && o.near) {
              out.frames++
              // 每隻踩地的腳這一格在地上移了多少公尺。撲擊、衝撞是貼地飛出去，只算追擊與轉身的部分
              const go = Math.hypot(m.X - o.x, m.Y - o.y)
              let sum = 0
              for (const v of r.slip) sum += v * dt
              out.slipAll += sum
              if (m.cb.st === 'chase' && o.st === 'chase') { out.slip += sum; out.step += go; if (go < 0.6 * dt) out.turnSlip += sum }
              const w = Math.atan2(Math.sin(yaw - o.yaw), Math.cos(yaw - o.yaw))
              out.yaw = Math.max(out.yaw, Math.abs(w) * 57.3)
              if (Math.abs(w - o.w) > 3 * dt) out.jerk++
              o.w = w
            }
            Object.assign(o, { near, x: m.X, y: m.Y, yaw, st: m.cb.st })
            opt.frame?.(i, k, m, o.p, r)
          })
        },
      })
      return { ...res, ...out, rows: opt.trace ? res.rows : undefined }
    },
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1] }
  const map = loadMap(process.argv[2]), f = compile(readFileSync(fileURLToPath(new URL('../../../../index.html', import.meta.url)), 'utf8')), R = await rigged(), rows = []
  const list = arg('sites')
    ? JSON.parse(readFileSync(arg('sites'))).map((s) => [s, 20])
    : Object.keys(COURSES).flatMap((name) => TEAMS.map(([sp, n]) => [name, sp, n])).filter(([name, sp, n]) => (!arg('only') || arg('only') === name) && (!arg('sp') || arg('sp') === sp + (n > 1 ? n : ''))).map((a) => { const s = course(map, f, ...a); return [s, s.secs] })
  for (const [s, secs] of list) {
    if (s.sp === 'marsh') continue
    const r = await R.run(map, f, s, { seconds: secs, steps: 600 })
    rows.push(r)
    console.log(`${s.tag} ${team(s.sp, s.mobs.length)}｜卡 ${r.stallN} 次 ${r.stall.toFixed(1)} 秒｜急停 ${r.halt}｜抖 ${r.jitter}｜畫面單格最大轉 ${r.yaw.toFixed(1)} 度｜轉速突跳 ${r.jerk}｜追擊走 ${r.step.toFixed(0)} 公尺，腳底滑 ${r.slip.toFixed(1)} 公尺（每走一公尺 ${((r.slip / r.step) * 100).toFixed(1)} 公分），其中原地轉身 ${r.turnSlip.toFixed(1)}`)
  }
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify(rows))
}
