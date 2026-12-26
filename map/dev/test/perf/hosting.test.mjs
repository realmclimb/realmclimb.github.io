// 用發行頁裡實際的轉址與產生網址程式。Pages 規則只用這份網站需要的子集。
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { deliveryURL, modelCache } from '../../render/model_cache.mjs'
const root = new URL('../../../', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const html = read('index.html')
const github = 'realmclimb.github.io',
  pages = 'realmclimb.pages.dev'
const headers = read('_headers')
const rewrite = read('_redirects').trim().split('\n')
const rules = [...headers.matchAll(/^\/([^\n]*)\n +Cache-Control: (.*)$/gm)].map(([, path, policy]) => [
  new RegExp('^/' + path.replaceAll('.', '\\.').replace(':hash', '[^/]+').replace('*', '.*') + '$'),
  policy,
])
function policy(path) {
  const hit = rules.filter(([re]) => re.test(path))
  assert.ok(hit.length < 2, path)
  return hit[0]?.[1] || ''
}
function bootstrap(hostname) {
  const map = html.match(/<script type="importmap">(.*?)<\/script>/)[1]
  const code = html.split('</template>')[1].split('<script>')[1].split('</script>')[0]
  const document = {
    getElementById: () => ({ content: { firstElementChild: { textContent: map } } }),
    createElement: () => ({}),
    head: { append() {} },
  }
  return runInNewContext(code + ';({aliases:JSON.parse(rcMap.textContent).imports,rcVersioned,rcMusicVersions,rcSkillFiles})', {
    location: { hostname },
    document,
  })
}
test('首頁、更新紀錄不保存，網站所有實體路徑均未收到長快取', () => {
  for (const p of ['/', '/index.html', '/version.json', '/CHANGELOG.md']) assert.equal(policy(p), 'no-store')
  const raw = execFileSync('git', ['ls-files', '-z', 'map', 'js', 'assets'], {
    cwd: new URL('../', root),
    encoding: 'utf8',
  })
  for (const f of raw.split('\0'))
    if (f && !/^map\/dev\/(docs|out|test)\//.test(f)) {
      const p = '/' + f.replace(/^map\//, '')
      assert.doesNotMatch(policy(p), /immutable|max-age=[1-9]/, p)
    }
})
test('技能音效逐檔核對版本章、Pages 改寫和快取，舊站仍用查詢版', () => {
  const cf = bootstrap(pages), old = bootstrap(github)
  assert.ok(Object.keys(cf.rcSkillFiles).length)
  for (const [key, hash] of Object.entries(cf.rcSkillFiles)) {
    const file = 'sfx/' + key + '.mp3'
    const bytes = readFileSync(new URL(file, root))
    assert.equal(hash, createHash('sha256').update(bytes).digest('hex').slice(0, 10), file)
    const src = file + '?v=' + hash
    const path = '/' + cf.rcVersioned(src)
    assert.equal(old.rcVersioned(src), src)
    assert.equal(path, '/sfx/rcv-' + hash + '~' + key + '.mp3')
    assert.ok(rewrite.includes('/sfx/rcv-:hash~* /sfx/:splat 200'), path)
    assert.match(policy(path), /immutable/)
  }
})

test('新站模組維持相同目錄與內容章，舊站沿用查詢版。未蓋章的網址原樣保留', () => {
  const cf = bootstrap(pages),
    old = bootstrap(github)
  for (const [key, path] of Object.entries(cf.aliases)) {
    const orig = old.aliases[key]
    const [, hash] = orig.split('?v=')
    assert.match(hash, /^[a-f0-9]{10}$/)
    assert.equal(path.replace('rcv-' + hash + '~', ''), key)
    const url = new URL(path, 'https://' + pages + '/')
    const dir = new URL('.', url).pathname
    assert.ok(rewrite.includes(dir + 'rcv-:hash~* ' + dir + ':splat 200'), path)
    assert.match(policy(url.pathname), /immutable/)
  }
  for (const path of ['sfx/a.mp3', 'cc/base_m.bin', 'ui/title.jpg', 'a.js?v=old', 'CHANGELOG.md'])
    assert.equal(cf.rcVersioned(path), path)
  for (const [path, hash] of Object.entries(cf.rcMusicVersions)) {
    assert.equal(
      hash,
      createHash('sha256')
        .update(readFileSync(new URL(path, root)))
        .digest('hex')
        .slice(0, 16),
    )
    assert.equal(old.rcVersioned(path), path)
    assert.equal(cf.rcVersioned(path), '_rc/' + hash + '/' + path)
    assert.ok(rewrite.includes('/_rc/:hash/bgm/* /bgm/:splat 200'))
  }
})
// 帶章的網址要有轉址規則，少了會回首頁的 html（12-27 創角圖卡全空白就是這樣）。掃全部會上線的原始碼，不列舉已知資料夾
test('每一個用 assetPath／rcVersioned 取的檔，所在資料夾都有轉址與快取規則', () => {
  const files = execFileSync('git', ['ls-files', '-z', 'map', 'js'], { cwd: new URL('../', root), encoding: 'utf8' }).split('\0')
    .filter((f) => /\.(html|css|js|mjs)$/.test(f) && !/\.test\.mjs$|^map\/dev\/(test|docs|out|creator|social|weapons|arsenal19|assets_src)\//.test(f))
  const cf = bootstrap(pages), dirs = new Map(), blind = []
  const source = (f) => { try { return readFileSync(new URL('../' + f, root), 'utf8') } catch { return execFileSync('git', ['show', ':' + f], { cwd: new URL('../', root), encoding: 'utf8', maxBuffer: 1e8 }) } }   // 工作樹可能只取出一部分
  const note = (url, from) => dirs.set(new URL('.', new URL(url, new URL(from, 'https://' + pages + '/'))).pathname, from)
  for (const f of files) {
    const at = '/' + f.replace(/^map\//, ''), src = source(f), here = f === 'map/index.html' || f === 'map/dev/combat/combat.js' ? '/' : at   // 戰鬥原始碼是貼進首頁跑的
    for (const m of src.matchAll(/\b(?:assetPath|rcVersioned)\(\s*([^)]*)/g)) {
      const before = src.slice(src.lastIndexOf('\n', m.index) + 1, m.index), arg = m[1].trim()
      if (/^\s*(\/\/|\*)/.test(before) || /function\s+$|=>\s*\(?$|\?\s*globalThis\.$/.test(before) || !arg) continue
      const lit = /^(['"`])([^'"`$]*)/.exec(arg)
      if (lit && lit[2].includes('/')) note(lit[2], here)
      else blind.push([f, arg, at])
    }
  }
  // 引數是變數的：網址寫在別的地方，把那個地方的每一個帶章網址都列進來。這裡沒登記的新寫法直接失敗，逼人說明網址從哪來
  const listed = (path) => [...read(path).matchAll(/["'(]((?:\.{1,2}\/)*[\w/.-]+)\?v=[a-f0-9]{10}/g)].map((m) => m[1])
  const from = {
    'map/index.html rcAliases.imports[key]': () => Object.keys(cf.aliases).map((k) => [k, '/']),
    'map/index.html e.name': () => [['/ui/orb_frame.png', '/'], ['/dev/fx/presets.json', '/']],
    "map/index.html el.getAttribute('href'": () => [...html.matchAll(/<link[^>]+href="(\.\/[^"?]+)\?v=/g)].map((m) => [m[1], '/']),
    "map/index.html source.getAttribute('src'": () => [...html.matchAll(/<script src="([^"?:]+)\?v=/g)].map((m) => [m[1], '/']),
    'map/dev/game/creator_ui.mjs q.file': () => listed('dev/game/creator_cards.mjs').map((u) => [u, '/dev/game/creator_cards.mjs']),
  }
  for (const [f, arg] of blind) {
    const get = from[f + ' ' + arg]
    assert.ok(get, `${f} 的 assetPath(${arg}) 看不出網址在哪個資料夾，請在這個測試登記來源`)
    const urls = get(); assert.ok(urls.length, f + ' ' + arg)
    for (const [u, base] of urls) note(u, base)
  }
  assert.ok(dirs.size >= 10, [...dirs.keys()].join())
  for (const [dir, by] of dirs) {
    if (dir === '/bgm/') continue   // 配樂走 /_rc/，另一個測試管
    assert.ok(rewrite.includes(dir + 'rcv-:hash~* ' + dir + ':splat 200'), `_redirects 少了 ${dir}（${by} 用到）`)
    assert.match(policy(dir + 'rcv-0123456789~x.bin'), /immutable/, `_headers 少了 ${dir}（${by} 用到）`)
  }
})
test('模型逐檔對應站內改寫路徑，版本不同不共用，舊站不走新路徑', () => {
  const base = new URL('https://' + pages + '/')
  for (const [path, hash] of Object.entries(JSON.parse(read('dev/render/model_versions.json')))) {
    const d = path.split('/')[0]
    assert.ok(rewrite.includes('/_rc/:hash/' + d + '/* /' + d + '/:splat 200'))
    const url = deliveryURL(base, path, hash)
    assert.equal(url, base.href + '_rc/' + hash + '/' + path)
    assert.match(policy(new URL(url).pathname), /immutable/)
    assert.equal(
      deliveryURL(new URL('https://' + github + '/'), path, hash),
      'https://' + github + '/' + path + '?v=' + hash,
    )
  }
})
test('核心程式都在自己站上：外部網站被擋也能開始遊戲，檔案和 npm three@0.128.0 相同', () => {
  const block = html.match(/<template id="libraries">([\s\S]*?)<\/template>/)[1]
  const src = [...block.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
  assert.ok(src.length >= 6)
  for (const s of src) assert.doesNotMatch(s, /^(https?:)?\/\//, s)
  const sums = {
    'three.min.js': '9274bbcec8d96168626c732b5d31c775aa8cfb7eaa0599bec0c175908a2c1ce2',
    'GLTFLoader.js': '5c15967ba830918a9caea6338712c994c354bccd4edc4569bde411c3ec06a3e6',
    'SkeletonUtils.js': 'cc2e2e1a3183ab55169d185565f86f43f80c6dfafe73610d991e741ea990ac1a',
  }
  const dir = 'vendor/three-0.128.0/'
  assert.deepEqual(src.slice(0, 3).map((s) => s.split('?')[0]), Object.keys(sums).map((f) => dir + f), '執行順序不能變')
  for (const [f, sum] of Object.entries(sums)) {
    const body = readFileSync(new URL(dir + f, root))
    assert.equal(createHash('sha256').update(body).digest('hex'), sum, f)
    const url = src.find((s) => s.startsWith(dir + f))
    assert.ok(url.endsWith('?v=' + createHash('sha256').update(body).digest('hex').slice(0, 10)), url)
    const path = '/' + bootstrap(pages).rcVersioned(url)
    assert.match(path, /\/rcv-[a-f0-9]{10}~/)
    assert.match(policy(path), /immutable/)
  }
  assert.ok(rewrite.includes('/' + dir + 'rcv-:hash~* /' + dir + ':splat 200'))
  assert.match(read(dir + 'LICENSE'), /MIT License/i)
})

test('頁面與程式裡每一個十碼版本章都等於檔案內容的 sha256，開頁核對才不會誤判', () => {
  const files = execFileSync('git', ['ls-files', '-z', 'map/index.html', 'map/dev/game', 'map/dev/render', 'map/dev/combat', 'map/dev/fx', 'map/mp', 'js'], { cwd: new URL('../', root), encoding: 'utf8' })
    .split('\0').filter((f) => /\.(html|css|js|mjs)$/.test(f) && !/\.test\.mjs$/.test(f))
  let n = 0
  for (const f of files) {
    const at = new URL('../' + f, root)
    for (const [, path, tag] of readFileSync(at, 'utf8').matchAll(/([\w.\/~-]+\.\w+)\?v=([a-f0-9]{10})\b/g)) {
      const body = [new URL(path, at), new URL(path, root)].map((u) => { try { return readFileSync(u) } catch { return null } }).find(Boolean)
      assert.ok(body, f + ' → ' + path)
      assert.equal(tag, createHash('sha256').update(body).digest('hex').slice(0, 10), f + ' → ' + path)
      n++
    }
  }
  assert.ok(n > 150, String(n))
})

// 一個瀏覽器：HTTP 快取依網址存一年，節點可能還在回舊部署的內容。reload() 之後快取和 sessionStorage 都留著。
const sha10 = (s) => createHash('sha256').update(s).digest('hex').slice(0, 10)
function player({ files, edge = () => null, load = 'title' }) {
  const w = { http: new Map(), session: new Map(), net: 0, reloads: 0, stale: 0, waited: 0, edge, load }
  const code = html.match(/<script id="rcHeal">([\s\S]*?)<\/script>/)[1]
  const fetch = async (u, { cache, signal } = {}) => {
    w.calls = (w.calls || 0) + 1
    if (w.hang?.(u, cache)) return new Promise((_, no) => signal?.addEventListener('abort', () => no(new Error('abort'))))
    if (cache !== 'reload' && w.http.has(u)) return new Response(w.http.get(u))
    w.net++
    const name = u.replace(/rcv-[a-f0-9]{10}~/, '').replace('https://realmclimb.pages.dev/', '')
    const body = w.edge(name, w.net) ?? files[name]
    w.http.set(u, body)
    return new Response(body)
  }
  w.open = async () => {   // 開一次頁：先照常載入每個檔，再跑核對
    const urls = Object.keys(files).map((n) => 'https://realmclimb.pages.dev/' + n.replace(/([^/]+)$/, 'rcv-' + sha10(files[n]) + '~$1'))
    w.net = 0
    for (const u of urls) await fetch(u, { cache: 'default' })
    w.loadNet = w.net
    let observe, reloaded = false, clock = 0, timers = []   // 時鐘只在沒有別的事可做時往前跳到下一個計時器
    const run = runInNewContext(code + ';rcHeal', {
      rcPages: true, rcVersioned: bootstrap(pages).rcVersioned, URL, Response, Promise, crypto: globalThis.crypto, Uint8Array, Array, fetch,
      setTimeout: (f, ms) => { const t = { f, at: clock + (ms || 0) }; timers.push(t); return t }, clearTimeout: (t) => { timers = timers.filter((x) => x !== t) }, AbortController, requestIdleCallback: (f) => setImmediate(f),
      PerformanceObserver: class { constructor(cb) { observe = cb } observe() {} },
      sessionStorage: { getItem: (k) => w.session.get(k) ?? null, setItem: (k, v) => w.session.set(k, v) },
      document: { body: { classList: { contains: () => false } }, getElementById: () => (w.load === 'title' ? { classList: { contains: () => false } } : null) },
      location: { href: 'https://realmclimb.pages.dev/', reload: () => { w.reloads++; reloaded = true } }, CustomEvent: class {},
      dispatchEvent: () => { w.stale++ }, console: { warn() {} },
    })
    const plain = ['dev/game/hud2.css', 'fonts/rc_maphand.woff2', 'ui/title.jpg'].map((f) => 'https://realmclimb.pages.dev/' + f + '?v=0123456789')
    observe({ getEntries: () => [...urls, ...plain, ...urls].map((name) => ({ name })) })
    let over = false, quiet = 0
    run.idle().then(() => { over = true })
    while (!over && !reloaded) {
      await new Promise((ok) => setTimeout(ok, 4))
      if (over || reloaded || !timers.length) continue
      if (w.calls !== w.seen) { w.seen = w.calls; quiet = 0 }
      if (++quiet < 6) continue
      quiet = 0; timers.sort((a, b) => a.at - b.at); const t = timers.shift(); clock = Math.max(clock, t.at); t.f()
    }
    w.waited = clock
    w.extra = w.net - w.loadNet
    return reloaded
  }
  w.content = (n) => w.http.get('https://realmclimb.pages.dev/' + n.replace(/([^/]+)$/, 'rcv-' + sha10(files[n]) + '~$1'))
  return w
}
const FILES = { 'dev/game/weather.mjs': '新天氣', 'mp/mp.js': '新多人', 'ui/skills.png': '圖' }
test('第一次進站、回訪：核對不多發任何請求，也不重新整理', async () => {
  const w = player({ files: FILES })
  assert.equal(await w.open(), false)
  assert.deepEqual([w.loadNet, w.extra, w.reloads, w.waited], [3, 0, 0, 0])
  await w.open()
  assert.deepEqual([w.loadNet, w.extra, w.reloads, w.waited], [0, 0, 0, 0])
})
test('剛部署、節點回舊檔：只重抓那一個，換好後重新整理一次，之後就是新內容', async () => {
  let old = true
  const w = player({ files: FILES, edge: (n) => (n === 'dev/game/weather.mjs' && old ? '舊天氣' : null) })
  // 開頁那次拿到舊的，核對時節點已更新
  const first = w.edge
  w.edge = (n, k) => { const v = first(n, k); if (n === 'dev/game/weather.mjs') old = false; return v }
  assert.equal(await w.open(), true)
  assert.deepEqual([w.extra, w.reloads, w.content('dev/game/weather.mjs')], [1, 1, '新天氣'])
  assert.equal(await w.open(), false)
  assert.deepEqual([w.loadNet, w.extra, w.reloads], [0, 0, 1])
})
test('之前就存壞的一年快取，下次開頁自己痊癒', async () => {
  const w = player({ files: FILES })
  await w.open()
  w.http.set([...w.http.keys()][1], '上一版'); w.session.clear()
  assert.equal(await w.open(), true)
  assert.equal(w.content('mp/mp.js'), '新多人'); assert.equal(await w.open(), false)
})
test('節點一直是舊的：沒修好就不重新整理，也不用掉那一次機會；重抓次數有上限；等節點換新的那次才重整', async () => {
  let old = true
  const w = player({ files: FILES, edge: (n) => (n === 'mp/mp.js' && old ? '舊多人' : null) })
  for (let i = 0; i < 3; i++) { await w.open(); assert.ok(w.extra <= 10, String(w.extra)) }
  assert.deepEqual([w.reloads, w.stale, w.session.size], [0, 0, 0])
  old = false
  assert.equal(await w.open(), true); assert.equal(w.reloads, 1)
  assert.equal(await w.open(), false); assert.equal(w.reloads, 1)
})
test('同一個分頁只重整一次：之後再壞再修好，改用新版提示', async () => {
  const w = player({ files: FILES })
  await w.open()
  const spoil = () => w.http.set([...w.http.keys()][1], '上一版')
  spoil(); assert.equal(await w.open(), true)
  spoil(); assert.equal(await w.open(), false); assert.deepEqual([w.reloads, w.stale], [1, 1])
})
test('一個請求懸住：八秒放棄那一個，其他檔照樣核對、修好、重整', async () => {
  const w = player({ files: FILES })
  await w.open()
  w.http.set([...w.http.keys()][1], '上一版')
  w.hang = (u, cache) => u.includes('weather') && cache === 'force-cache'
  assert.equal(await w.open(), true)
  assert.equal(w.content('mp/mp.js'), '新多人'); assert.ok(w.waited <= 9000, String(w.waited))
})
test('重抓時懸住：限時後再試，還是修得好', async () => {
  const w = player({ files: FILES })
  await w.open()
  w.http.set([...w.http.keys()][1], '上一版')
  let n = 0
  w.hang = (u, cache) => cache === 'reload' && n++ < 2
  assert.equal(await w.open(), true); assert.equal(w.content('mp/mp.js'), '新多人')
})
test('已經在遊戲裡：不打斷，快取換好，改用新版提示請玩家自己重整', async () => {
  let k = 0
  const w = player({ files: FILES, load: 'game', edge: (n) => (n === 'mp/mp.js' && !k++ ? '舊多人' : null) })
  assert.equal(await w.open(), false)
  assert.deepEqual([w.reloads, w.stale, w.content('mp/mp.js')], [0, 1, '新多人'])
})
test('模型：新網址拿到舊內容時，寫進長期快取前核對並改抓正確的；仍不對就不存', async (t) => {
  const path = 'm/A07.json', data = Buffer.from('{"新":1}'), stale = Buffer.from('{"舊":1}')
  const versions = { [path]: createHash('sha256').update(data).digest('hex').slice(0, 16) }
  const put = new Map(), modes = []
  let healed = true
  globalThis.caches = { open: async () => ({ keys: async () => [], match: async (u) => put.get(u)?.clone(), put: async (u, r) => { put.set(u, r) }, delete: async () => true }) }
  t.after(() => { delete globalThis.caches })
  t.mock.method(globalThis, 'fetch', async (u, o) => { modes.push(o.cache); return new Response(o.cache === 'reload' && healed ? data : stale) })
  const text = async () => (await (await modelCache(versions)).request(path)).text()
  const settle = () => new Promise((r) => setTimeout(r, 20))
  // 遠景先用手上這份，不擋畫面；背景重抓仍是舊的，不存
  healed = false
  assert.equal(await text(), stale.toString()); await settle(); assert.equal(put.size, 0)
  // 背景抓到正確的才存，下一次直接用新的、不再發請求
  healed = true
  assert.equal(await text(), stale.toString()); await settle(); assert.equal(put.size, 1)
  const n = modes.length
  assert.equal(await text(), data.toString()); assert.equal(modes.length, n)
})
test('模型：遠景拿到舊內容、背景重抓又失敗（404 或斷線），手上可用的那份不會丟', async (t) => {
  const path = 'm/A07.json', stale = Buffer.from('{"舊":1}'), versions = { [path]: '0'.repeat(16) }, put = new Map()
  globalThis.caches = { open: async () => ({ keys: async () => [], match: async () => undefined, put: async (u, r) => { put.set(u, r) }, delete: async () => true }) }
  t.after(() => { delete globalThis.caches })
  for (const bad of [() => new Response('沒有', { status: 404 }), () => { throw new TypeError('斷線') }]) {
    t.mock.method(globalThis, 'fetch', async (u, o) => o.cache === 'reload' ? bad() : new Response(stale))
    assert.equal(await (await (await modelCache(versions)).request(path)).text(), stale.toString())
    await new Promise((r) => setTimeout(r, 30)); assert.equal(put.size, 0)
  }
})
test('會轉址的檔只有開頁核對認得的那兩個；多一條轉址就要一起加進去', () => {
  const moved = rewrite.filter((l) => / 302$/.test(l) && !l.startsWith('#')).map((l) => l.split(' ')[0].slice(1)).sort()
  const known = html.match(/<script id="rcHeal">[\s\S]*?<\/script>/)[0].match(/\\\/\((ui[^)]*)\)/)[1].replaceAll('\\', '').split('|').sort()
  assert.deepEqual(known, moved)
})

test('雲端恢復的提醒：只有一次機會，任何視窗、對話、過場、戰鬥或別的提示在畫面上都先等，關掉後才顯示', () => {
  const src = html.match(/function tipBusy\(\)[^\n]*\n/)[0] + html.match(/addEventListener\('rc:entry-back',[^\n]*\n/)[0]
  const w = { entered: true, CCMODE: null, RC_MODAL: false, mmBig: false, panel: false, dialog: false, talk: 0, cine: 9, dead: false, fight: false, now: '', q: [] }
  const shown = []; let tick = null
  new Function('w', 'shown', 'setInterval', 'clearInterval', 'addEventListener', `with(new Proxy(w,{has:(o,k)=>['entered','CCMODE','mmBig','window','chP','document','TALKC','CINE','CB','inCombat','toastNow','toastQ','toast'].includes(k),get:(o,k)=>({window:{RC_MODAL:o.RC_MODAL},chP:{hidden:!o.panel},document:{querySelector:()=>o.dialog?{}:null},TALKC:{k:o.talk},CINE:{t:o.cine,dur:9},CB:{dead:o.dead},inCombat:()=>o.fight,toastNow:o.now,toastQ:o.q,toast:t=>shown.push(t)})[k]??o[k]})){${src}}`)(w, shown, (f) => { tick = f; return 1 }, () => { tick = null }, (type, f) => f())
  for (const [k, busy, free] of [['entered', false, true], ['CCMODE', {}, null], ['RC_MODAL', true, false], ['mmBig', true, false], ['panel', true, false], ['dialog', true, false], ['talk', 1, 0], ['cine', 3, 9], ['dead', true, false], ['fight', true, false], ['now', '別的提示', ''], ['q', ['排隊'], []]]) {
    w[k] = busy; tick(); assert.equal(shown.length, 0, k + ' 時不該提醒'); w[k] = free
  }
  tick(); assert.equal(shown.length, 1); assert.equal(tick, null)
})
