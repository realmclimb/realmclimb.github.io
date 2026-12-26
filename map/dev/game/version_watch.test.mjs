import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createVersionWatch, EVERY, CONFIRM } from './version_watch.mjs'

const A = 'a'.repeat(12), B = 'b'.repeat(12), C = 'c'.repeat(12)
function setup(answer) {
  const s = { t: 0, reads: 0, busy: false, shown: false, pops: 0, offline: false, answer }
  s.w = createVersionWatch({ build: A, published: 1, now: () => s.t, busy: () => s.busy, offline: () => s.offline, show: on => { s.shown = on; if (on) s.pops++ },
    read: async () => { s.reads++; if (s.offline) return null; if (s.answer instanceof Error) throw s.answer; return s.answer && {published:s.answer.build===A?1:s.answer.build===C?3:2,...s.answer} } })
  s.run = async ms => { for (const end = s.t + ms; s.t < end; s.t += 2000) await s.w.step() }
  return s
}
test('每 10 分鐘只問一次，同版本不提示', async () => {
  const s = setup({ build: A })
  await s.run(EVERY - 2000); assert.equal(s.reads, 0)
  await s.run(EVERY * 3); assert.equal(s.reads, 3); assert.equal(s.shown, false)
})
test('換版：再確認一次才提示；戰鬥中不跳，跳出後開打就收起，結束再出現；按稍後就不再提這一版', async () => {
  const s = setup({ build: B })
  await s.run(EVERY + 4000); assert.equal(s.shown, false)
  s.busy = true
  await s.run(CONFIRM + 6000); assert.equal(s.w.fresh, B); assert.equal(s.shown, false)
  s.busy = false; await s.run(4000); assert.equal(s.shown, true)
  s.busy = true; await s.run(4000); assert.equal(s.shown, false)
  s.busy = false; await s.run(4000); assert.equal(s.shown, true)
  const pops = s.pops
  s.w.later(); await s.run(EVERY * 12); assert.equal(s.shown, false); assert.equal(s.pops, pops)
  s.answer = { build: A }; await s.run(EVERY + CONFIRM); s.answer = { build: B }; await s.run(EVERY * 2 + CONFIRM); assert.equal(s.pops, pops)   // 新舊伺服器輪流回答也不重跳
  s.answer = { build: C }; await s.run(EVERY + CONFIRM + 4000); assert.equal(s.shown, true); assert.equal(s.pops, pops + 1)   // 之後真的又更新了才再提
})
test('三種情況都只跳一次：正常更新、這一頁混到舊檔、離線', async () => {
  let s = setup({ build: B }); await s.run(EVERY * 6); assert.equal(s.pops, 1)   // 正常更新：一直沒按也只有一張
  // 混到舊檔，伺服器同時已是新版：一張。按稍後之後查到的還是同一次更新
  s = setup({ build: B }); s.w.stale(); await s.run(EVERY * 2); assert.equal(s.pops, 1)
  s.w.later(); await s.run(EVERY * 6); assert.equal(s.pops, 1)
  // 混到舊檔、當下離線：先不跳。連上後一張；按稍後再斷再連也不重跳
  s = setup({ build: B }); s.offline = true; s.w.stale(); await s.run(EVERY); assert.equal(s.pops, 0)
  s.offline = false; await s.run(EVERY * 2); assert.equal(s.pops, 1)
  s.w.later(); s.offline = true; await s.run(EVERY * 2); s.offline = false; await s.run(EVERY * 3); assert.equal(s.pops, 1)
  // 提醒開著時斷線：不收、不重跳
  s = setup({ build: B }); await s.run(EVERY + CONFIRM + 8000); assert.equal(s.pops, 1)
  s.offline = true; await s.run(EVERY * 2); assert.equal(s.shown, true); s.offline = false; await s.run(EVERY * 2); assert.equal(s.pops, 1)
  // 先查到新版、之後才發現混到舊檔：同一張
  s = setup({ build: B }); await s.run(EVERY + CONFIRM + 8000); s.w.later(); s.w.stale(); await s.run(EVERY * 4); assert.equal(s.pops, 1)
  // 混到的就是目前這版（只是快取舊），按過稍後；很久以後真的又更新了，要再提醒
  s = setup({ build: A }); s.w.stale(); await s.run(4000); assert.equal(s.pops, 1); s.w.later()
  s.answer = { build: B }; await s.run(EVERY * 3); assert.equal(s.pops, 2)
  // 開發用的頁面沒有版本碼：混到舊檔也要跳得出來
  let shown = 0; const w = createVersionWatch({ build: 'dev', read: async () => null, busy: () => false, show: on => { shown += on } }); w.stale(); await w.step(); await w.step(); assert.equal(shown, 1)
})
test('離線時按更新：不存檔、不重載（重載會變成打不開的頁面），說明沒有網路', async () => {
  const notes = []; let did = 0
  const w = createVersionWatch({ build: A, read: async () => null, busy: () => false, offline: () => true, show() {}, note: t => notes.push(t), save: () => ++did, reload: () => ++did })
  assert.equal(await w.update(), false); assert.equal(did, 0); assert.match(notes.at(-1), /沒有網路/)
})
test('主程式沒有另一套更新提醒', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  assert.equal(html.match(/m\.mountVersionWatch\(\)/g).length,1)
  assert.match(html,/then\(m=>m.mountVersionWatch\(\),\(\)=>\{[^}]*staleTip/); assert.match(html, /dispatchEvent\(new CustomEvent\('rc:stale'\)\)/)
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
    assert.equal(createHash('sha256').update(html.replace(/(<meta name="rc-published" content=")\d+/, '$10').replace(/(<meta name="rc-build" content=")[^"]*/, '$1')).digest('hex').slice(0, 12), first)
    run(); assert.equal(id(), first); assert.equal(run('--check'), 0)
    writeFileSync(join(dir, 'index.html'), html.replace('登界', '登界 '))
    assert.equal(run('--check'), 1); run(); assert.notEqual(id(), first)
  } finally { rmSync(dir, { recursive: true }) }
})
