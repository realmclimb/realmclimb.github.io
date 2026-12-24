// 從庫根執行 node map/dev/test/mob/lynx_suite.mjs [--ref 6b992683] [--only rates|motion]
// 預設讀工作樹。指定提交時只在暫存目錄解開該版離線模擬所需檔案，使用這一份量尺。
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { join, delimiter } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
const {
  values: { ref, only, runs },
} = parseArgs({
  options: { ref: { type: 'string' }, only: { type: 'string', default: 'all' }, runs: { type: 'string', default: '200' } },
})
if (!['motion', 'rates', 'all'].includes(only) || !/^\d+$/.test(runs) || +runs < 1) throw Error('參數錯誤')
const root = fileURLToPath(new URL('../../../../', import.meta.url)),
  dir = 'map/dev/test/mob'
process.chdir(root)
const tmp = ref ? fs.mkdtempSync(join(tmpdir(), 'lynx-audit-')) : null
try {
  if (ref) {
    const sha = execFileSync('git', ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}'], { encoding: 'utf8' }).trim()
    console.log('量測提交', sha)
    const assets = [
      'map/index.html',
      'map/dev/combat/combat.js',
      'map/dev/animation/*.mjs',
      'map/dev/game/*.mjs',
      'js/*.js',
      dir + '/navsim',
      dir + '/stage.mjs',
      'map/cc/meshopt_decoder.js',
      'map/c/*_support.json',
      'map/c/*_meshy.json',
      'map/c/lynx*',
      'map/g/lynx*',
    ]
    const input = execFileSync('git', ['archive', sha, ...assets], { maxBuffer: 128 << 20 })
    execFileSync('tar', ['-xf', '-', '-C', tmp], { input })
    for (const name of ['lynx_audit.mjs', 'lynx_motion.mjs']) fs.copyFileSync(join(dir, name), join(tmp, dir, name))
  }
  const cwd = tmp || root,
    env = {
      ...process.env,
      NODE_PATH: [...['', 'map', 'map/dev'].map((p) => join(root, p, 'node_modules')), process.env.NODE_PATH]
        .filter(Boolean)
        .join(delimiter),
    }
  const run = (file, ...args) =>
    execFileSync(process.execPath, ['--no-warnings', join(dir, file), ...args], { cwd, env, stdio: 'inherit' })
  if (only !== 'rates') run('lynx_motion.mjs')
  if (only !== 'motion')
    for (const hz of [30, 60, 144])
      for (const style of ['mixed', 'orbit', 'strafe', 'roll', 'stand'])
        run('lynx_audit.mjs', 'lynx', '9', String(hz), style, '--runs', runs)
} finally {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true })
}
