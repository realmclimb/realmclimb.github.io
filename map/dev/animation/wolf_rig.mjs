import { bindCoat } from './coat.mjs'
import { smoothClip } from './curve.mjs'
import { wolf } from './species.mjs'
import { wolfPads } from './contacts.mjs'
// 同一份 JSON 按是否固定腿骨分開解析，僅共用片段，混合與播放狀態仍屬於各自的 mixer。
const freeClips = new WeakMap(), fixedClips = new WeakMap()
// 接管新建立、位於原點且尚未播放舊動作的四足模型。外層負責渲染比例與場景定位。
// map 的 prepModel 會先墊高內層；本播放器自行根據掌面定高，不能重複墊高。
export function wolfRig(THREE, root, clips, model = root, species = wolf) {
  if (model !== root) model.position.y = 0
  root.updateMatrixWorld(true)
  const skin = model.getObjectByProperty('isSkinnedMesh', true)
  bindCoat(skin,species===wolf?'wolf':species.clips?.idle?.startsWith('B_')?'boar':'')
  const mixer = new THREE.AnimationMixer(model),
    actions = {}
  for (const [name, c] of Object.entries(clips)) {
    const cache = species.fixedLegs ? fixedClips : freeClips
    let clip = cache.get(c)
    if (!clip) {
      clip = THREE.AnimationClip.parse(c)
      // 四肢保留原模型局部位移與比例，連受擊、死亡的混合格也只採旋轉。
      if (species.fixedLegs) {
        clip.tracks = clip.tracks.filter(t => !/^(front|rear|clavicle).*\.(position|scale)$/.test(t.name))
      }
      if (species.align?.clips.test(name)) {
        for (const t of clip.tracks) if (t.name === 'root.position') {
          t.values = t.values.slice()
          for (let i = 2; i < t.values.length; i += 3) t.values[i] += species.align.z
        }
      }
      cache.set(c, smoothClip(THREE, clip))
    }
    const a = mixer.clipAction(clip)
    a.paused = true
    a.setLoop(THREE.LoopOnce, 1)
    a.clampWhenFinished = true
    actions[name] = a
  }
  const { feet, vertex, bottom, minY } = wolfPads(THREE, root, skin, species)
  let prev, other
  function sample(name, time, next, t2, alpha = 0) {
    const a = actions[name],
      b = actions[next]
    if (prev && prev !== a && prev !== b) prev.stop()
    if (other && other !== a && other !== b) other.stop()
    a.play()
    a.time = time
    a.weight = 1 - alpha
    if (b) {
      b.play()
      b.time = t2
      b.weight = alpha
    }
    prev = a
    other = b
    mixer.update(0)
    // 壓縮片段的四元數不一定是單位長度，會讓子骨世界矩陣帶有微量縮放。
    if (species.fixedLegs) {
      const bones = skin.skeleton.bones
      for (let i = 0; i < bones.length; i++) bones[i].quaternion.normalize()
    }
    root.updateMatrixWorld(true)
  }
  // 片段裡四隻腳的站位比靜姿往前多少公尺
  const ahead = species.align ? species.align.z * root.getObjectByName('root').parent.getWorldScale(new THREE.Vector3()).z : 0
  return {
    species,
    ahead,
    root,
    skin,
    feet,
    vertex,
    actions,
    sample,
    bottom,
    minY,
    duration: (name) => actions[name].getClip().duration,
  }
}
export { skinGap, terrainHeight, settle, brushBlocked } from './mob_surface.mjs'
