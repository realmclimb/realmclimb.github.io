// 非正式站和離線測試保留原本的查詢版本章。
const assetPath = globalThis.rcVersioned ?? (path => path)
// 首次上傳／編譯可能長時間卡住主執行緒。使用可處理回應的時間，
// 否則到期的 AbortSignal 會在已下載的資料被頁面消費前先中斷讀取。
function watchdog(seconds, expire) {
  let timer
  function tick() {
    if (--seconds === 0) expire()
    else timer = setTimeout(tick, 1000)
  }
  timer = setTimeout(tick, 1000)
  return () => clearTimeout(timer)
}

async function timedRead(request, url, seconds, read) {
  const controller = new AbortController()
  const cancel = watchdog(seconds, () => controller.abort(new DOMException('KTX2 timeout', 'TimeoutError')))
  try {
    const response = await request(url, { signal: controller.signal })
    if (!response.ok) throw Error('KTX2 ' + response.status)
    return await response[read]()
  } finally {
    cancel()
  }
}

// r128 GLTFLoader 的自訂 handler。僅改清單內的 JPEG，模型及 UV 不變。
// eager：進場就會解 KTX2 的檔位先開背景執行緒；低、中檔用不到，等真的要解第一張才開（解碼器 1 MB）。
export async function install(T, renderer, loader, report, request = fetch, eager = true) {
  const has = (name) => renderer.extensions.has('WEBGL_compressed_texture_' + name)
  const format = has('s3tc')
    ? T.RGB_S3TC_DXT1_Format
    : has('etc')
      ? T.RGB_ETC2_Format
      : has('etc1')
        ? T.RGB_ETC1_Format
        : null
  if (!format || !window.Worker) return null
  const base = new URL('../../m/ktx/', import.meta.url)
  const files = await timedRead(request, new URL('index.json', base), 12, 'json'),
    pending = new Map(),
    jpeg = new T.TextureLoader()
  let worker, seq = 0,
    broken = false
  function stop() {
    broken = true
    worker?.terminate()
    for (const entry of pending.values()) entry.reject(Error('Basis worker'))
    pending.clear()
  }
  function open() {
    if (worker) return
    worker = new Worker(new URL(assetPath('./basis/worker.js?v=9d05f8e526'), import.meta.url))
    worker.onerror = stop
    worker.onmessage = ({ data }) => {
      const entry = pending.get(data.id)
      if (!entry) return
      pending.delete(data.id)
      if (data.error) entry.reject(Error(data.error))
      else entry.resolve(data)
    }
  }
  if (eager) open()
  async function load(key) {
    if (broken) throw Error('worker unavailable')
    const buffer = await timedRead(request, new URL(key + '.ktx2', base), 20, 'arrayBuffer')
    if (broken) throw Error('worker unavailable')
    open()
    const { width, height, mips } = await new Promise((resolve, reject) => {
      const id = ++seq,
        cancel = watchdog(20, stop)
      pending.set(id, {
        resolve: (x) => {
          cancel()
          resolve(x)
        },
        reject: (e) => {
          cancel()
          reject(e)
        },
      })
      worker.postMessage({ id, buffer, target: format === T.RGB_S3TC_DXT1_Format ? 2 : 0 }, [buffer])
    })
    const texture = new T.CompressedTexture(mips, width, height, format)
    texture.needsUpdate = true
    return texture
  }
  const suffix = /\?rc83=([a-f0-9]{16})$/
  loader.manager.addHandler(suffix, {
    load(url, ok, progress, error) {
      load(url.match(suffix)[1]).then(
        (t) => {
          report(true)
          ok(t)
        },
        (reason) => {
          console.warn('KTX2 回退', url, reason.message)
          request(url.replace(suffix, ''))
            .then((r) => r.blob())
            .then((blob) => {
              const src = URL.createObjectURL(blob)
              jpeg.load(
                src,
                (t) => {
                  URL.revokeObjectURL(src)
                  report(false, t.image.width * t.image.height)
                  ok(t)
                },
                progress,
                (e) => {
                  URL.revokeObjectURL(src)
                  error(e)
                },
              )
            })
            .catch(error)
        },
      )
    },
  })
  const pack = (doc, path) => {
    if (path !== 'm/' && path !== 'm/hq/') return JSON.stringify(doc)
    const j = typeof doc === 'string' ? JSON.parse(doc) : { ...doc, images: doc.images?.map(im => ({ ...im })) }
    for (const image of j.images || []) {
      const key = files[path.slice(2) + image.uri]
      if (!key) continue
      image.uri += '?rc83=' + key
      image.mimeType = 'image/ktx2'
    }
    return JSON.stringify(j)
  }
  pack.url = (path, uri) => {
    const key = files[path.slice(2) + uri]
    return path + uri + (key ? '?rc83=' + key : '')
  }
  return pack
}
