// 外觀碼第 2 版：別的玩家收到的欄位檢查，以及創角引擎與遠端外觀兩份程式的預設一致
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { avatarParts } from './avatar_parts.mjs'
import { decode } from './avatar_runtime.mjs'
globalThis.location ??= { search: '' }
globalThis.document ??= { createElement: () => ({ getContext: () => ({}), style: {} }) }
globalThis.window ??= globalThis
const T = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : T), construct: () => new Proxy({}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : () => {}), set: () => true }), apply: () => T })
const p = avatarParts(T, {}), code = (o) => btoa(JSON.stringify(o)), get = (o) => decode(code(o), p.DEF)
test('顏色收 #rrggbb 和編號，其他字串不收', () => {
  assert.equal(get({ skin: '#a96c48' }).skin, '#a96c48')
  assert.equal(get({ hairColorP: 23 }).hairColorP, 23)
  for (const v of ['red', '#FFF', '#a96c4', '#a96c48;x', 'url(x)', 24, -1, 1.5, null, {}]) assert.equal(get({ hairColorP: v }).hairColorP, p.DEF.hairColorP, String(v))
})
test('髮型照編號找，找不到就用第一款；舊的清單位置還認得', () => {
  p.select(get({ sex: 'f', hid: 131 })); assert.equal(p.select(get({ sex: 'f', hid: 131 })), 131)
  assert.equal(p.select(get({ sex: 'm', hid: 0 })), 0)
  assert.equal(p.select(get({ sex: 'm', hid: 9999 })), 1)
  assert.equal(p.select(get({ sex: 'f', hair: 2 })), 5)
})
test('體型和耳朵超出範圍就用預設；沒有名單外的欄位', () => {
  const l = get({ height: 9, head: .2, earSize: 40, evil: 1 })
  assert.deepEqual([l.height, l.head, l.earSize, l.evil], [1, 1, 1, undefined])
  assert.equal(get({ earSize: 1.35 }).earSize, 1.35)
})
test('壞掉的碼沿用預設', () => { for (const c of ['', 'x', null, '===', btoa('[]'), 'a'.repeat(9000)]) assert.deepEqual(decode(c, p.DEF), p.DEF) })
test('色票一律經過 CV，直接拿編號查會漏掉 #rrggbb', () => { for (const f of ['../cc/cc.js', './avatar_parts.mjs']) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /\b(SKIN|HAIRC|ALLC|EYEC)\[S\./, f) })
test('別人身上的程式是用現在的 cc.js 產生的', () => {
  const cc = readFileSync(new URL('../cc/cc.js', import.meta.url), 'utf8'), me = readFileSync(new URL('./avatar_parts.mjs', import.meta.url), 'utf8')
  for (const h of ['const DEF=', 'const HAIRS=', 'function gradCoord', 'function gradLUT', 'function paint', 'const wear=']) {
    const line = cc.split('\n').find((l) => l.includes(h)); assert.ok(line, h)
    const body = line.slice(line.indexOf(h)).split(';window.HAIRS')[0].split('let S=')[0].slice(h === 'function paint' ? 1e6 : 0)
    assert.ok(me.includes(body), h + ' 不一樣：改完 cc.js 要跑 dev/test/mp/avatar_parts.py')
  }
})
