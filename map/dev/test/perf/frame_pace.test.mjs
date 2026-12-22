import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { divisor, frameGuard } from '../../render/frame_guard.mjs'

test('平穩幀率取整數倍：極限至少六十格，其餘至少九十格，沒量到更新率不限制', () => {
  for (const [hz, a, b] of [[0, 1, 1], [60, 1, 1], [59.94, 1, 1], [75, 1, 1], [100, 1, 1], [119.88, 2, 1], [120, 2, 1], [144, 2, 1], [165, 2, 1], [180, 3, 2], [240, 4, 2], [360, 6, 4]]) {
    assert.equal(divisor('extreme', hz), a, 'extreme ' + hz); assert.equal(divisor('ultra', hz), b, 'ultra ' + hz)
    if (hz > 60) assert.ok(hz / divisor('extreme', hz) >= 59)
  }
})
function world(saved = {}) {
  const made = {}, keep = {}
  const el = () => ({ style: {}, append(...c) { for (const x of c) if (x.id) made[x.id] = x }, after() {}, remove() {}, setAttribute() {} })
  const put = (k, v) => { keep[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }) }
  put('document', { getElementById: () => el(), createElement: el, addEventListener() {}, body: el() })
  put('localStorage', { getItem: k => saved[k] ?? null, setItem(k, v) { saved[k] = v } })
  put('devicePixelRatio', 1); put('innerWidth', 1920); put('innerHeight', 1080)
  let ratio = 0
  const q = { high: { sm: 3072, pr: 1.75 }, ultra: { plus: true, sm: 4096, pr: 2, ss: 1.2 }, extreme: { plus: true, sm: 6144, pr: 2.5, ss: 1.35 } }
  const probe = { hz: 144, display: { pause() {}, tick: () => false } }
  const g = frameGuard({ getPixelRatio: () => ratio, setPixelRatio: r => { ratio = r } }, { shadow: { mapSize: { x: 0, set(x) { this.x = x } } } }, q, 'extreme', probe)
  return { g, made, probe, saved, ratio: () => ratio, end() { for (const k in keep) keep[k] ? Object.defineProperty(globalThis, k, keep[k]) : delete globalThis[k] } }
}
function play(w, hz, sec, slow = 1) {
  let t = 1000, last = t, n = 0; const gaps = []
  for (let i = 0; i < hz * sec; i++) { t += 1000 / hz * slow + (i % 2 ? .3 : -.3); if (w.g.pace(t, true)) { gaps.push(t - last); w.g.tick(t - last, true); last = t; n++ } }
  return { n, gaps: gaps.slice(2) }
}
test('一四四赫茲平均送七十二格、格距一致，而且不會被當成跟不上而降畫質', () => {
  const w = world()
  try {
    const a = play(w, 144, 30)
    assert.ok(Math.abs(a.n / 30 - 72) < 1, a.n / 30)
    assert.ok(Math.max(...a.gaps) - Math.min(...a.gaps) < 1.5)
    assert.equal(w.g.status().level, 0); assert.equal(w.ratio(), 1.35)
  } finally { w.end() }
})
test('顯示卡真的跟不上時每次都畫，並且照樣自動降級', () => {
  const w = world()
  try {
    const a = play(w, 144, 40, 2.9)   // 刷新本身已慢到每秒五十格
    assert.ok(a.n >= a.gaps.length && a.n > 144 * 40 * .98)
    assert.ok(w.g.status().level > 0)
  } finally { w.end() }
})
test('關掉平穩幀率就照螢幕全速，並記住選擇', () => {
  const w = world({ rc_frame_pace: '0' })
  try { assert.equal(play(w, 144, 2).n, 288); assert.equal(w.made.rcFramePace.checked, false); w.made.rcFramePace.checked = true; w.made.rcFramePace.onchange(); assert.equal(w.saved.rc_frame_pace, '1') } finally { w.end() }
})
test('降負擔的寫法還在：超取樣檔位兩次取樣、遠影提早收工、灌木兩級都限名額', () => {
  const at = p => readFileSync(new URL(p, import.meta.url), 'utf8')
  assert.match(at('../../render/finish.mjs'), /samples = q === 'high' \? 4 : 2/)
  assert.match(at('../../render/finish.mjs'), /if\(i==3&&\(hit<\.5\|\|hit>2\.5\)\)/)
  assert.match(at('../../../index.html'), /S\.h\?dh:d0,S\.h\?dc:d1,d2/)
})
