// 模型載入失敗之後，下一次要同一個模型會真的重新下載；成功的仍然只載一次（跑 index.html 真正的 mdl）
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8'), i = html.indexOf('function mdl(n){')
const make = (parse) => {
  const env = { MREG: {}, headers: new Map(), modelText: async () => '{}', mBytes: 0, gate: (f) => f(), parseLevel: parse, toPhong: (s) => s }
  return { ...env, mdl: Function(...Object.keys(env), html.slice(i, html.indexOf('\n}', i) + 2) + ';return mdl')(...Object.values(env)) }
}
test('下載失敗：這次照樣回報失敗，下一次重新下載；同時要的共用一次；成功後不再下載', async () => {
  let n = 0
  const { mdl, MREG } = make(async () => { if (++n < 3) throw Error('斷線'); return { scene: 'ok' } })
  for (let k = 1; k <= 2; k++) {
    const a = mdl('LF1'), b = mdl('LF1')
    assert.equal(a, b)
    await assert.rejects(a, /斷線/); await assert.rejects(b, /斷線/)
    assert.equal(n, k); assert.equal('LF1' in MREG, false)
  }
  assert.equal(await mdl('LF1'), 'ok'); assert.equal(await mdl('LF1'), 'ok'); assert.equal(n, 3)
})
test('舊的失敗晚到，不會刪掉後來重新載好的那份', async () => {
  let fail, n = 0
  const { mdl, MREG } = make(() => (++n === 1 ? new Promise((_, no) => (fail = no)) : Promise.resolve({ scene: 'new' })))
  const old = mdl('LF1'); await null; await null; delete MREG.LF1
  assert.equal(await mdl('LF1'), 'new'); while (!fail) await null; fail(Error('逾時')); await assert.rejects(old)
  assert.equal(await mdl('LF1'), 'new'); assert.equal(n, 2)
})
