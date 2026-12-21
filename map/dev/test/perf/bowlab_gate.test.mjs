// 12-21 弓箭動作檢視（?bowlab）不能影響正式遊戲：沒開參數不載入任何弓的模組與資料，正式網域連參數都留不住。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MAP = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const html = readFileSync(join(MAP, 'index.html'), 'utf8')
const BOW = /bow_lab|hero_bow/
const GATE = "if(new URLSearchParams(location.search).has('bowlab')){"

// index.html 去掉 importmap（只是網址對照，不會下載）後，每一處提到弓模組的地方
function bowLines() {
  const body = html.replace(/<script type="importmap">.*?<\/script>/s, '')
  return body.split('\n').filter((l) => BOW.test(l) && !/^\s*\/\//.test(l))
}

test('index.html 只有一處載入弓的模組，而且包在 ?bowlab 判斷裡、載入後直接 return 不進遊戲', () => {
  const lines = bowLines()
  assert.equal(lines.length, 1, '弓的模組出現在：\n' + lines.join('\n'))
  const line = lines[0].trim()
  assert.ok(line.startsWith(GATE), '載入弓模組的那一行沒有先判斷 ?bowlab：' + line)
  assert.match(line, /return import\('\.\/dev\/animation\/bow_lab\.mjs'\)/)
  assert.ok(line.indexOf('startRealm') < 0)
  // 判斷要在 startRealm 之前（開了參數就不進遊戲）
  const at = html.indexOf(GATE), start = html.indexOf('startRealm(trial,motion)')
  assert.ok(at > 0 && start > at, '?bowlab 判斷要在 startRealm 之前')
})

test('照實跑開機那一行：沒開參數不呼叫 import、繼續進遊戲；開了才載入檢視工具', async () => {
  const line = bowLines()[0].trim()
  // 把動態 import 換成記錄用的假函式，其他照原文執行
  const run = new Function('location', 'scripts', 'bootScript', 'bootTimer', 'clearTimeout', '__imp', 'window',
    `return (async () => { ${line.replace(/\bimport\(/g, '__imp(')}; return 'game' })()`)
  for (const [search, want] of [['', 'game'], ['?go&q=low', 'game'], ['?bowlab', 'lab'], ['?go&bowlab=1', 'lab']]) {
    const loaded = []
    const r = await run({ search }, [1, 2], async () => {}, 0, () => {}, async (u) => { loaded.push(u); return { bowLab: () => 'lab' } }, {})
    assert.equal(r, want, `網址參數「${search}」`)
    assert.deepEqual(loaded, want === 'lab' ? ['./dev/animation/bow_lab.mjs'] : [], `網址參數「${search}」載入了 ${loaded}`)
  }
})

test('正式網域的參數閘門會在任何程式之前把 ?bowlab 清掉', () => {
  const m = /<script id="rcParamGate">([\s\S]*?)<\/script>/.exec(html)
  assert.ok(m, '找不到 rcParamGate')
  assert.ok(html.indexOf(m[0]) < html.indexOf('<script', html.indexOf('rcParamGate') + 20), 'rcParamGate 不是第一支腳本')
  for (const [host, kept] of [['realmclimb.pages.dev', false], ['realmclimb.github.io', false], ['127.0.0.1', true], ['claude-bow.realmclimb.pages.dev', true]]) {
    let url = '/map/index.html?bowlab&go'
    const history = { state: null, replaceState: (_s, _t, u) => { url = u } }
    new Function('location', 'history', 'URLSearchParams', m[1])({ hostname: host, search: '?bowlab&go', pathname: '/map/index.html', hash: '' }, history, URLSearchParams)
    assert.equal(/bowlab/.test(url), kept, `${host} 之後網址是 ${url}`)
  }
})

test('遊戲會載入的模組（index.html、戰鬥區塊的 import 及其靜態依賴）都不碰弓的模組', () => {
  const seen = new Set()
  const walk = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    const src = readFileSync(file, 'utf8')
    if (file !== join(MAP, 'index.html')) assert.ok(!BOW.test(src), `${relative(MAP, file)} 提到弓的模組`)
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^'"\n]*?from\s*['"](\.[^'"]+)['"]|import\s*\(\s*['"](\.[^'"]+?)['"]\s*\)/g)) {
      const target = resolve(dirname(file), (m[1] || m[2]).split('?')[0])
      if (/bow_lab\.mjs$/.test(target)) continue   // 唯一允許的入口，上面已驗證包在 ?bowlab 裡
      if (/\.m?js$/.test(target)) {
        try { statSync(target) } catch { continue }
        walk(target)
      }
    }
  }
  walk(join(MAP, 'index.html'))
  walk(join(MAP, 'dev/combat/combat.js'))
  assert.ok(seen.size > 40, `只走到 ${seen.size} 個模組，搜尋可能壞了`)
  for (const f of seen) assert.ok(!/hero_bow|bow_lab/.test(f), `遊戲會載入 ${relative(MAP, f)}`)
})

test('除了檢視工具與它自己的測試，沒有其他程式碼讀 c/hero_bow.json 或弓的模組', () => {
  const allow = new Set(['dev/animation/bow_lab.mjs', 'dev/animation/hero_bow.mjs', 'dev/game/hero_bow.test.mjs', 'dev/test/perf/bowlab_gate.test.mjs', 'index.html'])
  const hits = []
  const scan = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name), rel = relative(MAP, p)
      if (/^(m|bgm|g|c|cc|tex|ui|fonts|sfx|node_modules)(\/|$)|^dev\/(assets_src|docs|out)(\/|$)/.test(rel)) continue
      let st
      try { st = statSync(p) } catch { continue }
      if (st.isDirectory()) scan(p)
      else if (/\.(m?js|html)$/.test(name) && !allow.has(rel) && /hero_bow|bow_lab|bowlab/.test(readFileSync(p, 'utf8'))) hits.push(rel)
    }
  }
  scan(MAP)
  assert.deepEqual(hits, [])
})
