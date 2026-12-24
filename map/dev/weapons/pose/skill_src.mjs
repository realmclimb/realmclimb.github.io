/* 崩山斬求解要用的兩份來源，轉成 skill_gs.py 讀的格式。在 map/ 底下執行：
     node dev/weapons/pose/skill_src.mjs 工作目錄 [gsm.bin 所在目錄]
   產出 工作目錄/H_m.json、H_f.json：原生雙手片段（two_hand_clips.json）逐格的局部四元數，女角先轉到女角骨架；
   以及 工作目錄/a/stance_gsm.json、stance_gsf.json：雙手劍戰鬥站姿（up:Sword_Idle 第一格）的兩臂 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { femaleMeshyParser } from '../../animation/hero_retarget.mjs'
import { tracks } from '../../animation/weapon_tracks.mjs'
const T = createRequire(import.meta.url)('three'), json = (p) => JSON.parse(readFileSync(new URL('../../../' + p, import.meta.url))), [out, bins] = process.argv.slice(2)
const J = json('dev/test/hero/two_hand_clips.json'), female = femaleMeshyParser(T, json('cc/base_m.json'), json('cc/base_f.json'))
for (const s of 'mf') {
  const all = {}
  for (const k of Object.keys(J)) {
    const c = s === 'f' ? female(J[k]) : T.AnimationClip.parse(J[k]), n = Math.round(c.duration * 60), F = Array.from({ length: n + 1 }, () => ({}))
    for (const t of c.tracks) { const [b, p] = t.name.replace(/^mixamorig:?/, '').split('.'), it = t.createInterpolant(new Float32Array(t.getValueSize())); F.forEach((f, i) => { f[p === 'position' ? '_hip' : b] = [...it.evaluate((i / n) * c.duration)].map((v) => +v.toFixed(5)) }) }
    all[k] = F
  }
  writeFileSync(`${out}/H_${s}.json`, JSON.stringify(all))
  const t = tracks['gs' + s], file = bins ? `${bins}/gs${s}.bin` : new URL(`../gs${s}.bin`, import.meta.url), d = new Int16Array(new Uint8Array(readFileSync(file)).buffer), at = t.ranges['up:Sword_Idle'][0] * (34 + 7 * t.gear.length)
  writeFileSync(`${out}/a/stance_gs${s}.json`, JSON.stringify(Array.from(d.subarray(at, at + 32), (v) => v / 16000)))
}
