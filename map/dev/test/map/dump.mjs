// 改寫自 dbdab5da 的 seams_dump，另記植物面索引、聚合屋體、使用高模岩石。
// node dump.mjs 輸出檔 [map 資料夾] [模型資料夾]
import { openSync, writeSync, closeSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadWorld } from './world.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const [out, map = path.join(here, '../../..'), models = path.join(map, 'm')] = process.argv.slice(2)
process.on('unhandledRejection', () => {})   // 離線不載入的模組
const w = await loadWorld({ map: realpathSync(map), models: realpathSync(models) })
const { THREE: T, scene } = w
const fd = openSync(out, 'w')
let at = 0
const parts = {}
const put = (name, a) => { writeSync(fd, new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); parts[name] = [at, a.length, a.constructor.name]; at += a.byteLength }

put('G', w.G)
// 植物：鏡頭拉高、關霧，讓遊戲自己寫出每一株的矩陣
const plants = []
const coords = g => { const p = g.attributes.position, o = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) o.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3); return o }
const grab = (key, im, g = im.geometry) => { if (!im?.count) return; put('pg'+plants.length,coords(g));put('pi'+plants.length,g.index?Uint32Array.from(g.index.array):Uint32Array.from({length:g.attributes.position.count},(_,i)=>i)); put('pm' + plants.length, im.instanceMatrix.array.slice(0, im.count * 16)); plants.push(key) }
scene.fog = null; w.Q.cover = 1e5
w.camera.position.set(0, 2000, 0); w.camera.lookAt(0, 0, -1); w.camera.updateMatrixWorld(true)
w.updTrees()
const planted = new Set()
for (const t in w.s1M) grab(t, w.s1M[t].f, w.s1M[t].n.geometry)
for (const t in w.treeFar) if (!w.s1M[t] && !t.endsWith('_tr')) {
  // 枯樹近看用模型（縮成 1/1.15），俯瞰時遊戲只寫遠景矩陣，位置和朝向相同
  const g = w.treeNear[t].geometry.clone().scale(1 / 1.15, 1 / 1.15, 1 / 1.15)
  grab(t, w.treeFar[t], g)
}
// 鏡頭一次涵蓋整張地圖，擴充遠層暫存，否則第 7001 株灌木以後會被裁掉。
for (const {f} of Object.values(w.cvM)){const n=w.COVER.length; f.userData.cap=n;f.instanceMatrix=new T.InstancedBufferAttribute(new Float32Array(16*n),16);f.instanceColor=new T.InstancedBufferAttribute(new Float32Array(3*n),3)}
// 按 index.html 的 updCover 重播每株的變換，跳過相機截錐。
for(const {f} of Object.values(w.cvM))f.count=0
const o3=new T.Object3D()
for(const e of w.COVER){
 const v=e.r*3.17%1,k=e.s,f=w.cvM[e.t].f
 o3.position.set(e.x-600,e.h-.05*k,550-e.y);o3.rotation.set(0,e.r,0)
 if(e.t==='sb')o3.scale.set(k*.95*(.92+.16*v),k*(.9+.2*e.u),k*1.35*(1.08-.16*v))
 else o3.scale.set(k*(.94+.12*v),k*(.88+.24*e.u),k*(1.06-.12*v))
 o3.updateMatrix();f.setMatrixAt(f.count++,o3.matrix)
}
for (const t in w.cvM) grab(t, w.cvM[t].f, w.cvM[t].n.geometry)
for (const set of [...Object.values(w.s1M), ...Object.values(w.cvM)]) for (const v of Object.values(set)) if (v?.isMesh) planted.add(v)
for (const v of [...Object.values(w.treeFar), ...Object.values(w.treeNear)]) planted.add(v)

