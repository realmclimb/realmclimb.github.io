import { createBowFX } from '../../render/fx_bow.mjs'
import * as R from '../../game/skill_rules.mjs'
export async function render({ key, frames, n: counts, poses, shots }) {
  const T = window.THREE,
    id = 'bow' + key[0].toUpperCase() + key.slice(1)
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(512, 320)
  renderer.outputEncoding = T.sRGBEncoding
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(52, 1.6, 0.05, 70)
  const stone = await new T.TextureLoader().loadAsync('/tex/cobble.jpg')
  stone.wrapS = stone.wrapT = T.RepeatWrapping
  stone.repeat.set(23, 23)
  stone.encoding = T.sRGBEncoding
  const ground = new T.Mesh(
    new T.PlaneGeometry(90, 90),
    new T.MeshStandardMaterial({ map: stone, bumpMap: stone, bumpScale: 0.042, color: 0x8994aa }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  const sun = new T.DirectionalLight(0xffebcb),
    sky = new T.HemisphereLight(0xcde5ff, 0xffd696)
  sun.position.set(5, 8, -4)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  scene.add(ground, sun, sky)
  const mat = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true })
  const hero = new T.Mesh(undefined, mat)
  hero.castShadow = true
  scene.add(hero)
  const images = []
  for (let j = 0; j < frames.length; j++) {
    const n = counts[j]
    const bytes = await (await fetch('/' + j)).arrayBuffer()
    const g = (hero.geometry = new T.BufferGeometry())
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(bytes, 0, n * 3), 3))
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(bytes, n * 12, n * 3), 3))
    g.setIndex(new T.BufferAttribute(new Uint32Array(bytes, n * 24), 1))
    const me = { X: 0, Y: 0, head: 0 },
      m = { X: 0, Y: key === 'hop' ? 0 : 5, cb: { hp: 1, body: 0.4 } }
    const fx = createBowFX(T, scene, { tier: 4 }),
      c = R.startCast(id, { me, d: {}, cast: 1, target: m })
    fx.start(id, 1, [0, 0, 0])
    const pose = (t) => {
      const p = poses[Math.min(poses.length - 1, Math.round(t * 120))],
        world = ([x, y, z]) => [x, y, z + me.Y]
      return { tip: world(p.tip), string: world(p.string), ends: p.ends.map(world), base: [0, 0, me.Y] }
    }
    const W = {
      me,
      shots: [],
      zones: [],
      enemies: () => [m],
      move: (ds, h) => {
        me.Y += ds * Math.cos(h)
      },
      hit: () => fx.hit(1, [m.X, key === 'bind' ? 0.14 : 1, m.Y - 0.4]),
      cue(name, c, q) {
        if (name === 'mark') fx.mark(1, q, pose(shots[0]))
        if (name === 'shot') {
          q.first = c.t - c.time.at - q.hit.i * c.time.gap
          fx.shot(1, q, pose(shots[q.hit.i]))
        }
      },
    }
    const time = frames[j]
    for (let t = 0; t < time - 1e-7;) {
      const dt = Math.min(1 / 120, time - t)
      t += dt
      if (c.S.hold && t > 1.200001) R.release(c)
      R.stepCast(c, dt, W)
      for (const q of W.shots) {
        R.stepShot(q, q.first ?? dt, W)
        q.first = null
      }
      for (const z of W.zones) R.stepZone(z, dt, W)
      fx.update(dt, pose(t))
    }
    hero.position.z = me.Y
    for (let row = 0; row < 4; row++) {
      const night = row % 2,
        side = row >= 2
      scene.background = new T.Color(night ? 0x102442 : 0xbddced)
      scene.fog = new T.Fog(scene.background, 9, 54)
      sky.intensity = night ? 0.47 : 1.05
      sun.color.set(night ? 0x92bcff : 0xffebcb)
      sun.intensity = night ? 0.5 : 1.22
      const z = me.Y
      cam.position.set(...(side ? [4.32, 1.21, z + 2.1] : [2.15, 3.48, z - 3.0]))
      if (key === 'rain' && j > 0) cam.position.set(...(side ? [5.16, 1.58, 5] : [2.9, 4.67, -3.8]))
      cam.fov = side ? 44 : 52
      cam.updateProjectionMatrix()
      cam.lookAt(0, 0.91, z + (side ? 2.1 : 1.45))
      if (key === 'hop' && j === 0) {
        cam.position.set(...(side ? [4.45, 1.32, z + 1.17] : [2.15, 3.48, z - 3.0]))
        cam.lookAt(0, 0.91, z + 1.17)
      }
      if (key === 'rain' && j > 0) cam.lookAt(0, 0.55, side ? 5 : 3.8)
      renderer.render(scene, cam)
      images[3 * row + j] = renderer.domElement.toDataURL()
    }
    g.dispose()
    fx.dispose()
  }
  renderer.dispose()
  return images
}
