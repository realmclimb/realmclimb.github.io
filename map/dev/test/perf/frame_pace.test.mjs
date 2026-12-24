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
function world(saved = {}, tier = 'extreme', display = { pause() {}, tick: () => false }) {
  const made = {}, keep = {}
  const el = () => ({ style: {}, append(...c) { for (const x of c) if (x.id) made[x.id] = x }, after() {}, remove() {}, setAttribute() {} })
  const put = (k, v) => { keep[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }) }
  put('document', { getElementById: () => el(), createElement: el, addEventListener() {}, body: el() })
  put('localStorage', { getItem: k => saved[k] ?? null, setItem(k, v) { saved[k] = v } })
  put('devicePixelRatio', 1); put('innerWidth', 1920); put('innerHeight', 1080)
  let ratio = 0
  const q = { high: { sm: 3072, pr: 1.75 }, ultra: { plus: true, sm: 4096, pr: 2, ss: 1.2 }, extreme: { plus: true, sm: 6144, pr: 2.5, ss: 1.35 } }
  const probe = { hz: 144, display }
  const g = frameGuard({ getPixelRatio: () => ratio, setPixelRatio: r => { ratio = r } }, { shadow: { mapSize: { x: 0, set(x) { this.x = x } } } }, q, tier, probe)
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
// 真的螢幕偵測：把視窗移到另一塊更新率不同的螢幕
async function moved(tier, saved, from, to) {
  const { displayWatch } = await import('../../render/frame_guard.mjs')
  const win = { screenX: 0, screenY: 0, screen: { availLeft: 0, availTop: 0, width: 1920, height: 1080 } }
  const w = world(saved, tier); w.probe.hz = from
  const real = displayWatch(w.probe, win); Object.assign(w.probe.display, { tick: real.tick, pause: real.pause })
  try {
    let t = 1000, last = t, n = 0
    const run = (hz, sec, count) => { for (let i = 0; i < hz * sec; i++) { t += 1000 / hz; if (w.g.pace(t, true)) { w.g.tick(t - last, true); last = t; if (count) n++ } } }
    run(from, 3); win.screenX = 1920; win.screen = { availLeft: 1920, availTop: 0, width: 1920, height: 1080 }
    run(to, 6); run(to, 10, true)
    return { fps: n / 10, hz: w.g.status().hz }
  } finally { w.end() }
}
test('換到更新率不同的螢幕會重新量，和自動保護開不開、哪一檔畫質無關', async () => {
  for (const [tier, saved, from, to, fps] of [['high', {}, 240, 165, 165], ['extreme', { rc_frame_guard: '0' }, 240, 144, 72], ['extreme', {}, 60, 144, 72], ['ultra', {}, 144, 60, 60]]) {
    const r = await moved(tier, saved, from, to)
    assert.ok(Math.abs(r.fps - fps) < 1.5, [tier, from, to, r.fps, r.hz].join())
  }
})
test('換到不同倍率的螢幕，退掉的效果不會重新打開；主動改畫質才從頭', () => {
  const w = world({}, 'extreme')
  try {
    const off = () => { const c = w.g.current; return [c.cloud, c.mirror, c.glass, c.glow, c.ao, c.leaf, c.shadow].join() }
    for (let goal = 1; goal < 9; goal++) {
      const from = w.g.status().level; let t = 1e6 * goal
      for (let i = 0; i < 400 && w.g.status().level === from; i++) { t += 44; w.g.pace(t, true); w.g.tick(44, true) }
      const was = off(), level = w.g.status().level; assert.ok(level > from)
      for (const d of [2, 1.25, 1]) { globalThis.devicePixelRatio = d; w.g.fit(); w.g.tick(16, true); assert.equal(off(), was, goal + ' 倍率 ' + d) }
    }
    assert.ok(w.g.status().level > 0); w.g.select('extreme'); assert.equal(w.g.status().level, 0)
  } finally { w.end() }
})
test('超取樣退掉後，換螢幕倍率繞一圈回來也不會長回去；自動回升照常', () => {
  for (const tier of ['ultra', 'extreme']) {
    const w = world({}, tier)
    try {
      const top = w.ratio(); let t = 1e6
      const drop = () => { const l = w.g.status().level; for (let i = 0; i < 400 && w.g.status().level === l; i++) { t += 44; w.g.pace(t, true); w.g.tick(44, true) } }
      for (let n = 0; n < 6; n++) {
        drop(); const low = w.ratio()
        for (const d of [2, 1.25, 1.5, 1]) { globalThis.devicePixelRatio = d; w.g.fit(); w.g.tick(16, true); assert.ok(w.ratio() / d <= low + 1e-9, [tier, n, d, w.ratio(), low].join()) }
        assert.ok(Math.abs(w.ratio() - low) < 1e-9, [tier, n, w.ratio(), low].join())
      }
      assert.ok(w.ratio() < top)
      let last = t
      for (let i = 0; i < 144 * 3000 && w.g.status().level; i++) { t += 1000 / 144; if (w.g.pace(t, true)) { w.g.tick(t - last, true); last = t } }
      assert.equal(w.g.status().level, 0, tier); assert.ok(Math.abs(w.ratio() - top) < 1e-9)
    } finally { w.end() }
  }
})
test('在高倍率螢幕退過級再換回一般螢幕，繼續吃緊時倍率只會往下，不會愈降愈清楚', () => {
  for (const tier of ['ultra', 'extreme']) for (const from of [2, 1.5, 1.25]) for (let steps = 1; steps < 14; steps++) {
    const w = world({}, tier)
    try {
      let t = 1e6
      const drop = () => { const l = w.g.status().level, r = w.ratio(); for (let i = 0; i < 300 && w.g.status().level === l && w.ratio() === r; i++) { t += 44; w.g.pace(t, true); w.g.tick(44, true) } }
      globalThis.devicePixelRatio = from; w.g.select(tier); for (let n = 0; n < steps; n++) drop()
      globalThis.devicePixelRatio = 1; w.g.fit(); w.g.tick(16, true)
      let low = w.ratio()
      for (let n = 0; n < 6; n++) { drop(); assert.ok(w.ratio() <= low + 1e-9, [tier, from, steps, n, low, w.ratio()].join()); low = w.ratio() }
    } finally { w.end() }
  }
})
test('降負擔的寫法還在：超取樣檔位兩次取樣、遠影提早收工、灌木兩級都限名額', () => {
  const at = p => readFileSync(new URL(p, import.meta.url), 'utf8')
  assert.match(at('../../render/finish.mjs'), /samples = q === 'high' \? 4 : 2/)
  assert.match(at('../../render/finish.mjs'), /if\(i==3&&\(hit<\.5\|\|hit>2\.5\)\)/)
  assert.match(at('../../../index.html'), /S\.h\?dh:d0,e\.t==='sb'\?sb1:S\.h\?dc:d1,e\.t==='sb'\?sb2:d2/)
  assert.match(at('../../../index.html'), /nearSB=cvM\.sb\?\.h\?dc:d1/)
})
