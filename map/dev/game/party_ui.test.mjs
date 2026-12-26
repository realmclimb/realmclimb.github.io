import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SHARE_M, changes, mateLine, mateOrder, mateState, ratio, turn } from './party_ui.mjs'
import { avatarOf, num, useAvatars, weaponName } from './social_kit.mjs'
import { actions, createInput } from './input.mjs'

const m = (o) => ({ peer: 'a', name: '米朵', online: true, hp: 100, maxHp: 100, mp: 50, maxMp: 50, dead: false, dist: 12, far: false, ...o })
test('隊友列的文字：血低、倒地、太遠、缺資料', () => {
  assert.equal(mateLine(m()), '12 公尺')
  assert.equal(mateLine(m({ hp: 29 })), '生命危險')
  assert.equal(mateLine(m({ hp: 30 })), '12 公尺', '剛好三成不算')
  assert.equal(mateLine(m({ hp: 0, dead: true })), '倒地・12 公尺')
  assert.equal(mateLine(m({ dist: 40.2, far: true })), '較遠・41 公尺', `超過 ${SHARE_M} 就不能再寫 40`)
  assert.equal(mateLine(m({ dist: null, far: null })), '—')
  assert.equal(mateLine(m({ dead: true, dist: null })), '倒地')
})
test('血低又太遠：閃紅光、文字寫距離；舊版沒有血量不亂閃', () => {
  assert.deepEqual(mateState(m({ hp: 10, dist: 60, far: true })), { down: false, low: true, far: true, know: true })
  assert.deepEqual(mateState(m({ hp: null, maxHp: null, dead: null, far: null })), { down: false, low: false, far: false, know: false })
  assert.equal(ratio(null, null), 0); assert.equal(ratio(300, 200), 1)
  assert.equal(num(null), '—'); assert.equal(num(0), '0'); assert.equal(weaponName(null), '—'); assert.equal(weaponName('constructor'), '—')
})
test('左側只列在線的隊友', () => assert.deepEqual(mateOrder([m({ me: true }), m({ peer: 'b' }), m({ peer: 'c', online: false })]).map((q) => q.peer), ['b']))
test('隊長換人與離線的說明', () => {
  const st = (leader, members, live = true, id = 't') => ({ id, leader, live, members: members.map(([peer, name, online = true, me = false]) => ({ peer, name, online, me })) })
  const A = ['a', '洛安', true, true], B = ['b', '米朵'], C = ['c', '阿澈']
  const was = st('b', [A, B, C])
  assert.deepEqual(changes(was, st('a', [A, ['b', '米朵', false], C])), ['米朵 離線，由最早入隊的你接任隊長'])
  assert.deepEqual(changes(was, st('c', [A, C])), ['米朵 離開隊伍，由阿澈接任隊長'])
  assert.deepEqual(changes(was, st('c', [A, B, C])), ['阿澈 成為隊長'])
  assert.deepEqual(changes(was, st('b', [A, B, ['c', '阿澈', false]])), ['阿澈 離線，席位先保留'])
  assert.deepEqual(changes(was, st('b', [A, ['b', '米朵', false], ['c', '阿澈', false]], false)), [], '自己斷線時不說別人離線')
  assert.deepEqual(changes(was, st('c', [A, C], true, 'other')), [])
  assert.deepEqual(changes(null, was), [])
})
test('箭頭走最短方向', () => {
  assert.ok(Math.abs(turn(3.1, -3.1) - 3.1832) < .001)
  assert.equal(turn(undefined, 1), 1)
})
test('頭像只收本站與瀏覽器產生的圖，出錯就用剪影', () => {
  for (const [url, ok] of [['blob:x', 1], ['data:image/png;base64,a', 1], ['./ui/a.webp', 1], ['https://x.test/a.png', 0], ['//x.test/a.png', 0], ['javascript:1', 0], ['data:text/html,1', 0]]) {
    useAvatars(() => url); assert.equal(avatarOf('look'), ok ? url : '', url)
  }
  useAvatars(() => { throw Error('x') }); assert.equal(avatarOf('look'), '')
  useAvatars(null); assert.equal(avatarOf('look'), '')
})
test('好友鍵預設 O；已把 O 給別的動作的玩家保留原設定', () => {
  assert.deepEqual(actions.find((a) => a[0] === 'friends').slice(1), ['好友', 'KeyO'])
  const old = Object.fromEntries(actions.filter((a) => a[0] !== 'friends').map(([id, , a, b]) => [id, [a, b || null]]))
  const load = (v) => createInput({ getItem: () => JSON.stringify(v), setItem() {} })
  assert.equal(load(old).action('KeyO'), 'friends')
  const mine = load({ ...old, heal: ['KeyO', null] })
  assert.equal(mine.action('KeyO'), 'heal'); assert.equal(mine.label('friends'), '—')
})
test('別的玩家打的字不進 innerHTML', () => {
  for (const f of ['party_ui.mjs', 'friends_ui.mjs', 'social_kit.mjs']) {
    let s = ''; try { s = readFileSync(new URL(f, import.meta.url), 'utf8') } catch { continue }
    assert.doesNotMatch(s.replace(/\/\/.*$/gm, ''), /innerHTML|outerHTML|insertAdjacentHTML/, f)
  }
})
