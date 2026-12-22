import { prepareRun } from '../animation/weapon_still/run.mjs'
import { femaleMeshyParser } from '../animation/hero_retarget.mjs'
import { balanceArms, smoothRest, bakeStride } from '../animation/hero_contact.mjs'
import { createCloakWear } from '../game/cloak_wear.mjs'

async function json(path) {
  const r = await fetch(path)
  if (!r.ok) throw Error(path)
  return r.json()
}
export async function actor(T, renderer, sex) {
  const loader = new T.GLTFLoader().setMeshoptDecoder(window.MeshoptDecoder)
  const [face, raw, m, f, gs, sh, sw] = await Promise.all([
    json('cc/face.json'),
    json('c/hero_meshy.json'),
    json('cc/base_m.json'),
    json('cc/base_f.json'),
    ...['GS1', 'SH1', 'SW1'].map(async (name) => {
      const doc = await json((name === 'SW1' ? '' : 'dev/weapon19/') + 'm/' + name + '.json')
      const gl = await new Promise((ok, err) =>
        loader.parse(JSON.stringify(doc), name === 'SW1' ? 'm/' : 'dev/weapon19/', ok, err),
      )
      return gl.scene.children[0]
    }),
  ])
  const elements = {},
    X = {
      R3: renderer,
      face,
      det: {},
      look: { sex, hair: 0 },
      onView() {},
      async json(f) {
        const doc = await json(f),
          match = /h\/h(\d+)\.json$/.exec(f)
        if (match && doc.extras?.det) X.det[match[1]] = doc.extras.det
        return doc
      },
    }
  window.CCEMBED(X, {
    getElementById: (id) => (elements[id] ??= document.createElement(id === 'c' ? 'canvas' : 'div')),
    createElement: (t) => document.createElement(t),
    querySelectorAll: () => [],
  })
  await X.boot
  if (X.api.S.sex !== sex) await X.setCode(btoa(JSON.stringify({ sex, hair: 0 })))
  for (let i = 0; !X.api.C.hairObj && i < 200; i++) await new Promise((ok) => setTimeout(ok, 20))
  if (!X.api.C.hairObj) throw Error('髮型載入失敗')
  const root = X.root(),
    hero = new T.Group()
  hero.add(root)
  const cloak = createCloakWear(T, 'm/cloak_wolf.glb')
  await cloak.load()
  cloak.apply(root, sex, true)
  for (let i = 0; !root.userData.cloak && i < 300; i++) await new Promise((ok) => setTimeout(ok, 25))
  if (!root.userData.cloak) throw Error('披肩載入失敗')
  const mix = new T.AnimationMixer(root),
    actions = {},
    bones = {}
  root.traverse((b) => {
    if (b.isBone) bones[b.name.replace('mixamorig', '')] = b
  })
  const ratio = bones.Hips.position.y / 0.4316
  const parse = sex === 'm' ? (data) => T.AnimationClip.parse(data) : femaleMeshyParser(T, m, f)
  for (const [k, data] of Object.entries(raw)) {
    const c = parse(data)
    c.tracks = c.tracks.filter((track) => root.getObjectByName(track.name.split('.')[0]))
    if (sex === 'm')
      for (const t of c.tracks)
        if (t.name.endsWith('Hips.position')) for (let i = 0; i < t.values.length; i++) t.values[i] *= ratio
    if (k === 'MH_IDLE0') smoothRest(T, c, sex)
    if (k === 'MH_ROLL') {
      const rot = c.tracks.find((t) => t.name === 'mixamorigHips.quaternion'),
        shift = c.tracks.find((t) => t.name === 'mixamorigHips.position')
      const q = new T.Quaternion(),
        turn = new T.Quaternion(),
        up = new T.Vector3(0, 1, 0)
      for (let i = 0; i < rot.times.length; i++) {
        const u = rot.times[i] / c.duration,
          s = (a, b) => T.MathUtils.smoothstep(u, a, b)
        turn.setFromAxisAngle(up, -0.81 * s(0.03, 0.32) - 0.17 * s(0.48, 0.7) + 1.78 * s(0.73, 0.98))
        q.fromArray(rot.values, 4 * i)
          .premultiply(turn)
          .toArray(rot.values, 4 * i)
      }
      for (let i = 0; i < shift.times.length; i++) shift.values[3 * i] *= 0.12
    }
    if (k === 'MH_RUN') prepareRun(T, c)
    if (k === 'MH_WALK') bakeStride(T, root, c)
    balanceArms(T, root, c, sex)
    const a = (actions[k.slice(3)] = mix.clipAction(c))
    a.setLoop(T.LoopOnce, 1)
    a.clampWhenFinished = true
  }
  X.tick(0)
  hero.updateMatrixWorld(true)
  return { hero, root, X, cloak, gs, sh, sw, bones, actions, mix, sex }
}
