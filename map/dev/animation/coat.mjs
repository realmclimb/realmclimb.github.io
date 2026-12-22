// 模型共用幾何，UV 接縫的副本已在 Blender 用同一組權重處理。
import patches from './belly_weights.mjs'
const done = new WeakSet()
export function bindCoat(skin, sp) {
  const patch = patches[sp],
    g = skin.geometry
  if (!patch || done.has(g)) return
  const { skinIndex: ids, skinWeight: w } = g.attributes
  if (ids.count !== patch[0] || !w.normalized || !(w.array instanceof Uint8Array)) return
  const bytes = atob(patch[1])
  for (let k = 0; k < bytes.length; k += 10) {
    const i = (bytes.charCodeAt(k) + 256 * bytes.charCodeAt(k + 1)) * 4
    for (let j = 0; j < 4; j++) {
      ids.array[i + j] = bytes.charCodeAt(k + 2 + j)
      w.array[i + j] = bytes.charCodeAt(k + 6 + j)
    }
  }
  ids.needsUpdate = w.needsUpdate = true
  done.add(g)
}
