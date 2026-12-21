// 12-21 製作人規定：正式站不吃任何網址參數，只留 Google 登入跳回來的參數；預覽站、本機照常
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8')
const m = html.match(/<script id="rcParamGate">([\s\S]*?)<\/script>/)
const run = (host, search, hash = '') => {
  let url = null
  const location = { hostname: host, search, pathname: '/', hash }
  const history = { state: null, replaceState: (_s, _t, u) => (url = u) }
  new Function('location', 'history', m[1])(location, history)
  return url
}

test('閘門在 head 的第一個 script，排在所有讀網址參數的程式前面', () => {
  assert.ok(m, '找不到 rcParamGate')
  const head = html.slice(0, html.indexOf('</head>'))
  assert.equal(head.indexOf('<script'), head.indexOf('<script id="rcParamGate">'))
})

test('正式站：試驗、示範、開發參數全部清掉', () => {
  for (const host of ['realmclimb.pages.dev', 'realmclimb.github.io']) {
    assert.equal(run(host, '?skw=v2&hiddendemo&dev&cosmetic=demo&title=demo&stats=v2&anim=v1&bal=1&q=low', '#x'), '/#x')
  }
})

test('正式站：Google 登入跳回來的參數保留，其他照清', () => {
  assert.equal(run('realmclimb.pages.dev', '?code=abc&state=s1&hiddendemo'), '/?code=abc&state=s1')
  assert.equal(run('realmclimb.pages.dev', '?error=access_denied&error_description=x'), '/?error=access_denied&error_description=x')
})

test('預覽站、分支預覽、本機：不動網址', () => {
  for (const host of ['preview.realmclimb.pages.dev', 'claude-int.realmclimb.pages.dev', 'localhost', '127.0.0.1'])
    assert.equal(run(host, '?skw=v2&hiddendemo'), null)
})

test('正式站沒有參數時不動網址', () => {
  assert.equal(run('realmclimb.pages.dev', ''), null)
})

test('正式站即使帶 dev 也在遊戲啟動前清除附魔試映參數', () => {
  for (const host of ['realmclimb.pages.dev', 'realmclimb.github.io']) {
    assert.equal(run(host, '?enchant=demo&dev'), '/')
    assert.equal(run(host, '?state=return&enchant=demo'), '/?state=return')
  }
  assert.equal(run('preview.realmclimb.pages.dev', '?enchant=demo'), null)
})
