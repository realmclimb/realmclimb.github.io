// 12-22 第九串 G-A：人物質感被別的模組包在裡面時，降檔也要真的拿掉，而且不重複加掛
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const src = readFileSync(new URL('../../render/character_look.mjs', import.meta.url), 'utf8')
const page = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
test('掛載先後兩種順序，降檔後都不留人物光照，快取鍵也換回', () => {
  // 只取掛載與還原兩段，放進最小環境執行
  const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)))
  const body = cut('  function restore(m, rec)', '  function actor(')
  const make = new Function('T', 'finish', 'light', 'active', 'state0', 'let frame=0;' + body + ';return {tag,restore}')
  const srgb = m => { const pb = m.onBeforeCompile, k0 = m.customProgramCacheKey; m.onBeforeCompile = function (s, r) { pb.call(this, s, r); s.srgb = (s.srgb || 0) + 1 }; m.customProgramCacheKey = () => k0.call(m) + '|srgb' }
  for (const order of ['先人物後色彩', '先色彩後人物']) {
    const active = new Map(), api = make({ Vector2: class {} }, s => { s.look = (s.look || 0) + 1 }, {}, active)
    const m = { isMeshStandardMaterial: true, onBeforeCompile() {}, customProgramCacheKey: () => 'base' }, o = { material: m, geometry: { boundingBox: { min: { y: 0 }, max: { y: 1 } } } }
    const compile = () => { const s = {}; m.onBeforeCompile(s); return s }
    if (order[1] === '人') { api.tag(o, 'person'); srgb(m) } else { srgb(m); api.tag(o, 'person') }
    assert.equal(compile().look, 1, order); assert.match(m.customProgramCacheKey(), /character:person/)
    for (const [x, rec] of [...active]) api.restore(x, rec)
    assert.equal(compile().look, undefined, order + '：降檔後還有殘留'); assert.equal(compile().srgb, 1)
    assert.doesNotMatch(m.customProgramCacheKey(), /character/)
  }
  assert.match(page, /m\.customProgramCacheKey=\(\)=>k0\.call\(m\)\+'\|srgb'/)
})
