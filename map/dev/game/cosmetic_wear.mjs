import { peerCode } from './cosmetics.mjs'

// 頭髮已轉成頭骨的局部座標。髮型更換或載入完成時才量一次髮頂，保留髮髻和馬尾。
const hairTops = new WeakMap()
export function hairTop(hair) {
  if (!hair?.geometry) return 0
  if (hairTops.has(hair)) return hairTops.get(hair)
  const p = hair.geometry.attributes.position, m = hair.matrix.elements
  let y = 0
  for (let i=0;i<p.count;i++) {
    y = Math.max(y, m[1]*p.getX(i)+m[5]*p.getY(i)+m[9]*p.getZ(i)+m[13])
  }
  hairTops.set(hair,y)
  return y
}

// 正式模型交付前，只有檢視端指定 cosmetic=demo 才能建立示意物。
// 本機與遠端共用幾何及材質，卸下時只移除該角色的節點。
export function createWear(T, search = location.search) {
  if (new URLSearchParams(search).get('cosmetic') !== 'demo') return null
  const mounted = new WeakMap(), assets = new Map()
  function mesh(slot, make, color) {
    if (!assets.has(slot)) assets.set(slot, [make(),new T.MeshStandardMaterial({color,roughness:.84})])
    const obj = new T.Mesh(...assets.get(slot))
    obj.name = 'cosmetic_' + slot
    obj.castShadow = obj.receiveShadow = true
    return obj
  }
  function clear(root) {
    const old = mounted.get(root)
    if (!old) return
    for (const obj of old.nodes) obj.parent?.remove(obj)
    mounted.delete(root)
  }
  function apply(root, sex, mask, hair, cloak, style) {
    if (!root) return
    const code = peerCode(mask), old = mounted.get(root)
    if (old && old.code===code && old.hair===hair && old.cloak===cloak && old.sex===sex && old.style===style) return
    clear(root)
    if (!code || (sex!=='m' && sex!=='f')) return
    const nodes = []
    function attach(name, obj, x,y,z) {
      const bone = root.getObjectByName('mixamorig'+name)
      if (!bone?.isBone) return
      obj.position.set(x,y,z)
      bone.add(obj)
      nodes.push(obj)
    }
    if (code&1) {
      const hat = mesh('head',()=>new T.ConeGeometry(.425,.15,16),0xd9a45d)
      attach('Head',hat,0,Math.max(sex==='f' ? .50 : .49,hairTop(hair))+.085,.015)
    }
    // 背包避開脊柱上的斜背劍，披肩穿上後再沿背面外移。
    if (code&2) {
      const bag = mesh('back',()=>new T.BoxGeometry(.19,.165,.075),0x965837)
      // 創角髮型索引 8 為男低馬尾／女長髮，女 10 為長髮 201。
      const long = sex==='f' && (style===8 || style===10)
      const depth = long ? (style===8 ? .38 : .43) : cloak ? .30 : sex==='f' ? .235 : .215
      attach('Spine',bag,-.115,-.045,-depth)
    }
    if (code&4) {
      const lamp = mesh('waist',()=>new T.CylinderGeometry(.046,.052,.133,6),0xf6bd54)
      lamp.material.emissive.setHex(0x9f4809)
      attach('Hips',lamp,sex==='f' ? .17 : .155,.008,.195)
    }
    mounted.set(root,{code,hair,cloak,sex,style,nodes})
  }
  return {apply,clear}
}
