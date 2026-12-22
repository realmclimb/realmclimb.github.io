// 手動演練頁載入後，在主控台執行說明中的指令。只讀取當下實際可見的裝備。
import { surfaces } from '../animation/weapon_still/sweep.mjs'

export async function checkString(ex, T, all = false) {
  const { model, motion } = ex
  if (motion?.kind !== 'bo') throw Error('請開啟弓的手動演練頁')
  const { props, play, rows, fit } = motion
  const { collect, tree, distance } = surfaces(T, fit)
  const body = tree(collect(model.root, 'hair'))
  // 搭弦前後使用一條或兩條弦，第一次可見時才建立各自的三角面樹。
  const parts = ['string', 'thread', 'arrow', 'bow', 'bag']
  const gear = {}
  const n = Math.ceil(rows.find((r) => r[0] === 'drill')[2] * 60)
  const frames = all ? Array.from({ length: n }, (_, i) => i) : [179, 180, 471, 472, 637, 638, 723, 724]
  const cross = []
  for (const i of frames) {
    play('drill', i / 60, 1 / 60, false)
    const mesh = body()
    for (const k of parts) {
      const o = props[k]
      if (!o.visible) continue
      const update = (gear[k] ??= tree(collect(o, k)))
      if (distance(mesh, update(), 0.00001) === 0) cross.push([i, k])
    }
    if (i % 12 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return { sex: model.sex, frames: frames.length, cross }
}
