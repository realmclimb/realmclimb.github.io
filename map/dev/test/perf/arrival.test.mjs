import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { ledger, firstBatch, prefetch } from '../../render/arrival.mjs'
import { modelCache } from '../../render/model_cache.mjs'
import { createHash } from 'node:crypto'

const map = new URL('../../../', import.meta.url)
const read = (p) => readFileSync(new URL(p, map), 'utf8')
const manifest = JSON.parse(read('dev/render/arrival_sizes.json'))
const { sizes, tiers } = manifest
test('進場容量清單與模型版本一一對應，使用實際檔案長度', () => {
  assert.deepEqual(
    Object.keys(sizes).sort(),
    Object.keys(JSON.parse(read('dev/render/model_versions.json'))).sort(),
  )
  for (const [path, size] of Object.entries(sizes))
    assert.equal(size, statSync(new URL(path, map)).size, path)
})
test('畫質只預取所選層級，低中不取高階植被，高檔不用超高／極限原稿', () => {
  for (const [q, n] of Object.entries({ low: 0, mid: 3, high: 17, ultra: 17, extreme: 17 })) {
    const list = firstBatch(manifest, q, ['A18', 'A21B'])
    assert.equal(new Set(list).size, list.length)
    for (const p of ['tex/grass.jpg', 'c/hero_combat.json', 'c/capy.json', 'g/capy.json', 'g/capy.bin', 'cc/face.json', 'cc/base_m.json', 'cc/base_f.json', 'm/A18.bin'])
      assert(list.includes(p), p)
    assert.equal(list.filter((p) => p.startsWith('m/hq/') && p.endsWith('.bin')).length, n)
    const extra = list.filter((p) => p.startsWith('m/hqx/'))
    assert.equal(extra.length, q === 'ultra' || q === 'extreme' ? 36 : 0)
    assert.equal(extra.filter((p) => p.endsWith('_u.bin')).length, q === 'ultra' ? 9 : 0)
    assert.equal(extra.filter((p) => p.endsWith('_x.bin')).length, q === 'extreme' ? 9 : 0)
  }
})
test('串流以實收位元組更新，重試不疊加，快取獨立計量且釋放後不再追蹤', async () => {
  let t = 0
  const l = ledger({ a: 40, b: 60 }, () => t)
  l.reserve('a')
  l.reserve('b')
  l.reserve('a')
  assert.equal(l.snapshot().seconds, null)
  l.record('a', 40, true)
  l.record('b', 15)
  t = 3000
  assert.deepEqual(l.snapshot(), {
    total: 100,
    cached: 40,
    downloaded: 15,
    percent: 55,
    seconds: 9,
    left: 45,
  })
  let stream
  const pending = l.read(
    new Response(
      new ReadableStream({
        start(c) {
          stream = c
        },
      }),
    ),
    'b',
  )
  stream.enqueue(new Uint8Array(21))
  await new Promise((ok) => setImmediate(ok))
  assert.equal(l.snapshot().percent, 61)
  stream.enqueue(new Uint8Array(39))
  stream.close()
  assert.equal((await pending).size, 60)
  assert.equal(l.snapshot().seconds, 0)
  l.stop()
  l.record('b', 0)
  assert.equal(l.snapshot().percent, 100)
})
test('標題預抓與開始共用進行中請求，點開始後不派下一筆', async (t) => {
  const path = 'm/TA.bin',
    data = Buffer.from('模型')
  let requests = 0,
    stopped = false,
    release
  const wait = new Promise((ok) => {
    release = ok
  })
  const old = globalThis.caches
  t.after(() => {
    if (old) globalThis.caches = old
    else delete globalThis.caches
  })
  globalThis.caches = {
    open: async () => ({ keys: async () => [], match: async () => null, put: async () => {} }),
  }
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.priority, 'low')
    requests++
    await wait
    return new Response(data)
  })
  const cache = await modelCache(
    { [path]: createHash('sha256').update(data).digest('hex').slice(0, 16) },
    ledger({ [path]: data.length }),
  )
  const job = prefetch(cache, [path, path, 'm/FR.bin'], () => stopped)
  const model = cache.request(path)
  stopped = true
  release()
  await job
  assert.equal(await (await model).text(), '模型')
  assert.equal(requests, 1)
})

