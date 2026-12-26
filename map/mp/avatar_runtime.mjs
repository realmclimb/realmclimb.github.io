/* 遠端外觀只共用一份烘焙工作區。原型一旦就緒就唯讀，不會建立創角介面。 */
import { avatarParts } from './avatar_parts.mjs'

const colors = {
  skin: 8,
  hairColorP: 24,
  hairC2: 24,
  eyeColor: 9,
  browColor: 10,
  beardColor: 10,
}
export function decode(code, defaults) {
  const look = { ...defaults }
  if (!code || typeof code !== 'string' || code.length > 8192) return look
  try {
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code), (c) => c.charCodeAt(0))))
    if (data?.sex === 'f') look.sex = 'f'
    for (const k in defaults) {
      const v = data?.[k]
      // 第 2 版：顏色是 #rrggbb，髮型是編號（hid）。編號和舊的清單位置也照收。
      if (colors[k] && typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v)) look[k] = v
      if (k === 'hid' && Number.isInteger(v) && v >= 0 && v < 1e4) look.hid = v
      if (k === 'hid') continue
      if (k === 'sex' || !Number.isFinite(v) || Math.abs(v) > 100) continue
      if (colors[k] && (!Number.isInteger(v) || v < 0 || v >= colors[k])) continue
      if (['head', 'height', 'shoulder', 'earSize'].includes(k) && (v < 0.5 || v > 1.5)) continue
      look[k] = v
    }
  } catch {
    /* 舊版空碼或損壞的碼沿用創角預設 */
  }
  return look
}

async function json(path) {
  const hair = /^cc\/h\/h(\d+)\.json$/.exec(path)
  if (hair) return (await import('../cc/hair_pair.mjs')).hairPair(hair[1]).then(async doc => {
    // avatarParts 解析完會撤銷傳入的網址。另給它一個本機網址，避免撤銷創角共用的髮型快取。
    const buffer = doc.buffers[0]
    const source = await fetch(buffer.uri)
    if (!source.ok) throw Error(path)
    buffer.uri = URL.createObjectURL(await source.blob())
    return doc
  })
  const r = await fetch(path, { signal: AbortSignal.timeout(30000) })
  if (!r.ok) throw Error(path)
  return r.json()
}

// 三維頂點與索引由原型持有。只複製會被變形或染色改寫的欄位。
function instanceGeometry(T, src, body) {
  const g = new T.BufferGeometry()
  g.setIndex(src.index)
  for (const [k, a] of Object.entries(src.attributes)) {
    if (!body && k === 'color') continue
    g.setAttribute(k, body && (k === 'position' || k === 'normal') ? a.clone() : a)
  }
  return g
}
function release(mesh, body) {
  if (!mesh) return
  const g = mesh.geometry
  // r128 的 dispose 會連帶刪除共用緩衝，先將非自有欄位卸下。
  g.setIndex(null)
  for (const k in g.attributes)
    if (body ? k !== 'position' && k !== 'normal' : k !== 'color') g.deleteAttribute(k)
  g.dispose()
  mesh.material.dispose()
  mesh.skeleton?.boneTexture?.dispose()
}

// 僅對遠端原型縮圖一次。法線、粗糙度、金屬度在同一性別上共用。
function limitTexture(t, limit) {
  if (!t || t.image.width <= limit) return t
  const cv = document.createElement('canvas')
  cv.width = limit
  cv.height = Math.round(limit * t.image.height / t.image.width)
  cv.getContext('2d').drawImage(t.image, 0, 0, cv.width, cv.height)
  t.image = cv
  t.needsUpdate = true
  return t
}

