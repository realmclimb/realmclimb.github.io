/* 量「雙手持握」：這段動作的兩隻手是不是一直握在同一根柄上，以及握著的時候肩、肘、皮膚截面落在什麼範圍。各武器共用同一把尺。
   距離以手臂長（肘長加前臂長）為 1。現有大劍（兩掌相距 14 公分）量到 0.43～0.67，整段都在這附近；單手揮劍的另一手通常在 1 以上，只會偶爾靠近一兩格。
   在 map/ 底下執行：
     node dev/test/hero/two_hand.mjs                     盤點 c/hero_meshy.json 全部片段
     node dev/test/hero/two_hand.mjs 片段檔.json [m|f]    盤點另一個檔（格式同 c/hero_meshy.json：{名稱: AnimationClip 的 JSON}）
     node dev/test/hero/two_hand.mjs gsm [片段名…]        盤點武器資料（gsm、gsf、shm、bom、stm…） */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { gaps, grip, rows, measure, CHECKS } from './arm_natural.mjs'
const T = createRequire(import.meta.url)('three'), at = (p) => fileURLToPath(new URL('../../../' + p, import.meta.url))
export { gaps, grip }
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
