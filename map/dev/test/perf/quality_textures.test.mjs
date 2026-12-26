import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { qualityTextures } from '../../render/quality_textures.mjs'

const json = path => JSON.parse(readFileSync(new URL('../../../' + path, import.meta.url)))
const low = json('m/low/index.json')
const packed = json('m/ktx/index.json')
const pack = { url: (path, uri) => path + uri + '?rc83=' + packed[uri] }
const cosmetics = { 'm/ferry_hat.json': 2, 'm/mail_bag.json': 2, 'm/tide_lamp.json': 3 }
const threeVersions = Object.keys(low).filter(file => !(file in cosmetics))
const levels = ['low', 'mid', 'high']

// 以真實描述和索引配上可控制完成順序的解碼器。三版共用同一個材質貼圖參考。
function fixture(file, start, source = 0) {
  const doc = json(file)
  const uri = doc.images[source].uri
  const compressed = !(file in cosmetics)
  assert.equal(!!packed[uri], compressed)
  const urls = { low: 'm/' + low[file][source], mid: 'm/' + uri, high: compressed ? pack.url('m/', uri) : 'm/' + uri }
  const pixels = url => ({
    image: { url, width: url === urls.low ? 1024 : 2048 },
    isCompressedTexture: compressed && url === urls.high,
    mipmaps: compressed && url === urls.high ? [1, 2] : [],
    generateMipmaps: !compressed || url !== urls.high,
  })
  let quality = start
  const pending = new Map(), calls = []
  const renderer = { renderBufferDirect() {} }
  const loader = { manager: { getHandler: () => ({
    load(url, ok) {
      calls.push(url)
      pending.set(url, () => ok(pixels(url)))
    },
  }) } }
  const api = qualityTextures({}, renderer, loader, null, fn => fn(), () => quality)
  const map = { ...pixels(urls[start]), dispose() {}, flipY: false }
  const slot = source ? 'normalMap' : 'map'
  const material = { [slot]: map }
  const scene = { traverse: fn => fn({ isMesh: true, material }) }
  const parser = { associations: new Map([[map, { index: doc.textures.findIndex(t => t.source === source) }]]) }
  api.bind({ scene, parser }, 'm/', doc, low[file], start, compressed ? pack : null)
  return {
    calls,
    show(q) {
      quality = q
      api.select()
      renderer.renderBufferDirect(null, null, null, material)
    },
    async finish(q) {
      pending.get(urls[q])()
      await new Promise(resolve => setImmediate(resolve))
    },
    check(q) {
      assert.equal(material[slot], map)
      assert.equal(map.flipY, false)
      assert.equal(map.image.url, urls[q])
      assert.equal(map.isCompressedTexture, compressed && q === 'high')
      assert.equal(map.generateMipmaps, !compressed || q !== 'high')
      assert.equal(map.mipmaps.length, compressed && q === 'high' ? 2 : 0)
    },
    forget() { api.forget(map) },
  }
}

test('三版半尺寸底色與法線從三檔各自進場，倒序送達與反覆切換都只取缺的兩版', async () => {
  assert.equal(threeVersions.length, 19)
  for (const key of ['m/SBc.json', 'm/SBn.json']) assert.deepEqual(Object.keys(low[key]), ['0', '1'])
  for (const file of threeVersions) for (const source of Object.keys(low[file])) for (const start of levels) {
    const f = fixture(file, start, Number(source))
    const [a, b] = levels.filter(q => q !== start)
    f.show(a)
    f.show(b)
    f.show(a)
    f.show(b)
    await f.finish(b)
    f.check(b)
    await f.finish(a)
    f.check(b)
    for (let i = 0; i < 100; i++) for (const q of levels) {
      f.show(q)
      f.check(q)
    }
    assert.equal(f.calls.length, 2)
  }
})

test('近模已卸載時，延遲完成的要求不得重裝貼圖', async () => {
  const f = fixture('m/TAc.json', 'low')
  f.show('high')
  f.forget()
  await f.finish('high')
  f.check('low')
})

test('斗笠、郵差包、提燈的七張半尺寸貼圖，中高共用原圖，只補載一次', async () => {
  for (const [file, count] of Object.entries(cosmetics)) {
    assert.equal(Object.keys(low[file]).length, count)
    for (let source = 0; source < count; source++) for (const start of levels) {
      const f = fixture(file, start, source)
      const next = start === 'low' ? 'high' : 'low'
      f.show(next)
      f.show(start)
      f.show(next)
      await f.finish(next)
      for (let i = 0; i < 100; i++) for (const q of levels) {
        f.show(q)
        f.check(q)
      }
      assert.equal(f.calls.length, 1)
    }
  }
})
