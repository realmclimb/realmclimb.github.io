import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { qualityTextures } from '../../render/quality_textures.mjs'

const json = path => JSON.parse(readFileSync(new URL('../../../' + path, import.meta.url)))
const low = json('m/low/index.json')
const packed = json('m/ktx/index.json')
const pack = { url: (path, uri) => path + uri + '?rc83=' + packed[uri] }
const levels = ['low', 'mid', 'high']
const jpegSide = uri => {
  const b = readFileSync(new URL('../../../m/' + uri, import.meta.url))
  for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc3) return Math.min(b.readUInt16BE(i + 5), b.readUInt16BE(i + 7))
}

// 以真實描述和索引配上可控制完成順序的解碼器。三版共用同一個材質貼圖參考。
function fixture(file, start, source = 0) {
  const doc = json(file)
  const uri = doc.images[source].uri
  assert.ok(packed[uri])
  const urls = { low: 'm/' + low[file][source], mid: 'm/' + uri, high: pack.url('m/', uri) }
  const pixels = url => ({
    image: { url, width: url === urls.low ? 1024 : 2048 },
    isCompressedTexture: url === urls.high,
    mipmaps: url === urls.high ? [1, 2] : [],
    generateMipmaps: url !== urls.high,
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
  api.bind({ scene, parser }, 'm/', doc, low[file], start, pack)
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
      assert.equal(map.isCompressedTexture, q === 'high')
      assert.equal(map.generateMipmaps, q !== 'high')
      assert.equal(map.mipmaps.length, q === 'high' ? 2 : 0)
    },
    forget() { api.forget(map) },
  }
}

test('所有半尺寸底色與法線從三檔各自進場，倒序送達與反覆切換都只取缺的兩版', async () => {
  assert.equal(Object.keys(low).length, 22) // v0.20 加了斗笠、提燈、郵差包三件外觀
  for (const key of ['m/SBc.json', 'm/SBn.json']) assert.deepEqual(Object.keys(low[key]), ['0', '1'])
  for (const file of Object.keys(low)) for (const source of Object.keys(low[file])) for (const start of levels) {
    const { uri } = json(file).images[source]
    if (!packed[uri]) { // pack_ktx.py 只壓 1024 以上的貼圖，小的三檔都用原圖或半尺寸圖
      assert.ok(jpegSide(uri) < 1024, uri)
      continue
    }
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
