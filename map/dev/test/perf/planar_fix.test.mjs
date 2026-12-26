import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import T from 'three'
import { riverMirror } from '../../render/river_mirror.mjs'

function fixture() {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(60, 1, .1, 200)
  camera.position.set(0, 8, 0)
  camera.updateMatrixWorld()
  const seen = scene.userData.mirrorView = { on: false, fr: new T.Frustum() }
  const water = { uniforms: {}, userData: { level: () => 2 } }
  const waters = [{ m: { visible: true } }]
  const renderer = {
    getContext: () => ({}), getDrawingBufferSize: s => s.set(640, 480),
    shadowMap: { autoUpdate: true }, getRenderTarget: () => null,
    setRenderTarget() {}, render() {},
  }
  const mirror = riverMirror(T, renderer, water, waters)
  water.uniforms.planeVP.value = new T.Matrix4()
  const draw = () => mirror.plane(scene, camera)
  draw()
  assert.equal(seen.on, true)
  assert.ok(water.uniforms.planeAt.value.y > 0)
  return { draw, seen, water, waters, renderer, mirror, camera }
}

test('整面倒影解除後關閉鏡頭視錐，再開仍可繪製', () => {
  const { draw, seen, mirror, water } = fixture()
  mirror.release()
  assert.equal(seen.on, false)
  assert.equal(water.uniforms.planeMap.value, null)
  draw()
  assert.equal(seen.on, true)
  mirror.release()
})

for (const stage of ['render', 'level']) test('整面倒影失敗清掉舊視錐和取樣旗標 ' + stage, () => {
  const { draw, seen, renderer, water, waters, mirror, camera } = fixture()
  const fail = () => { throw new Error('probe') }
  if (stage === 'render') renderer.render = fail
  else water.userData.level = fail
  camera.position.x += 1 // 鏡頭動了才會重畫
  assert.throws(draw, /probe/)
  assert.equal(seen.on, false)
  assert.equal(water.uniforms.planeAt.value.y, 0)
  assert.equal(waters[0].m.visible, true)
  assert.equal(renderer.shadowMap.autoUpdate, true)
  mirror.release()
})

test('鏡頭不動時隔幀沿用，轉動或走遠就重畫；水面被擋住十幾幀後停畫，露出來再淡入', () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(60, 1, .1, 200), seen = scene.userData.mirrorView = { on: false, fr: new T.Frustum() }
  camera.position.set(0, 8, 0); camera.updateMatrixWorld()
  let drawn = 0, shown = true, made = 0, main = false
  const gl = { ANY_SAMPLES_PASSED_CONSERVATIVE: 1, QUERY_RESULT_AVAILABLE: 2, QUERY_RESULT: 3, createQuery: () => ({ id: ++made }), beginQuery() {}, endQuery() {}, getQueryParameter: (q, k) => k === 2 ? true : shown }
  const renderer = { getContext: () => gl, getDrawingBufferSize: s => s.set(640, 480), shadowMap: {}, getRenderTarget: () => null, setRenderTarget() {}, render() { drawn++ } }
  const water = { uniforms: { tW: { value: null } }, userData: { level: () => 2 } }, m = { visible: true }, mirror = riverMirror(T, renderer, water, [{ m }]), view = new T.PerspectiveCamera()
  const frame = () => { mirror.plane(scene, camera); mirror.begin({ texture: {}, depthTexture: null }, view, 1); m.onBeforeRender(); m.onAfterRender() }
  for (let i = 0; i < 20; i++) frame()
  assert.equal(drawn, 10)
  assert.equal(water.uniforms.planeAt.value.y, 1)
  for (let i = 0; i < 6; i++) { camera.rotation.y += .05; frame() }
  assert.equal(drawn, 16)
  shown = false
  for (let i = 0; i < 14; i++) frame()
  const stop = drawn
  for (let i = 0; i < 30; i++) frame()
  assert.equal(drawn, stop); assert.equal(seen.on, false); assert.equal(water.uniforms.planeAt.value.y, 0)
  shown = true; frame(); frame()
  assert.ok(drawn > stop && water.uniforms.planeAt.value.y < .5 && seen.on)
  assert.ok(made < 14)
  mirror.release()
})

