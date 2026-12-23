import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import T from 'three'
import { DIR, FALL, at, impacts, sheet, trace } from '../../render/waterfall.mjs'
import { flip } from '../../render/river_mirror.mjs'

const page = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
// 惠斯崖剖面：崖頂 68、石台 17.5、池底 4
const ground = (x, y) => {
  const s = (x - FALL.lip[0]) * DIR[0] + (y - FALL.lip[1]) * DIR[1]
  return s < 0 ? 68 : s < 8 ? 68 - (50.5 * s) / 8 : s < 17 ? 17.5 : s < 23 ? 17.5 - (13.5 * (s - 17)) / 6 : 4 - Math.min(1, (s - 23) / 8)
}
const pool = () => 4.2
test('瀑布的起點終點和地圖上的河道一致', () => {
  const [, , lip, foot] = eval(page.match(/n:'艾柏河',P:(\[\[.*?\]\])/)[1])
  assert.deepEqual([lip[0], lip[1], lip[2]], [...FALL.lip, FALL.top])
  assert.deepEqual([foot[0], foot[1]], FALL.foot)
})
test('水流一路往下走、不鑽進石頭、落到池面才停，落得越快花紋拉得越長', () => {
  for (const o of [-8, -3, 0, 4, 8]) {
    const line = trace(ground, pool, o, 2.6, 0.35)
    for (let i = 1; i < line.length; i++) {
      assert.ok(line[i][2] > line[i - 1][2] && line[i][0] >= line[i - 1][0] - 1e-9)
      assert.ok(line[i][1] >= ground(...at(line[i][0], o)) - 1e-6)
    }
    assert.ok(Math.abs(line.at(-1)[1] - 4.2) < 0.06)
  }
  const r = sheet(ground, pool, { half: 9, cols: 12, rows: 40, speed: 2.6, lift: 0.35, seed: 1 })
  assert.ok(r.pos.every(Number.isFinite) && r.uv.every(Number.isFinite))
  assert.ok(impacts(r.lines).some(([, h]) => h > 17 && h < 21), '石台上要有水花')
  // 直立的崖面：自由落下，越往下越快
  const sheer = (x, y) => (ground(x, y) > 17.6 && (x - FALL.lip[0]) * DIR[0] + (y - FALL.lip[1]) * DIR[1] > 0.2 ? 17.5 : ground(x, y))
  const drop = trace(sheer, pool, 0, 2.6, 0.35), time = (a, b) => drop.find((p) => p[1] < b)[2] - drop.find((p) => p[1] < a)[2]
  assert.ok(time(60, 50) > time(40, 30) * 1.3)
})
test('倒影鏡頭看到的實物，和主鏡頭看對稱點是同一處；水面以下全部切掉', () => {
  const view = new T.PerspectiveCamera(55, 16 / 9, 0.1, 2000)
  view.position.set(12, 9, -7); view.lookAt(40, 3, -60); view.updateMatrixWorld(true); view.matrixWorldInverse.copy(view.matrixWorld).invert()
  const cam = new T.PerspectiveCamera(), full = flip(T, view, 4.2, cam), see = new T.Matrix4().multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse)
  for (const [x, z] of [[30, -40], [55, -80], [20, -50]]) {
    // 實物的倒影位置＝主鏡頭看對稱點的位置
    const p = new T.Vector3(x, 11, z), mirrored = new T.Vector3(x, 2 * 4.2 - 11, z)
    const a = p.clone().applyMatrix4(full), b = mirrored.applyMatrix4(see)
    assert.ok(Math.abs(a.x + b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6, '左右相反、上下相同，和取樣矩陣一致')
    const cut = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    assert.ok(new T.Vector3(x, 5, z).applyMatrix4(cut).z > -1 && new T.Vector3(x, 3.4, z).applyMatrix4(cut).z < -1)
  }
})
test('鏡頭不沉進水面下；水門石欄的碰撞包住模型內外面', () => {
  assert.match(page, /waterAt\(cx,cy\)\+\.38/)
  // 橋面腳高約 12.06，石欄內面實測離中線 1.49～1.6 公尺：人的中心要停在 0.9～1.3 公尺之間（表由 dev/tools/collide 產生）
  const T = JSON.parse(page.match(/^const SOLID=(.*);$/m)[1]).WG, hit = (x, y, h) => { for (let i = 0; i < T.length; i += 7) { const a = T[i + 2] / 1000, c = Math.cos(a), k = Math.sin(a), dx = x - T[i] / 100, dy = y - T[i + 1] / 100; if (h < T[i + 5] / 100 - .3 && (T[i + 6] === null || h + 1.7 >= T[i + 6] / 100) && Math.abs(dx * c + dy * k) < T[i + 3] / 100 + .35 && Math.abs(dy * c - dx * k) < T[i + 4] / 100 + .35) return true } return false }
  for (let x = 624; x <= 680; x += .25) for (const side of [-1, 1]) { let d = 0; while (d < 3 && !hit(x, 592 + side * d, 12.06)) d += .02; assert.ok(d > .9 && d < 1.3, `${x} ${side} ${d.toFixed(2)}`) }
})

