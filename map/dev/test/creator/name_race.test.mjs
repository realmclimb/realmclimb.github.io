// 直接執行創角頁的名字與確認流程，控制連線和拍照完成的順序。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

const src = readFileSync(new URL('../../game/creator_ui.mjs', import.meta.url), 'utf8')
const body = src.slice(src.indexOf('let askT'), src.indexOf('  // 最後確認'))
function panel(checkName, picture = async () => '') {
  let shown = 0
  const noop = () => {}
  const el = {
    name: { value: '晴川', focus: noop, addEventListener: noop, classList: { toggle: noop } },
    tag: {}, msg: { replaceChildren: noop }, sureN: {}, sureP: {},
    sure: { showModal() { shown++ } }, sNo: { focus: noop },
  }
  const build = new Function('el','host','picture', `
    let page=6, NAME=6, S={sex:'f'}, goal={}, part='full'
    const judgeName=()=>[true], settle=async()=>{}, shot=()=>{}
    ${body}
    return {enter,check}
  `)
  return { ...build(el, { checkName }, picture), el, count: () => shown }
}

test('按下進入後立刻改名，取消前一次查詢仍可再按進入', async () => {
  const p = panel(async () => ({ state: 'off' }))
  const first = p.enter()
  p.el.name.value = '晴星'
  await p.check(true)
  await Promise.race([first, wait(30)])
  await p.enter()
  assert.equal(p.count(), 1)
  assert.equal(p.el.sureN.textContent, '晴星')
})

test('拍確認照途中改名，不能拿舊名字的確認框送出新名字', async () => {
  let release, started
  const taking = new Promise(ok => { started = ok })
  const p = panel(async () => ({ state: 'free' }), () => new Promise(ok => { release = ok; started() }))
  const first = p.enter()
  await taking
  p.el.name.value = '晴星'
  await p.check(true)
  release('照片')
  await first
  assert.equal(p.count(), 0)
})
