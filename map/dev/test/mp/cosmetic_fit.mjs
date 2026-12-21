// 在含 ?cosmetic=demo 的遊戲就緒後由測試頁呼叫。使用多人用的實際角色和狼皮披肩。
// 掃描待機姿勢頂點，另測背劍三角面。不含 GPU 髮束動畫和未交付的正式模型。
import { createAvatarRuntime } from '../../../mp/avatar_runtime.mjs'
import { createWear } from '../../game/cosmetic_wear.mjs'

export function rigFor(H,cc) {
  const T=H.THREE, {root,look}=cc
  const sword=H.CB.sword.clone(true), hand=root.getObjectByName('mixamorigRightHand')
  root.updateMatrixWorld(true)
  const scale=1/hand.getWorldScale(new T.Vector3()).x
  const q=new T.Quaternion().fromArray(H.RTC[look.sex].mixamorigRightHand).invert()
  sword.rotation.set(Math.PI/2,0,0)
  sword.quaternion.premultiply(q)
  sword.scale.setScalar(scale)
  sword.position.set(0,.08*scale,.02*scale).applyQuaternion(q)
  hand.add(sword)
  const ratio=root.getObjectByName('mixamorigHips').position.y/.4316
  function make(key) {
    const src=H.MHJ[key]
    const clip=look.sex==='f' ? H.MHF(src) : T.AnimationClip.parse(src)
    clip.tracks=clip.tracks.filter(t=>root.getObjectByName(T.PropertyBinding.parseTrackName(t.name).nodeName))
    if (look.sex==='m') {
      for (const t of clip.tracks) if (/Hips\.position$/.test(t.name)) {
        for (let i=0;i<t.values.length;i++) t.values[i]*=ratio
      }
    }
    H.balanceArms?.(T,root,clip,look.sex)
    return clip
  }
  const rig=H.swordRig(root,sword,make('MH_DRAW'),make('MH_SHEATHE'),look)
  const mix=new T.AnimationMixer(root)
  mix.clipAction(make('MH_IDLE0')).play()
  mix.update(.15)
  return {sword,rig,mix,make}
}

function swordHits(T,sword,bag,inverse) {
  const box=new T.Box3().setFromBufferAttribute(bag.geometry.attributes.position)
  let hits=0
  sword.traverse(o=>{
    if (!o.isMesh) return
    const m=inverse.clone().multiply(o.matrixWorld)
    const {index,attributes:{position}}=o.geometry, t=new T.Triangle()
    const set=(v,i)=>v.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(m)
    for (let i=0;i<(index?.count ?? position.count);i+=3) {
      set(t.a,i);set(t.b,i+1);set(t.c,i+2)
      if (box.intersectsTriangle(t)) hits++
    }
  })
  return hits
}

export async function checkFit(capture) {
  const T = window.__mpHost.THREE
  const runtime = await createAvatarRuntime(window.__mpHost, p => p)
  const wear = createWear(T)
  const hits = []
  for (const sex of ['m','f']) for (let hair=0; hair<12; hair++) {
    const cc = await runtime.build(btoa(JSON.stringify({sex,hair})),512)
    const {root,hairObj} = cc
    const {sword,rig}=rigFor(window.__mpHost,cc)
    try {
      for (const cloak of [false,true]) {
        window.__cloak.apply(root,sex,cloak,sex==='f' && hair===8 ? hairObj : null)
        for (let n=0; cloak && !window.__cloak.worn(root) && n<500; n++) {
          await new Promise(resolve=>setTimeout(resolve,20))
        }
        if (cloak!==window.__cloak.worn(root)) throw Error('披肩未就緒')
        rig.pose(0,false)
        wear.apply(root,sex,7,hairObj,cloak,hair)
        root.updateMatrixWorld(true)
        const parts = ['head','back','waist'].map(k=>root.getObjectByName('cosmetic_'+k))
        const inverses = parts.map(o=>o.matrixWorld.clone().invert())
        const triangles=swordHits(T,sword,parts[1],inverses[1])
        if (triangles) hits.push({sex,hair,cloak,label:'背劍',triangles})
        const {radiusTop:top,radiusBottom:rim,height}=parts[0].geometry.parameters
        if (capture) await capture(root,sex,hair,cloak)
        for (const [label,obj] of [['髮型',hairObj],['狼皮',root.userData.cloak?.mesh],['身體',cc.sk]]) {
          if (!obj) continue
          const pos = obj.geometry.attributes.position, world = new T.Vector3(), v = new T.Vector3()
          const count = [0,0,0]
          for (let i=0; i<pos.count; i++) {
            if (obj.isSkinnedMesh) obj.boneTransform(i,world)
            else world.fromBufferAttribute(pos,i)
            world.applyMatrix4(obj.matrixWorld)
            v.copy(world).applyMatrix4(inverses[0])
            const radius=Math.hypot(v.x,v.z)
            if (radius<rim && v.y>=-height/2 && v.y+Math.max(0,radius-top)*height/(rim-top)>height/2) count[0]++
            v.copy(world).applyMatrix4(inverses[1])
            if (Math.abs(v.x)<.07 && Math.abs(v.y)<.05 && Math.abs(v.z)<.024) count[1]++
            v.copy(world).applyMatrix4(inverses[2])
            if (Math.abs(v.y)<.037 && Math.hypot(v.x,v.z)<.031) count[2]++
          }
          if (count.some(Boolean)) hits.push({sex,hair,cloak,label,count})
        }
      }
    } finally {
      sword.parent?.remove(sword)
      wear.clear(root)
      window.__cloak.apply(root,sex,false)
      runtime.dispose(cc)
    }
  }
  return hits
}
