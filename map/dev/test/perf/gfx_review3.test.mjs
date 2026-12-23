// 12-22 畫質第三輪審查：藤蔓不卡格、倒影遮罩不受透明物件影響、像素上限、退檔真的停倒影、蝴蝶不出草地
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { scatter, scatterSteps } from '../../render/leaves.mjs'
import { keepMask } from '../../render/finish.mjs'
import { scaleFor, levels } from '../../render/frame_guard.mjs'
import { meadowSpot, ROAM } from '../../render/airlife.mjs'
const read = f => readFileSync(new URL('../../render/' + f, import.meta.url), 'utf8')
test('灑點切成很多小段做，結果和一次做完一模一樣', () => {
  const n = 9000, rnd = i => { const x = Math.sin(i * 12.9) * 43758.5; return x - Math.floor(x) }
  const a = k => ({ array: Float32Array.from({ length: n * k }, (_, i) => rnd(i) * 4) })
  const g = { attributes: { position: a(3), normal: a(3), uv: a(2) }, index: null }
  const job = scatterSteps(g, 20000, 7, -Infinity, () => true)
  let pieces = 0, r
  while (!(r = job.next()).done) pieces++
  assert.ok(pieces > 40)
  assert.deepEqual(r.value, scatter(g, 20000, 7, -Infinity))
})
test('藤蔓每格有時間上限，每一段大迴圈都會停下來', () => {
  const s = read('ivy.mjs')
  assert.ok(+s.match(/SLICE = ([\d.]+)/)[1] <= 2)
  assert.ok(s.match(/late\(\)\) yield/g).length >= 4)
  assert.match(s, /if \(job\.next\(\)\.done\) job = null/)
})
test('透明特效只混顏色，不改石板倒影那一欄；水面會把它推回不反光', () => {
  const calls = [], gl = { ZERO: 0, ONE: 1, blendFunc: (...a) => calls.push(a), blendFuncSeparate: (...a) => calls.push(a) }
  const resets = [], renderer = { getContext: () => gl, state: { setBlending: (...a) => resets.push(a[0]) } }
  const m = keepMask({ CustomBlending: 5, NoBlending: 0 }, renderer)
  gl.blendFunc(770, 1); assert.deepEqual(calls.pop(), [770, 1])
  m.keep(true)
  gl.blendFunc(770, 1); assert.deepEqual(calls.pop(), [770, 1, 0, 1])
  gl.blendFuncSeparate(770, 771, 1, 771); assert.deepEqual(calls.pop(), [770, 771, 0, 1])
  gl.blendFuncSeparate(770, 771, 1, 1); assert.deepEqual(calls.pop(), [770, 771, 1, 1])
  m.keep(false)
  gl.blendFuncSeparate(770, 771, 1, 771); assert.deepEqual(calls.pop(), [770, 771, 1, 771])
  assert.deepEqual(resets, [5, 0, 5, 0])
  assert.match(readFileSync(new URL('../../../index.html', import.meta.url), 'utf8'), /waterMat=new THREE\.ShaderMaterial\(\{[^}]*blendSrcAlpha:THREE\.OneFactor,blendDstAlpha:THREE\.OneFactor/)
})
test('總像素上限在 4K、5K、超寬畫布都守得住', () => {
  for (const budget of [7e6, 9e6]) for (const [w, h] of [[1920, 1080], [2560, 1440], [3440, 1440], [3840, 2160], [5120, 2160], [5120, 2880]]) for (const dpr of [1, 1.5, 2, 3])
    assert.ok(w * h * scaleFor({ pr: 2.5, ss: 1.35, budget }, dpr, w, h) ** 2 <= budget * 1.0001, w + '×' + h + ' ' + dpr)
  assert.equal(scaleFor({ pr: 2.5, ss: 1.35, budget: 9e6 }, 1, 1920, 1080), 1.35)
})
test('自動退檔有一級真的停掉石板倒影，而且比水面先停', () => {
  const q = { high: { sm: 3072, pr: 1.75 }, ultra: { sm: 4096, pr: 2, ss: 1.2 }, extreme: { sm: 6144, pr: 2.5, ss: 1.35 } }
  for (const k of ['ultra', 'extreme']) { const l = levels(k, q, 1); assert.ok(l.findIndex(x => !x.glass) > 0 && l.findIndex(x => !x.glass) < l.findIndex(x => !x.mirror)) }
  assert.match(read('finish.mjs'), /guard\?\.glass===false\|\|guard\?\.mirror===false\?0:/)
})
test('蝴蝶飛行不超出檢查過的草地，窄石板路也擋得住', () => {
  let far = 0
  for (let t = 0; t < 4000; t += .013) { const x = Math.sin(t) * 2.1 + Math.sin(t * 2.3) * .6, z = Math.cos(t * .83) * 2.1 + Math.cos(t * 1.9) * .6, k = Math.sqrt(1 + (x * x + z * z) / ROAM ** 2); far = Math.max(far, Math.hypot(x, z) / k) }
  assert.ok(far < ROAM, far)
  assert.equal(meadowSpot(() => true, 0, 0), true)
  for (let a = 0; a < 6.283; a += .05) for (const at of [0, 1, 1.85]) assert.equal(meadowSpot((x, y) => Math.abs(x * Math.cos(a) + y * Math.sin(a) - at) > .4, 0, 0), false, a + ' ' + at)
})
test('視窗放大不換畫質：倍率立刻重算，已退掉的效果不會跳回來', async () => {
  const { frameGuard } = await import('../../render/frame_guard.mjs')
  const keep = {}, el = () => ({ style: {}, append() {}, after() {}, remove() {}, setAttribute() {} })
  const put = (k, v) => { keep[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }) }
  put('document', { getElementById: () => el(), createElement: el, addEventListener() {}, body: el() }); put('localStorage', { getItem: () => null, setItem() {} }); put('devicePixelRatio', 2); put('innerWidth', 1920); put('innerHeight', 1080)
  try {
    let ratio = 0
    const q = { high: { sm: 3072, pr: 1.75 }, ultra: { plus: true, budget: 7e6, sm: 4096, pr: 2, ss: 1.2 }, extreme: { plus: true, budget: 9e6, sm: 6144, pr: 2.5, ss: 1.35 } }
    const g = frameGuard({ getPixelRatio: () => ratio, setPixelRatio: r => { ratio = r } }, { shadow: { mapSize: { x: 0, set(x) { this.x = x } } } }, q, 'extreme', { hz: 60, display: { pause() {}, tick: () => false } })
    for (const [w, h] of [[5120, 2880], [3840, 2160], [1280, 720], [5120, 1440]]) { globalThis.innerWidth = w; globalThis.innerHeight = h; assert.equal(g.fit(), true); assert.ok(w * h * ratio * ratio <= 9e6 * 1.0001, w + ' ' + ratio) }
    assert.equal(g.current.glass, true)
    // 退過一級超取樣，放大再縮回，倍率要停在退過的那一級
    for (const [name, first] of [['extreme', 1.35], ['ultra', 1.2]]) {
      globalThis.devicePixelRatio = 1; globalThis.innerWidth = 1920; globalThis.innerHeight = 1080
      g.select(name); assert.ok(Math.abs(ratio - first) < 1e-9)
      for (let i = 0; i < 130 && ratio === first; i++) g.tick(44, true)
      const less = ratio; assert.ok(less < first, name)
      globalThis.innerWidth = 5120; globalThis.innerHeight = 2880; g.fit(); assert.ok(ratio < 1)
      globalThis.innerWidth = 1920; globalThis.innerHeight = 1080; g.fit(); assert.equal(ratio, less)
    }
  } finally { for (const k in keep) keep[k] ? Object.defineProperty(globalThis, k, keep[k]) : delete globalThis[k] }
  const page = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
  assert.match(page, /q\.budget\?Math\.min\(want,Math\.sqrt\(q\.budget/)
  assert.match(page, /if\(grow\)ratio\(\);[\s\S]{0,400}renderer\.setSize\(innerWidth,innerHeight,false\);if\(!grow\)ratio\(\)/)
  assert.match(page, /renderer\.setSize\(Math\.min\(innerWidth,drawn\.x\),Math\.min\(innerHeight,drawn\.y\),false\)/)
})
