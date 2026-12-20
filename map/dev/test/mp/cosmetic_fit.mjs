// 在含 ?cosmetic=demo 的遊戲就緒後由測試頁呼叫。使用多人用的實際角色和狼皮披肩。
// 掃描靜止姿勢的頂點，不含 GPU 髮束動畫、三角形邊線和未交付的正式模型。
import { createAvatarRuntime } from '../../../mp/avatar_runtime.mjs'
import { createWear } from '../../game/cosmetic_wear.mjs'

export async function checkFit() {
  const T = window.__mpHost.THREE
  const runtime = await createAvatarRuntime(window.__mpHost, p => p)
  const wear = createWear(T)
  const hits = []
  for (const sex of ['m','f']) for (let hair=0; hair<12; hair++) {
    const cc = await runtime.build(btoa(JSON.stringify({sex,hair})),256)
    const {root,hairObj} = cc
    try {
      for (const cloak of [false,true]) {
        window.__cloak.apply(root,sex,cloak,sex==='f' && hair===8 ? hairObj : null)
        for (let n=0; cloak && !window.__cloak.worn(root) && n<500; n++) {
          await new Promise(resolve=>setTimeout(resolve,20))
        }
        if (cloak!==window.__cloak.worn(root)) throw Error('披肩未就緒')
        wear.apply(root,sex,7,hairObj,cloak,hair)
        root.updateMatrixWorld(true)
        const parts = ['head','back','waist'].map(k=>root.getObjectByName('cosmetic_'+k))
        const inverses = parts.map(o=>o.matrixWorld.clone().invert())
        for (const [label,obj] of [['髮型',hairObj],['狼皮',root.userData.cloak?.mesh],['身體',cc.sk]]) {
          if (!obj) continue
          const pos = obj.geometry.attributes.position, world = new T.Vector3(), v = new T.Vector3()
          const count = [0,0,0]
          for (let i=0; i<pos.count; i++) {
            if (obj.isSkinnedMesh) obj.boneTransform(i,world)
            else world.fromBufferAttribute(pos,i)
            world.applyMatrix4(obj.matrixWorld)
            v.copy(world).applyMatrix4(inverses[0])
            if (Math.abs(v.y)<.075 && Math.hypot(v.x,v.z)<(.075-v.y)*.425/.15) count[0]++
            v.copy(world).applyMatrix4(inverses[1])
            if (Math.abs(v.x)<.095 && Math.abs(v.y)<.0825 && Math.abs(v.z)<.0375) count[1]++
            v.copy(world).applyMatrix4(inverses[2])
            if (Math.abs(v.y)<.0665 && Math.hypot(v.x,v.z)<.052) count[2]++
          }
          if (count.some(Boolean)) hits.push({sex,hair,cloak,label,count})
        }
      }
    } finally {
      wear.clear(root)
      window.__cloak.apply(root,sex,false)
      runtime.dispose(cc)
    }
  }
  return hits
}
