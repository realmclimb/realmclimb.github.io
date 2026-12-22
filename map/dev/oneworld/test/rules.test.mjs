/* 世界端規則表要和遊戲本體一致；合法角色打得出來的最大傷害一定不超過上限。註解只用區塊註解。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ATK_SPEED, COUNTER, FIRE, GEAR, GEAR_HEAVY, LV_CAP, MOVES, RESPAWN_R, PER, RESPAWN_S, SENBA, SHARE_R, SPECIES, TOWN, WARCRY, WEAR, capOf, craneCap, remain } from '../core/rules.mjs'
const repo = process.env.REPO, src = readFileSync(repo + '/map/dev/combat/combat.js', 'utf8'), core = readFileSync(repo + '/js/core.js', 'utf8')
const { V2 } = await import(repo + '/map/dev/game/stats_v2_table.mjs'), { G } = await import(repo + '/map/dev/game/stagger.mjs'), { ALL_SWORDS } = await import(repo + '/map/dev/game/sword_styles.mjs'), S2 = await import(repo + '/map/dev/game/stats_v2.mjs')
const grab = (a, b) => { const i = src.indexOf(a); assert.ok(i >= 0, a); return src.slice(i, src.indexOf(b, i) + b.length) }
const { M1H, SK, MHT, CMOVE } = new Function(grab('const at=(', ';\n') + grab('const M1H={', '};') + grab('const MHT=', ';') + grab('const CMOVE=', ';') + grab('const SK={', '}};') + grab('Object.assign(SK,{\n judge', '}});') + 'const T={};' + grab(' blade:{name', '}});').replace(/^ /, 'Object.assign(SK,{') + 'return {M1H,SK,MHT,CMOVE}')()

test('招式傷害、範圍、段數、冷卻、時間和遊戲相同', () => {
  const eq = (id, A, dur = A.dur) => { const M = MOVES[id]; assert.deepEqual(M.dmg, Array.isArray(A.dmg) ? A.dmg : [A.dmg, A.dmg], id); assert.equal(M.reach, A.range, id); assert.ok(M.t <= Math.max(A.dur, dur) + 1e-9, id + ' 時間不可比遊戲長') }
  M1H.light.forEach((A, i) => eq('a' + i, A, MHT[i][2])); eq('a8', M1H.heavy); eq('a9', M1H.dodge); eq('a10', M1H.a2); eq('a11', M1H.b); eq('a12', M1H.sprint); eq('a14', M1H.back); assert.equal(CMOVE.dmg, 20)
  for (const id of ['cleave', 'dash', 'quake', 'flurry', 'pierce', 'kick', 'judge', 'reap', 'blade', 'fire', 'missile']) { const s = SK[id], M = MOVES[id]; assert.equal(M.dmg[0], s.dmg, id); assert.equal(M.t, s.cast, id); assert.equal(M.n, s.n || 1, id); assert.ok(Math.abs(M.cd - Math.max(1.5, s.cd * 0.72)) < 1e-9, id); assert.ok(M.reach + 1e-9 >= (id === 'fire' ? s.range + s.r : s.range || s.len || s.r), id) }
  const known = Object.keys(SK).filter(k => SK[k].dmg); assert.deepEqual(known.filter(k => !MOVES[k]), [], '遊戲新增了傷害招式，規則表要補')
  assert.match(src, /COMBO_WIN=\.6,CHARGE=\{hold:\.24,min:\.3/); assert.match(src, /PERFECT=\{st:22,counter:3,mul:1\.5/); assert.equal(COUNTER, 1.5); assert.match(src, /fire:\{id:'enFire'.*?dmg:\.15/); assert.equal(FIRE, 1.15); assert.match(src, /warcry:\{.*?mul:1\.25/); assert.match(src, /o\.mul=S\.mul\+\.05\*\(T-1\)/); assert.equal(WARCRY, 1.35)
})
test('野獸生命、防禦、等級、體型、僵直條，以及重生、分享、千羽的數值和遊戲相同', () => {
  for (const sp in SPECIES) {
    const s = SPECIES[sp], t = V2.mobs[sp], line = src.slice(src.search(new RegExp('[ {]' + sp + ":\\{name:'")), src.search(new RegExp('[ {]' + sp + ":\\{name:'")) + 400)
    assert.equal(s.hp, t.hp ?? +line.match(/hp:(\d+)/)[1] * 2, sp); assert.equal(s.def, t.def); assert.equal(s.lv, +line.match(/lv:(\d+)/)[1], sp); assert.ok(Math.abs(s.body - +line.match(/body:([\d.]+)/)[1]) < 1e-9, sp); assert.equal(s.poise, G.species[sp].max)
    const top = Math.max(...G.species[sp].curve.map(x => x[1]), ...(G.species[sp].investmentFloor || []).map(x => x[1])); assert.equal(s.mul, top, sp)
  }
  assert.match(src, /c\.t>\(window\.RC_DEV\?6:18\)/); assert.equal(RESPAWN_S, 18); assert.match(src, /near\(m\.hx,m\.hy,25\)/); assert.equal(RESPAWN_R, 25); assert.match(readFileSync(repo + '/map/mp/mobsync.mjs', 'utf8'), /SHARE_R = 40/); assert.equal(SHARE_R, 40)
  for (const k in PER) assert.equal(PER[k], V2.per[k], '每點能力 ' + k + '：遊戲改了，core/rules.mjs 的 PER 要一起改'); const wall = src.match(/LEASH=\{[^}]*town:(\[\[[^}]*?\]\])/); assert.deepEqual(TOWN, wall ? JSON.parse(wall[1]) : [], '城牆範圍：core/rules.mjs 的 TOWN 要和 combat.js 的 LEASH.town 一樣')
  for (const k in SENBA) assert.equal(SENBA[k], V2.senba[k], k); assert.match(readFileSync(repo + '/js/data08.js', 'utf8'), new RegExp('cap: ' + LV_CAP + ','))
  const tier = Math.max(...['data06', 'data08'].flatMap(f => [...readFileSync(repo + '/js/' + f + '.js', 'utf8').matchAll(/name: '三.', dmg: ([\d.]+), fee/g)].map(m => +m[1]))); assert.ok(Math.abs(GEAR - (1 + tier) * (1 + Math.max(...ALL_SWORDS.map(s => s.base)))) < 1e-9); assert.equal(GEAR_HEAVY, 1.1)
  assert.match(core, /deal: 0\.05, dealMin: 0\.7, dealMax: 1\.15/); assert.match(core, /atkSpeed: Math\.min\(1\.4/); assert.equal(ATK_SPEED, 1.4); for (const [a, d, p] of [[20, 25, 0.1], [195, 10, 0]]) assert.ok(Math.abs(remain(a, d, p) - S2.remain(a, d, p)) < 1e-12)
})
test('一千種合法配點、每一招、每種野獸：正常打出的傷害一律低於上限；上限也不會寬到沒有意義', () => {
  let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, keys = ['str', 'agi', 'acc', 'int', 'luk', 'end'], kind = id => (id === 'fire' || id === 'missile' ? 'magic' : id === 'blade' ? 'ranged' : 'phys'); let near = 0
  for (let n = 0; n < 1000; n++) {
    const lv = 1 + Math.floor(R() * LV_CAP), st = { str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 5 }, main = keys[Math.floor(R() * 6)], second = keys[Math.floor(R() * 6)]; for (let p = 0; p < 10 * (lv - 1); p++) st[R() < 0.7 ? main : R() < 0.7 ? second : keys[Math.floor(R() * 6)]]++
    const eff = { ...st, str: st.str + 3, agi: st.agi + 3, end: st.end + 4 }, d = S2.derive(eff, lv, st)
    for (const sp in SPECIES) { const lvk = Math.min(1.15, Math.max(0.7, 1 - 0.05 * (SPECIES[sp].lv - lv))); assert.ok(S2.craneDamage(d.v2, { armor: SPECIES[sp].def }, lvk) <= craneCap(lv, sp)); for (const id in MOVES) for (const crit of [false, true]) {
      const M = MOVES[id], basic = /^a\d/.test(id), pow = M.dmg[1] * (M.last || 1) * (basic ? FIRE * d.dmgMul : 1.3 * S2.skillPower(id, d, st.end)) * GEAR * (M.heavy ? GEAR_HEAVY : 1) * lvk * S2.dealRatio({ armor: SPECIES[sp].def }, d.v2, kind(id))
      const dmg = Math.max(1, Math.round(pow * (crit ? d.v2.critDmg * COUNTER : 1) * WARCRY)), cap = capOf(id, lv, sp, crit); assert.ok(dmg <= cap, [id, sp, lv, crit, dmg, cap].join()); near = Math.max(near, dmg / cap) } }
  }
  assert.ok(near > 0.85, '最接近上限 ' + near.toFixed(2)); assert.ok(capOf('a0', 1, 'wolf', false) < 45, '一級普攻上限 ' + capOf('a0', 1, 'wolf', false))
})
test('蓄力：蓄多少才能打多少', () => { assert.ok(capOf('a8', 10, 'wolf', false, 0) < capOf('a8', 10, 'wolf', false, 1) * 0.55) })
