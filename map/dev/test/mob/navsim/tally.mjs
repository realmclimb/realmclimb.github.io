// 把一兩份普查結果整理成每種野獸的次數。node tally.mjs 修後.json [修前.json] [--list]
import { readFileSync } from 'node:fs'
const files = process.argv.slice(2).filter((a) => !a.startsWith('--')), KEYS = [['stall', '卡住超過半秒'], ['deep', '插進物件超過 5 公分'], ['wasted', '招式被物件擋掉'], ['through', '隔著物件出招'], ['slow', '瞄準超過一秒']]
const read = (f) => { const t = {}; for (const r of JSON.parse(readFileSync(f))) for (const [k] of KEYS) for (const e of r[k]) { const o = t[e.who.replace('×3', ' 三隻')] ||= {}; o[k] = (o[k] || 0) + 1 } return t }
const all = files.map(read)
for (const who of new Set(all.flatMap((t) => Object.keys(t)))) console.log(who.padEnd(6, '　'), KEYS.map(([k, n]) => n + ' ' + all.toReversed().map((t) => t[who]?.[k] || 0).join('→')).join('｜'))
if (process.argv.includes('--list')) for (const r of JSON.parse(readFileSync(files[0]))) for (const [k, n] of KEYS) for (const e of r[k]) console.log(`${n}｜${r.kind}｜${e.who}｜(${e.x}, ${e.y})｜${k === 'deep' ? e.cm + ' 公分 ' + e.at + ' ' + e.n + ' 格' : k === 'stall' ? e.s.toFixed(1) + ' 秒' : e.mv}`)
