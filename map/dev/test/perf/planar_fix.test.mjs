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
  assert.equal(water.uniforms.planeAt.value.y, 1)
  return { draw, seen, water, waters, renderer, mirror }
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
  const { draw, seen, renderer, water, waters, mirror } = fixture()
  const fail = () => { throw new Error('probe') }
  if (stage === 'render') renderer.render = fail
  else water.userData.level = fail
  assert.throws(draw, /probe/)
  assert.equal(seen.on, false)
  assert.equal(water.uniforms.planeAt.value.y, 0)
  assert.equal(waters[0].m.visible, true)
  assert.equal(renderer.shadowMap.autoUpdate, true)
  mirror.release()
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
  'const motion=null,jam={},heroContact=null,P={},CL=x=>x,walkTop=()=>0,blocked=()=>false;',
  section('const waterLook=', 'const waterBase='),
  section('function setTide(t,quiet)', '\n\n'),
  section('function teleport(X,Y)', '\n\n'),
  'return {pick:waterMat.userData.level,setTide,teleport}',
].join('\n'))

for (const change of ['換潮','傳送','平移','轉頭','升高','靜止']) test('倒影水位重選 ' + change, () => {
  const camera = new T.PerspectiveCamera(60, 1, .1, 200)
  let h = 1, calls = 0
  const { pick, setTide, teleport } = picker(T, camera, () => { calls++; return h })
  assert.ok(Math.abs(pick() - 1) < 1e-6)
  calls = 0
  h = 4
  if (change === '換潮') setTide('high', true)
  if (change === '傳送') teleport(20, 50)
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
