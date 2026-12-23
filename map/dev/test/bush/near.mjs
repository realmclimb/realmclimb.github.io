// 只在測試內暴露正式分級函式，世界模型由既有離線量測器載入。
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'
const map = path.resolve(process.argv[2] || '.'),
  src = fs.readFileSync(path.join(map, 'dev/test/audit/world.mjs'), 'utf8')
// 標記指定植株的 writePlant 呼叫。先計原先的級距與面數，再計本次級距與面數。
// 高模用已載入的實例槽代替，只讀送出數量。面數從各級實際檔案取得。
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
    'code += ' + String.fromCharCode(96),
    `swap('const bushRank=[]','let captureX=null,captureY=null,capture=[],previous=false;const bushRank=[]')
swap('const im=S[L],i=cnt[L];','if(S===cvM.sb&&captureX!==null&&Math.abs(o3.position.x+600-captureX)<1e-5&&Math.abs(550-o3.position.z-captureY)<1e-5)capture.push(["hcnmf".indexOf(L),cut]);const im=S[L],i=cnt[L];')
swap('putPlant(S,cnt,d,S.h?dh:d0,e.t===','if(previous)putPlant(S,cnt,d,S.h?dh:d0,S.h?dc:d1,d2);else putPlant(S,cnt,d,S.h?dh:d0,e.t===')
code += ` + String.fromCharCode(96),
  )
  .replace(
    'return {THREE,scene,camera',
    `QN='extreme';Q=QUAL[QN];detailAPI={};for(const t of ['sb','ht']){cvM[t].h=cvM[t].c;CVC[t].h=0}
 buildGrass();prepareGround(groundView.full);scene.fog=FOG;scene.updateMatrixWorld(true);return {REG,regionIdx,budgetTrees,bushGate,bushCut,probe(x,y,z,yaw,tier,warm,target){ QN=tier;Q=QUAL[tier];
 for(const k of ['sb','ht']) cvM[k].h=Q.hq||warm?cvM[k].c:null
 captureX=target?.x??null;captureY=target?.y??null;capture=[];previous=true

 camera.position.set(x-600,z,550-y);camera.aspect=16/9;camera.updateProjectionMatrix()
 camera.lookAt(x-600+Math.sin(yaw),z-.08,550-y-Math.cos(yaw));camera.updateMatrixWorld()
 plantFrustum.setFromProjectionMatrix(plantVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 lastTreeUpd=null;updTrees();lastCover=null;updCover()
 const before={...CVC.sb},oldDraw=capture;capture=[];previous=false;lastCover=null;updCover()
 updateGround();updateScenery();if(tier!=="extreme"){P.X=x;P.Y=y;updGrass()}
 let rest=0,extra=0
 if(tier!=="extreme"){
 for(const {im} of scenerySets)if(im.visible&&im.parent===scene)extra+=im.count*(im.geometry.index?.count||im.geometry.attributes.position.count)/3
 extra+=grass.count*(grass.geometry.index?.count||grass.geometry.attributes.position.count)/3
 }

 // 只納入靜態不透明物件的單一材質，避免重計上面的實例。極致只用 SB 當分母。
 if(!Q.hq)scene.traverseVisible(o=>{
 if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||o.geometry.isInstancedBufferGeometry||!o.layers.test(camera.layers)||o.material.visible===false||o.material.colorWrite===false||o.material.transparent||o.material.length||o.frustumCulled&&!plantFrustum.intersectsObject(o))return
 const g=o.geometry
 extra+=Math.min(g.drawRange.count,g.index?.count||g.attributes.position.count)/3
 })

 for(const S of Object.values(s1M))for(const level of ['c','n','m']){
  let o=S[level];if(o&&o.count)rest+=o.count*o.geometry.index.count/3
 }
 for(const k of ['ht','fe'])for(const level of ['c','n','m','f']){
  let o=cvM[k][level];if(o)rest+=CVC[k][level]*o.geometry.index.count/3
 }

 return {before,after:{...CVC.sb},extra,rest,oldDraw,draw:capture}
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
const model = process.argv[4] || path.join(map, 'm')
const faces = (name) => {
  const doc = JSON.parse(fs.readFileSync(path.join(model, name + '.json')))
  return doc.accessors[doc.meshes[0].primitives[0].indices].count / 3
}
assert(faces('SBn') <= 9000)
assert(salo[0].count >= 90)
for (const tier of ['low', 'mid', 'high', 'extreme'])
  for (const warm of ['mid', 'low'].includes(tier) ? [false, true] : [false]) {
    let e = salo[0],
      runs = []
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        for (let a = 0; a < 24; a++) {
          const x = e.x + i * 4,
            y = e.y + j * 4,
            z = w.gridH(x, y) + 1.6
          runs.push(w.probe(x, y, z, (a * Math.PI) / 12, tier, warm))
        }
    const total = (r, list) =>
      list.reduce((a, n, i) => a + n * (r['hcnmf'[i]] || 0), 0)
    const h = faces(tier === 'extreme' ? 'hqx/SBc_x' : 'hq/SBc')
    const original = [h, 19612, 5850, 1398, 498],
      next = [h, faces('SBc'), faces('SBn'), faces('SB'), faces('SBf')]
    const diff = runs.map(({ before, after, extra, rest }) => {
      const add = tier === 'extreme' ? 0 : extra + rest
      return (total(after, next) + add) / (total(before, original) + add) - 1
    })
    console.log(
      tier,
      warm,
      '平均',
      diff.reduce((a, b) => a + b) / 600,
      '最大',
      Math.max(...diff),
    )
    let target =
      salo.find(
        (s) =>
          s.count >= e.count * 0.72 &&
          s.s > 1.25 &&
          s.s < 1.4 &&
          Math.abs(Math.cos(s.r)) > 0.92 &&
          sb.every((o) => o === s || Math.hypot(s.x - o.x, s.y - o.y) > 1.55),
      ) || e
    let views = [1.5, 3, 6, 12].map((d) => [
      d,
      w.probe(
        target.x,
        target.y - d,
        w.gridH(target.x, target.y - d) + 1.6,
        0,
        tier,
        warm,
        target,
      ),
    ])

    console.log(JSON.stringify(views.map(([d, v]) => [d, v.oldDraw, v.draw])))
    if (!warm)
      fs.writeFileSync(
        tier + '-near.json',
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

    assert(Math.max(...diff) <= 0.08)
    if (tier === 'mid') assert(views[2][1].draw.some(([id]) => id === 2))
  }
