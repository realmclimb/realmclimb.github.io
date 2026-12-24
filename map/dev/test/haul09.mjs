// 09 選項出現時重採樣。只掛臨時繩尾，不改變任務或柱身。
import { haul09 } from '../animation/haul09.mjs'
import { surface } from './rescue_surface.mjs'

export function measureHaul(ground, p = window.__act2.pillar) {
  if (!p.director || p.state !== 'fallen' || p.carry || p.haul || p.anim) throw Error('請等倒柱停穩，在選項出現後測試')
  const inverse = p.director.stage.matrix.clone().invert()
  ground ??= (x, y) => {
    const v = new p.director.h.T.Vector3(x - 600, 0, 550 - y).applyMatrix4(inverse)
    return p.director.G(v.x, v.z)
  }
  const h = p.director.h,
    l = haul09(h.T, h, ground, p)
  try {
    const skin = surface(h, l.stage, l.G),
      prev = {}
    let grip = 0,
      shoe = 0,
      slip = 0,
      floor = Infinity
    for (let i = 0; i < l.end * 30; i++) {
      const t = i / 30
      l.pose(t)
      h.apply(l.stage)
      const a = skin()
      if (t >= 0.78 && t <= 3.66) grip = Math.max(grip, ...l.grips)
      shoe = Math.max(shoe, Math.abs(a.lf), Math.abs(Math.min(a.rf, a.toe)))
      for (const side of ['Left', 'Right']) {
        const v = h.pos(side + 'Foot').clone()
        if (prev[side]) slip = Math.max(slip, v.distanceTo(prev[side]))
        prev[side] = v
      }
      const [x, y, z] = l.camera(t).eye
      floor = Math.min(floor, z - ground(x, y))
    }
    const result = { grip, shoe, slip, floor }
    if (!(Math.max(grip, shoe, slip) < 0.01 && floor > 0.3)) throw Error(JSON.stringify(result))
    return result
  } finally {
    l.dispose()
    h.restore()
  }
}
