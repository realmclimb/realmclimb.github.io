// 全圖接合回歸：每棵樹、每塊石頭、每件道具和每段走面都照正式擺放程式算一次（不開瀏覽器，約一分鐘）。
// 新放的東西懸空、陷太深、或走面接不上超過 5 公分就失敗，訊息會寫出地點、物件和差距。
// 沒有接上 map/m 模型的工作樹略過。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const map = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const ready = existsSync(path.join(map, 'm/TA.json')) && existsSync(path.join(map, 'm/WG_ARCH.json'))
// 已知、逐件看過的例外。修好就從這裡刪掉，不要加大容許值。
const KNOWN = JSON.parse(readFileSync(path.join(map, 'dev/test/audit/seams_known.json'), 'utf8'))

test('全圖物件著地、走面相接', { skip: ready ? false : '沒有模型檔', timeout: 600000 }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'seams-')), tool = path.join(map, 'dev/test/audit/seams.py')
  try {
    const run = (...a) => execFileSync('python3', [tool, ...a], { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1e8 })
    run('dump', path.join(dir, 'w.bin'), map)
    run('check', path.join(dir, 'w.bin'), dir)
    const { rows, plants, gate } = JSON.parse(readFileSync(path.join(dir, 'seams.json'), 'utf8'))
    // 先確定真的量到東西，免得匯出壞掉反而全過
    assert.ok(plants.oak.count > 800 && plants.fir.count > 1000 && plants.sb.count > 6000)
    assert.deepEqual({ ...gate, step: gate.step < .2, room: gate.room.every(r => r >= 1.1) }, { walk: [], side: [], under: [], pier: [], stop: [], cross: [], room: true, step: true }, '艾柏水門走不通或擋不住')   // stop 走不到對面、cross 穿過護欄、room 中心能往兩側走幾公尺
    const known = r => KNOWN.some(k => k.kind === r.kind && k.key === r.key && Math.hypot(k.at[0] - r.pos[0], k.at[1] - r.pos[1]) < 2 && r.gap <= k.max)
    const bad = rows.filter(r => !known(r))
    assert.deepEqual(bad.map(r => `${r.kind} ${r.key} (${r.pos.map(v => v.toFixed(1))}) ${r.gap.toFixed(2)} 公尺`), [])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
