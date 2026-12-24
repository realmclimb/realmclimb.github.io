// 從 map/ 跑。預設與退件版比較。淺層取出時可傳入那版的 combat.js 路徑。
// 固定相機、光柵尺寸與地面坡度。其他物種各測水、陸兩次，鱷魚只比陸地衝咬。
const { chromium } = require('playwright'),
  fs = require('fs'),
  cp = require('child_process')
const src = fs.readFileSync('dev/combat/combat.js', 'utf8'),
  old = process.argv[2]
    ? fs.readFileSync(process.argv[2], 'utf8')
    : cp.execFileSync('git', ['show', 'b85d6951:map/dev/combat/combat.js'], { encoding: 'utf8' })
const cut = (s) => s.slice(s.indexOf('function warningMesh('), s.indexOf('function makeTel2('))
;(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  try {
    const page = await b.newPage()
    await page.addScriptTag({ path: 'vendor/three-0.128.0/three.min.js' })
    const stats = await page.evaluate(
      ([before, after, defs]) => {
        const C = Function(defs + ';return MOBCB')()
        const r = new THREE.WebGLRenderer({ preserveDrawingBuffer: true }),
          cam = new THREE.PerspectiveCamera(45, 1, 0.1, 100)
        r.setSize(320, 320)
        cam.position.set(0, 10, 8)
        cam.lookAt(0, 0, -2)
        const gl = r.getContext()
        function draw(source, sp, M, wet) {
          const scene = new THREE.Scene()
          const [make, fit] = Function(
            'scene',
            'walkNear',
            'walkTop',
            'mobReach',
            'mobSupport',
            'waterAt',
            'tide',
            source + ';return [warningMesh,fitWarning]',
          )(
            scene,
            () => {},
            (x, y) => 0.08 * (x - 600),
            (...a) => a[3],
            () => 0,
            () => (wet ? 0.85 : -1),
            'mid',
          )
          const T = make(C[sp], M)
          T.visible = true
          T.material.uniforms.uF.value = 0.65
          fit({ sp, X: 600, Y: 550, y: 0, head: 0.12, cb: { ...C[sp], t: 0, lx: 600, ly: 550 } }, T, M)
          r.render(scene, cam)
          let a = new Uint8Array(320 * 320 * 4)
          gl.readPixels(0, 0, 320, 320, gl.RGBA, gl.UNSIGNED_BYTE, a)
          if (!a.some(Boolean)) throw Error('預警沒有畫出來')
          return a
        }
        let total = 0,
          bad = 0
        for (const sp of Object.keys(C))
          for (const [id, M] of Object.entries(C[sp].moves))
            for (const wet of [false, true]) {
              if (sp === 'croc' && (wet || M.mouth)) continue
              const x = draw(before, sp, M, wet),
                y = draw(after, sp, M, wet)
              total++
              const changes = x.filter((v, i) => y[i] !== v).length
              if (changes) throw Error([sp, id, wet, changes].join(' '))
              bad += changes
            }
        return { total, bad }
      },
      [cut(old), cut(src), src.slice(src.indexOf('const MOBCB='), src.indexOf('const ang=a=>'))],
    )
    console.log(stats)
    if (!stats.total || stats.bad) process.exitCode = 1
  } finally {
    await b.close()
  }
})()
