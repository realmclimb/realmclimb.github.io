import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createHash } from 'node:crypto'
import { startTrial } from './balance_trial.mjs'
import { createQuestEngine } from './quest.mjs'
import { createInventory } from './inventory.mjs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const html = read('../../index.html')
const data = JSON.parse(read('./quests_act1.json'))
function page(search) {
  const store = new Map([['rc_name', '旅人'], ['mp_pos', '{}'], ['sb-auth-token', '不可複製']])
  return {
    location: { search, href: 'https://example.org/' + search },
    localStorage: {
      get length() { return store.size },
      key: i => [...store.keys()][i],
      getItem: k => store.get(k),
      setItem: (k, v) => store.set(k, v),
    },
    document: { createElement: () => ({ style: {} }), body: { append(el) { this.badge = el.textContent } } },
  }
}

function stats(trial) {
  // 跑實際進場使用的表、倍率與掛點，包含其他物種、招式和輪攻參數。
  const table = html.slice(html.indexOf('const MOBCB='), html.indexOf('const ang=a=>'))
  const [apply] = html.match(/trial\?\.apply\(MOBCB\)/g)
  return JSON.parse(runInNewContext(table + '\n' + apply + '\nJSON.stringify({MOBCB,MOB_K,WOLF_PACK})', { trial }))
}

test('未指定方案或拼錯時不碰儲存、連線與任何野獸數值', () => {
  for (const search of ['', '?go', '?bal=', '?bal=unknown,lynxa']) {
    const p = page(search), original = p.localStorage
    const trial = startTrial(p)
    assert.equal(trial, null)
    assert.equal(p.localStorage, original)
    assert.equal(p.RC_BAL_TRIAL, undefined)
    assert.equal(p.document.body.badge, undefined)
    // 全表比對核可的 4152af11，再逐一扣掉新增物種核對兩個前版。
    const current = stats(trial)
    const digest = () => createHash('sha256').update(JSON.stringify(current)).digest('hex')
    assert.equal(digest(), 'cad95cc42d658ec50747bb225e66d534085b2505c3380bab614b49b7a6256bdf')
    delete current.MOBCB.capy
    assert.equal(digest(), 'e1494063e19a84f507d41469ae2ff4d1be74f9fa5d7841bb2c202bf4ff669b7a')
    delete current.MOBCB.croc
    assert.equal(digest(), '712fe07ad02cf5b36b5e499890fcf914d56d779949f8372846f16c08522aae01')
  }
})

test('倍率後只更動夜鉤猞生命與攻擊，衝突時維持原值並提醒', () => {
  for (const [ids, change] of [['lynxA,pot2', { hp: 3300, dmg: 15 }], ['lynxB', { hp: 4144, dmg: 22 }],
    ['pot2', {}], ['lynxA,lynxB,pot2', {}]]) {
    const p = page('?bal=' + ids)
    const expected = stats(null)
    Object.assign(expected.MOBCB.lynx, change)
    const trial = startTrial(p)
    assert.deepEqual(stats(trial), expected)
    assert.equal(trial.pot2, ids.includes('pot2'))
    assert.match(p.document.body.badge, /試玩數值：.*\n.*不存檔/)
    assert.equal(trial.label.includes('衝突'), ids.includes('lynxA,lynxB'))
  }
})

test('明示多人連線、帳號回跳時不建立試玩副本', () => {
  for (const suffix of ['&mp=1', '&code=test', '#access_token=test', '&error=cancel']) {
    const p = page('?bal=lynxB,pot2' + suffix), original = p.localStorage
    assert.equal(startTrial(p), null)
    assert.equal(p.localStorage, original)
    assert.equal(p.RC_BAL_TRIAL, undefined)
    assert.match(p.document.body.badge, /已停用/)
  }
})

test('單人副本不含登入憑證，清空與修改均不回寫', () => {
  const p = page('?bal=lynxA&bal=pot2'), original = p.localStorage
  assert.ok(startTrial(p).pot2)
  assert.equal(p.RC_BAL_TRIAL, true)
  assert.equal(p.localStorage.getItem('sb-auth-token'), null)
  assert.equal(p.localStorage.getItem('mp_pos'), '{}')
  p.localStorage.clear()
  p.localStorage.setItem('rc_name', '測試')
  assert.equal(original.getItem('rc_name'), '旅人')
  assert.equal(original.getItem('mp_pos'), '{}')
})

for (const [quest, id, completed] of [['01', 'letter', []], ['02', 'lumi', ['01']], ['04', 'bort', ['01', '02', '03']]]) {
  test('主線 ' + quest + ' 正式與試玩補給，取消、同步、重載不重複發放', () => {
    for (const search of ['', '?bal=lynxB', '?bal=pot2,pot2', '?bal=lynxA,pot2']) {
      const p = page(search)
      const trial = startTrial(p)
      const storage = p.localStorage
      storage.setItem('quest', JSON.stringify({ version: 1, quest, step: 0, count: 0, flags: { mapNote: 'route' }, completed }))
      storage.setItem('bag', JSON.stringify({ inv: { qpot: 3 } }))
      const load = () => {
        const inv = createInventory({ store: storage, key: 'bag' })
        const q = createQuestEngine(data, { storage, key: 'quest', inventory: () => inv, earlyPotions: trial?.pot2 })
        return { inv, q }
      }
      const { inv, q } = load()
      const open = quest === '01' ? q.interact : q.talk
      assert.ok(open(id) && q.cancel())
      assert.equal(inv.count('qpot'), 3)
      assert.ok(open(id) && q.confirm(0))
      assert.equal(q.confirm(0), false)
      q.sync()
      const count = quest === '04' ? 5 : search.includes('pot2') ? 4 : 3
      assert.equal(inv.count('qpot'), count)
      const restored = load()
      assert.notEqual(restored.q.view().step, 0)
      assert.equal(restored.inv.count('qpot'), count)
    }
  })
}

test('逐列套用 T195b 確認場的倍率，與試玩進場的夜鉤猞一致', () => {
  const base = stats(null).MOBCB.lynx
  const plans = ['lynxA', 'lynxB'].map(id => stats(startTrial(page('?bal=' + id))).MOBCB.lynx)
  const [header, ...rows] = read('../docs/t195/confirm.csv').trim().split(/\r?\n/)
  const fields = header.split(',')
  const counts = [0, 0]
  for (const row of rows) {
    const cells = row.split(',')
    const value = key => Number(cells[fields.indexOf(key)])
    const i = plans.findIndex(p => p.hp === value('life') && p.dmg === value('attack'))
    assert.notEqual(i, -1)
    // sim.js 以套完全域倍率的 MOBCB 作基準，hp 與 atk 欄是比例。
    assert.equal(plans[i].hp, Math.round(base.hp * value('hp')))
    assert.equal(plans[i].dmg, Math.round(base.dmg * value('atk')))
    counts[i]++
  }
  assert.deepEqual(counts, [192, 192])
})
