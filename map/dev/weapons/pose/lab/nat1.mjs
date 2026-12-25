// 單手武器用的自然度範圍（native）；弓另外併入原生弓片段，和 verify.mjs 同一套
import { readFileSync, writeFileSync } from 'node:fs'
import { native } from '../../../test/hero/arm_natural.mjs'
const Z = JSON.parse(readFileSync('C:/realmclimb/tmp/p9/nat.json')), O = {}, B = 'C:/realmclimb/tmp/p3/劍盾弓杖/arm'
for (const s of 'mf') {
  const N = await native(s), flat = (x) => [...x.手位, ...x.肘向, x.肘彎]
  O[s] = { ...Z[s], range: JSON.parse(JSON.stringify(N.range)), elbow: N.elbow, list: N.list.map(flat) }
  const J = JSON.parse(readFileSync(`${B}/bow_${s}.json`)), pc = (l, p) => { const q = [...l].sort((x, y) => x - y); return q[Math.round((q.length - 1) * p)] }, CL = ['H_Draw_and_Shoot_from_Back_1', 'H_Draw_and_Shoot_from_Back_2', 'H_Walk_Forward_with_Bow_Aimed'], list = N.list.map(flat), range = {}
  for (const c of CL) for (const h of ['L', 'R']) list.push(...J[c][h])
  for (const q in N.range) { if (q === '肘速') continue; const l = ['Left', 'Right'].flatMap((h) => CL.flatMap((c) => J[c].q[h][q])), g = N.range[q]; range[q] = { low: Math.min(g.low, pc(l, 0.01)), high: Math.max(g.high, pc(l, 0.99)) } }
  O['bo' + s] = { ...O[s], list, range: JSON.parse(JSON.stringify(range)) }
}
writeFileSync('C:/realmclimb/tmp/p10/nat1.json', JSON.stringify(O)); for (const k in O) console.log(k, JSON.stringify(O[k].range), O[k].elbow, O[k].list.length)
