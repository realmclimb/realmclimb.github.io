// 分享預覽：貼到通訊軟體、社群時抓得到標題、說明和正確尺寸的圖。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const root = new URL('../../../', import.meta.url)
const head = readFileSync(new URL('index.html', root), 'utf8').split('</head>')[0].replace(/<!--[\s\S]*?-->/g, '')
const meta = (k) => head.match(new RegExp(`<meta (?:property|name)="${k}" content="([^"]+)"`))?.[1]
// 讀 JPEG 的影格標頭取得實際尺寸
function size(b) {
  for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]
}
test('分享標記齊全，圖片存在而且是 1200×630', () => {
  for (const k of ['description', 'og:title', 'og:description', 'og:image', 'twitter:title', 'twitter:description', 'twitter:image']) assert.ok(meta(k), k)
  assert.equal(meta('twitter:card'), 'summary_large_image')
  assert.equal(meta('og:url'), 'https://realmclimb.pages.dev/')
  assert.equal(meta('og:image'), meta('twitter:image'))
  const jpg = readFileSync(new URL(meta('og:image').replace('https://realmclimb.pages.dev/', ''), root))
  assert.deepEqual(size(jpg), [1200, 630])
  assert.deepEqual([meta('og:image:width'), meta('og:image:height')], ['1200', '630'])
  assert.ok(jpg.length < 300000)
  for (const [, href] of head.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*href="([^"]+)"/g)) assert.ok(readFileSync(new URL(href, root)).length > 1000, href)
  assert.match(head, /<link rel="icon"/)
})
