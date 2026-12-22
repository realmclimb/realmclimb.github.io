// 野鹿、岩羊吃草：原片低頭到最底時嘴還離地二十幾公分，短草或泥地上看起來沒吃到。
// 用嘴尖的蒙皮量高度，把差的那段平均分給頸根、頸中往下壓；有草就停在草尖（m.bite 公尺），沒草到離地 6 公分，再加啃食的小點頭。只改畫面。
import { ease } from './timing.mjs'
export function grazeReach(T, m, skin) {
  const { position, skinIndex, skinWeight } = skin.geometry.attributes, { bones, boneInverses } = skin.skeleton
  // 鼻尖：頭頸部靜姿最前面的那一點。骨名和部位對不上（野鹿的口鼻掛在 neck2、head 只管一邊的角），所以從鼻尖的主骨往上找頸鏈
  let tip = 0, best = -Infinity, bone
  for (let i = 0; i < position.count; i++) {
    let k = 4 * i
    for (let j = k + 1; j < 4 * i + 4; j++) if (skinWeight.array[j] > skinWeight.array[k]) k = j
    const b = bones[skinIndex.array[k]]
    if (/^(neck|head|jaw)/.test(b.name) && position.getZ(i) > best) (best = position.getZ(i)), (tip = i), (bone = b)
  }
  const legs = (b) => { let has = false; b.traverse((o) => (has ||= /^(front|clavicle)/.test(o.name))); return has }
  const chain = []
  for (let b = bone; b?.isBone && !legs(b); b = b.parent) chain.unshift(b)
  if (chain.length < 2) return null
  // 頸根轉整條頸，再轉口鼻那一節（離鼻尖最近、又離頸根夠遠的關節）
  const neck = chain[0], p0 = new T.Vector3(), p1 = new T.Vector3()
  neck.getWorldPosition(p0)
  let head = chain[1]
  for (const b of chain.slice(1)) if (b.getWorldPosition(p1).distanceTo(p0) > 0.12 * m.spec.len) { head = b; break }
  const spot = new T.Vector3(), probes = []
  let sum = 0
  for (let j = 4 * tip; j < 4 * tip + 4; j++) sum += skinWeight.array[j]
  for (let j = 4 * tip; j < 4 * tip + 4; j++) if (skinWeight.array[j]) probes.push({ b: bones[skinIndex.array[j]], w: skinWeight.array[j] / sum, p: new T.Vector3().fromBufferAttribute(position, tip).applyMatrix4(skin.bindMatrix).applyMatrix4(boneInverses[skinIndex.array[j]]) })
  const parts = [neck, head], v = new T.Vector3(), a = new T.Vector3(), h = new T.Vector3(), fwd = new T.Vector3(), axis = new T.Vector3(), q = new T.Quaternion(), up = new T.Quaternion(), saved = parts.map(() => new T.Quaternion())
  // 岩羊的鬍子比鼻尖低，嘴要多留一點高度才不會插進土裡
  const beard = m.sp === 'ibex' ? 0.015 : 0
  let on = false, w = 0, time = 0
  const mouth = () => { m.g.updateMatrixWorld(true); spot.setScalar(0); for (const p of probes) spot.addScaledVector(v.copy(p.p).applyMatrix4(p.b.matrixWorld), p.w); return spot }
  function turn(b, angle) {
    axis.set(1, 0, 0).applyQuaternion(m.g.quaternion)
    b.parent.getWorldQuaternion(up).invert()
    b.quaternion.premultiply(q.setFromAxisAngle(axis.applyQuaternion(up), angle))
  }
  return {
    get height() { return mouth().y },
    restore() { if (on) parts.forEach((b, i) => b.quaternion.copy(saved[i])); on = false },
    show(dt, fresh, amount, floor) {
      const eat = m.graze && m.restFor && m.cb.st === 'roam', u = eat ? 1 - m.t / m.restFor : 1
      const want = eat ? ease((u - 0.1) / 0.16) * ease((0.92 - u) / 0.14) : 0
      w = fresh ? want : w + Math.max(-dt * 5, Math.min(dt * 5, want - w))
      time += dt
      if (w * amount < 0.002) return
      on = true
      parts.forEach((b, i) => saved[i].copy(b.quaternion))
      // 一口一口：嘴往下探、扯一下、抬一點
      const chew = 0.018 * Math.max(0, Math.sin(time * 9.5)) ** 2 + 0.012 * Math.sin(time * 3.1)
      // 真的在吃草的鹿、羊：頸往前下方伸，口鼻在前蹄前面、臉朝下約七十度。先決定臉的角度，再反推頸要指到哪
      fwd.set(0, 0, 1).applyQuaternion(m.g.quaternion)
      const pitch = (o, x) => Math.atan2(x.y - o.y, (x.x - o.x) * fwd.x + (x.z - o.z) * fwd.z)
      for (let pass = 0; pass < 2; pass++) {
        mouth()
        neck.getWorldPosition(a)
        head.getWorldPosition(h)
        const ground = floor && Math.abs(floor(m.g.position.x, m.g.position.z) - m.y) < 0.04 ? floor(spot.x, spot.z) : m.y
        const l = a.distanceTo(h), snout = h.distanceTo(spot), face = m.sp === 'ibex' ? -1.45 : -1.3, dy = ground + (m.bite || 0.055) + beard + chew - snout * Math.sin(face) - a.y
        turn(neck, pitch(a, h) - Math.asin(Math.max(-0.95, Math.min(0.6, dy / l))))
        mouth()
        head.getWorldPosition(h)
        turn(head, pitch(h, spot) - face)
      }
      m.g.updateMatrixWorld(true)
      if (w * amount < 1) parts.forEach((b, i) => b.quaternion.slerp(saved[i], 1 - w * amount))
    },
  }
}
