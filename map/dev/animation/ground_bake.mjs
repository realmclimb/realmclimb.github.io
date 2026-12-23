// 平滑曲線讓腿和身體各自圓滑，快動作的蹄底會差幾公分。照遊戲載入後的樣子逐格量整張皮，把身體高度補平後寫回片段（每秒 60 格的 root.position）。
//   node map/dev/animation/ground_bake.mjs ibex ibex_combat ibex_ram ibex_cower
// 只給沒有在載入時改時間軸的片段用（野鹿角頂會壓縮時間，由支撐層補）
import { readFileSync, writeFileSync } from 'node:fs'
import { stage, probe, THREE as T } from '../test/mob/stage.mjs'
const [, , sp, file, ...names] = process.argv, path = new URL(`../../c/${file}.json`, import.meta.url), J = JSON.parse(readFileSync(path, 'utf8'))
const S = await stage(), m = await S.spawn(sp), p = probe(m), root = p.bone('root'), scale = root.parent.getWorldScale(new T.Vector3()).y
m.g.position.set(0, 0, 0); m.g.rotation.set(0, 0, 0)
const mix = new T.AnimationMixer(m.g.children[0])
for (const n of names) {
  const clip = m.acts[n].getClip(), a = mix.clipAction(clip); mix.stopAllAction(); a.reset().play()
  const N = Math.round(clip.duration * 60), low = [], pos = [], run = /ram|charge/.test(n)
  for (let f = 0; f <= N; f++) {
    a.time = Math.min((clip.duration * f) / N, clip.duration - 1e-5); mix.update(0); m.g.updateMatrixWorld(true)
    let y = 1e9; for (let i = 0; i < p.names.length; i++) y = Math.min(y, p.vertex(i).y)
    low.push(y); pos.push(root.position.toArray())
  }
  const ends = [low[0], low[N]]
  // 奔跑段只補陷地、保留騰空；其他整段貼地
  const need = low.map((v) => (run ? Math.max(0, -v) : -v)), wide = need.map((_, i) => (run ? Math.max(...need.slice(Math.max(0, i - 2), i + 3)) : need[i]))
  const fix = wide.map((_, i) => { let s = 0, w = 0; for (let k = -4; k <= 4; k++) { const g = Math.exp(-0.5 * (k / (run ? 1.6 : 0.7)) ** 2), j = Math.min(N, Math.max(0, i + k)); s += g * wide[j]; w += g } return s / w })
  const t = J[n].tracks.find((t) => t.name === 'root.position')
  t.times = pos.map((_, f) => +((clip.duration * f) / N).toFixed(5))
  t.values = pos.flatMap((v, f) => [v[0], v[1] + fix[f] / scale, v[2]].map((x) => +x.toFixed(5)))
  console.log(n, N, '格，補高最多', (Math.max(...fix) * 100).toFixed(1), '公分，頭尾', ends.map((v) => (v * 100).toFixed(1)))
}
writeFileSync(path, JSON.stringify(J))
