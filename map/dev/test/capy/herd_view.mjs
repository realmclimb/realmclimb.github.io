import { capyMoves, capyMotion } from '../../game/capy_motion.mjs'
import { stretchGuard } from './stretch.mjs'
export async function herdView({ T, scene, cam, ground, pool, animals, renderer, sun, sky, rig, gentle }) {
  const { capy } = animals
  for (const obj of Object.values(animals)) obj.visible = obj === capy
  const floor = (x, z) => -Math.min(0.95, Math.max(0, (-z - (gentle ? 1.45 : 2)) * (gentle ? 0.36 : 0.53)))
  const pos = ground.attributes.position
  for (let i = 0; i < pos.count; i++) pos.setZ(i, floor(0, -pos.getY(i)))
  pos.needsUpdate = true
  ground.computeVertexNormals()
  pool.position.set(0, 0, gentle ? -11.45 : -12)
  pool.scale.set(1, 0.25, 1)
  const page = await (await fetch('/index.html')).text()
  const src = page.slice(page.indexOf('function warningMesh('), page.indexOf('function makeTel2('))
  const { warningMesh, fitWarning } = Function(
    'scene',
    'walkNear',
    'walkTop',
    'waterAt',
    'tide',
    'mobReach',
    src + ';return {warningMesh,fitWarning}',
  )(
    scene,
    () => {},
    (x, y) => floor(x - 600, 550 - y),
    () => 0,
    0,
    (x, y, h, d) => d,
  )
  const idle = T.AnimationClip.parse((await (await fetch('/c/capy.json')).json()).capy_idle)
  const M = capyMoves.capy_charge
  const herd = Array.from({ length: 4 }, (_, i) => {
    const g = i ? T.SkeletonUtils.clone(capy) : capy
    if (i) scene.add(g)
    const controller = i ? capyMotion(T, g, { capy_idle: idle }) : rig
    const guard = stretchGuard(T, g.getObjectByProperty('isSkinnedMesh', true), g.scale.x)
    const cb = { body: 0.85, wind: M.wind }
    return { g, controller, guard, cb, tel: warningMesh(cb, M) }
  })
  const marker = new T.Mesh(
    new T.CylinderGeometry(0.3, 0.3, 0.9, 20),
    new T.MeshStandardMaterial({ color: 0x45ffff }),
  )
  marker.castShadow = true
  scene.add(marker)
  sun.position.set(4, 8, 2)
  sun.target.position.z = -1
  sky.color.setHex(0xbfdcff)
  sky.groundColor.setHex(0x997961)
  sky.intensity = 0.588
  sun.color.setHex(0xffefdb)
  sun.intensity = 1.26
  scene.background = new T.Color(0x91b6c2)
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d')
  canvas.width = 960
  canvas.height = 540
  renderer.setSize(960, 540)
  cam.position.set(1.2, 6.2, 9.6)
  cam.lookAt(0, 0.28, -1.2)
  cam.fov = 39
  cam.updateProjectionMatrix()
  const ms = []
  window.metrics = { ms, max: 0 }
  return ({ t, mobs, player, hits, skip }) => {
    marker.position.set(player[0], floor(player[0], -player[1]) + 0.45, -player[1])
    marker.material.color.setHex(hits ? 0xff8544 : 0x45ffff)
    for (const [i, [x, y, h, phase, time, mv, limit]] of mobs.entries()) {
      const { g, controller, guard, cb, tel } = herd[i]
      g.position.set(x, floor(x, -y), -y)
      g.rotation.y = Math.PI - h
      const start = performance.now()
      controller.drive(1 / 30, floor, (phase === 'rest' || phase === 'delay') && g.position.y === 0, 0, {
        phase,
        st: phase,
        t: time,
        mv,
      })
      ms.push(performance.now() - start)
      guard.sample(Math.round(t * 30))
      window.metrics.max = Math.max(window.metrics.max, guard.max)
      tel.visible = phase === 'wind' || phase === 'strike'
      if (phase === 'wind') {
        cb.t = time
        fitWarning({ sp: 'capy', X: 600 + x, Y: 550 + y, head: h, y: g.position.y, cb }, tel, M)
        tel.material.uniforms.endZ.value = limit + 0.6 * cb.body + 0.9
      }
      tel.material.uniforms.uF.value = phase === 'wind' ? time / M.wind : 1
      tel.material.uniforms.uA.value = +(phase === 'strike')
    }
    if (skip) return
    const focus = gentle ? 0 : Math.min(1, Math.max(0, (t - 3.4) / 1.3), Math.max(0, (10 - t) / 3.5)) * 3.8
    cam.position.x = 1.2 + focus
    cam.lookAt(focus, 0.28, gentle ? -1 : 0)
    sun.position.x = 4 + focus
    sun.target.position.x = focus
    renderer.render(scene, cam)
    ctx.drawImage(renderer.domElement, 0, 0)
    ctx.fillStyle = '#10222bed'
    ctx.fillRect(0, 0, 960, 44)
    ctx.font = 'bold 20px "Noto Sans CJK TC"'
    ctx.fillStyle = '#f7f5ed'
    const title =
      t < 2
        ? '覓食'
        : t < 2.8
          ? '抬頭警戒'
          : t < 3.65
            ? '依序預備'
            : t < 5.8
              ? gentle
                ? '衝撞・入水'
                : '避開陡岸'
              : t < 9.5
                ? '陸續回岸'
                : '分散覓食'
    ctx.fillText(
      (gentle ? '緩岸 36%' : '原場地 53%') + '   ／   ' + title + '    ' + t.toFixed(2) + ' s',
      18,
      29,
    )
    ctx.fillText('圓柱為測試玩家    命中 ' + hits, 690, 29)
    return canvas.toDataURL('image/jpeg', 0.94).split(',')[1]
  }
}
