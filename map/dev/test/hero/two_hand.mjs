/* 量「雙手持握」：這段動作的兩隻手是不是一直握在同一根柄上，以及握著的時候肩、肘、皮膚截面落在什麼範圍。各武器共用同一把尺。
   距離以手臂長（肘長加前臂長）為 1。現有大劍（兩掌相距 14 公分）量到 0.43～0.67，整段都在這附近；單手揮劍的另一手通常在 1 以上，只會偶爾靠近一兩格。
   在 map/ 底下執行：
     node dev/test/hero/two_hand.mjs                     盤點 c/hero_meshy.json 全部片段
     node dev/test/hero/two_hand.mjs 片段檔.json [m|f]    盤點另一個檔（格式同 c/hero_meshy.json：{名稱: AnimationClip 的 JSON}）
     node dev/test/hero/two_hand.mjs gsm [片段名…]        盤點武器資料（gsm、gsf、shm、bom、stm…） */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { body, rows, measure, BONES, CHECKS } from './arm_natural.mjs'
const T = createRequire(import.meta.url)('three'), at = (p) => fileURLToPath(new URL('../../../' + p, import.meta.url))
export const NEAR = 0.75, DRIFT = 0.3

// 每格兩手腕的距離（手臂長＝1）。frames 格式同 arm_natural.mjs：每格 32 個數
export async function gaps(frames, sex) {
  const B = await body(sex), arm = B.off.LeftForeArm.length() + B.off.LeftHand.length(), q = new T.Quaternion(), p = new T.Vector3(), r = new T.Quaternion()
  const wrist = (row, o, s) => { q.identity(); p.set(0, 0, 0); BONES.forEach((b, k) => { p.add(B.off[s + b].clone().applyQuaternion(q)); q.multiply(r.fromArray(row, o + 4 * k).normalize()) }); return p.clone() }
  return frames.map((row) => wrist(row, 0, 'Left').distanceTo(wrist(row, 16, 'Right')) / arm)
}
// 最長的一段連續雙手持握：距離小於 NEAR，而且頭尾差不超過 DRIFT。held＝那一段占全長幾成
export async function grip(frames, sex) {
  const d = await gaps(frames, sex); let best = [0, -1]
  for (let i = 0; i < d.length; i++) { let lo = Infinity, hi = -Infinity; for (let j = i; j < d.length && d[j] < NEAR; j++) { lo = Math.min(lo, d[j]); hi = Math.max(hi, d[j]); if (hi - lo > DRIFT) break; if (j - i > best[1] - best[0]) best = [i, j] } }
  const s = [...d].sort((a, b) => a - b), n = best[1] - best[0] + 1
  return { min: s[0], mid: s[s.length >> 1], max: s.at(-1), from: best[0], to: best[1], held: n / d.length, frames: d.length }
}
// 雙手持握那一段裡，每隻手各項的最小、最大（給 arm_natural 的雙手標準用）
export async function limits(frames, sex, g, fps = 60) {
  const M = await measure(frames.slice(g.from, g.to + 1), sex, fps), out = {}
  for (const s of ['Left', 'Right']) for (const k of [...CHECKS, '肘彎']) { const v = M[s].map((x) => x[k]); out[`${s === 'Left' ? '左' : '右'}${k}`] = [Math.min(...v), Math.max(...v)] }
  return out
}
async function* clips(kind, names) {
  if (/^[a-z]{2}[mf]$/.test(kind)) {
    const { tracks } = await import('../../animation/weapon_tracks.mjs'), t = tracks[kind], d = new Int16Array(new Uint8Array(readFileSync(at(`dev/weapons/${kind}.bin`))).buffer), w = 34 + 7 * t.gear.length
    for (const [k, [s, n]] of Object.entries(t.ranges)) if (!names.length || names.includes(k)) yield [k, Array.from({ length: n + 1 }, (_, i) => Array.from(d.subarray((s + i) * w, (s + i) * w + 32), (v) => v / 16000)), kind[2], 30]
  } else { const sex = names[0] === 'f' ? 'f' : 'm', J = JSON.parse(readFileSync(kind)); for (const [k, j] of Object.entries(J)) yield [k, await rows(T.AnimationClip.parse(j), sex), sex, 60] }
}
if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) {
  const [kind = at('c/hero_meshy.json'), ...names] = process.argv.slice(2)
  for await (const [k, F, sex, fps] of clips(kind, names)) {
    const g = await grip(F, sex), two = g.held > 0.5; console.log(`${two ? '雙手' : '　　'} ${k.padEnd(28)} 最近 ${g.min.toFixed(2)} 中位 ${g.mid.toFixed(2)} 最遠 ${g.max.toFixed(2)}　連續握柄 ${Math.round(g.held * 100)}%${g.held ? `（第 ${g.from}～${g.to} 格）` : ''}`)
    if (two) console.log('     ' + Object.entries(await limits(F, sex, g, fps)).map(([n, v]) => `${n} ${v[0].toFixed(2)}～${v[1].toFixed(2)}`).join('　'))
  }
}
