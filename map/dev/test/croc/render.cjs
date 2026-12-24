// flock /tmp/rc_browser.lock node dev/test/croc/render.cjs 輸出目錄 [film]
// 只讀本地三個模型；逐格手動步進，截取與繪製在同一輪完成。
const { chromium } = require('playwright'),
  fs = require('node:fs'),
  path = require('node:path')
const { spawn } = require('node:child_process')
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
    await p.evaluate(async () => {
      const T = THREE,
        { crocMotion } = await import('/dev/game/croc_motion.mjs')
      const { fitMarsh, calibratedClip } = await import('/dev/game/marsh_rig.mjs')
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
      const animals = {}
      for (const [id, len] of [
        ['croc', 3.4],
        ['wolf', 2.87],
        ['marsh', 3.6975],
      ]) {
        const model = (await loader.loadAsync('/g/' + id + '.json')).scene
        const data = await fetch(id === 'marsh' ? '/g/marsh_moves.json' : '/c/' + id + '.json').then((r) =>
          r.json(),
        )
        const g = (animals[id] = new T.Group()),
          bb = new T.Box3().setFromObject(model)
        g.scale.setScalar(len / (bb.max.z - bb.min.z))
        model.position.y = -bb.min.y
        g.add(model)
        scene.add(g)
        if (id === 'croc') {
          const clips = Object.fromEntries(
            Object.entries(data).map(([k, v]) => [k, T.AnimationClip.parse(v)]),
          )
          window.rig = crocMotion(T, g, clips)
        } else {
          if (id === 'marsh') fitMarsh(T, g, g.scale.y)
          const mix = new T.AnimationMixer(model)
          mix
            .clipAction(
              id === 'wolf' ? T.AnimationClip.parse(data.wolf_idle) : calibratedClip(T, 'idle', data.idle),
            )
            .play()
          mix.update(0.4)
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
      // 水面固定，兩岸坡度相同，讓座標和腳底共用一個斜面。
      const bank = (x, z) => -Math.max(0, Math.min(0.66, (z - 9) * 0.25, (20 - z) * 0.25))
      const shore = ground.clone()
      for (let i = 0; i < shore.attributes.position.count; i++)
        shore.attributes.position.setZ(i, bank(0, -shore.attributes.position.getY(i)))
      shore.computeVertexNormals()
      const { croc, wolf, marsh } = animals
      const canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d')
      window.draw = ({
        t,
        dt = 1 / 60,
        z = 0,
        yaw = 0,
        water = 0,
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
        wolf.visible = marsh.visible = group
        croc.position.set(0, 0, z)
        croc.rotation.y = yaw
        land.geometry = water ? shore : ground
        rig.update(dt, water ? bank : () => 0, water ? -0.015 : -1, action, t)
        if (!render) return
        const y = croc.position.y,
          f = z + target
        pool.visible = !!water
        pool.position.y = -0.015
        if (group) {
          wolf.position.set(-0.38, 0, 3.45)
          marsh.position.set(-0.38, 0, -3.6)
          wolf.rotation.y = marsh.rotation.y = 0.22
        }
        sun.position.set(4, 7, f + 4)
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
        const aim = y + (group ? 0.46 : 0.31)
        cam.position.set(
          d * Math.sin(az) * Math.cos(el),
          aim + d * Math.sin(el),
          f + d * Math.cos(az) * Math.cos(el),
        )
        cam.lookAt(0, aim, f)
        renderer.render(scene, cam)
        ctx.drawImage(renderer.domElement, 0, 0)
        ctx.fillStyle = '#0e1b20db'
        ctx.fillRect(0, 0, w, 44)
        ctx.fillStyle = '#eff7ed'
        ctx.font = 'bold 20px "Noto Sans CJK TC"'
        ctx.fillText(label, 20, 29)
        return canvas.toDataURL('image/jpeg', 0.94).split(',')[1]
      }
    })
    const frame = async (data) => {
      const s = await p.evaluate((o) => draw(o), data)
      if (errors.length) throw Error(errors.join('\n').slice(0, 1400))
      if (s) return Buffer.from(s, 'base64')
    }
    const save = async (name, data) => fs.writeFileSync(path.join(dir, name + '.jpg'), await frame(data))
    if (!process.argv[3]) {
      for (const night of [false, true])
        for (const [i, d] of [24, 15, 10.8].entries()) {
          await save('group' + (+night * 3 + i), {
            night,
            t: 0,
            group: true,
            d,
            w: 1440,
            az: 1.37,
            el: 0.24,
            label: (night ? '夜間' : '日間') + '    ' + d + ' m     灰狼  ／  普通鱷魚  ／  沼背獸',
          })
        }
      for (const [i, t] of [0, 0.49, 0.65, 1.39].entries())
        await save('detail' + i, {
          t,
          action: 'croc_snap',
          w: 1280,
          az: 1.15,
          el: 0.19,
          d: 1.64,
          target: 1.1,
          label: '岸上咬     ' + t.toFixed(2) + ' s',
        })
      await save('full', { t: 0, w: 1280, d: 3.6, az: 1.36, label: '普通鱷魚    3.4 m' })
      await save('night', { night: true, t: 0, w: 1280, d: 3.6, az: 1.36, label: '夜間    普通鱷魚' })
      await save('teeth', {
        night: true,
        t: 0.49,
        action: 'croc_snap',
        w: 1280,
        az: 1.15,
        el: 0.19,
        d: 1.64,
        target: 1.1,
        label: '夜間    岸上咬',
      })
    }
    if (process.argv[3] === 'film') {
      const film = spawn(
        'ffmpeg',
        [
          '-loglevel',
          'error',
          '-y',
          '-f',
          'image2pipe',
          '-framerate',
          '30',
          '-c:v',
          'mjpeg',
          '-i',
          '-',
          '-an',
          '-c:v',
          'libx264',
          '-threads',
          '3',
          '-crf',
          '16',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          path.join(dir, 'croc.mp4'),
        ],
        { stdio: ['pipe', 'inherit', 'inherit'] },
      )
      const done = new Promise((ok, no) => film.on('exit', (c) => (c ? no(Error('編碼 ' + c)) : ok())))
      let tile = 0
      try {
        const shot = async (length, at, marks) => {
          for (let i = 0; i < length * 60; i++) {
            const t = i / 60,
              pose = at(t),
              render = i % 2 === 0
            const data = await frame({ t, ...pose, render })
            if (!render) continue
            if (!film.stdin.write(data)) await new Promise((ok) => film.stdin.once('drain', ok))
            if (marks.includes(i))
              fs.writeFileSync(path.join(dir, 'pose' + String(tile++).padStart(2, '0') + '.jpg'), data)
          }
        }
        const ease = (x) => ((x = Math.max(0, Math.min(1, x))), x * x * (3 - 2 * x))
        await shot(
          5,
          (t) => ({
            z: Math.max(0, t - 1.2) * 0.4315 + Math.max(0, t - 3.1) * 0.7285,
            az: 1.23 + t * 0.09,
            el: 0.25,
            d: 4.08,
            label: t < 1.2 ? '待機' : t < 3.1 ? '走路    0.43 m/s' : '快速小跑    1.16 m/s',
          }),
          [32, 124, 240],
        )
        await shot(
          3,
          (t) => ({
            z: 6,
            yaw: t < 1.5 ? 0.65 * t : 0.975 - 1.55 * (t - 1.5),
            el: 0.72,
            d: 4.4,
            az: 1.78,
            label: t < 1.5 ? '原地轉' : '急轉',
          }),
          [60, 146],
        )
        await shot(
          7,
          (t) => {
            const s = t - 2.4,
              dash = 4 * Math.min(1, Math.max(0, (s - 0.8) / 0.35))
            const wide = ease((s + 0.2) / 0.83) * (1 - ease((s - 1.23) / 0.85))
            return {
              z: 9 + t + dash,
              water: true,
              el: 0.3,
              az: 1.38,
              d: 4 + 4.1 * wide,
              target: 0.05 + wide * (2 - dash),
              action: 'croc_lunge',
              t: s,
              label:
                t < 0.9
                  ? '淺水步行'
                  : t < 2.1
                    ? '入水'
                    : s < 0
                      ? '游泳'
                      : s < 0.8
                        ? '衝咬    預備 0.80 秒'
                        : s < 1.15
                          ? '衝咬    出招 0.35 秒'
                          : s < 2.05
                            ? '衝咬    收招 0.90 秒'
                            : t < 5
                              ? '游泳'
                              : t < 6.94
                                ? '出水'
                                : '上岸',
            }
          },
          [22, 96, 136, 188, 202, 246, 326, 398],
        )
        await shot(
          2,
          (t) => ({
            z: 1,
            action: 'croc_snap',
            t: t - 0.25,
            d: 2.25,
            el: 0.19,
            az: 1.19,
            target: 0.87,
            label:
              t < 0.75
                ? '岸上咬    預備 0.50 秒'
                : t < 0.95
                  ? '岸上咬    出招 0.20 秒'
                  : '岸上咬    收招 0.70 秒',
          }),
          [42, 54, 86],
        )
        await shot(
          4.6,
          (t) => ({
            z: 4,
            d: 3.95,
            az: 1.15,
            el: 0.32,
            action: t < 0.95 ? 'light' : t < 2.15 ? 'heavy' : 'dead',
            t: t - (t < 0.95 ? 0.25 : t < 2.15 ? 1 : 2.15),
            label: t < 0.95 ? '輕受擊' : t < 2.15 ? '重受擊' : t < 3.5 ? '死亡    伏地停住' : '死亡    淡出',
          }),
          [20, 68, 182, 232],
        )
      } finally {
        film.stdin.end()
        await done
      }
    }
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
