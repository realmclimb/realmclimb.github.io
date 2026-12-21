// 在專案根目錄執行，三個外部程式用同版 three 套件提供，禁止連外。
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
// 正式預設不傳 anim。舊的批次指令仍可用 V2= 與 V2=1 指定兩版。
const version = process.env.ANIM ?? (process.env.V2 == null ? 'default' : process.env.V2 ? 'v2' : 'v1')
if (!['default', 'v1', 'v2'].includes(version)) throw Error('ANIM 僅接受 default、v1、v2')
const modern = version !== 'v1'
const field = !!process.env.FIELD
const root = path.resolve(__dirname, '../../../..')
const three = path.resolve(require.resolve('three'), '../..')
const ext = {
  wasm: 'application/wasm',
  mjs: 'text/javascript',
  js: 'text/javascript',
  json: 'application/json',
  html: 'text/html',
  css: 'text/css',
  jpg: 'image/jpeg',
  png: 'image/png',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  webp: 'image/webp',
  woff2: 'font/woff2',
}
const server = http.createServer((req, res) => {
  const f = path.resolve(root, '.' + decodeURIComponent(req.url.split('?')[0]))
  if (
    !['map', 'assets', 'js'].some((dir) => f.startsWith(path.join(root, dir) + path.sep)) ||
    !fs.statSync(f, { throwIfNoEntry: false })?.isFile()
  ) {
    res.writeHead(404)
    return res.end()
  }
  res.setHeader('Content-Type', ext[f.split('.').pop()] || 'application/octet-stream')
  if (f === path.join(root, 'map/index.html') && !process.env.SMOKE) {
    // 僅在本機回應內接出攝影棚。保留原始輸入、碰撞、動畫、傷害與鏡頭計算。
    const html = fs
      .readFileSync(f, 'utf8')
      .replace('antialias:true', 'antialias:false')
      .replace('let MANUAL=false', 'let MANUAL=true')
      .replace(
        'window.__dbg.manual=on',
        'window.stage=()=>{' +
          fs.readFileSync(path.resolve(__dirname, 'scene.js'), 'utf8') +
          '\n}; window.__dbg.manual=on',
      )
      .replace('if(dusk)dusk.clock', field ? 'if(dusk)dusk.clock' : 'if(MANUAL)return; if(dusk)dusk.clock')
      .replace("profile?.('post');", "if(MANUAL)return; profile?.('post');")
    return res.end(html)
  }
  fs.createReadStream(f).pipe(res)
})
async function main() {
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: [
      '--autoplay-policy=no-user-gesture-required',
      ...(process.env.MESA
        ? [
            '--use-gl=angle',
            '--use-angle=gl',
            '--ignore-gpu-blocklist',
            '--ozone-platform=x11',
            '--disable-software-rasterizer',
          ]
        : ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']),
    ],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 512 } })
    const errors = []
    page.on('pageerror', (e) => {
      errors.push(e)
      console.error(e.stack)
    })
    const requests = new Set()
    const fallback = process.env.SMOKE && process.env.FAIL_IMPORT
    if (fallback) await page.route('**/motion_v2.mjs*', (r) => r.abort())
    page.on('request', (r) => {
      const m = r.url().match(/(motion|support|replant|pack|contact|quadruped|gait)_v2\.mjs/)
      if (m) requests.add(m[1])
    })
    let motionLoaded = false
    page.on('response', (r) => {
      if (r.url().includes('/motion_v2.mjs') && r.ok()) motionLoaded = true
    })
    page.on('console', (m) => {
      if (/完成|fail|ERR|錯誤|failed/i.test(m.text()) || process.env.LOG) console.log(m.text().slice(0, 700))
    })
    await page.route(/^https:/, (r) => {
      const name = r.request().url().split('/').pop()
      const lib = {
        'three.min.js': 'build/three.min.js',
        'GLTFLoader.js': 'examples/js/loaders/GLTFLoader.js',
        'SkeletonUtils.js': 'examples/js/utils/SkeletonUtils.js',
      }[name]
      return lib
        ? r.fulfill({
            path: path.join(three, lib),
            contentType: 'text/javascript',
            headers: { 'Access-Control-Allow-Origin': '*' },
          })
        : r.abort()
    })
    await page.addInitScript(() => {
      window.reseed = (n) => {
        Math.random = () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296
      }
      reseed(7014)
    })
    if (process.env.FEMALE)
      await page.addInitScript(() =>
        localStorage.setItem('rc_look', btoa(JSON.stringify({ sex: 'f', hair: 8 }))),
      )
    await page.goto(
      'http://127.0.0.1:' +
        server.address().port +
        (field ? '/map/index.html?go&q=mid&wx=clear' : '/map/index.html?go&q=low&look=A') +
        (version === 'default' ? '' : '&anim=' + version),
      { timeout: 300000 },
    )
    await page.waitForFunction(() => window.__dbg?.heroActs?.MH_WALK && __dbg.creaturesReady, null, {
      timeout: 300000,
    })
    if (field)
      await page.waitForFunction(
        () =>
          __dbg.sceneryReady && __v6.NPCMIX.length >= 20 && Object.values(__dbg.s1M).every((tree) => tree.c),
        null,
        { timeout: 180000 },
      )
    await page.evaluate(() => __dbg.manual(true))
    if (process.env.FEMALE && !(await page.evaluate(() => __dbg.CCH.api.S.sex === 'f')))
      throw Error('未切換至女性骨架')
    const want = modern && !fallback
    // 只在回測還沒有 contact_v2 模組的第二輪程式時指定 PRE_CONTACT=1。
    const modules = process.env.PRE_CONTACT ? 6 : 7
    if (motionLoaded !== want || requests.size !== (want ? modules : modern ? 1 : 0))
      throw Error('動作版本與實際請求不符 ' + version + ' ' + [...requests].join(', '))
    if (errors.length) throw errors[0]
    if (process.env.SMOKE)
      return console.log(
        '進場', version,
        [...requests],
        await page.evaluate(() => {
          __dbg.frame(3, 1 / 60)
          return [__dbg.heroCur, __dbg.MOBS.length]
        }),
      )
    await page.evaluate(
      ([f, blade]) => {
        window.bladeProbe = blade
        window.field = f
        window.stage()
      },
      [field, !!process.env.BLADE],
    )
    const dest = path.resolve(process.env.OUT || 'review', modern ? 'v2' : 'old')
    fs.mkdirSync(dest, { recursive: true })
    if (process.env.TRACE) {
      const session = await page.context().newCDPSession(page)
      const events = []
      session.on('Tracing.dataCollected', (e) => events.push(...e.value))
      const done = new Promise((resolve) => session.once('Tracing.tracingComplete', resolve))
      await session.send('Tracing.start', {
        categories:
          'v8,devtools.timeline,blink.user_timing,disabled-by-default-v8.gc,disabled-by-default-v8.cpu_profiler',
        options: 'record-as-much-as-possible',
      })
      for (let run = 0; run < Number(process.env.TRACE); run++) {
        await page.evaluate((run) => {
          window.pass = run
          window.begin('pack')
        }, run)
        for (let i = 30; i <= 600; i += 30) {
          const data = await page.evaluate((i) => window.advance(i, 'timing'), i)
          if (data.result)
            fs.writeFileSync(path.join(dest, 'pack' + run + '.json'), JSON.stringify(data.result))
        }
        console.log('追蹤完成', run)
      }
      await session.send('Tracing.end')
      if (modern && !process.env.PRE_CONTACT) {
        console.log(
          '狼群接觸取樣數',
          await page.evaluate(async () => {
            const { shell } = await import('./dev/animation/contact_v2.mjs')
            const skin = __dbg.MOBS[0].g.getObjectByProperty('isSkinnedMesh', true)
            return shell({ Vector3: skin.position.constructor }, skin).end.length
          }),
        )
      }
      await done
      fs.writeFileSync(
        path.join(dest, 'trace.json.gz'),
        require('node:zlib').gzipSync(JSON.stringify(events)),
      )
      if (errors.length) throw errors[0]
      return
    }
    if (process.env.TRIALS) {
      const trials = []
      for (const n of [2, 3, 4])
        for (const k of [0, 1, 2])
          for (const kind of [0, 1, 2]) {
            const trial = await page.evaluate((a) => window.packTrial(...a), [n, k, kind])
            if (errors.length) throw errors[0]
            console.log('狼群', n, k, kind, trial.peak, trial.damage, trial.stuck)
            trials.push(trial)
            fs.writeFileSync(path.join(dest, 'trials.json'), JSON.stringify(trials))
          }
      return
    }
    if (process.env.SKILLS) {
      const skills = await page.evaluate(() => window.checkSkills())
      if (errors.length) throw errors[0]
      fs.writeFileSync(path.join(dest, 'skills.json'), JSON.stringify(skills))
      for (const [id, it] of Object.entries(skills)) console.log('完成', id, it.start, it.impact)
      return
    }
    for (const name of (process.env.SCENES || 'combo roll hurt turn pack charge pounce deer gait').split(
      ' ',
    )) {
      await page.evaluate((name) => window.begin(name), name)
      let result
      const mode =
        !process.env.ONLY || process.env.ONLY.split(' ').includes(name) ? process.env.MODE : undefined
      const folder = path.join(dest, name)
      fs.mkdirSync(folder, { recursive: true })
      if (mode === 'direct' || mode === 'proof') fs.mkdirSync(folder + '-slow', { recursive: true })
      let stamp = Date.now()
      for (let end = 30; end <= 600; end += 30) {
        const data = await page.evaluate(([end, mode]) => window.advance(end, mode), [end, mode])
        for (const [i, jpeg, slow] of data.pictures)
          fs.writeFileSync(
            path.join(slow ? folder + '-slow' : folder, String(i).padStart(4, '0') + '.jpg'),
            Buffer.from(jpeg, 'base64'),
          )
        if (process.env.LOG) console.log(name, end, Date.now() - stamp)
        stamp = Date.now()
        result = data.result
      }
      if (errors.length) throw errors[0]
      console.log('完成', name, result.stats.moves)
      fs.writeFileSync(path.join(dest, name + '.json'), JSON.stringify(result))
    }
  } finally {
    await browser.close()
  }
}
main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => server.close())