test('河面跟潮位的比例沿河連續：查水和畫面同一份，瀑布腳下不乾、下游照舊', () => {
  const src = page.slice(page.indexOf('function waterAt('), page.indexOf('// ===================== 網格'))
  assert.match(src, /L\(a\[5\]\?\?tf\(a\[2\]\),b\[5\]\?\?tf\(b\[2\]\),n\.t\)/)
  assert.match(page, /fac\.push\(L\(P\[i\]\[5\]\?\?tf\(P\[i\]\[2\]\),P\[i\+1\]\[5\]\?\?tf\(P\[i\+1\]\[2\]\),j\/n\)\)/)
  const P = eval(page.match(/n:'艾柏河',P:(\[\[.*?\]\])/)[1]), tf = (s) => Math.min(1, Math.max(0, (5 - s) / 3.5)), f = P.map((p) => p[5] ?? tf(p[2]))
  assert.deepEqual(f.slice(0, 5), [0, 0, 0, 0, 0])
  // 新插的一點落在原本那段直線上，地形與河寬不變
  const [a, m, b] = P.slice(4, 7), t = (m[0] - a[0]) / (b[0] - a[0])
  for (let k = 0; k < 5; k++) assert.ok(Math.abs(m[k] - (a[k] + (b[k] - a[k]) * t)) < 1e-9, String(k))
})
test('倒影畫完把所有狀態放回去，連離屏目標、面與層級都一樣；畫到一半出錯也要還原', async () => {
  const { riverMirror } = await import('../../render/river_mirror.mjs')
  const old = { id: 'old' }, now = [old, 3, 2], calls = []
  const renderer = { getContext: () => ({}), outputEncoding: 1, shadowMap: { autoUpdate: true, needsUpdate: true }, autoClear: false, getDrawingBufferSize: (v) => v.set(1600, 900),
    getRenderTarget: () => now[0], getActiveCubeFace: () => now[1], getActiveMipmapLevel: () => now[2], setRenderTarget(...a) { now[0] = a[0]; now[1] = a[1]; now[2] = a[2] },
    render(s) { calls.push(s.children.filter((o) => o.visible).length); if (renderer.fail) throw Error('中斷') } }
  const water = { uniforms: { tW: { value: null } }, userData: { level: () => 4 } }, scene = new T.Scene(), sheetMesh = new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial()), puff = new T.Object3D(), group = new T.Group()
  group.add(puff); scene.add(sheetMesh, group, new T.Sprite())
  const hooks = (scene.userData.pre = [() => {}]); scene.userData.noMirror = [puff]; scene.userData.mirrorView = { on: false, fr: new T.Frustum() }
  const view = new T.PerspectiveCamera(55, 16 / 9, 0.1, 500); view.position.set(0, 8, 0); view.lookAt(10, 4, -30); view.updateMatrixWorld(true); view.matrixWorldInverse.copy(view.matrixWorld).invert()
  const mirror = riverMirror(T, renderer, water, [{ m: sheetMesh }])
  for (const fail of [false, true]) {
    renderer.fail = fail
    if (fail) assert.throws(() => mirror.plane(scene, view)); else mirror.plane(scene, view)
    assert.deepEqual(now, [old, 3, 2])
    assert.ok(scene.userData.pre === hooks && scene.autoUpdate && renderer.shadowMap.autoUpdate && renderer.shadowMap.needsUpdate && !renderer.autoClear)
    assert.ok(sheetMesh.visible && puff.visible && scene.children.every((o) => o.visible))
  }
  assert.deepEqual(calls, [1, 1])
  // 看天空時不能把投影矩陣算壞
  for (const y of [8, 20, 60, 200]) { view.lookAt(10, y, -30); view.updateMatrixWorld(true); const c = new T.PerspectiveCamera(); flip(T, view, 4, c); assert.ok(c.projectionMatrix.elements.every((v) => Number.isFinite(v) && Math.abs(v) < 200), String(y)) }
})
