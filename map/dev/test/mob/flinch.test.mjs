// 挨打的身體反應：看得出從哪一邊打來、打多重；踩著的腳不滑、腿不急折；位置、招式與計時一點都不能變（霸體不被打斷）。
// 量法：同一段動作跑兩次，一次不挨打、一次挨一刀，兩次相減。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { take, compare, FORCE } from './flinch.mjs'

const NAME = { wolf: '灰狼', boar: '野豬', deer: '野鹿', ibex: '岩羊', lynx: '夜鉤猞', marsh: '沼背獸' }
for (const sp in NAME)
  test(`${NAME[sp]}挨刀：前後左右都往受力方向讓，重擊比輕擊明顯，踩著的腳不滑，不影響招式`, async () => {
    for (const state of ['站著', '追跑', '出招']) {
      const still = await take(sp, { state })
      for (const from of ['front', 'left', 'right', 'back']) {
        const [light, heavy] = [compare(still, await take(sp, { state, from, k: FORCE.輕擊 })), compare(still, await take(sp, { state, from, k: FORCE.重擊 }))]
        for (const r of [light, heavy]) {
          const tag = `${state} ${from}`
          assert.ok(r.胸 > 2.5 && r.頭 > 5, `${tag} 胸只讓 ${r.胸.toFixed(1)}、頭 ${r.頭.toFixed(1)} 公分，看不出來`)
          assert.ok(r.收尾差 < 1, `${tag} 沒有接回原動作，差 ${r.收尾差.toFixed(1)} 公分`)
          assert.ok(r.腳滑 <= Math.max(20, r.腳滑原 + 2), `${tag} 腳滑 ${r.腳滑.toFixed(0)} 毫米，沒挨打時 ${r.腳滑原.toFixed(0)}`)
          assert.ok(r.轉角 <= Math.max(44, r.轉角原 + 1), `${tag} 單格轉 ${r.轉角.toFixed(0)} 度`)
          assert.ok(r.同步, `${tag} 位置或招式計時被改到`)
        }
        assert.ok(heavy.胸 > light.胸 * 1.2 && heavy.頭 > light.頭 * 1.2, `${state} ${from} 輕重差不多：胸 ${light.胸.toFixed(1)}／${heavy.胸.toFixed(1)}`)
      }
    }
  })

// 修前：受擊片段混進來那幾格，貼地的腳一格掃過 9～12 公分，連續三到六格
for (const sp of ['wolf', 'boar', 'deer', 'ibex'])
  test(`${NAME[sp]}硬直：腳換位置要離地，不貼著地拖`, async () => {
    for (const [k, stag] of [[FORCE.輕擊, 0.2], [FORCE.重擊, 0.6]])
      for (const from of ['front', 'left'])
        for (const r of await take(sp, { from, k, stag, frames: 60 }))
          for (const f of r.st === 'stag' ? r.feet : []) assert.ok(!(f.mm > 30 && f.low < 15), `${from} 硬直 ${stag} 第 ${r.i} 格離地 ${Math.round(f.low)} 毫米的腳滑 ${Math.round(f.mm)}`)
  })
