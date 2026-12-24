// flock /tmp/rc_browser.lock node dev/test/capy/render.cjs 輸出目錄 [land|water|combat|side|herd]
// 只讀本地四個模型；逐格手動步進，截取與繪製在同一輪完成。
const { chromium } = require('playwright'),
  fs = require('node:fs'),
  path = require('node:path')

const dir = path.resolve(process.argv[2]),
  root = path.resolve(__dirname, '../../..')
const three = path.dirname(require.resolve('three/package.json'))
async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  try {
    const p = await browser.newPage(),
      errors = []
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.route('**/*', (r) => {
      const a = new URL(r.request().url()).pathname
      if (a === '/')
        return r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8">' })
      const file = a.startsWith('/three/') ? three + a.slice(6) : root + a
      if (a === '/dev/render/look.mjs')
        return r.fulfill({
          contentType: 'text/javascript',
          body: fs.readFileSync(file, 'utf8') + '\nexport {compile,finish}',
        })
      return r.fulfill({ path: file })
    })
    await p.goto('http://localhost/')
    for (const url of [
      '/three/build/three.min.js',
      '/three/examples/js/loaders/GLTFLoader.js',
      '/cc/meshopt_decoder.js',
    ])
      await p.addScriptTag({ url })
    if (process.argv[3] === 'herd') await p.addScriptTag({ url: '/three/examples/js/utils/SkeletonUtils.js' })
    const replay = process.argv[3] === 'herd' ? JSON.parse(fs.readFileSync(process.argv[4], 'utf8')) : null
    const options = [process.argv[3], replay?.[0]?.terrain === 'river']
    await p.evaluate(async ([film, gentle]) => {
      const T = THREE,
        { crocMotion } = await import('/dev/game/croc_motion.mjs')

      const { compile, finish } = await import('/dev/render/look.mjs')
      const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
      renderer.outputEncoding = T.sRGBEncoding
      renderer.toneMapping = T.ACESFilmicToneMapping
      renderer.toneMappingExposure = 0.93
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = T.PCFSoftShadowMap
      const scene = new T.Scene(),
        cam = new T.PerspectiveCamera(32, 16 / 9, 0.02, 100)
      const sun = new T.DirectionalLight(),
        sky = new T.HemisphereLight()
      scene.add(sun, sky, sun.target)
      sun.castShadow = true
      sun.shadow.mapSize.set(1024, 1024)
      Object.assign(sun.shadow.camera, { left: -6, right: 6, bottom: -6, top: 6, near: 0.1, far: 36 })
      sun.shadow.normalBias = 0.009
      scene.fog = new T.FogExp2(0x989faa, 0.0028)
      const ground = new T.PlaneGeometry(60, 60, 45, 240),
        rgb = []
      for (let i = 0; i < ground.attributes.position.count; i++) {
        const v = 0.76 + 0.08 * Math.sin(73 * i) + 0.06 * Math.cos(49 * i)
        rgb.push(0.24 * v, 0.209 * v, 0.145 * v)
      }
      ground.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
      const land = new T.Mesh(ground, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 }))
      land.rotation.x = -Math.PI / 2
      land.receiveShadow = true
      scene.add(land)
      const pool = new T.Mesh(
        new T.PlaneGeometry(80, 80),
        new T.MeshPhongMaterial({ color: 0x246568, transparent: true, opacity: 0.67, depthWrite: false }),
      )
      pool.rotation.x = -Math.PI / 2
      scene.add(pool)
      const loader = new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      let rig,
        guard,
        frameIndex = 0
      const { stretchGuard } = await import('/dev/test/capy/stretch.mjs')
      const { capyMotion, capySurface, capyMoves } = await import('/dev/game/capy_motion.mjs')
      const reeds = new T.Group()
      scene.add(reeds)
      for (let i = 0; i < 100; i++) {
        const h = 0.052 + 0.018 * Math.sin(17 * i)
        const blade = new T.Mesh(
          new T.ConeGeometry(0.005, h, 4),
          new T.MeshStandardMaterial({ color: i % 2 ? 0x799240 : 0x97ae52 }),
        )
        blade.position.set(0.14 * Math.cos(i * 9), h / 2, 0.58 + 0.15 * Math.sin(i * 14))
        blade.rotation.z = 0.36 * Math.sin(i * 5)
        blade.castShadow = true
        reeds.add(blade)
      }
      const animals = {}
      for (const [id, len] of [
        ['croc', 3.4],
        ['wolf', 2.87],
        ['boar', 2.55],
        ['capy', 1.7],
      ]) {
        const model = (await loader.loadAsync('/g/' + id + '.json')).scene
        const data = await fetch('/c/' + id + '.json').then((r) => r.json())
        const g = (animals[id] = new T.Group()),
          bb = new T.Box3().setFromObject(model)
        g.scale.setScalar(len / (bb.max.z - bb.min.z))
        model.position.y = -bb.min.y
        g.add(model)
        scene.add(g)
        if (id === 'capy') capySurface(T, g)
        if (id === 'croc') {
          const clips = Object.fromEntries(
            Object.entries(data).map(([k, v]) => [k, T.AnimationClip.parse(v)]),
          )
          crocMotion(T, g, clips).update(1 / 60, () => 0, -1)
        } else {
          const mix = new T.AnimationMixer(model)
          mix.clipAction(T.AnimationClip.parse(data[id + '_idle'])).play()
          mix.update(0.4)
          if (film && id === 'capy') {
            mix.stopAllAction()
            rig = capyMotion(T, g, { capy_idle: T.AnimationClip.parse(data.capy_idle) })
            guard = stretchGuard(T, g.getObjectByProperty('isSkinnedMesh', true), g.scale.x)
          }
        }
        g.traverse((o) => {
          if (!o.isSkinnedMesh) return
          o.castShadow = o.receiveShadow = true
          o.frustumCulled = false
          const m = o.material
          for (const tex of [m.map, m.normalMap]) if (tex) tex.anisotropy = 8
          m.onBeforeCompile = (sh) => {
            compile(T, m, sh, false, {}, null)
            finish(sh, m, {}, 2, 'c', {}, null, sun, 'figure')
          }
        })
      }
      if (film === 'herd') {
        reeds.visible = false
        const { herdView } = await import('/dev/test/capy/herd_view.mjs')
        window.draw = await herdView({
          T,
          scene,
          cam,
          ground,
          pool,
          animals,
          renderer,
          sun,
          sky,
          rig,
          gentle,
        })
        return
      }
      const { croc, wolf, boar, capy } = animals
      const canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d')
      const bank = (x, z) => -1.22 * Math.sin(Math.PI * Math.min(1, Math.max(0, z / 9.6))) ** 2
      let channel = false
      const warnings = {}
      if (film === 'combat') {
        const page = await (await fetch('/index.html')).text()
        const source = page.slice(page.indexOf('function warningMesh('), page.indexOf('function makeTel2('))
        const { warningMesh, fitWarning } = Function(
          'scene',
          'walkNear',
          'walkTop',
          'waterAt',
          'tide',
          'mobReach',
          source + ';return {warningMesh,fitWarning}',
        )(
          scene,
          () => {},
          () => 0,
          () => -1e9,
          0,
          (x, y, h, d) => d,
        )
        for (const [key, M] of Object.entries(capyMoves)) {
          const cb = { body: 0.85, t: 0, wind: M.wind, capW: 0.35 }
          const T = (warnings[key] = warningMesh(cb, M))
          fitWarning({ sp: 'capy', X: 600, Y: 550, head: Math.PI, y: 0, cb }, T, M)
        }
      }
      window.draw = ({
        t,
        dt = 1 / 60,
        x = 0,
        z = 0,
        yaw = 0,

        action = '',
        night = false,
        group = false,
        d = 3.7,
        w = 960,
        az = 1.18,
        el = 0.31,
        label = '',
        target = 0.12,
        render = true,
      }) => {
        wolf.visible = boar.visible = croc.visible = group
        capy.position.set(x, 0, z)
        capy.rotation.y = yaw
        reeds.visible = action === 'graze'
        const shore = action === 'shore'
        if (channel !== shore) {
          channel = shore
          const pos = ground.attributes.position
          for (let i = 0; i < pos.count; i++) pos.setZ(i, shore ? bank(0, -pos.getY(i)) : 0)
          pos.needsUpdate = true
          ground.computeVertexNormals()
        }
        if (rig) {
          rig.update(dt, shore ? bank : undefined, reeds.visible, shore ? 0 : -Infinity, action, t)
          guard.sample(frameIndex++)
          if (guard.max > 1.6) throw Error('錄影拉伸超標 ' + guard.max + ' ' + guard.where)
          window.stretch = guard.max
        }
        for (const [key, tel] of Object.entries(warnings)) {
          const M = capyMoves[key]
          tel.visible = action === key && t < M.wind + M.strike
          const u = tel.material.uniforms
          u.uF.value = Math.min(1, t / M.wind)
          u.uA.value = Number(t >= M.wind)
        }
        if (!render) return
        const y = capy.position.y,
          f = z + target
        pool.visible = shore
        pool.position.y = -0.003
        if (group) {
          wolf.position.set(-0.3, 0, 4.35)
          boar.position.set(-0.25, 0, 1.65)
          capy.position.z = -0.5
          croc.position.set(-0.15, 0, -3.15)
          wolf.rotation.y = boar.rotation.y = croc.rotation.y = 0.22
        }
        sun.position.set(x + 4, 7, f + 4)
        sun.target.position.x = x
        sun.target.position.z = f
        sky.color.setHex(night ? 0x8095ca : 0xbfdcff)
        sky.groundColor.setHex(night ? 0x413d4c : 0x997961)
        sky.intensity = night ? 0.32 : 0.588
        sun.color.setHex(night ? 0x7da8ff : 0xffefdb)
        sun.intensity = night ? 0.44 : 1.08 * 1.17
        scene.background = new T.Color(night ? 0x0d1728 : 0x91b6c2)
        if (canvas.width !== w) {
          canvas.width = w
          canvas.height = (w * 9) / 16
          renderer.setSize(w, canvas.height)
        }
        const aim = y + (group ? 0.46 : 0.54)
        cam.position.set(
          x + d * Math.sin(az) * Math.cos(el),
          aim + d * Math.sin(el),
          f + d * Math.cos(az) * Math.cos(el),
        )
        cam.lookAt(x, aim, f)
        renderer.render(scene, cam)
        ctx.drawImage(renderer.domElement, 0, 0)
        ctx.fillStyle = '#0e1b20db'
        ctx.fillRect(0, 0, w, 44)
        ctx.fillStyle = '#eff7ed'
        ctx.font = 'bold 20px "Noto Sans CJK TC"'
        ctx.fillText(label, 20, 29)
        return canvas.toDataURL('image/jpeg', 0.94).split(',')[1]
      }
    }, options)
    const frame = async (data) => {
      const s = await p.evaluate((o) => draw(o), data)
      if (errors.length) throw Error(errors.join('\n').slice(0, 1400))
      if (s) return Buffer.from(s, 'base64')
    }
    const save = async (name, data) => fs.writeFileSync(path.join(dir, name + '.jpg'), await frame(data))
    if (process.argv[3] === 'herd') {
      for (const [i, tick] of replay.entries()) {
        if (i % 2) await frame({ ...tick, skip: true })
        else await save('herd' + String(i / 2).padStart(3, '0'), tick)
      }
      console.log(
        await p.evaluate(() => {
          const { ms, max } = window.metrics
          return [max, (ms.reduce((a, b) => a + b) / ms.length) * 4]
        }),
      )
      return
    }
    if (process.argv[3] === 'side') {
      const moves = await p.evaluate(async () => (await import('/dev/game/capy_motion.mjs')).capyMoves)
      for (const [action, shots] of Object.entries({
        heavy: [0, 3, 5, 7, 10, 13, 16, 20, 26],
        capy_charge: [0, 7, 10, 13, 18, 20, 25, 36, 61],
        capy_bite: [0, 5, 10, 14, 16, 18, 22, 28, 37],
      })) {
        const M = moves[action]
        for (let i = 0; i <= shots.at(-1); i++) {
          const t = i / 30,
            z = M?.dash ? M.dash * Math.max(0, Math.min(1, (t - M.wind) / M.strike)) : 0
          const opts = {
            dt: i ? 1 / 30 : 0.16,
            t,
            z,
            action,
            d: 2.54,
            w: 960,
            az: 1.49,
            el: 0.08,
            target: -0.03,
            label: '潮背水豚   ／   ' + (M?.name || '重受擊') + '    ' + t.toFixed(2) + ' s',
          }
          if (shots.includes(i)) await save(action + shots.indexOf(i), opts)
          else await frame({ ...opts, render: false })
        }
      }
      console.log('側拍最大拉伸', await p.evaluate(() => window.stretch))
      return
    }
    if (process.argv[3] === 'combat') {
      const moves = await p.evaluate(async () => (await import('/dev/game/capy_motion.mjs')).capyMoves)
      for (const [id, M] of Object.entries(moves)) {
        const charge = !!M.dash
        for (let i = 0; i <= Math.round(30 * (M.wind + M.strike + M.recover)); i++) {
          const t = i / 30,
            z = (M.dash || 0) * Math.max(0, Math.min(1, (t - M.wind) / M.strike))
          const phase = t < M.wind ? '預備' : t < M.wind + M.strike ? '出招' : '收招'
          await save('attack' + (charge ? 0 : 1) + String(i).padStart(3, '0'), {
            dt: i ? 1 / 30 : 0.16,
            t,
            z,
            action: id,
            d: charge ? 7.9 : 4.45,
            w: 864,
            az: 1.42,
            el: 0.49,
            target: (charge ? 2.36 : 0.54) - z,
            label: '潮背水豚   ／   ' + M.name + '    ' + phase + '    ' + t.toFixed(2) + ' s',
          })
        }
      }
      console.log('錄影最大拉伸', await p.evaluate(() => window.stretch))
      return
    }
    if (process.argv[3] === 'water') {
      for (const [i, [action, label, frames]] of [
        ['shore', '入水・游泳・上岸', 181],
        ['light', '輕受擊', 30],
        ['heavy', '重受擊', 42],
        ['light', '輕受擊   24 m', 30],
        ['heavy', '重受擊   24 m', 42],
        ['dead', '倒地・停住・淡出', 72],
      ].entries()) {
        for (let j = 0; j < frames; j++) {
          const t = j / 30
          await save('water' + i + String(j).padStart(3, '0'), {
            dt: j === 0 ? 0.16 : 1 / 30,
            t: i ? Math.max(0, t - 0.2) : t,
            z: i ? 0 : t * 1.6,
            action,
            d: i === 3 || i === 4 ? 24 : i === 5 ? 4.2 : 3.45,
            w: 768,
            az: i === 5 ? 0.58 : i ? 1.04 : 1.38,
            el: i === 5 ? 0.41 : i ? 0.18 : 0.24,
            target: 0,
            label: '潮背水豚   ／   ' + label,
          })
        }
      }
      console.log('錄影最大拉伸', await p.evaluate(() => window.stretch))
      return
    }
    if (process.argv[3] === 'land') {
      const hz = 30
      for (const [i, [name, speed, turn]] of [
        ['吃草', 0, 0],
        ['走路', 0.71, 0],
        ['小跑', 1.6, 0],
        ['奔跑', 5.5, 0],
        ['原地轉', 0, 1.8],
        ['急轉', 0.75, 3.1],
      ].entries()) {
        let x = 0,
          z = 0
        for (let j = 0; j < (i === 0 ? 144 : 90); j++) {
          const t = j / hz,
            yaw = turn * (t < 1.5 ? t : 3 - t)
          x += (speed * Math.sin(yaw)) / hz
          z += (speed * Math.cos(yaw)) / hz
          await save('land' + i + String(j).padStart(3, '0'), {
            dt: j === 0 ? 0.16 : 1 / hz,
            x,
            z,
            yaw,
            action: i === 0 ? 'graze' : '',
            d: 3.35,
            w: 768,
            az: 1.28,
            el: i >= 4 ? 0.53 : 0.16,
            target: 0,
            label: '潮背水豚   ／   ' + name + (speed ? '     ' + speed + ' m/s' : ''),
          })
        }
      }
      console.log('錄影最大拉伸', await p.evaluate(() => window.stretch))
      return
    }
    for (const night of [false, true]) {
      for (const [i, d] of [24, 16, 11.5].entries())
        await save('group' + (+night * 3 + i), {
          night,
          group: true,
          d,
          w: 1440,
          az: 1.55,
          el: 0.21,
          target: 0.45,
          label: (night ? '夜間' : '日間') + '    ' + d + ' m     灰狼  ／  野豬  ／  潮背水豚  ／  普通鱷魚',
        })
      for (const [i, az] of [1.56, 0.67, 2.44].entries())
        await save('model' + (+night * 3 + i), {
          night,
          d: i === 1 ? 2.1 : 2.67,
          w: 1200,
          az,
          el: 0.19,
          target: i === 1 ? 0.47 : 0,
          label: (night ? '夜間' : '日間') + '    潮背水豚    1.70 m',
        })
    }
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
