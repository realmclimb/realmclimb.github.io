import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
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
function setupGo(save) {
  const s = { busy: false, reloads: 0, notes: [], shown: true, saves: 0 }
  s.w = createVersionWatch({ build: A, read: async () => null, busy: () => s.busy, show: on => { s.shown = on }, note: t => s.notes.push(t),
    save: () => { s.saves++; return save(s) }, reload: () => s.reloads++ })
  return s
}
test('按下更新：安全而且存好才重載', async () => {
  const s = setupGo(async () => true)
  assert.equal(await s.w.update(), true); assert.equal(s.reloads, 1)
})
test('提示還沒收起就開打、這時按下：不存檔也不重載', async () => {
  const s = setupGo(async () => true); s.busy = true
  assert.equal(await s.w.update(), false)
  assert.deepEqual([s.reloads, s.saves, s.shown], [0, 0, false])
})
test('存檔途中開打：存好也取消重載', async () => {
  const s = setupGo(async s => { await null; s.busy = true; return true })
  assert.equal(await s.w.update(), false); assert.equal(s.reloads, 0); assert.equal(s.shown, false)
})
test('存檔失敗、出錯或太久：取消重載並說明，可以再按一次', async () => {
  for (const save of [async () => false, async () => { throw new Error('x') }, async () => undefined]) {
    const s = setupGo(save)
    assert.equal(await s.w.update(), false); assert.equal(s.reloads, 0); assert.match(s.notes.at(-1), /還沒存好/)
  }
  let ok = false
  const s = setupGo(async () => ok); await s.w.update(); ok = true
  assert.equal(await s.w.update(), true); assert.equal(s.reloads, 1)
})
test('存檔中連按只做一次', async () => {
  let done; const s = setupGo(() => new Promise(r => { done = r }))
  const a = s.w.update(), b = s.w.update(); await null; await null; done(true); await a; assert.equal(await b, false)
  assert.deepEqual([s.saves, s.reloads], [1, 1])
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
test('提示開著時一開打就收，不等下一次例行檢查；沒開著就不動', () => {
  let shows = []
  const w = createVersionWatch({ build: A, read: async () => null, busy: () => true, show: on => shows.push(on) })
  assert.equal(w.guard(), false); assert.deepEqual(shows, [])
})
test('例行檢查剛過就進戰鬥：0.1 秒的看守立刻收起', async () => {
  const s = setup({ build: B })
  await s.run(EVERY + CONFIRM + 8000); assert.equal(s.shown, true)
  s.busy = true; assert.equal(s.w.guard(), true); assert.equal(s.shown, false)
})
test('這一頁混到舊檔：不用等十分鐘，安全時就提示；戰鬥中照樣先收著', async () => {
  const s = setup({ build: A }); s.busy = true; s.w.stale()
  await s.run(4000); assert.equal(s.shown, false)
  s.busy = false; await s.run(4000); assert.equal(s.shown, true)
  await s.run(EVERY + 4000); assert.equal(s.shown, true)
})
const root = new URL('../../', import.meta.url), read = p => readFileSync(new URL(p, root), 'utf8')
test('頁面、版本檔與快取規則相符；分支上不各自產生版本碼', () => {
  assert.equal(read('index.html').match(/<meta name="rc-build" content="([^"]*)">/)[1], JSON.parse(read('version.json')).build)
  assert.match(read('_headers'), /^\/version\.json\n  Cache-Control: no-store$/m)
  assert.doesNotMatch(read('dev/build/stamp.py'), /VER\.write_text|rc-build" content/)
})
test('正式建置產生版本碼：頁面與 version.json 一致，內容沒變不變，改一個字就變', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rcrel-')), py = fileURLToPath(new URL('dev/build/release.py', root))
  const run = (...a) => spawnSync('python3', [py, dir, ...a], { encoding: 'utf8' }).status
  const id = () => JSON.parse(readFileSync(join(dir, 'version.json'), 'utf8')).build
  try {
    writeFileSync(join(dir, 'index.html'), read('index.html'))
    assert.equal(run('--check'), 1)
    assert.equal(run(), 0); const first = id(); assert.match(first, /^[0-9a-f]{12}$/)
    const html = readFileSync(join(dir, 'index.html'), 'utf8')
    assert.ok(html.includes('name="rc-build" content="' + first + '"'))
    assert.equal(createHash('sha256').update(html.replace(/(<meta name="rc-build" content=")[^"]*/, '$1')).digest('hex').slice(0, 12), first)
    run(); assert.equal(id(), first); assert.equal(run('--check'), 0)
    writeFileSync(join(dir, 'index.html'), html.replace('登界', '登界 '))
    assert.equal(run('--check'), 1); run(); assert.notEqual(id(), first)
  } finally { rmSync(dir, { recursive: true }) }
})