test('自動測速前只取低中高共同資源，測速後換用目標清單，不以舊版本湊滿進度', () => {
  const paths = Object.keys(sizes)
  const core = (q) => new Set(tiers[q].map((i) => paths[i]))
  for (const p of firstBatch(manifest, 'auto', ['A18']))
    for (const q of ['low', 'mid', 'high']) assert(core(q).has(p), p)
  const l = ledger(manifest)
  l.select('low')
  for (const p of core('low')) l.record(p, sizes[p], true)
  assert.equal(l.snapshot().percent, 100)
  l.select('high')
  assert(l.snapshot().left > 0)
  assert(!core('high').has('m/hq/TA.bin'))
  for (const p of core('high')) l.record(p, sizes[p])
  assert.equal(l.snapshot().percent, 100)
  l.select('extreme')
  assert.equal(
    l.snapshot().left,
    [...core('extreme')].filter((p) => !core('high').has(p)).reduce((s, p) => s + sizes[p], 0),
  )
  assert.equal([...core('extreme')].filter((p) => p.endsWith('_x.bin')).length, 9)
})

test('創角保留連線，確認後立即補滿六路，拒絕的工作也會歸還名額', async () => {
  const html = read('index.html')
  const source = html.slice(html.indexOf('const LQ=[];'), html.indexOf('// 模型只解析一次'))
  const api = new Function(
    'window',
    `let streamStarted=true,CCM={},arrivalWaiting=false;
 ${source}
 return {gate,inspect:window.__gate,confirm(){arrivalWaiting=true;pumpModels()}}`,
  )({})
  const jobs = []
  let releases = []
  for (let n = 0; n < 8; n++)
    jobs.push(
      api.gate(() => new Promise((ok, no) => releases.push(n === 0 ? no : ok)), String(n)).catch(() => null),
    )
  assert.equal(api.inspect().LN, 3)
  assert.equal(api.inspect().LQ, 5)
  api.confirm()
  assert.equal(api.inspect().LN, 6)
  releases.shift()()
  await new Promise((ok) => setImmediate(ok))
  assert.equal(api.inspect().LN, 6)
  while (releases.length) {
    releases.splice(0).forEach((f) => f())
    await new Promise((ok) => setImmediate(ok))
  }
  await Promise.all(jobs)
  assert.deepEqual(api.inspect(), { LN: 0, LQ: 0, fly: [] })
})

test('近景按位置追加，換檔不遺漏已下載的檔案，也不再等未發出的舊檔', () => {
  const l = ledger({ sizes: { a: 10, b: 20, c: 30, d: 40 }, tiers: { low: [0, 1], mid: [2] } })
  l.select('low')
  l.record('a', 10)
  l.reserve('d')
  l.record('d', 20)
  assert.equal(l.snapshot().total, 70)
  l.select('mid')
  assert.equal(l.snapshot().total, 80)
  assert.equal(l.snapshot().left, 50)
  l.record('c', 30, true)
  l.record('d', 40)
  assert.equal(l.snapshot().percent, 100)
})

test('首批只等切換半徑加鏡頭餘量，進場後仍依鏡頭方向預取', () => {
  const html = read('index.html')
  const body = html.slice(html.indexOf('function updLazy('), html.indexOf('let MODEL_PROPS='))
  const run = new Function(
    'QN', 'spawn', 'distance', 'yaw',
    `const Q={hq:QN==='high'},P={X:0,Y:0,y:0},cam={yaw},camW={x:-600,y:0,z:550},
      camera={getWorldPosition(){}},lazyQueue=[],nearDist=()=>0,lazyBusy=0,
      trimNear=()=>{},nearOrder=()=>0,requestNear=()=>{hit=true},
      LAZY={a:{st:0,slots:[{X:0,Y:distance,y:0}]}}
    let lazyT=0,warming,hit=false
    ${body}
    updLazy(1,spawn)
    return hit`,
  )
  for (const [q, lead] of [['low', 30], ['mid', 40]]) {
    assert.equal(run(q, true, 9, Math.PI), true)
    assert.equal(run(q, true, 10, 0), false)
    assert.equal(run(q, true, lead + 15, 0), false)
    assert.equal(run(q, true, lead + 21, 0), false)
    assert.equal(run(q, false, lead + 15, Math.PI), false)
    assert.equal(run(q, false, lead + 15, 0), true)
  }
  assert.equal(run('high', true, 55, 0), false)
})

