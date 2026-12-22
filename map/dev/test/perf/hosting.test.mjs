// 用發行頁裡實際的轉址與產生網址程式。Pages 規則只用這份網站需要的子集。
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { deliveryURL } from '../../render/model_cache.mjs'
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
  return runInNewContext(code + ';({aliases:JSON.parse(rcMap.textContent).imports,rcVersioned,rcMusicVersions})', {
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
