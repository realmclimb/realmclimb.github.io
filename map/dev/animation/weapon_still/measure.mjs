import { surfaces } from './sweep.mjs'

export function measure(T, fit) {
  const { v, model, props, hands } = fit
  const { build, face, collect, distance } = surfaces(T, fit, true)
  const body = collect(model.root, 'hair')
  const torso = build(body.filter((f) => f.p.some((p) => /cloak|Spine|Hips|UpLeg/.test(p.tag)))),
    all = build(body),
    report = {},
    finger = {},
    trees = {}
  for (const [name, o] of Object.entries(props)) {
    const tree = build(collect(o, name))
    trees[name] = tree
    report[name] = {
      ...distance(all, tree),
      back: distance(torso, tree).mm,
      floor: +(tree.box.min.y * 1000).toFixed(2),
    }
  }
  const names = Object.keys(props)
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i],
        b = names[j]
      report[a + '-' + b] = distance(trees[a], trees[b])
    }
  for (const side of Object.keys(hands)) {
    const weapon =
      side === 'Left'
        ? trees.grip || trees.left || trees.bow || trees.sword
        : trees.right || trees.staff || trees.sword
    finger[side] = {}
    for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
      const group = body.filter((t) => t.p.some((p) => p.tag.startsWith(side + 'Hand' + f)))
      finger[side][f] = distance(build(group), weapon).mm
    }
  }
  // 指尖穿入另一指會留下交線。只計分離的三角形，排除共邊與 UV 縫。
  const crosses = {},
    stretch = {},
    palms = []
  for (const side of ['Right', 'Left']) {
    const fs = body.filter((f) => f.p.every((p) => p.tag.startsWith(side + 'Hand')))
    palms.push(build(fs.slice()))
    let longest = 0,
      worst
    for (const { p } of fs)
      for (let j = 0; j < 3; j++) {
        const a = p[j],
          b = p[(j + 1) % 3],
          len = a.rest.distanceTo(b.rest)
        if (len > 0.002 && a.distanceTo(b) / len > longest) {
          longest = a.distanceTo(b) / len
          const hand = model.bones[side + 'Hand'],
            o = model.root.getObjectByName('Mesh_0'),
            inv = o.skeleton.boneInverses[o.skeleton.bones.indexOf(hand)]
          worst = [a, b].map((h) => [
            h.tag,
            ...h.rest
              .clone()
              .applyMatrix4(inv)
              .toArray()
              .map((x) => Math.round(1000 * x)),
          ])
        }
      }
    stretch[side] = [+longest.toFixed(3), worst]
    const counts = {}
    for (let i = 0; i < fs.length; i++)
      for (let j = 0; j < i; j++) {
        const a = fs[i],
          b = fs[j]
        if (!a.box.intersectsBox(b.box)) continue
        if (a.p.some((p) => b.p.some((q) => p.distanceToSquared(q) < 1e-10))) continue
        if (face(a, b) !== 0 && face(b, a) !== 0) continue
        const tag = (f) => f.p[0].tag.replace(side + 'Hand', '') || 'Palm'
        const key = [tag(a), tag(b)].sort().join('/')
        counts[key] = (counts[key] || 0) + 1
      }
    crosses[side] = counts
  }
  const arms = {}
  const forearm = build(body.filter((f) => f.p.every((p) => p.tag === 'LeftForeArm')))
  const movers = build(body.filter((f) => f.p.some((p) => /Arm|Hand/.test(p.tag))))
  for (const [name, tree] of Object.entries(trees)) arms[name] = distance(movers, tree).mm
  let guard
  if (trees.shield && trees.grip) {
    const chin = body
      .flatMap((f) => f.p)
      .filter((p) => p.tag === 'Head' && Math.abs(p.x - fit.center.x) < 0.045 && p.z > fit.center.z + 0.085)
    const under = Math.min(...chin.map((p) => p.y))
    const delta = props.shield.position.y - model.bones.Spine1.getWorldPosition(v()).y
    guard = {
      arm: distance(forearm, trees.shield).mm,
      chin: Math.round((under - trees.shield.box.max.y) * 1000),
      sternum: Math.round(delta * 1000),
    }
  }
  return { report, finger, crosses, stretch, handsApart: distance(...palms).mm, arms, guard }
}
