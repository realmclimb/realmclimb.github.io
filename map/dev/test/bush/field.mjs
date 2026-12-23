// 只在測試內暴露正式分級函式，世界模型由既有離線量測器載入。
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'
const map = path.resolve(process.argv[2] || '.'),
  src = fs.readFileSync(path.join(map, 'dev/test/audit/world.mjs'), 'utf8')
const code = src
  .replace(
    'createRequire(import.meta.url)',
    'createRequire(' +
      JSON.stringify(path.join(map, 'dev/test/audit/world.mjs')) +
      ')',
  )
  .replaceAll('import(path.join(map,', "import('file://'+path.join(map,")
  .replace(
    "'./canvas_lite.mjs'",
    JSON.stringify(
      pathToFileURL(path.join(map, 'dev/test/audit/canvas_lite.mjs')).href,
    ),
  )
  .replace(
    'return {THREE,scene,camera',
    `QN='extreme';Q=QUAL[QN];detailAPI={};for(const t of ['sb','ht']){cvM[t].h=cvM[t].c;CVC[t].h=0}
 return {REG,regionIdx,budgetTrees,bushGate,bushCut,probe(x,y,z,yaw){
 camera.position.set(x-600,z,550-y);camera.aspect=16/9;camera.updateProjectionMatrix()
 camera.lookAt(x-600+Math.sin(yaw),z-.08,550-y-Math.cos(yaw));camera.updateMatrixWorld()
 plantFrustum.setFromProjectionMatrix(plantVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 budgetTrees(x,y,z);lastCover=null;updCover()
 return [bushCut[0],bushCut[1],coverScale*Q.cv[2],Q.cvFar,{...CVC.sb}]
 },THREE,scene,camera`,
  )
const w = await (
  await import(
    'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
  )
).loadWorld({ map, models: process.argv[3] || path.join(map, 'm') })
let sb = w.COVER.filter((e) => e.t === 'sb'),
  salo = sb.filter((e) => w.REG[w.regionIdx(e.x, e.y)]?.n === '薩洛坡')
for (const e of salo)
  e.count = sb.reduce(
    (n, s) => n + ((e.x - s.x) ** 2 + (e.y - s.y) ** 2 <= 20 ** 2),
    0,
  )
salo.sort((a, b) => b.count - a.count)
let e = salo[0],
  runs = []
for (let i = -2; i <= 2; i++)
  for (let j = -2; j <= 2; j++)
    for (let a = 0; a < 24; a++) {
      const x = e.x + i * 4,
        y = e.y + j * 4,
        z = w.gridH(x, y) + 1.6
      runs.push(w.probe(x, y, z, (a * Math.PI) / 12))
    }
console.log(e, runs[0], w.COVER.length)
let target =
  salo.find(
    (s) =>
      s.count >= e.count * 0.72 &&
      s.s > 1.25 &&
      s.s < 1.4 &&
      Math.abs(Math.cos(s.r)) > 0.92 &&
      sb.every((o) => o === s || Math.hypot(s.x - o.x, s.y - o.y) > 1.55),
  ) || e
let views = [1.5, 5, 10, 20, 40, 85, 115].map((d) => [
  d,
  ...w.probe(target.x, target.y - d, w.gridH(target.x, target.y - d) + 1.6, 0),
])

fs.writeFileSync(
  'field.json',
  JSON.stringify({
    e,
    target,
    views,
    runs,
    heights: views.map(
      ([d]) => w.gridH(target.x, target.y - d) + 1.6 - target.h,
    ),
  }),
)

const dir = process.argv[4] || path.join(map, 'm')
const load = (key) => JSON.parse(fs.readFileSync(path.join(dir, key + '.json')))
const faces = (key) => {
  const doc = load(key)
  return doc.accessors[doc.meshes[0].primitives[0].indices].count / 3
}
const actual = ['hqx/SBc_x', 'SBc', 'SBn', 'SB', 'SBf'].map(faces)
assert.deepEqual(actual.slice(0, 2), [176618, 19612])
assert(actual[2] <= 9000 && actual[3] <= 2600 && actual[4] <= 700)
const sum = (r, arr) => arr.reduce((a, t, i) => a + r['hcnmf'[i]] * t, 0)
const costs = runs.map(
  ([, , , , r]) =>
    sum(r, actual) / sum(r, [176618, 19612, 5850, 1398, 498]) - 1,
)
assert.equal(costs.length, 600)
assert(e.count >= 90 && w.COVER.length > 17000)
console.log(
  '三角面',
  actual,
  '最高增幅',
  Math.max(...costs),
  '平均增幅',
  costs.reduce((a, b) => a + b, 0) / costs.length,
)
assert(Math.max(...costs) <= 0.08)
