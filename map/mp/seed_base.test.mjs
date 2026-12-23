// 弱網首次連線：存檔基準要在玩家能操作之前就有，之後玩出的進度不能被當成舊資料蓋掉。
import test from 'node:test'
import assert from 'node:assert/strict'
import { seedBase, collect, fnv } from './progress.mjs'
import { createSaver, decide } from './save.js'

function store(init = {}) {
  const m = new Map(Object.entries(init))
  return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), key: i => [...m.keys()][i], get length() { return m.size }, m }
}
const HERO = { rc_cid: 'c1', rc_name: '旅人', rc_look: 'e30=', rc_grow: '{"lv":3}' }
// 每次開頁：帳號程式先記起點，存檔器晚一點才來；雲端還沒連上
function open(s, owner = 'A') {
  seedBase(s, owner)
  const saver = createSaver({ ls: { get: k => s.getItem(k), set: (k, v) => s.setItem(k, v) }, dev: 'pc', collect: () => collect(s), cid: () => s.getItem('rc_cid'), pos: () => null, remote: {} })
  return { saver, local() { const p = saver.peek(); return { sv: p.sv, base: +s.getItem('mp_svc') || 0, t: p.t, dev: 'pc', cid: 'c1', legacyT: 0, unproven: s.getItem('mp_svu') === '1' } } }
}
const cloud = (sv, dev = 'other') => ({ sv, t: 1, dev, cid: 'c1', ls: { ...HERO } })

test('從雲端讀回的 3 級，弱網中升到 4 級：恢復後是補送；別台也有新進度就讓玩家選；都不會直接讀回', () => {
  for (const reload of [false, true]) {
    const s = store({ ...HERO, mp_sv: 5, mp_svc: 5, mp_uid: 'A', mp_svo: 'A' })
    let p = open(s)
    s.setItem('rc_grow', '{"lv":4}')
    if (reload) p = open(s)   // 還沒連上就關頁重開，變動仍然認得
    assert.equal(decide(p.local(), cloud(5)), 'push')
    assert.equal(decide(p.local(), cloud(9)), 'diverge')
  }
})
test('起點可靠、這台沒玩過：雲端較新就照常讀回，不多問', () => {
  const s = store({ ...HERO, mp_sv: 5, mp_svc: 5, mp_uid: 'A', mp_svo: 'A' })
  assert.equal(decide(open(s).local(), cloud(9)), 'restore')
  assert.equal(decide(open(s).local(), cloud(5)), 'same')
})
test('已經有存檔記錄的老玩家：更新後第一次開頁不會被誤判成無法證明', () => {
  const s = store({ ...HERO, mp_sv: 5, mp_svc: 5, mp_uid: 'A' })
  s.setItem('mp_svh', fnv(JSON.stringify(collect(s))))
  assert.equal(decide(open(s).local(), cloud(9)), 'restore')
})
test('證明不了沒變動（舊版留下、沒有起點，或起點是別人的）：不直接用雲端覆蓋', () => {
  for (const extra of [{}, { mp_svo: 'B' }]) {
    const p = open(store({ ...HERO, rc_grow: '{"lv":4}', ...extra }))
    assert.equal(decide(p.local(), cloud(5)), 'diverge')
    assert.equal(decide({ ...p.local() }, { ...cloud(5), sv: undefined, t: 9 }), 'diverge')
    assert.equal(decide(p.local(), null), 'push')
  }
})
test('沒有角色、沒有擁有者時不記起點：遊戲自己寫的預設值不能變成「新進度」', () => {
  const s = store({ rc_qual: 'low' }); assert.equal(seedBase(s, 'A'), false); assert.equal(s.getItem('mp_svh'), null)
  assert.equal(seedBase(store(HERO), ''), false)
})
