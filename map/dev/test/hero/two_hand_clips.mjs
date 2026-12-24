/* 把 Meshy 片段檔裡指定的幾段縮成 two_hand_clips.json（主要骨頭、四位小數，手指與位移不留）。
   在 map/ 底下執行：node dev/test/hero/two_hand_clips.mjs 片段檔.json 名稱 [名稱…] */
import { readFileSync, writeFileSync } from 'node:fs'
const [file, ...names] = process.argv.slice(2), J = JSON.parse(readFileSync(file)), out = {}
for (const n of names) out[n] = { name: n, duration: J[n].duration, tracks: J[n].tracks.filter((t) => (t.name.endsWith('.quaternion') && !/Hand(Thumb|Index|Middle|Ring|Pinky)/.test(t.name)) || t.name === 'mixamorigHips.position').map((t) => ({ name: t.name, type: t.type, times: t.times.map((v) => +v.toFixed(4)), values: t.values.map((v) => +v.toFixed(4)) })) }
writeFileSync(new URL('./two_hand_clips.json', import.meta.url), JSON.stringify(out))