const items = [], geo = new Map(), P = [], IX = []
let n = 0, t = 0, root = 0
const M = new T.Matrix4(), v = new T.Vector3()
function mesh(key, table, r, g, m, x, y) {
  let s = geo.get(g)
  if (!s) geo.set(g, s = [coords(g), g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i)])
  const [p, ix] = s, o = new Float32Array(p.length), q = Uint32Array.from(ix, i => i + n)
  for (let i = 0; i < p.length; i += 3) { v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m); o[i] = v.x + 600; o[i + 1] = 550 - v.z; o[i + 2] = v.y }
  if (!o.every(Number.isFinite)) return
  items.push({ key, table, root: r, x: x ?? m.elements[12] + 600, y: y ?? 550 - m.elements[14], p: [n, p.length / 3], ix: [t, ix.length / 3] })
  P.push(o); IX.push(q); n += p.length / 3; t += ix.length / 3
}
const taken = new Set()
scene.updateMatrixWorld(true)
for (const f of w.FOOT) {
  root++
  f.root.traverse(o => taken.add(o))
  const tpl = f.tpl.isObject3D ? f.tpl : await w.mdl(f.asset), bb = f.tpl.userData.bb
  const off = new T.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2)
  tpl.updateMatrixWorld(true)
  tpl.traverse(o => { if (o.isMesh) mesh(f.asset || '?', '道具與建築', root, o.geometry, M.copy(f.root.matrixWorld).multiply(off).multiply(o.matrixWorld), f.X, f.Y) })
}
for (const W of [w.WALLM, w.TOWERM, ...w.BRM]) {
  if (!W) continue
  const key = W === w.WALLM ? 'WL1' : W === w.TOWERM ? 'TW1' : W.key || (W.ims[1].geometry.attributes.position.array.length && W.ims[1].userData.loc.elements.every((e, i) => e === (i % 5 ? 0 : 1)) ? 'BR1' : 'DK1')
  for (const im of W.ims) taken.add(im)
  for (const s of W.segs) mesh(key, '分段模型', ++root, W.ims[1].geometry, M.multiplyMatrices(s.M, W.ims[1].userData.loc), s.X, s.Y)
}
const batch = new Map()
for (const { tpl, list } of w.batches) tpl.traverse(o => { if (o.isMesh) batch.set(o.geometry.index, tpl.userData.asset) })
const src = new Map(w.scenerySets.map(s => [s.im, s.src])), rocks = new Set(w.rockLevels.map(r => r.im)), I = new T.Matrix4()
const huts=new Map()
const seen = o => { for (; o; o = o.parent) if (!o.visible) return false; return true }
scene.traverse(o => {
  if (!o.isMesh || taken.has(o) || planted.has(o) || !seen(o)) return
  const g = o.geometry
  if (!g?.attributes?.position || o.material?.isShaderMaterial) return
  if (o.isInstancedMesh) {
    const a = src.get(o) || o.instanceMatrix.array.slice(0, o.count * 16)
    if (g.attributes.position.count < 4 || a.length > 16 * 4000) return
    for (let i = 0; i < a.length / 16; i++) { I.fromArray(a, i * 16); mesh(rocks.has(o) ? 'rock' : batch.get(g.index) || o.name || '實例', '實例', ++root, w.rockLevels.find(r=>r.im===o)?.high||g, M.multiplyMatrices(o.matrixWorld, I)) }
  } else if(o.parent.userData.hut){
    if(!huts.has(o.parent))huts.set(o.parent,++root)
    mesh('小屋','程式幾何',huts.get(o.parent),g,o.matrixWorld)
  } else mesh(g.type, '程式幾何', ++root, g, o.matrixWorld)
})
// 水門實走：橋面全程走得過去、護欄擋得住、三個拱下游得過去、橋墩擋得住
const gate = { walk: [], side: [], under: [], pier: [] }
for (const y of [590.6, 592, 593.4]) {
  let h = w.walkTop(600, y, 99), low = 0
  for (let x = 600; x <= 704; x += .1) { const n = w.walkTop(x, y, h + .05); if (w.blocked(x, y, n, true)) gate.walk.push([x, y, n]); low = Math.max(low, Math.abs(n - h)); h = n }
  gate.step = Math.max(gate.step || 0, low)
}
const top = w.walkTop(652, 592, 99)
for (let x = 636; x <= 668; x++) for (const s of [-1, 1]) if (![2, 2.4, 2.8].some(d => w.blocked(x, 592 + s * d, top, true))) gate.side.push([x, s])
for (const x of [640.6, 652, 663.4]) for (let y = 584; y <= 600; y += .25) if (Math.hypot(x - 652, y - 600) > 3 && w.blocked(x, y, -.6, true)) gate.under.push([x, y])
for (const x of [646.3, 657.7]) if (!w.blocked(x, 592, -.6, true)) gate.pier.push(x)
const join = (L, C) => { const o = new C(L.reduce((s, a) => s + a.length, 0)); let k = 0; for (const a of L) { o.set(a, k); k += a.length } return o }
put('P', join(P, Float32Array)); put('IX', join(IX, Uint32Array))
const meta = { routes:w.ROUTES,main:w.MAIN,names:w.MAINN,spawn:w.SPAWN,treeCount:w.TREES.length,coverCount:w.COVER.length,gate, parts, plants, items, walk: w.WALK.map(a => [a.x, a.y, a.c, a.s, a.hl, a.hw, a.ta === undefined ? a.top : a.ta, a.tb === undefined ? a.top : a.tb, a.sf || '', a.pad || 0]), notes: w.notes.filter(s => /fail|skip|未就緒/.test(s)) }
if(plants.reduce((n,k,i)=>n+parts["pm"+i][1]/16,0)!==w.COVER.length+w.TREES.length)throw Error("地被總數與擺放資料不符")
const tail = Buffer.from(JSON.stringify(meta))
writeSync(fd, tail); writeSync(fd, new Uint8Array(new Float64Array([at, tail.length]).buffer)); closeSync(fd)
console.log('匯出', items.length, '件，三角形', t, '，植物', plants.map((k, i) => k + ' ' + parts['pm' + i][1] / 16).join('、'))
if(!process.env.GEOMETRY_ONLY)await (await import('./paths.mjs')).inspect(w,out,map)
process.exit(0)
