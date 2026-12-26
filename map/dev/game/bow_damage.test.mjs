// 弓招的實戰倍率要和技能說明同一條算式：物理攻擊 × 遠程加成
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { NEW, attackMul } from './skill_rules.mjs'
import { skillPower } from './act_stats.mjs'

const page = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const d = { dmgMul: 1.4375, throwMul: 1.2, spellMul: 1.6, v2: { int: 25 } }

test('八招弓技實戰與說明的倍率一致', () => {
  const call = page.match(/skillHit\(m,(S\.kind==='ranged'\?dmg\*\(D\.dmgMul\|\|1\):dmg),/)
  assert.ok(call, '遠程招沒有補乘物理攻擊')
  const passed = new Function('S', 'dmg', 'D', `return ${call[1]}`)
  const bows = Object.entries(NEW).filter(([, S]) => S.kind === 'ranged')
  assert.equal(bows.length, 8)
  for (const [id, S] of bows) {
    const real = passed(S, 40, d) * skillPower('blade', d, 5), text = 40 * attackMul('ranged', d)
    assert.ok(Math.abs(real - text) < 1e-9, `${id} 實戰 ${real}，說明 ${text}`)
  }
})
test('近戰招不會多乘一次，舊飛刃照舊只看遠程加成', () => {
  const call = page.match(/skillHit\(m,(S\.kind==='ranged'\?dmg\*\(D\.dmgMul\|\|1\):dmg),/)
  assert.equal(new Function('S', 'dmg', 'D', `return ${call[1]}`)({ kind: 'melee' }, 40, d), 40)
  assert.equal(skillPower('blade', d, 5), d.throwMul)
})
