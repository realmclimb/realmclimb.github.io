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
    const d = p.director,
      b = d.b,
      bort = surface(b, d.stage, d.G)
    let palm = 0,
      knee = 0,
      stand = 0,
      penetration = 0,
      slide = 0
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
      const u = t - l.cut
      if (u >= 0) {
        l.release(t)
        b.apply(d.stage)
        const v = bort()
        penetration = Math.max(penetration, -v.lh, -v.rh, -v.lk, -v.rk, -v.lf, -v.rf, -v.toe)
        if (u >= 0.38 && u <= 0.6) palm = Math.max(palm, Math.abs(v.lh), Math.abs(v.rh))
        if (u >= 1.29 && u < 1.46) knee = Math.max(knee, Math.abs(v.rk))
        if (u >= 2.21) stand = Math.max(stand, Math.abs(v.lf), Math.abs(Math.min(v.rf, v.toe)))
        for (const s of ['Left', 'Right']) {
          const key = 'b' + s,
            pt = b.pos(s + 'Foot').clone()
          if (u < 1.1 || (s === 'Right' && u > 1.48 && u < 1.94)) {
            prev[key] = null
            continue
          }
          if (prev[key]) slide = Math.max(slide, pt.distanceTo(prev[key]))
          prev[key] = pt
        }
      }
      const [x, y, z] = l.camera(t).eye
      floor = Math.min(floor, z - ground(x, y))
    }
    const result = { grip, shoe, slip, floor, palm, knee, stand, penetration, slide }
    if (!(Math.max(grip, shoe, slip, palm, knee, stand, penetration, slide) < 0.01 && floor > 0.3)) throw Error(JSON.stringify(result))
    return result
  } finally {
    l.dispose()
    h.restore()
    p.director.b.restore()
  }
}
