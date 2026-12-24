// node --test dev/test/mob/hug.test.mjs
// 12-24 貼身死角：灰狼左右後貼住三十秒原本 0 招，夜鉤猞最快十秒才一招。拿掉 combat.js 的 closeStep 就會失敗。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compile, loadMap } from './navsim/world.mjs'
import { hug } from './navsim/hug.mjs'

const at = (p) => new URL(p, import.meta.url), map = loadMap(at('navsim/pins.json.gz')), make = compile(readFileSync(at('../../../index.html'), 'utf8'))
const NAME = { wolf: '灰狼', lynx: '夜鉤猞', boar: '野豬', ibex: '岩羊', deer: '野鹿', marsh: '沼背獸' }, SIDE = { 左側: Math.PI / 2, 右側: -Math.PI / 2, 正後方: Math.PI }
for (const sp in NAME)
  test(`${NAME[sp]}：貼在左右側、正後方三十秒照樣出招，首招四秒內；人一直繞著跑也不會一招都沒有`, () => {
    for (const side in SIDE) {
      const least = sp === 'marsh' ? 4 : 5
      for (const seed of [1, 2]) {
        const r = hug(map, make, sp, SIDE[side], { seed }), tag = `${side} 種子 ${seed} 出招 ${r.attacks} 首招 ${r.first.toFixed(1)} 秒`
        assert.ok(r.attacks >= least && r.first <= 4 && r.hits >= least - 1, tag + ` 命中 ${r.hits}`)
      }
      const r = hug(map, make, sp, SIDE[side], { orbit: true })
      assert.ok(r.attacks >= 3, `繞著跑 ${side} 出招 ${r.attacks}`)
      // 後蹬是往後打的，方向要對得到人（原本十五次全部落空）
      if (sp === 'deer') assert.ok(r.hits >= 2, `繞著跑 ${side} 命中 ${r.hits}`)
    }
  })
test('三隻灰狼：貼著其中一隻，整群不散、同時最多一隻退開，每一隻都輪得到', () => {
  for (const seed of [1, 2]) {
    const r = hug(map, make, 'wolf', SIDE.左側, { n: 3, seed })
    assert.ok(r.giving <= 1, `同時 ${r.giving} 隻退`)
    assert.ok(r.away < 7, `最遠離開 ${r.away.toFixed(1)} 公尺`)
    assert.ok(r.attacks >= 8 && Math.min(...r.each) >= 1, `各出招 ${r.each}`)
  }
})
test('退路是牆：改往旁邊讓，不穿牆，還是打得到人', () => {
  for (const sp of ['wolf', 'lynx', 'ibex', 'marsh']) {
    const { W, B, F } = map.caps[sp], back = -Math.max(1, (B + W) / 1.05) * 1.05, ahead = (F + 0.6) * 1.62
    const side = [-1.1, 0, 4, 0.2, Math.PI / 2], rear = [0, back, 3, 0.2, 0], front = [0, ahead, 3, 0.2, 0]
    for (const [name, walls] of Object.entries({ 背後: [rear], 牆角: [side, rear], 三面: [side, rear, front] })) {
      const r = hug(map, make, sp, SIDE.左側, { walls })
      assert.ok(r.attacks >= (sp === 'marsh' ? 3 : 5), `${NAME[sp]} ${name} 出招 ${r.attacks}`)
      assert.equal(r.clip, 0, `${NAME[sp]} ${name} 穿牆 ${r.clip} 格`)
    }
  }
})
test('人走路繞著牠轉（繞行加貼近合計每秒 5.04 公尺）：兩種走法、左右兩側、每秒 30、60、144 格都不會零招', () => {
  // 岩羊原本頭永遠落後九度，站在打得到的地方一直「再對準一點」，六十格率三十秒零招
  // 沼背獸「直減」走法、一百四十四格率：尾巴早就對著人，永遠差七度，等「完全對準」等了十二秒
  for (const line of [false, true]) for (const sp of ['wolf', 'lynx', 'boar', 'ibex', 'marsh']) for (const side of ['左側', '右側']) for (const hz of [30, 60, 144]) {
    const r = hug(map, make, sp, SIDE[side], { orbit: true, cap: 5.04, hz, line })
    // 夜鉤猞：原本兩側各十一招只中一招，一直往同一邊繞就等於全部躲掉
    if (sp === 'lynx') assert.ok(r.hits >= 2, `夜鉤猞 ${side} 每秒 ${hz} 格 命中 ${r.hits}／${r.attacks}`)
    if (sp === 'marsh') assert.ok(r.first < 4, `沼背獸 ${side} 每秒 ${hz} 格 首招 ${r.first.toFixed(1)} 秒`)
    assert.ok(r.attacks >= (sp === 'marsh' ? 4 : 7) && r.gap < 10, `${NAME[sp]} ${line ? '直減' : '斜邊'} ${side} 每秒 ${hz} 格 出招 ${r.attacks}，最久 ${r.gap.toFixed(1)} 秒沒出`)
  }
  // 野鹿會逃：不是一直踢，就是已經跑遠
  for (const line of [false, true]) for (const side of ['左側', '右側']) for (const hz of [30, 60, 144]) {
    const r = hug(map, make, 'deer', SIDE[side], { orbit: true, cap: 5.04, hz, line })
    assert.ok(r.attacks >= 7 || (r.attacks >= 1 && r.away > 15), `野鹿 ${side} 每秒 ${hz} 格 出招 ${r.attacks}，離開 ${r.away.toFixed(1)} 公尺`)
  }
})
test('併入鱷魚之後：鱷魚有自己的退步，不碰共用的計時與退步', () => {
  const src = readFileSync(at('../../combat/combat.js'), 'utf8'), cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)))
  const { closeTick, gives } = new Function('HERO_R', 'motion', 'ang', 'capGap', cut('const GIVE={', 'function closeEnd(') + 'return{closeTick,gives}')(0.36, null, (a) => Math.atan2(Math.sin(a), Math.cos(a)), () => 0)
  const mob = (sp, moves) => ({ sp, X: 0, Y: 0, head: 0, cb: { capW: 0.6, capF: 2, capB: 1, cd: 0, moves, closeT: 0.4 } })
  const croc = mob('croc', { croc_snap: {} }), wolf = mob('wolf', { wolf_snap: {} })
  for (let i = 0; i < 30; i++) for (const m of [croc, wolf]) closeTick(m, { X: 1, Y: 0 }, 1 / 60)
  assert.equal(gives(croc), false)
  assert.equal(croc.cb.closeT, 0.4, '鱷魚的計時被共用那份動到')
  assert.ok(wolf.cb.closeT > 0.8)
  assert.match(src, /&&gives\(m\)&&closeStep\(/)
})