const pause = () => globalThis.scheduler?.yield?.() ?? new Promise(ok => setTimeout(ok, 0))
async function atlas(T, b) {
  await pause()
  const m = b.sk.material
  for (const t of [m.normalMap, m.roughnessMap, m.metalnessMap]) {
    if (!t || t.image.width <= 1024) continue
    limitTexture(t, 1024)
    await pause()
  }
  const f = b.face,
    n = f.TW
  // 頭部的 UV 分散在底圖各處，只有臉及頭皮區域允許覆蓋共用貼圖。
  // 直接使用來源圖的 alpha，兩種用途都從全透明開始，省去整張暫存遮罩。
  for (let i = 3; i < f.base.length; i += 4) f.base[i] = 0
  const pixels = new Uint8Array(f.base)
  await pause()
  for (const ts of [f.T, b.scalp.T]) {
    for (let i = 0; i < ts.length; i++) f.base[4 * ts[i] + 3] = 255
  }
  // 把膚色遮罩放進共用底圖的透明通道，身體不需逐人重烘。
  await pause()
  for (let i = 0; i < f.skinIdx.length; i++) pixels[4 * f.skinIdx[i] + 3] = Math.round(f.skinW[i] * 255)
  const tex = new T.DataTexture(pixels, n, n, T.RGBAFormat)
  tex.encoding = T.sRGBEncoding
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  b.sk.material.map = tex
  return b
}
function bodyShader(sh, gain, face, tone) {
  Object.assign(sh.uniforms, { faceMap: face, skinGain: { value: gain } })
  sh.fragmentShader = tone(sh.fragmentShader)
    .replace(
      '#include <common>',
      `#include <common>
 uniform sampler2D faceMap;

 uniform vec3 skinGain;`,
    )
    .replace(
      '#include <map_fragment>',
      `
 vec4 baseTex=texture2D(map,vUv);
 vec3 skinRGB=clamp(baseTex.rgb*mix(vec3(1.),skinGain,baseTex.a),0.,1.);
 vec4 headTex=texture2D(faceMap,vUv);
 skinRGB=skinRGB*(1.-headTex.a)+headTex.rgb;
 diffuseColor*=mapTexelToLinear(vec4(skinRGB,1.));`,
    )
}
export async function createAvatarRuntime(H, withTimeout) {
  const T = H.THREE
  const input = {
    face: await json('cc/face.json'),
    det: {},
    async json(path) {
      const j = await json(path),
        m = /h\/h(\d+)\.json$/.exec(path)
      if (m && j.extras?.det) input.det[m[1]] = j.extras.det
      return j
    },
  }
  const p = avatarParts(T, input)
  await withTimeout(p.loadFace(), 30000, '五官')
  input.face = null
  const bodies = new Map(),
    styles = new Map()
  // 收耳索引與法線遮罩只屬於 201，不能寫回其他髮型共用的女底模。
  async function crownFor(b) {
    const f = window.F1
    const [gl, tk, det] = await Promise.all([
      f.load(p.loader, 'cc/f1/h201_l2.json'),
      json('cc/f1/f1_eartuck.json'),
      p.hairDet(f.ID),
    ])
    if (!det) throw Error('冠編長髮明暗圖載入失敗')
    const src = f.mesh(gl),
      g = src.geometry
    f.prepGeo(g)
    const earTuck = new Map()
    earTuck.aux = { hide: tk.hide, n: new Map() }
    tk.idx.forEach((v, i) => {
      earTuck.set(v, tk.d.slice(3 * i, 3 * i + 3))
      if (tk.n) earTuck.aux.n.set(v, [...tk.n.slice(3 * i, 3 * i + 3), tk.w?.[i] ?? 1])
    })
    const defData = { ...b.defData },
      geometry = new T.BufferGeometry().setIndex(b.sk.geometry.index)
    p.earAux({ sk: { geometry }, defData, earTuck })
    const material = new T.MeshStandardMaterial({
      roughness: p.HRF,
      normalMap: src.material.normalMap,
      normalScale: src.material.normalScale.clone().multiplyScalar(p.HNS),
      side: T.DoubleSide,
    })
    return {
      id: f.ID,
      g,
      material,
      det,
      sway: src.userData.sway,
      earTuck,
      defData,
      index: geometry.index,
      positions: [g.attributes.position],
      dep: g.userData.dep,
      gt: p.gradCoord(b, g),
      weights: await p.scalpWeights(b, g),
    }
  }

  async function styleFor(b, id) {
    if (!id) return null
    const key = b.root.uuid + ':' + id
    if (styles.has(key)) return styles.get(key)
    if (window.F1.isF1(id)) {
      // 多人同時換髮只解碼一次，失敗時允許下一次重試。
      const pending = withTimeout(crownFor(b), 30000, '冠編長髮')
      styles.set(key, pending)
      try {
        return await pending
      } catch (e) {
        styles.delete(key)
        throw e
      }
    }
    const gl = await withTimeout(p.loadGLB('cc/h/h' + id + '.json'), 30000, '髮型 ' + id)
    let src
    gl.scene.traverse((o) => {
      if (o.isMesh) src = o
    })
    const g = src.geometry
    p.hairStrand(b, g)
    const style = {
      id,
      g,
      normal: limitTexture(src.material.normalMap, 512),
      scale: src.material.normalScale.clone().multiplyScalar(p.HNS),
      det: limitTexture(await withTimeout(p.hairDet(id), 30000, '髮絲'), 512),
      dep: await p.hairDepth(b, g),
      gt: p.gradCoord(b, g),
      weights: await p.scalpWeights(b, g),
    }
    delete input.det[id]
    styles.set(key, style)
    return style
  }
  function hairFor(b, a, c) {
    if (!a) return null
    const h = new T.Mesh(
      instanceGeometry(T, a.g, false),
      // r128 以材質實例決定是否上傳 uniform。共用材質原型、貼圖與程式，每人單獨綁髮束矩陣。
      a.material
        ? a.material.clone()
        : new T.MeshStandardMaterial({
            roughness: p.HRF,
            normalMap: a.normal,
            normalScale: a.scale,
            side: T.DoubleSide,
          }),
    )
    if (a.sway) {
      // 只快取四種臉型的位置，第二個相同臉型不再複製頂點。
      const face = c.look.face,
        g = h.geometry
      if (Number.isInteger(face) && face >= 1 && face <= 3) {
        if (!a.positions[face]) {
          g.userData = { ...a.g.userData }
          g.setAttribute('position', a.positions[0].clone())
          window.F1.faceFollow(b, g, face, p.SS)
          a.positions[face] = g.attributes.position
        }
        g.setAttribute('position', a.positions[face])
      }
    }
    Object.assign(h.userData, { dep: a.dep, gt: a.gt, det: a.det, vivid: p.vivid() })
    p.hairTint(h)
    h.material.onBeforeCompile = (sh) => p.hairShade(sh, h)
    h.material.customProgramCacheKey = () => (a.g.attributes._aux ? 'mpHairAO' : 'mpHair')
    h.onBeforeRender = (renderer, scene, cam) => {
      const u = h.userData.shadeU,
        sun = H.sun
      if (u && sun)
        u.uKey.value
          .copy(sun.position)
          .sub(sun.target.position)
          .normalize()
          .transformDirection(cam.matrixWorldInverse)
    }
    h.matrixAutoUpdate = false
    h.matrix.multiplyMatrices(b.headBind, b.bindMW)
    if (a.sway) {
      h.geometry.userData.base = a.g.userData.base
      h.updateMatrixWorld(true)
      window.F1.init(c, h, a.sway, p.hairShade)
      h.material.customProgramCacheKey = () => 'mpCrown201'
    }
    return h
  }
  function resize(c, size) {
    const { face, sk, hairObj, portrait } = c
    // 近中遠只重採樣，不重跑五官混色。每個可見角色保留一張 512² 的來源。
    const cv = size === 512 ? portrait : document.createElement('canvas')
    if (cv !== portrait) {
      cv.width = cv.height = size
      cv.getContext('2d').drawImage(portrait, 0, 0, size, size)
    }
    const tex = new T.CanvasTexture(cv)
    // 臉部 UV 遮罩外是透明黑。先預乘再線性取樣、建 mip，邊緣只乘一次 alpha。
    tex.premultiplyAlpha = true
    tex.flipY = false
    tex.encoding = T.sRGBEncoding
    face.value?.dispose()
    face.value = tex
    c.size = size
    sk.castShadow = sk.receiveShadow = size === 512
    if (hairObj) hairObj.castShadow = size === 512
  }
  async function build(code, size) {
    const look = decode(code, p.DEF),
      sex = look.sex
    if (!bodies.has(sex)) bodies.set(sex, await atlas(T, await withTimeout(p.prepare(sex), 30000, '底模 ' + sex)))
    const b = bodies.get(sex),
      style = await styleFor(b, p.select(look))
    p.select(look)
    const root = T.SkeletonUtils.clone(b.root)
    let sk, head
    root.traverse((o) => {
      if (o.isSkinnedMesh) sk = o
      if (o.isBone && /Head$/.test(o.name)) head = o
      if (o.isBone && /Shoulder$/.test(o.name)) o.position.x *= look.shoulder
    })
    root.scale.setScalar(look.height)
    head.scale.setScalar((look.head * p.HEADK * p.RF) / b.H.r)
    sk.geometry = instanceGeometry(T, b.sk.geometry, true)
    sk.material = b.sk.material.clone()
    const face = { value: null },
      gain = new T.Vector3().fromArray(p.skin().map((v, i) => v / b.face.ref[i]))
    sk.material.onBeforeCompile = (sh) => bodyShader(sh, gain, face, p.skinTone)
    if (style?.index) sk.geometry.setIndex(style.index)
    p.deform({ ...b, sk, defData: style?.defData ?? b.defData, earTuck: style?.earTuck })
    const c = { base: b, look, style, sk, root, face }
    const hairObj = hairFor(b, style, c)
    c.hairObj = hairObj
    if (hairObj) {
      hairObj.userData.hair = style.id
      head.add(hairObj)
    }
    H.ccSRGB(root)
    c.api = { C: { hairObj } }
    await pause()
    const src = await p.paint({ ...b, scalpW: style?.weights, hairObj })
    const portrait = document.createElement('canvas')
    portrait.width = portrait.height = 512
    portrait.getContext('2d').drawImage(src, 0, 0, 512, 512)
    c.portrait = portrait
    resize(c, size)
    return c
  }
  function dispose(c) {
    c.face.value.dispose()
    release(c.sk, true)
    release(c.hairObj, false)
  }
  return { build, resize, dispose }
}
