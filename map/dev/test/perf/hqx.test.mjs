import { unpack } from '../t183/unpack.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createNear, decodeNear } from '../../render/hqx.mjs'
import { mirrorShader, riverMirror } from '../../render/river_mirror.mjs'

const names = ['TAc', 'FRc', 'SBc', 'HTc', 'A08n', 'A09n', 'A21An', 'A21Bn', 'A21Cn']
const read = (path) => readFileSync(new URL('../../../' + path, import.meta.url))
const json = (path) => JSON.parse(read(path))

test('九款原稿的兩個層級都有獨立索引、相同貼圖與正確的量化座標', async () => {
  const stamps = json('dev/render/model_versions.json')
  for (const name of names) {
    const high = json('m/hq/' + name + '.json')
    const count = high.accessors[high.meshes[0].primitives[0].indices].count
    const p = high.accessors[high.meshes[0].primitives[0].attributes.POSITION]
    for (const [suffix, ratio] of [
      ['_u', 1.75],
      ['_x', 4],
    ]) {
      const key = 'm/hqx/' + name + suffix
      const doc = json(key + '.json')
      const data = read(key + '.bin')
      assert.equal(data.byteLength, doc.buffers[0].byteLength)
      assert.deepEqual(
        doc.images.map((i) => i.uri),
        [name + '_c.jpg', name + '_n.jpg'],
      )
      for (const path of [key + '.bin', key + '.json', ...doc.images.map((i) => 'm/hqx/' + i.uri)])
        assert.ok(stamps[path])
      const [a, , , index] = doc.accessors
      assert.ok(Math.abs(index.count / count - ratio) < 0.001)
      assert.equal(index.count % 3, 0)
      const raw = unpack(doc,data)
      const idx = new Uint32Array(raw.buffer, raw.byteOffset + doc.bufferViews[3].byteOffset, index.count)
      for (let i = 0; i < idx.length; i++) if (idx[i] >= a.count) assert.fail(key + ' 索引越界')
      const n = doc.nodes[0],
        h = high.nodes[0]
      for (const limit of ['min', 'max'])
        for (let axis = 0; axis < 3; axis++) {
          const prev = (p[limit][axis] / 32767) * h.scale[axis] + h.translation[axis]
          const next = a[limit][axis] * n.scale[axis] + n.translation[axis]
          assert.ok(Math.abs(prev - next) < 0.03, key + ' 外框偏移 ' + Math.abs(prev - next))
        }
      await assert.rejects(decodeNear({}, doc, new ArrayBuffer(1)), /近景模型格式不符/)
    }
  }
})

test('揭幕前不發請求，跨級交錯完成不覆寫，原始材質可復原且非清單模型仍走細分', async () => {
  const work = [],
    forwarded = []
  const mesh = () => ({
    geometry: { attributes: {}, dispose() {} },
    material: { map: '底色', normalMap: '法線', side: 0 },
    updateMatrix() {},
  })
  const pending = []
  const api = createNear(
    { DoubleSide: 2 },
    (s, level) =>
      new Promise((ok) => {
        const geometry = { attributes: {}, name: s.name + level, dispose() {} }
        pending.push(() => ok({ geometry, maps: [{ dispose() {} }, { dispose() {} }], double: true }))
      }),
    (task) => {
      work.push(task)
      return task
    },
    () => {},
    {
      select() {},
      attach(m) {
        forwarded.push(m)
      },
    },
  )
  const a = mesh(),
    b = mesh(),
    c = mesh(),
    other = mesh()
  const original = a.geometry
  api.select('extreme')
  for (const [name, m] of [
    ['A08n', a],
    ['A08n', a],
    ['A08n', b],
    ['A09n', c],
    ['其他', other],
  ])
    api.attach(name, m, null, {})
  assert.deepEqual(forwarded, [other])
  assert.equal(work.length, 0)
  api.start()
  api.select('ultra')
  await Promise.resolve()
  assert.equal(work.length, 2)
  pending[0]()
  await work[0]
  assert.equal(a.geometry, original)
  pending[1]()
  await work[1]
  pending[2]()
  pending[3]()
  await Promise.all(work)
  for (let i = 0; i < 1000; i++) {
    const q = [null, 'extreme', 'ultra', null, 'ultra', 'extreme', null][i % 7]
    api.select(q)
    assert.equal(a.geometry.name, q ? 'A08n' + q : undefined)
    if (q) {
      assert.equal(a.geometry, b.geometry)
      assert.equal(c.geometry.name, 'A09n' + q)
      assert.equal(a.material.side, 2)
    } else {
      assert.equal(a.geometry, original)
      assert.deepEqual(a.material, { map: '底色', normalMap: '法線', side: 0, needsUpdate: true })
    }
  }
  assert.equal(work.length, 4)
})

