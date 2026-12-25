// base13.py 之後跑：手腕殘餘超標（重新取樣造成的零點幾度）順修，段落依 ranges 順序重新打包、去掉沒用到的舊資料。node pack13.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
const T = createRequire(import.meta.url)('three'), H = new URL('../../', import.meta.url), tr = new URL('animation/weapon_tracks.mjs', H)
const { tracks } = await import(tr), txt = readFileSync(tr, 'utf8'), HINGE = { m: [0.8, 0, -0.6], f: [0.9314, 0, -0.364] }, LIM = 19.6, BW = 51
const bend = (hand, sex, side) => {
  const f = new T.Vector3(0, 1, 0), th = new T.Vector3(0, 0, 1).applyQuaternion(hand), y2 = f.clone().applyQuaternion(hand), D = Math.asin(T.MathUtils.clamp(th.y, -1, 1))
  const t = th.clone().addScaledVector(f, -th.y).normalize(), ny = f.clone().multiplyScalar(Math.cos(D)).addScaledVector(t, -Math.sin(D)), palm = th.clone().cross(ny).multiplyScalar(-side)
  return Math.max(Math.abs(D), Math.abs(Math.atan2(y2.dot(palm), y2.dot(ny)))) * 180 / Math.PI
}
const NEW = ['up:MH_RUN', 'up:1H_Melee_Attack_Chop', 'up:MH_SPIN', 'up:1H_Melee_Attack_Stab', 'up:MH_JUDGE'], pin = {}
for (const n of ['gsm', 'gsf']) {
  const t = tracks[n], u = new URL(`weapons/${n}.bin`, H), b = readFileSync(u), a = new Int16Array(new Uint8Array(b).buffer), W = 34 + 7 * t.gear.length
  const size = Math.max(...Object.values(t.ranges).map(([s, c]) => s + c + 1)), q = new T.Quaternion(), I = new T.Quaternion(), up = new T.Vector3(0, 1, 0)
  for (const k of NEW) for (const side of [1, -1]) {
    const [s, c] = t.ranges[k], at = (i) => (s + i) * W + (side < 0 ? 28 : 12), get = (i) => new T.Quaternion(...a.slice(at(i), at(i) + 4)).normalize()
    const w = Array.from({ length: c + 1 }, (_, i) => bend(get(i), n[2], side)), cut = w.map((x) => Math.max(0, 1 - LIM / x)); if (Math.max(...w) <= LIM + 0.2) continue
    for (let i = 0; i <= c; i++) {
      const k2 = Math.max(...cut.map((x, j) => x * Math.max(0, 1 - Math.abs(i - j) / 6))); if (!k2) continue
      const h = get(i); q.setFromUnitVectors(up.clone().applyQuaternion(h), up); h.premultiply(I.identity().slerp(q, k2)); const o = [h.x, h.y, h.z, h.w], sg = Math.sign(o.reduce((v, x, j) => v + x * a[at(i) + j], 0)); o.forEach((x, j) => (a[at(i) + j] = Math.round(x * sg * 16000)))
    }
    console.log(n, k, side > 0 ? '左' : '右', '手腕', Math.max(...w).toFixed(2), '→', Math.max(...w.map((_, i) => bend(get(i), n[2], side))).toFixed(2))
  }
  const out = []; let p = 0
  for (const r of Object.values(t.ranges)) { out.push(a.slice(r[0] * W, (r[0] + r[1] + 1) * W)); r[0] = p; p += r[1] + 1 }
  p = 0; for (const r of Object.values(t.body)) { out.push(a.slice(size * W + r[0] * BW, size * W + (r[0] + r[1] + 1) * BW)); r[0] = p; p += r[1] + 1 }
  const blob = Buffer.concat(out.map((x) => Buffer.from(x.buffer, x.byteOffset, x.byteLength))); writeFileSync(u, blob); t.v = createHash('sha256').update(blob).digest('hex').slice(0, 10); console.log(n, b.length, '→', blob.length, t.v)
}
// 照原檔的換行：每個武器一行、"pose" 之後另起一行
const h = 'export const tracks = ', i = txt.indexOf(h) + h.length, lines = txt.slice(i).split('\n'); let s = JSON.stringify(tracks), res = '', pos = 0
for (const l of lines.slice(1)) { const m = l.match(/^"\w+":(\{"pose")?/); if (!m) continue; const j = s.indexOf(m[0], pos + 1); res += s.slice(pos, j) + '\n'; pos = j }
writeFileSync(tr, txt.slice(0, i) + res + s.slice(pos) + (/;\s*$/.test(txt) ? ';' : '') + '\n')
