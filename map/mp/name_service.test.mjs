import assert from 'node:assert/strict'
import test from 'node:test'
import { nameService } from './name_service.mjs'
const make = (rpc, o) => nameService({ client: () => rpc && { rpc }, ...o })
test('有人用、沒人用、保留字照伺服器說的回', async () => {
  const s = make(async (fn, a) => ({ data: { state: fn === 'name_check' ? 'taken' : 'free', free: a.p_more } }))
  assert.deepEqual(await s.check('米朵', ['小米朵']), { state: 'taken', free: ['小米朵'] })
  assert.equal((await s.claim('米朵')).state, 'free')
})
test('還沒安裝就不再問，也不擋人', async () => {
  let n = 0; const s = make(async () => (n++, { error: { code: 'PGRST202' } }))
  assert.equal((await s.check('甲乙')).state, 'off'); assert.equal((await s.claim('甲乙')).state, 'off'); assert.equal(n, 1)
})
test('沒連上、逾時、回傳看不懂都當作查不到', async () => {
  assert.equal((await make(null).check('甲乙')).state, 'off')
  assert.equal((await make(() => new Promise(() => {}), { wait: 20 }).check('甲乙')).state, 'off')
  assert.equal((await make(async () => ({ data: null })).check('甲乙')).state, 'off')
  assert.equal((await make(async () => { throw Error('x') }).check('甲乙')).state, 'off')
})