test('HTTP 快取與實際下載分開，忽略跨版本與後續重讀，結束解除監聽', (t) => {
  const previous = globalThis.PerformanceObserver
  t.after(() => {
    if (previous) globalThis.PerformanceObserver = previous
    else delete globalThis.PerformanceObserver
  })
  let stopped = false
  const entries = []
  globalThis.PerformanceObserver = class {
    observe() {}
    takeRecords() { return entries.splice(0) }
    disconnect() { stopped = true }
  }
  const base = new URL('https://example.org/map/')
  const key = (p) => base.href + p + '?v=1'
  const timing = (name, size) => entries.push({ name, transferSize: size, initiatorType: 'fetch', decodedBodySize: 80 })
  const l = ledger({ a: 80, b: 80 })
  l.observe(base, key)
  l.record('a', 40)
  l.record('b', 80)
  timing(key('a'), 0)
  timing(key('b') + '2', 0)
  timing(key('b'), 100)
  timing(key('b'), 0)
  assert.equal(l.snapshot().cached, 40)
  l.record('a', 80)
  assert.equal(l.snapshot().cached, 80)
  assert.equal(l.snapshot().downloaded, 80)
  l.stop()
  assert(stopped)
})

test('揭幕清單排除標題預取和遠景，距離判定前後取得的近景都能計入', () => {
  const sizes = { 'tex/a': 10, 'm/a': 20, 'm/b': 30, 'm/c': 40, 'g/mob': 50, 'm/hqx/a': 60 }
  const l = ledger({ sizes, tiers: { mid: [0,1,2,3,4], ultra: [0,1,2,3,4,5] } })
  l.record('m/c', 40)
  l.record('m/a', 20)
  l.focus('mid')
  l.include('m/a')
  l.include('m/b')
  l.record('tex/a', 10)
  l.record('g/mob', 7)
  assert.equal(l.snapshot().total, 60)
  l.record('m/b', 30, true)
  assert.equal(l.snapshot().percent, 100)
  l.focus('ultra')
  assert.equal(l.snapshot().left, 60)
  l.focus('mid')
  assert.equal(l.snapshot().left, 0)
})

test('六個永不回呼的模型工作逾時後，排隊工作仍能執行且名額全數歸還', async () => {
  const html = read('index.html')
  const source = html.slice(html.indexOf('const LQ=[];'), html.indexOf('// 模型只解析一次'))
  const timers = new Set()
  const api = new Function('window', 'setTimeout', 'clearTimeout',
    `let streamStarted=false; ${source};return {gate,inspect:window.__gate}`)({},
    (f,ms) => { assert.equal(ms,60000); timers.add(f); return f }, f => timers.delete(f))
  const stuck = Array.from({ length: 6 }, (_, i) =>
    assert.rejects(api.gate(() => new Promise(() => {}), '卡住' + i), /載入逾時/))
  const next = api.gate(() => 7, '下一件')
  assert.equal(api.inspect().LQ, 1)
  for (const fire of [...timers]) fire()
  await Promise.all(stuck)
  assert.equal(await next, 7)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(api.inspect(), { LN: 0, LQ: 0, fly: [] })
  assert.equal(timers.size, 0)
})

test('中檔近景民居清單較晚回來，仍先於背景植被取得空位', async () => {
  const html = read('index.html')
  const source = html.slice(html.indexOf('const LQ=[];'), html.indexOf('// 模型只解析一次'))
  const gate = new Function('window', `let streamStarted=false, QN='mid'; ${source};return gate`)({})
  const order = []
  let release
  const current = new Promise(resolve => { release = resolve })
  const tasks = Array.from({ length: 6 }, () => gate(() => current, '忙碌'))
  tasks.push(gate(() => order.push('植被'), 'm/FR'))
  tasks.push(gate(() => order.push('民居'), 'm/hq/A21A.json'))
  release()
  await Promise.all(tasks)
  assert.deepEqual(order, ['民居', '植被'])
})

test('腳本兩次都卡在回應本文時會結束等待，通知具體檔名', async () => {
  const html = read('index.html')
  const source = html.slice(html.indexOf('async function bootFile('), html.indexOf('async function bootScript('))
  const timers = new Map(), intervals = [], urls = []
  const readFile = new Function('document','fetch','setTimeout','clearTimeout','console',
    `const bootPending=new Set(),rcVersioned=path=>path; ${source};return bootFile`)(
      { baseURI: 'https://example.org/map/' },
      async (url, {signal}) => {
        urls.push(url.search)
        return {
          ok: true, headers: { get: () => 'text/javascript' },
          blob: () => new Promise((resolve, reject) =>
            signal.addEventListener('abort', () => reject(signal.reason), {once:true})),
        }
      },
      (f,ms) => { intervals.push(ms); timers.set(f,ms); return f },
      f => timers.delete(f), { warn() {} })
  const done = assert.rejects(readFile({getAttribute: () => 'cc/cc.js?v=123'}), /cc\.js 無法載入/)
  for (let i=0; i<2; i++) {
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(timers.size, 1)
    timers.keys().next().value()
  }
  await done
  assert.deepEqual(intervals, [15000, 30000])
  assert.deepEqual(urls, ['?v=123', '?v=123&retry=1'])
  assert.equal(timers.size, 0)
})

