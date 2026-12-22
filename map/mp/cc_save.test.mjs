// 創角與雲端存檔的先後順序：跑 dev/test/mp/cc_save_sim.mjs（抽出 mp.js 的 cloudInit 原文）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
test('重新創角：雲端有別的角色一定先問，不會被一聲不響蓋掉', () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../dev/test/mp/cc_save_sim.mjs', import.meta.url))], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stdout + r.stderr)
})
