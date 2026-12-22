import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createVersionWatch, EVERY, CONFIRM, SNOOZE } from './version_watch.mjs'

const A = 'a'.repeat(12), B = 'b'.repeat(12)
function setup(answer) {
  const s = { t: 0, reads: 0, busy: false, shown: false, answer }
  s.w = createVersionWatch({ build: A, now: () => s.t, busy: () => s.busy, show: on => { s.shown = on },
    read: async () => { s.reads++; if (s.answer instanceof Error) throw s.answer; return s.answer } })
  s.run = async ms => { for (const end = s.t + ms; s.t < end; s.t += 2000) await s.w.step() }
  return s
}
test('每 10 分鐘只問一次，同版本不提示', async () => {
  const s = setup({ build: A })
  await s.run(EVERY - 2000); assert.equal(s.reads, 0)
  await s.run(EVERY * 3); assert.equal(s.reads, 3); assert.equal(s.shown, false)
})
test('換版：再確認一次才提示；戰鬥中不跳，跳出後開打就收起，結束再出現；按稍後安靜 30 分鐘', async () => {
  const s = setup({ build: B })
  await s.run(EVERY + 4000); assert.equal(s.shown, false)
  s.busy = true
  await s.run(CONFIRM + 6000); assert.equal(s.w.fresh, B); assert.equal(s.shown, false)
  s.busy = false; await s.run(4000); assert.equal(s.shown, true)
  s.busy = true; await s.run(4000); assert.equal(s.shown, false)
  s.busy = false; await s.run(4000); assert.equal(s.shown, true)
  s.w.later(); await s.run(SNOOZE - 4000); assert.equal(s.shown, false)
  await s.run(8000); assert.equal(s.shown, true)
})
test('離線、檔案不在、內容不對都不提示也不報錯', async () => {
  for (const v of [new TypeError('Failed to fetch'), null, {}, { build: '<html>' }]) {
    const s = setup(v); await s.run(EVERY * 3); assert.equal(s.shown, false)
  }
})
test('部署途中新舊輪流回答，不提示', async () => {
  const s = setup({ build: B })
  await s.run(EVERY + 4000); s.answer = { build: A }
  await s.run(EVERY + CONFIRM); assert.equal(s.shown, false)
})
test('頁面、版本檔與快取規則相符', () => {
  const root = new URL('../../', import.meta.url), read = p => readFileSync(new URL(p, root), 'utf8')
  const html = read('index.html'), file = JSON.parse(read('version.json'))
  assert.equal(html.match(/<meta name="rc-build" content="([^"]*)">/)[1], file.build)
  assert.equal(createHash('sha256').update(html.replace(/(<meta name="rc-build" content=")[^"]*/, '$1')).digest('hex').slice(0, 12), file.build)
  assert.match(html, new RegExp('id="rcVer"[^>]*>' + file.version.replaceAll('.', '\\.') + '<'))
  assert.match(read('_headers'), /^\/version\.json\n  Cache-Control: no-store$/m)
})
