import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { frameHistory, browser, details, message } from './problem_report.mjs'

test('真實幀率只取最近十秒，最低取最長一幀的倒數，隱藏後重算', () => {
  const h = frameHistory()
  for (let i = 0; i <= 20000; i++) h.frame(i)
  assert.deepEqual(h.read(20000), { seconds:10, average:1000, low:1000 })
  h.frame(20500)
  assert.deepEqual(h.read(20500), { seconds:10, average:950.1, low:2 })
  assert.equal(h.read(31000), null)
  h.clear()
  h.frame(31000)
  assert.equal(h.read(31000), null)
  h.frame(31020)
  assert.equal(h.read(31020).average, 50)
  h.frame(43020)
  assert.deepEqual(h.read(43020), { seconds:10, average:0.1, low:1/12 })
})

test('只列瀏覽器大版本，不複製整串識別資訊', () => {
  assert.equal(browser('Chrome/120.1 Edg/125.123'), 'Edge 125')
  assert.equal(browser('Firefox/133.4'), 'Firefox 133')
  assert.equal(browser('Version/17.2 Safari/601.0'), 'Safari 17')
  assert.equal(browser('private'), '無法辨識')
})

test('遊戲診斷只讀需要的欄位，保留五筆並限制總字數', () => {
  const env = { screen:{width:1920,height:1080}, navigator:{userAgent:'Chrome/120.1 Private'} }
  const row = {
    version:'v0.10', auto:true, tier:'extreme', zone:'梅朵原', x:300, y:200,
    guard:{ active:true, enabled:true, level:2, hz:143.96 },
    online:4, connected:true, quest:{title:'測試', step:1, quest:'01', objective:'目標', dialog:'Private'},
    errors:['Private','甲','乙','丙','丁','戊'], name:'Private',
    gl:{ getExtension(){ throw Error('Private') } },
  }
  const info = details(row, env)
  for (const text of ['v0.10','極限','第 2 級','144 Hz','第 2 步','4 人','甲／乙／丙／丁／戊','瀏覽器未提供'])
    assert.ok(info.includes(text), text)
  assert.doesNotMatch(info, /Private/)
  const note = message('帳號：abc someone@example.com https://example.org/?token=xyz 0912345678', info)
  assert.doesNotMatch(note, /abc|example|xyz|0912/)
  assert.ok(message('字'.repeat(2500), info).length <= 1500)
  assert.match(details({...row, guard:null, quest:null, connected:false},env), /未連線/)
})

test('啟動錯誤只留下分類與白名單來源，丟掉網址、玩家文字與較舊項目', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url),'utf8')
  const code = html.slice(html.indexOf('const rcIssues='),html.indexOf('</script>',html.indexOf('const rcIssues=')))
  const root = 'https://example.org/', listeners = {}
  const issues = runInNewContext(code + '\nrcIssues', {
    window:{}, URL, document:{baseURI:root}, location:{href:root},
    rcAliases:{imports:{'./a.mjs':'./a.mjs?v=123'}}, addEventListener(k,f){listeners[k]=f},
  })
  for (let i=0;i<8;i++) listeners.unhandledrejection({type:'unhandledrejection', reason:Error('private@example.org')})
  listeners.error({ message:'Private is not defined', filename:root+'a.mjs?token=xyz', lineno:92 })
  listeners.error({target:{src:root+'Private.jpg'}})
  assert.equal(issues.length, 5)
  assert.equal(issues[3], '變數未定義 a.mjs 第92行')
  assert.doesNotMatch(issues.join(' '), /Private|@|xyz|example/)
})