// 每幀只回收兩筆答案、十片水面只有最後一片看得到：看得到的那片不可以問不到
test('多片水面各問各的：回覆很慢時也不會漏掉唯一看得到的水面；畫到一半釋放會收掉問題並還原回呼', () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(60, 1, .1, 200)
  scene.userData.mirrorView = { on: false, fr: new T.Frustum() }
  camera.position.set(0, 8, 0); camera.updateMatrixWorld()
  let open = null, budget = 0, made = 0
  const order = [], gl = { ANY_SAMPLES_PASSED_CONSERVATIVE: 1, QUERY_RESULT_AVAILABLE: 2, QUERY_RESULT: 3, createQuery: () => ({ id: ++made }),
    beginQuery(_, q) { assert.equal(open, null); open = q; q.m = drawing; order.push(q) }, endQuery() { assert.ok(open); open = null },
    getQueryParameter(q, k) { if (k === 3) return q.m === waters[9].m; if (budget < 1 || order[0] !== q) return false; budget--; order.shift(); return true } }
  const renderer = { getContext: () => gl, getDrawingBufferSize: s => s.set(640, 480), shadowMap: {}, getRenderTarget: () => null, setRenderTarget() {}, render() {} }
  const own = () => {}, waters = Array.from({ length: 10 }, () => ({ m: { visible: true, onBeforeRender: own, onAfterRender: own } }))
  const water = { uniforms: { tW: { value: null } }, userData: { level: () => 2 } }, mirror = riverMirror(T, renderer, water, waters), view = new T.PerspectiveCamera()
  let drawing = null
  const frame = () => { budget = 2; mirror.plane(scene, camera); mirror.begin({ texture: {}, depthTexture: null }, view, 1); for (const { m } of waters) { drawing = m; m.onBeforeRender(); m.onAfterRender() } }
  for (let i = 0; i < 120; i++) { frame(); if (i > 8) assert.equal(water.uniforms.planeAt.value.y, 1, '第 ' + i + ' 幀倒影不見') }
  assert.ok(made <= 20)
  mirror.begin({ texture: {}, depthTexture: null }, view, 1)
  budget = 99; mirror.plane(scene, camera); while (order.length) { budget = 99; mirror.plane(scene, camera) }
  drawing = waters[0].m; waters[0].m.onBeforeRender()
  assert.ok(open)
  mirror.release()
  assert.equal(open, null)
  assert.ok(waters.every(({ m }) => m.onBeforeRender === own && m.onAfterRender === own))
})

const page = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
function section(start, end) {
  const i = page.indexOf(start), j = page.indexOf(end, i)
  assert.ok(i >= 0 && j > i)
  return page.slice(i, j)
}
// 執行頁面本身的取樣、換潮與傳送，只有外部世界用固定值代替。
const picker = new Function('THREE', 'camera', 'waterAt', [
  'const waterMat={userData:{}},gridH=()=>0,waters=[],TIDE={low:1,high:4};let tide="low";',
  'const syncMailBoat=null,towerLamps=()=>{},QST=null,document={querySelectorAll:()=>[]};',
  'const motion=null,jam={},heroContact=null,heroReset=()=>{},heroLand=()=>{},P={},CL=x=>x,walkTop=()=>0,blocked=()=>false;',
  section('const waterLook=', 'const waterBase='),
  section('function setTide(t,quiet)', '\n\n'),
  'let drops=0;function swapDrop(){drops++}',
  'const FALLRIDE={},CB={},afterAction=()=>{};',
  section('function teleport(X,Y,', '\n'),
  'return {pick:waterMat.userData.level,setTide,teleport,drops:()=>drops}',
].join('\n'))

for (const change of ['換潮','傳送','瞬身','平移','轉頭','升高','靜止']) test('倒影水位重選 ' + change, () => {
  const camera = new T.PerspectiveCamera(60, 1, .1, 200)
  let h = 1, calls = 0
  const { pick, setTide, teleport, drops } = picker(T, camera, () => { calls++; return h })
  assert.ok(Math.abs(pick() - 1) < 1e-6)
  calls = 0
  h = 4
  if (change === '換潮') setTide('high', true)
  if (change === '傳送') teleport(20, 50)
  if (change === '瞬身') teleport(20, 50, 1)
  assert.equal(drops(), change === '傳送' ? 1 : 0)
  if (change === '平移') camera.position.x += 15
  if (change === '升高') camera.position.y += 15
  if (change === '轉頭') camera.rotation.y += Math.PI / 2
  if (change === '靜止') {
    for (let i = 0; i < 5; i++) pick()
    assert.equal(calls, 0)
  }
  assert.ok(Math.abs(pick() - 4) < 1e-6)
  assert.ok(calls > 0)
})

test('轉潮後舊水面仍在視野內，也要直接選新的最大水面', () => {
  const camera = new T.PerspectiveCamera(60, 1, .1, 200)
  let changed = false
  const { pick, setTide } = picker(T, camera, (x, y) => !changed || y <= 557.75 ? 1 : 4)
  assert.ok(Math.abs(pick() - 1) < 1e-6)
  changed = true
  setTide('high', true)
  assert.ok(Math.abs(pick() - 4) < 1e-6)
})