test('分批登記的近模只分配剩餘進度，MB 如實顯示，換檔重新計算', () => {
  const l = ledger({sizes:{'tex/a':100,'m/n':100,'m/hqx/b':200},tiers:{high:[0],extreme:[0,2]}})
  l.focus('high')
  l.record('tex/a',60)
  assert.equal(l.snapshot().percent,60)
  l.include('m/n')
  assert.equal(l.snapshot().percent,60)
  assert.equal(l.snapshot().total,200)
  assert.equal(l.snapshot().downloaded,60)
  l.record('m/n',70)
  assert.equal(l.snapshot().percent,80)
  l.focus('extreme')
  assert.equal(l.snapshot().percent,32)
  l.record('tex/a',100)
  l.record('m/n',100)
  l.record('m/hqx/b',199)
  assert.equal(l.snapshot().percent,99)
  l.record('m/hqx/b',200)
  assert.equal(l.snapshot().percent,100)
})

test('標題預抓不冒充完整清單，開始後仍承接已收到的資料', () => {
  const l = ledger({sizes:{'tex/a':10,'tex/b':90},tiers:{high:[0,1]}})
  l.record('tex/a',8)
  assert.equal(l.snapshot().total,0)
  l.focus('high')
  assert.equal(l.snapshot().downloaded,8)
  assert.equal(l.snapshot().percent,8)
})

test('新訪客停留在標題頁也只預抓共用資產與西門近景，揭幕進度不等待背景精模', () => {
  for (const q of ['high','ultra','extreme']) {
    const paths = firstBatch(manifest, q, ['A18'], true)
    assert(paths.includes('m/A18.bin'))
    assert(paths.includes('cc/face.json'))
    assert(!paths.some(p=>p.startsWith('m/hq') || p==='cc/base_f.json'))
  }
  const l = ledger({sizes:{'cc/face.json':10,'m/hq/A21Bn.bin':20,'m/hqx/foo.bin':80},
    tiers:{high:[0,1],extreme:[0,1,2]}})
  l.focus('high',true)
  l.include('m/hq/A21Bn.bin')
  l.focus('extreme',true)
  assert.equal(l.snapshot().total,30)
  l.record('cc/face.json',10)
  l.record('m/hq/A21Bn.bin',20)
  assert.equal(l.snapshot().left,0)
})

test('KTX2 主執行緒繁忙後仍給回應處理機會，真正無回應則中止並清理', async () => {
  const src = read('dev/render/packed.mjs')
  const timers = new Set()
  const tick = () => {
    for(const f of [...timers]){ timers.delete(f); f() }
  }
  const run = new Function('setTimeout','clearTimeout',
    src.slice(src.indexOf('function watchdog('),src.indexOf('export async function install'))+';return timedRead'
  )(f=>{timers.add(f);return f},f=>timers.delete(f))
  const job = run((url,{signal})=>new Promise((ok,no)=>{
    signal.addEventListener('abort',()=>no(signal.reason))
  }), 'test',20,'arrayBuffer')
  for(let i=0;i<19;i++)tick()
  assert.equal(timers.size,1)
  tick()
  await assert.rejects(job,{name:'TimeoutError'})
  assert.equal(timers.size,0)
  const active=run(async()=>({ok:true,json:async()=>42}),'index',12,'json')
  tick()
  assert.equal(await active,42)
  assert.equal(timers.size,0)
})

test('新角體積雲先行，全景在 WebGL1、首幀缺圖或背景備援時只取一次', async()=>{
  const { createCloudBanks }=await import('../../render/cloud_banks.mjs')
  const { createRequire }=await import('node:module')
  const T=createRequire(import.meta.url)(process.env.THREE||'three')
  const paths=[]
  class TextureLoader {
    load(url){ paths.push(new URL(url).pathname.split('/').pop()) }
  }
  const create=isWebGL2=>createCloudBanks({...T,TextureLoader},new T.Scene(),{
    renderer:{capabilities:{isWebGL2}},volumeFirst:true,
  })
  const clouds=create(true)
  assert.deepEqual(paths,['billow.png','cumulus.png'])
  clouds.update(new T.Camera(),'extreme')
  clouds.requestPanorama()
  assert.deepEqual(paths,['billow.png','cumulus.png','cumulus.webp'])
  paths.length=0
  create(false)
  assert.deepEqual(paths,['cumulus.webp'])
})
