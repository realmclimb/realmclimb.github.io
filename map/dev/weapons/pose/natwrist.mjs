// node natwrist.mjs cross輸出… ：每段播放結果的手臂自然度與手腕角度
import { readFileSync } from 'node:fs'
import { angle, inv, mul, unit } from './flesh.mjs'
import { createRequire } from 'node:module'
import { judge } from '../../test/hero/arm_natural.mjs'
const T = createRequire(import.meta.url)('three'), K = ['Shoulder', 'Arm', 'ForeArm', 'Hand'], q = (m) => new T.Quaternion().setFromRotationMatrix(new T.Matrix4().fromArray(m)).toArray()
for (const [f, sex] of process.argv.slice(2).map((x) => [x, /gsf/.test(x) ? 'f' : 'm'])) {
  const J = JSON.parse(readFileSync(f)), n = J.names.map((x) => x.replace('mixamorig', '')), tot = {}
  for (const r of J.res) {
    const rows = r.F.map((x) => { const W = x.W.map((m) => unit(m)), o = []; for (const s of ['Left', 'Right']) { let up = 'Spine2'; for (const k of K) { o.push(...q(mul(inv(W[n.indexOf(up)]), W[n.indexOf(s + k)]))); up = s + k } } return o })
    let w = 0; for (const x of rows) for (const o of [12, 28]) { const v = new T.Vector3(0, 1, 0).applyQuaternion(new T.Quaternion(...x.slice(o, o + 4))); w = Math.max(w, 0) }
    const N = (await judge(rows, sex, 60, true)).filter((x) => x.bad.length), t = (tot[r.to] ??= [0, 0, {}]); t[0]++; for (const x of N) { t[1] += x.bad.length; const k = x.hand[0] + x.k; t[2][k] = (t[2][k] || 0) + x.bad.length }
  }
  console.log(f.split('/').at(-1), JSON.stringify(tot))
}
