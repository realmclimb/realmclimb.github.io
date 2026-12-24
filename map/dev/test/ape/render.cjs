// 在 map 下執行 flock /tmp/rc_browser.lock node dev/test/ape/render.cjs dev/docs/ape
// 僅讀指定舊模型的三個 Git 物件，不需取出 assets。
const { execFileSync } = require('node:child_process')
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
      if (/^\/monkey\.(json|bin|webp)$/.test(a))
        return r.fulfill({
          body: execFileSync('git', ['show', 'HEAD:assets/model' + a], { cwd: root }),
          contentType: a.endsWith('webp') ? 'image/webp' : 'application/octet-stream',
        })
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
      const T = THREE
      const { capySurface } = await import('/dev/game/capy_motion.mjs')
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

      const loader = new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      const animals = {}
      const meta = await (await fetch('/monkey.json')).json()
      const buf = await (await fetch('/monkey.bin')).arrayBuffer()
      const geom = new T.BufferGeometry()
      const attribute = (key, type, size) =>
        new T.BufferAttribute(new type(buf, meta[key].offset, meta[key].bytes / type.BYTES_PER_ELEMENT), size)
      geom.setAttribute('position', attribute('pos', Float32Array, 3))
      geom.setAttribute('uv', attribute('uv', Float32Array, 2))
      geom.setIndex(attribute('idx', Uint16Array, 1))
      const normals = attribute('nrm', Int8Array, 4),
        packed = []
      for (let i = 0; i < meta.verts; i++) packed.push(normals.getX(i), normals.getY(i), normals.getZ(i))
      geom.setAttribute('normal', new T.Float32BufferAttribute(packed, 3))
      geom.normalizeNormals()
      const map = await new T.TextureLoader().loadAsync('/' + meta.tex)
      map.encoding = T.sRGBEncoding
      const monkey = new T.Mesh(geom, new T.MeshStandardMaterial({ map, roughness: 0.95 }))
      geom.computeBoundingBox()
      monkey.position.y = -geom.boundingBox.min.y
      scene.add(monkey)
      for (const [id, len, x] of [
        ['wolf', 2.87, -2.22],
        ['capy', 1.7, 0.67],
        ['boar', 2.55, 2.23],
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

        g.position.x = x
        g.rotation.y = id === 'boar' ? -0.3 : 0.39
        const mix = new T.AnimationMixer(model)
        mix.clipAction(T.AnimationClip.parse(data[id + '_idle'])).play()
        mix.update(0.4)
      }
      monkey.position.x = -0.72
      monkey.rotation.y = 0.39
      scene.traverse((o) => {
        if (!o.isMesh || o === land) return
        o.castShadow = o.receiveShadow = true
        o.frustumCulled = false
        const m = o.material
        for (const tex of [m.map, m.normalMap]) if (tex) tex.anisotropy = 8
        m.onBeforeCompile = (sh) => {
          compile(T, m, sh, false, {}, null)
          finish(sh, m, {}, 2, 'c', {}, null, sun, 'figure')
        }
      })

      const canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d')
      canvas.width = 1920
      canvas.height = 1080
      renderer.setSize(1920, 1080)
      sun.position.set(4, 7, 4)
      window.draw = (night, shot) => {
        const [d, angle, aim, el, label] = shot
        const group = d >= 5
        for (const a of Object.values(animals)) a.visible = group
        monkey.position.x = group ? -0.72 : 0
        monkey.rotation.y = angle
        cam.fov = group ? 40 : 32
        cam.updateProjectionMatrix()
        cam.position.set(0, aim + d * Math.sin(el), d * Math.cos(el))
        cam.lookAt(0, aim, 0)
        sky.color.setHex(night ? 0x8095ca : 0xbfdcff)
        sky.groundColor.setHex(night ? 0x413d4c : 0x997961)
        sky.intensity = night ? 0.32 : 0.588
        sun.color.setHex(night ? 0x7da8ff : 0xffefdb)
        sun.intensity = night ? 0.44 : 1.08 * 1.17
        scene.background = new T.Color(night ? 0x0d1728 : 0x91b6c2)
        renderer.render(scene, cam)
        ctx.drawImage(renderer.domElement, 0, 0)
        ctx.fillStyle = '#0e1b20db'
        ctx.fillRect(0, 0, canvas.width, 44)
        ctx.fillStyle = '#eff7ed'
        ctx.font = 'bold 20px "Noto Sans CJK TC"'
        ctx.fillText('果脊猴   ／   ' + (night ? '夜' : '日') + '   ' + label + '   ' + d + ' m', 20, 29)
        return canvas.toDataURL('image/jpeg', 0.96).split(',')[1]
      }
    })
    const shots = {
      near: [6, 0.39, 0.62, 0.17, '灰狼   ·   果脊猴   ·   潮背水豚   ·   野豬'],
      mid: [11, 0.39, 0.62, 0.2, '同框'],
      far: [24, 0.39, 0.62, 0.22, '同框'],
      front: [2.72, 0.06, 0.48, 0.1, '正面'],
      side: [2.54, 1.22, 0.49, 0.13, '側面'],
      back: [2.58, 2.67, 0.49, 0.18, '背面'],
      hands: [1.57, 0.23, 0.14, 0.24, '手掌'],
      face: [1.55, 0.21, 0.74, 0.01, '臉部'],
    }
    for (const night of [false, true])
      for (const [name, shot] of Object.entries(shots)) {
        const data = await p.evaluate(([n, s]) => draw(n, s), [night, shot])
        if (errors.length) throw Error(errors.join(' ').slice(0, 800))
        fs.writeFileSync(
          path.join(dir, (night ? 'night-' : 'day-') + name + '.jpg'),
          Buffer.from(data, 'base64'),
        )
      }
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
