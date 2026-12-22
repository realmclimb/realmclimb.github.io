// 只處理 stamp 明列的同源模型檔。共用網路中的請求，解碼後不另留記憶體副本。
// Pages 無法依查詢參數套用標頭。只有內容雜湊齊全的資產使用同站 200 改寫。
// 保留舊的 Cache Storage 鍵，避免搬站後的第二次更新重抓已驗證的檔案。
export function deliveryURL(base, path, hash) {
  if (base.href === 'https://realmclimb.pages.dev/' && /^[a-f0-9]{16}$/.test(hash) && /^(m|g|cc|c|tex)\//.test(path))
    return new URL('_rc/' + hash + '/' + path, base).href
  const url = new URL(path, base)
  url.search = '?v=' + hash
  return url.href
}

export async function modelCache(versions, progress, background) {
  const base = new URL('../../', import.meta.url)
  const name = 'rc-models:' + base.pathname
  const pending = new Map()
  let cache, quotaExceeded = false
  try {
    cache = await Promise.race([caches.open(name), new Promise((resolve) => setTimeout(resolve, 1800))])
  } catch {}
  function key(path) {
    const url = new URL(path, base)
    url.search = '?v=' + versions[path]
    return url.href
  }
  const delivery = path => deliveryURL(base, path, versions[path])
  progress?.observe?.(base, delivery)
  if (cache)
    cache
      .keys()
      .then((keys) => {
        for (const req of keys) {
          const path = new URL(req.url).pathname.slice(base.pathname.length)
          if (!versions[path] || req.url !== key(path)) cache.delete(req).catch(() => {})
        }
      })
      .catch(() => {})
  // 12-18 正式站實測：54 個近景檔並發時有 1 個回 503，下一秒重抓就正常。
  // 暫時性錯誤（逾時、限流、5xx、連線中斷）稍等再抓，最多 3 次；404 等確定錯誤直接交給呼叫端回退。
  const WAIT = [600, 1500, 3500]
  const transient = (status) => status === 408 || status === 429 || status >= 500
  // 收到 200 後下載途中斷線，錯誤發生在讀取內容時，所以讀完內容才算成功（#247 Astra 審查）。
  async function fetchRetry(url, init, path) {
    for (let i = 0; ; i++) {
      let response, error
      try {
        response = await fetch(url, init)
        if (response.ok) return { response, blob: await (progress?.read(response, path) ?? response.blob()) }
        if (!transient(response.status)) return { response }
        response.body?.cancel().catch(() => {})   // 暫時性錯誤頁不必下載完，退避期間不佔連線
      } catch (e) {
        error = e
        response = undefined
      }
      if (init.signal?.aborted || i >= WAIT.length) {
        if (response) return { response }
        throw error ?? init.signal.reason
      }
      await new Promise((resolve) => setTimeout(resolve, WAIT[i]))
      if (init.signal?.aborted) {
        if (response) return { response }
        throw error ?? init.signal.reason
      }
    }
  }
  // 背景換新：只有內容核對無誤才寫進長期快取，任何失敗都安靜放棄。
  async function renew(path, url) {
    try {
      const { response, blob } = await fetchRetry(url, { signal: AbortSignal.timeout?.(45000), cache: 'reload', priority: 'low' }, path)
      if (!response.ok || !cache || quotaExceeded) return
      const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
      if (Array.from(new Uint8Array(bytes, 0, 8), (x) => x.toString(16).padStart(2, '0')).join('') === versions[path]) await cache.put(url, new Response(blob))
    } catch {}
  }
  async function read(path, opts) {
    const url = key(path)
    // 分離的近景描述、量化緩衝與貼圖必須同版。長度相同也可能是舊索引。
    const strict = path.startsWith('g/') || path.startsWith('m/hq/') || path.startsWith('m/hqx/')
    if (cache)
      try {
        const hit = await cache.match(url)
        if (hit) {
          const blob = await hit.blob()
          progress?.record(path, blob.size, true)
          return blob
        }
      } catch {}
    const signal = opts?.signal ?? AbortSignal.timeout?.(45000)
    for (const mode of ['default', 'reload']) {
      const { response, blob } = await fetchRetry(mode === 'reload' ? url : delivery(path), { signal, cache: mode, priority: opts?.priority ?? (background?.() ? 'low' : 'auto') }, path)
      if (!response.ok) {
        if (mode !== 'reload' && delivery(path) !== url) continue
        throw Error(path + ' ' + response.status)
      }
      if (!cache && !strict) return blob
      let digest
      try {
        const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
        digest = Array.from(new Uint8Array(bytes, 0, 8), (x) => x.toString(16).padStart(2, '0')).join('')
      } catch {
        return blob
      }
      // 剛部署時 CDN 可能在新鍵回傳舊內容，而且瀏覽器會把它存一年。略過 HTTP 快取再抓一次，抓對了存進 Cache Storage 就不再碰到那份舊的。
      // 仍不符：角色和近景讓呼叫端回退；遠景先用手上這份，背景再抓一次，抓不到也不影響這次遊玩。都不存錯的，下次開頁再核對。
      if (digest !== versions[path]) {
        if (!strict) { renew(path, url); return blob }
        if (mode !== 'reload') continue
        throw Error(path + ' 版本不符')
      }
      if (cache && !quotaExceeded)
        try {
          await cache.put(url, new Response(blob))
        } catch (e) {
          if (e.name === 'QuotaExceededError') quotaExceeded = true
        }
      return blob
    }
  }
  async function request(file, opts) {
    const url = new URL(file, base)
    const path = url.pathname.slice(base.pathname.length)
    if (!url.href.startsWith(base.href) || !versions[path]) return fetch(file, opts)
    progress?.reserve(path)
    if (!pending.has(path))
      pending.set(
        path,
        read(path, opts).finally(() => pending.delete(path)),
      )
    return new Response(await pending.get(path))
  }
  // 轉成短命 blob URL 給 r128 的 FileLoader 和 ImageBitmapLoader。
  // 帶 rc83 的圖由專用 handler 讀 KTX2，不預先下載對應的原圖。
  async function parse(loader, text, path) {
    const j = JSON.parse(text),
      urls = []
    // 保留原材質的來源名稱，換成 blob URL 或 KTX2 後仍能辨識各處木構和信號柱。
    for (const texture of j.textures || []) {
      const uri = j.images?.[texture.source]?.uri
      if (!texture.name && /^(DK1|PL1|BR1|A24|A38L|P5|OT1|OB1|SG1)/.test(uri)) texture.name = uri.split('?')[0]
    }
    const refs = [...(j.buffers || []), ...(j.images || [])].filter((x) => x.uri && versions[path + x.uri])
    const blobs = await Promise.all(refs.map(async (x) => (await request(path + x.uri)).blob()))
    try {
      refs.forEach((x, i) => {
        x.uri = URL.createObjectURL(blobs[i])
        urls.push(x.uri)
      })
      return await new Promise((ok, no) => loader.parse(JSON.stringify(j), path, ok, no))
    } finally {
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }
  // 只把當版描述交給擺設流程。用檔案內容的版本章當索引，不依賴檔案順序。
  function entryText(entries, path) {
    const text = entries?.[versions[path]]
    return typeof text === 'string' ? text : null
  }
  return { request, parse, entryText, get canPrime() { return !!cache && !quotaExceeded } }
}
