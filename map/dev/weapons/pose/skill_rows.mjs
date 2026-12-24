// skill_rows.py 的 node 版（不需要 scipy）。用法：node skill_rows.mjs 錄影目錄 skill020.json TW_CROSS。長度沒變就原地換掉那一段；錄影目錄的 clips 也一起換
import { createHash } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { inv, move, mul, unit } from './flesh.mjs'
const [src, file, list] = process.argv.slice(2), D = JSON.parse(readFileSync(file)), P = D.parts, H = 'export const tracks = ', TR = new URL('../../animation/weapon_tracks.mjs', import.meta.url), bare = (b) => b.replace('mixamorig', '')
const ARMS = ['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((k) => s + k)), mat = ([x, y, z, w], t) => { const l = Math.hypot(x, y, z, w); x /= l; y /= l; z /= l; w /= l; return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, ...t, 1] }
for (const sex of 'mf') {
  const f = `${src}/clips${sex}.json.gz`, C = JSON.parse(gunzipSync(readFileSync(f))), names = C.bones.map(bare), par = C.parents.map((p) => names.indexOf(bare(p))), rest = C.clips.Idle.frames[0].map(unit), local = rest.map((m, i) => (par[i] < 0 ? m : mul(inv(rest[par[i]]), m))), W = {}
  for (const clip of list.split(',')) {
    const K = D.clips[clip][sex], n = K.hips.length / 3; W[clip] = Array.from({ length: n }, (_, i) => { const w = []; names.forEach((b, j) => { let L = local[j]; const k = P.indexOf(b), h = b === 'Hips' ? K.hips.slice(3 * i, 3 * i + 3).map((v) => v * 1e-4) : [...L.slice(12, 15)]; if (k >= 0) L = mat(K.rot[k].slice(4 * i, 4 * i + 4), h); w[j] = par[j] < 0 || b === 'Hips' ? L : mul(w[par[j]], L) }); return w })
    C.clips[clip] = { dur: K.dur, clip, frames: W[clip].map((w) => w.map((m) => [...m].map((v) => +v.toFixed(6)))) }
    const name = (clip[0] === 'G' ? 'gs' : 'tw') + sex, key = 'up:' + clip, [head, text] = readFileSync(TR, 'utf8').split(H), T = JSON.parse(text), t = T[name], bin = new URL(`../${name}.bin`, import.meta.url), b = readFileSync(bin), raw = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), width = 34 + 7 * t.gear.length, [at, c] = t.ranges[key]
    if (c + 1 !== n) throw Error(`${name} ${key} 長度變了：${c + 1} → ${n}`)
    let last; for (let i = 0; i < n; i++) { const r = [...ARMS.flatMap((b) => K.rot[P.indexOf(b)].slice(4 * i, 4 * i + 4)), 1e4, 1e4, ...t.grip.flat().map((x) => x * 1e4)].map((v) => v * 1.6); if (last) for (let o = 0; o < 32; o += 4) if (r[o] * last[o] + r[o + 1] * last[o + 1] + r[o + 2] * last[o + 2] + r[o + 3] * last[o + 3] < 0) for (let k = 0; k < 4; k++) r[o + k] *= -1; raw.set(r.map(Math.round), (at + i) * width); last = r }
    const w = W[clip][10], I = inv(w[names.indexOf('Spine2')]), at3 = (b, y = 0) => move([0, y, 0], mul(I, w[names.indexOf(b)])), pts = [at3('Hips'), at3('Spine1'), at3('Neck'), at3('Head', 0.12), at3('Head', 0.26), ...['Left', 'Right'].flatMap((s) => ['UpLeg', 'Leg', 'Foot'].map((b) => at3(s + b)))]
    t.torso[key] = pts.flatMap((p) => [...p].map((x) => +x.toFixed(3))); const blob = Buffer.from(raw.buffer); t.v = createHash('sha256').update(blob).digest('hex').slice(0, 10); writeFileSync(bin, blob); writeFileSync(TR, head + H + JSON.stringify(T).replaceAll('},"', '},\n"') + '\n'); console.log(name, key, at, n, t.v)
  }
  writeFileSync(f + '.tmp', gzipSync(JSON.stringify(C), { level: 4 })); renameSync(f + '.tmp', f)
}
