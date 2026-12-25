// 空手的手腕收回 20 度內（只動手掌，不動手臂與武器），前後各 6 格漸入。node clamp10.mjs
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { tracks } from '../../../animation/weapon_tracks.mjs'
const T = createRequire(import.meta.url)('three'), H = new URL('../../../', import.meta.url), tr = new URL('animation/weapon_tracks.mjs', H), LIM = 19.6
const bend = (hand, side) => {
  const f = new T.Vector3(0, 1, 0), th = new T.Vector3(0, 0, 1).applyQuaternion(hand), y2 = f.clone().applyQuaternion(hand), D = Math.asin(T.MathUtils.clamp(th.y, -1, 1))
  const t = th.clone().addScaledVector(f, -th.y).normalize(), ny = f.clone().multiplyScalar(Math.cos(D)).addScaledVector(t, -Math.sin(D)), palm = th.clone().cross(ny).multiplyScalar(-side)
  return Math.max(Math.abs(D), Math.abs(Math.atan2(y2.dot(palm), y2.dot(ny)))) * 180 / Math.PI
}
let txt = readFileSync(tr, 'utf8')
for (const [n, side] of [['bom', -1], ['bof', -1], ['stm', 1], ['stf', 1]]) {
  const t = tracks[n], u = new URL(`weapons/${n}.bin`, H), a = new Int16Array(new Uint8Array(readFileSync(u)).buffer), W = 34 + 7 * t.gear.length, up = new T.Vector3(0, 1, 0)
  for (const [k, [s, c]] of Object.entries(t.ranges)) {
    if (!k.startsWith('up:')) continue
    const at = (i) => (s + i) * W + (side < 0 ? 28 : 12), get = (i) => new T.Quaternion(...a.slice(at(i), at(i) + 4)).normalize()
    const w = Array.from({ length: c + 1 }, (_, i) => bend(get(i), side)), cut = w.map((x) => Math.max(0, 1 - LIM / x)); if (Math.max(...w) <= 20) continue
    for (let i = 0; i <= c; i++) {
      const g = Math.max(...cut.map((x, j) => x * Math.max(0, 1 - Math.abs(i - j) / 6))); if (!g) continue
      const h = get(i), q = new T.Quaternion().setFromUnitVectors(up.clone().applyQuaternion(h), up); h.premultiply(new T.Quaternion().slerp(q, g)); const o = [h.x, h.y, h.z, h.w], sg = Math.sign(o.reduce((v, x, j) => v + x * a[at(i) + j], 0)); o.forEach((x, j) => (a[at(i) + j] = Math.round(x * sg * 16000)))
    }
    console.log(n, k, Math.max(...w).toFixed(1), '→', Math.max(...w.map((_, i) => bend(get(i), side))).toFixed(1))
  }
  const b = Buffer.from(a.buffer), v = createHash('sha256').update(b).digest('hex').slice(0, 10); if (txt.split(t.v).length !== 2) throw Error('v'); writeFileSync(u, b); txt = txt.replace(t.v, v)
}
writeFileSync(tr, txt)