test('多片水面同幀只解析一次，換檔後解除掛鉤及貼圖，無獨立緩衝時不取樣', () => {
  const water = { uniforms: {} },
    waters = [{ m: {} }, { m: {} }],
    target = { texture: {}, depthTexture: {} }
  const gl = {
    blitFramebuffer() {
      copies++
    },
  }
  const buffers = { __webglMultisampledFramebuffer: {}, __webglFramebuffer: {} }
  let copies = 0
  const T = {
    Vector2: class {
      set() {}
    },
    Object3D: class {
      onBeforeRender() {}
    },
  }
  const mirror = riverMirror(
    T,
    {
      getContext: () => gl,
      getRenderTarget: () => target,
      properties: { get: () => buffers },
      state: { bindFramebuffer() {} },
    },
    water,
    waters,
  )
  const view = { projectionMatrix: { elements: [] } }
  for (const extra of [0, 1]) {
    mirror.begin(target, view, extra)
    for (const { m } of waters) m.onBeforeRender()
    assert.equal(water.uniforms.mirrorTier.value, extra + 1)
    mirror.release()
    for (const { m } of waters) m.onBeforeRender()
    assert.equal(water.uniforms.bankScene.value, null)
    assert.equal(water.uniforms.bankZ.value, null)
  }
  buffers.__webglFramebuffer = buffers.__webglMultisampledFramebuffer
  mirror.begin(target, view, 1)
  waters[0].m.onBeforeRender()
  assert.equal(copies, 2)
  assert.equal(water.uniforms.mirrorTier.value, 0)
  const src = read('index.html').toString().split('const waterMat=')[1].split('const waterBase=')[0]
  const shader = mirrorShader(src)
  assert.ok(shader.includes('col=riverMirror('))
  assert.ok(shader.includes('if(o==1)bankWaves=gsum;'))
  // 倒影用的寬波也要在河道轉角一起壓平，不然交界會斷成一條線
  assert.ok(shader.includes('bankWaves=(bankWaves.x*nd+bankWaves.y*fd)*calm;'))
  assert.ok(shader.includes('gsum*=calm;') && shader.includes('caustic=mix(1.,caustic,calm);'))
})

test('單款失敗時保留高模，重新選檔只重試失敗工作，成功後不再排隊', async () => {
  const work = [],
    retries = []
  const materials = { side: 0, map: '原底色' }
  const high = { attributes: {}, dispose() {} }
  const mesh = { material: materials, geometry: high, updateMatrix() {} }
  const fine = { attributes: {}, dispose() {} }
  let attempts = 0
  const api = createNear(
    {},
    async () => {
      if (++attempts === 1) throw Error('測試斷線')
      return { geometry: fine, maps: [{ dispose() {} }, { dispose() {} }] }
    },
    (job, retry) => {
      work.push(job)
      retries.push(retry)
      return job
    },
    () => {},
    { select() {} },
  )
  api.attach('A09n', mesh, null, {})
  api.start()
  api.select('ultra')
  await assert.rejects(work[0], /測試斷線/)
  assert.equal(mesh.geometry, high)
  assert.equal(materials.map, '原底色')
  assert.equal(api.failed, 1)
  // 植被陸續接入時不重試，使用者重選同檔時才重試。
  api.select('ultra')
  assert.equal(work.length, 1)
  api.select('ultra', true)
  api.select('ultra', true)
  assert.equal(work.length, 2)
  assert.equal(api.failed, 0)
  await work[1]
  assert.equal(mesh.geometry, fine)
  api.select(null)
  assert.equal(materials.map, '原底色')
  api.select('ultra')
  assert.equal(mesh.geometry, fine)
  assert.deepEqual(retries, [false, true])
})

