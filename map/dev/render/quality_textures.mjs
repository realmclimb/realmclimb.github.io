// 模型、合批與近模共用 Texture。只換 r128 上傳所需的影像資料，保留取樣、UV、色域及物件身分。
function pixels(t) {
  return {
    image: t.image, mipmaps: t.mipmaps, format: t.format,
    generateMipmaps: t.generateMipmaps, isCompressedTexture: !!t.isCompressedTexture,
    isCanvasTexture: !!t.isCanvasTexture,
  }
}

export function qualityTextures(T, renderer, loader, request, gate, quality) {
  const entries = new Map()
  // 初次換檔只請求真正送畫的貼圖，已解碼版本則在切換當下同步還原。
  const draw = renderer.renderBufferDirect
  renderer.renderBufferDirect = function (c, s, g, m, o, group) {
    if (m.map) use(m.map)
    if (m.normalMap) use(m.normalMap)
    return draw.call(this, c, s, g, m, o, group)
  }
  function use(t) {
    const e = entries.get(t)
    if (e && e.current !== quality()) select(e, true)
  }
  async function read(url) {
    const handler = loader.manager.getHandler(url)
    if (handler) return new Promise((ok, no) => handler.load(url, ok, undefined, no))
    const res = await request(url)
    if (!res.ok) throw Error(url + ' ' + res.status)
    const src = URL.createObjectURL(await res.blob())
    try {
      // 和 r128 GLTFLoader 使用相同的 JPEG 解碼途徑。
      if (typeof createImageBitmap === 'function' && !/Firefox/.test(navigator.userAgent))
        return new T.CanvasTexture(await new T.ImageBitmapLoader().loadAsync(src))
      return await new T.TextureLoader().loadAsync(src)
    } finally {
      URL.revokeObjectURL(src)
    }
  }
  function select(e, visible = false) {
    const q = quality()
    if (e.current === q) return
    const url = e.urls[q]
    const data = e.cache.get(url)
    if (data) {
      if (e.urls[e.current] !== url) {
        e.texture.dispose()
        Object.assign(e.texture, data)
        e.texture.needsUpdate = true
      }
      e.current = q
      return
    }
    if (e.pending.has(url)) return e.pending.get(url)
    if (!visible || e.retry.get(url) > performance.now()) return
    const job = gate(() => read(url), url).then(t => {
      e.pending.delete(url)
      if (!entries.has(e.texture)) return
      e.cache.set(url, pixels(t))
      // 下載期間可以再切多次。只讓最後選定的畫質改動貼圖。
      if (url === e.urls[quality()]) select(e)
    }, err => {
      e.pending.delete(url)
      e.retry.set(url, performance.now() + 30000)
      console.warn('暫用原貼圖', url, err.message)
    })
    e.pending.set(url, job)
    return job
  }
  function bind(g, path, doc, low, q, pack) {
    g.scene.traverse(o => {
      if (!o.isMesh) return
      for (const t of [o.material.map, o.material.normalMap]) {
        if (!t || entries.has(t)) continue
        const i = g.parser.associations.get(t)?.index
        const source = doc.textures?.[i]?.source
        const uri = doc.images?.[source]?.uri
        if (!uri || !uri.endsWith('.jpg')) continue
        const full = path + uri
        const urls = { low: low?.[source] ? path + low[source] : full, mid: full, high: pack?.url(path, uri) || full }
        if (urls.low === full && urls.high === full) continue
        const e = { texture: t, current: q, urls, cache: new Map([[urls[q], pixels(t)]]), pending: new Map(), retry: new Map() }
        entries.set(t, e)
        select(e)
      }
    })
    return g
  }
  return {
    bind,
    forget(t) { entries.delete(t) },
    select() { for (const e of entries.values()) select(e) },
    // 自動測速跨檔後，在交還控制權前排好已經裝入場景的貼圖。
    prepare() {
      return Promise.allSettled(Array.from(entries.values(), e => select(e, true)))
    },
  }
}
