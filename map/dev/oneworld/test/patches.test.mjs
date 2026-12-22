/* 差異檔要能乾淨套在正式版原始檔上，套完就是 client/ 裡測過的那一份。戰鬥檔沒有副本，只驗套用與接點。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { MOVES } from '../core/rules.mjs'
const repo = process.env.REPO, here = new URL('..', import.meta.url).pathname
const apply = (file, diff) => { const d = mkdtempSync('/tmp/owp.'); try { cpSync(repo + '/' + file, d + '/x'); execFileSync('patch', ['-s', d + '/x', here + 'patches/' + diff]); return readFileSync(d + '/x', 'utf8') } finally { rmSync(d, { recursive: true }) } }
for (const f of ['mobsync.mjs', 'room.js', 'mp.js', 'stagger_sync.mjs', 'progress.mjs', 'peer_verify.test.mjs']) test('差異檔 ' + f, () => assert.equal(apply('map/mp/' + f, f + '.diff'), readFileSync(here + 'client/map/mp/' + f, 'utf8')))
test('戰鬥檔：每一刀都帶招式代號，代號都在世界端的規則表裡；存檔沒載好不領獎', () => {
  const s = apply('map/dev/combat/combat.js', 'combat.js.diff'), t = mkdtempSync('/tmp/owp.'); writeFileSync(t + '/c.js', s); execFileSync(process.execPath, ['--check', t + '/c.js']); rmSync(t, { recursive: true })
  assert.equal(s.split('m.net?.hit(').length - 1, 2); assert.match(s, /,'a'\+a\.code\)\)return;/); assert.match(s, /,o\.kind\|\|CB\.cast\?\.id\)\)return;/); assert.match(s, /canReward\(\)\{/)
  const codes = new Set([0, 1, 2]); for (const m of s.matchAll(/startAttack\([^;]*?,(\d+|back\?14:9|b\?11:10),(?:1|c\.k)\)/g)) for (const n of m[1].match(/\d+/g)) codes.add(+n); assert.ok(codes.size >= 9, [...codes].join()); for (const c of codes) assert.ok(MOVES['a' + c], '沒有 a' + c)
  for (const m of s.matchAll(/kind:'(\w+)'/g)) assert.ok(MOVES[m[1]], m[1])
})
