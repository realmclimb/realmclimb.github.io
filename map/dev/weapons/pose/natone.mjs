import { readFileSync } from 'node:fs'
import { judge } from '../../test/hero/arm_natural.mjs'
const { tracks } = await import('../../animation/weapon_tracks.mjs')
const [f, n, key] = process.argv.slice(2), b = readFileSync(f), a = new Int16Array(new Uint8Array(b).buffer), [s, c] = tracks[n].ranges[key], W = 34 + 7 * tracks[n].gear.length
const rows = Array.from({ length: c + 1 }, (_, i) => Array.from(a.slice((s + i) * W, (s + i) * W + 32), (v) => v / 16000))
for (const x of await judge(rows, n[2], 60, true)) if (x.bad.length) console.log(x.hand, x.k, x.worst, x.low, x.high, JSON.stringify(x.bad))