test('同批優先處理可見近景小檔，空位依新視野補上，最多兩款且無重複', async () => {
  const jobs = [], names = [], finish = []
  const api = createNear({}, ({ name }) => new Promise(resolve => {
    names.push(name)
    finish.push(() => resolve({ geometry: {}, maps: [] }))
  }), task => { jobs.push(task); return task }, () => {}, { select() {} })
  api.start()
  api.select('ultra')
  function add(name, count) {
    const mesh = { isInstancedMesh: true, visible: true, count, geometry: { attributes: {}, dispose() {} },
      updateMatrix() {}, material: {} }
    api.attach(name, mesh, null, {})
    return mesh
  }
  add('TAc', 0)
  const fir = add('FRc', 0)
  add('HTc', 1)
  add('SBc', 1)
  await new Promise(setImmediate)
  assert.deepEqual(names, ['SBc', 'HTc'])
  fir.count = 2
  finish[0]()
  await jobs[0]
  assert.deepEqual(names, ['SBc', 'HTc', 'FRc'])
  finish[1]()
  await jobs[1]
  finish[2]()
  finish[3]()
  await Promise.all(jobs)
  assert.deepEqual(names, ['SBc', 'HTc', 'FRc', 'TAc'])
})

for (const path of ['m/hqx/SBc_u.json', 'm/hq/SBc.json', 'm/hq/SBc.bin']) {
  test(path + ' 長度正確但版本錯誤時重新取檔，連錯兩次回退，不能混用舊索引', async (t) => {
    const { modelCache } = await import('../../render/model_cache.mjs')
    const data = read(path), stale = Buffer.from(data)
    stale[3] ^= 1
    const versions = json('dev/render/model_versions.json')
    const requests = []
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
      requests.push(opts.cache)
      return new Response(requests.length === 2 ? data : stale)
    })
    const cache = await modelCache(versions)
    assert(Buffer.from(await (await cache.request(path)).arrayBuffer()).equals(data))
    await assert.rejects(cache.request(path), /版本不符/)
    assert.deepEqual(requests, ['default', 'reload', 'default', 'reload'])
  })
}

test('近景暫時性錯誤（503）稍等重抓，確定錯誤（404）不重抓', async (t) => {
  const { modelCache } = await import('../../render/model_cache.mjs')
  const path = 'm/hqx/SBc_u.json'
  const data = read(path)
  const versions = json('dev/render/model_versions.json')
  const seen = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    seen.push(url)
    if (seen.length === 1) return new Response('busy', { status: 503 })
    if (String(url).includes('TAc_u.json')) return new Response('none', { status: 404 })
    return new Response(data)
  })
  const cache = await modelCache(versions)
  assert(Buffer.from(await (await cache.request(path)).arrayBuffer()).equals(data))
  assert.equal(seen.length, 2)
  await assert.rejects(cache.request('m/hqx/TAc_u.json'), /404/)
  assert.equal(seen.length, 3)
})

test('收到 200 後下載途中斷線也會重抓，同路徑並行請求共用結果', async (t) => {
  const { modelCache } = await import('../../render/model_cache.mjs')
  const path = 'm/hqx/SBc_u.json'
  const data = read(path)
  const versions = json('dev/render/model_versions.json')
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    if (calls === 1) return new Response(new ReadableStream({ start(c) { c.error(new TypeError('socket reset')) } }))
    return new Response(data)
  })
  const cache = await modelCache(versions)
  const [a, b] = await Promise.all([cache.request(path), cache.request(path)])
  assert.equal(await a.text(), data.toString())
  assert.equal(await b.text(), data.toString())
  assert.equal(calls, 2)
})
