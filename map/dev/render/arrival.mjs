// 首批檔案使用發行時的實體大小。壓縮傳輸的 JSON 也按原檔算，快取與下載分欄。
// 同一路徑的重試只保留最後一次進度，不會將逾時或雜湊錯誤的資料算兩遍。
export function ledger(manifest, now = () => performance.now()) {
  const sizes = manifest.sizes || manifest
  const files = new Map()
  let plan, observer, timing
  // Cache Storage 可能因配額或開啟逾時停用。只採信同源、同版的 fetch，
  // 用首筆請求判斷是否走 HTTP 快取，避免後續重用把原本下載的位元組沖掉。
  function observe(base, key) {
    if (stopped || typeof PerformanceObserver === 'undefined') return
    timing = (entries) => {
      for (const e of entries) {
        if (e.initiatorType !== 'fetch' || !e.name.startsWith(base.href) || !e.decodedBodySize) continue
        const path = e.name.slice(base.href.length).split('?')[0].replace(/^_rc\/[a-f0-9]{16}\//, '')
        const f = files.get(path)
        if (!f || f.timed || f.hit || e.name !== key(path)) continue
        f.timed = true
        if (e.transferSize === 0 || e.deliveryType === 'cache') {
          f.http = true
          cached += f.bytes
        }
      }
    }
    try {
      observer = new PerformanceObserver((list) => timing(list.getEntries()))
      observer.observe({ type: 'resource' })
    } catch {
      observer = null
    }
  }
  const requested = new Set()
  // 預取清單可以比揭幕清單大。分母只列角色、動作、地表、當檔高模與場景登記的近景。
  let focused = false, active = false
  let route = false
  function focus(q, mailRoute = false) {
    route = mailRoute
    focused = true
    select(q)
  }
  function include(path) {
    if (stopped || !sizes[path]) return
    allocate(path)
    plan?.add(path)
    requested.add(path)
  }
  // 定位後才知道附近模型清單。新檔分享未走完的進度，MB 與 ETA 仍用實際值。
  let tier, previousTotal = 0, fraction = 0, scale = 0
  function select(q) {
    if (tier !== q) {
      tier = q
      previousTotal = fraction = scale = 0
    }
    const ids = manifest.tiers?.[q]
    if (!ids || stopped) return
    const keys = Object.keys(sizes)
    plan = new Set(ids.map((i) => keys[i]))
    if (focused) {
      for (const path of plan)
        if (!/^(tex\/|c\/hero|cc\/)/.test(path) && (route || !/^m\/hqx?\//.test(path))) plan.delete(path)
      if (!active) requested.clear()
      active = true
    }
    for (const path of plan) allocate(path)
    for (const path of requested) plan.add(path)
  }
  let completed = 0,
    total = 0,
    cached = 0,
    start = null,
    stopped = false
  // 換檔只移除原畫質尚未請求的項目。依位置追加的近景及已產生的流量仍計入。
  function reserve(path) {
    if (stopped || !(sizes[path] > 0)) return
    if (!focused) return include(path)
    allocate(path)
  }
  function allocate(path) {
    if (stopped || files.has(path) || !(sizes[path] > 0)) return
    total += sizes[path]
    files.set(path, { bytes: 0, hit: false })
  }
  function record(path, n, hit = false) {
    if (stopped) return
    reserve(path)
    const f = files.get(path)
    if (!f || f.hit) return
    const bytes = Math.min(n, sizes[path])
    if (f.http) cached += bytes - f.bytes
    else if (hit && !f.bytes) {
      cached += bytes
      f.hit = true
    } else if (start === null) start = now()
    completed += bytes - f.bytes
    f.bytes = bytes
  }
  async function read(response, path) {
    if (stopped || !response.body || !sizes[path]) return response.blob()
    const reader = response.body.getReader(),
      parts = []
    let bytes = 0
    record(path, 0)
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      parts.push(value)
      record(path, (bytes += value.byteLength))
    }
    return new Blob(parts, { type: response.headers.get('content-type') || '' })
  }
  function snapshot() {
    if (observer) timing(observer.takeRecords())
    // 標題預抓只佔清單的一部分。開始鍵可能先於 focus 的微任務刷新畫面。
    if (manifest.tiers && !plan)
      return { downloaded: 0, cached: 0, total: 0, left: 0, percent: 0, seconds: null }
    let ready = completed,
      hits = cached,
      planned = total
    if (plan) {
      ready = hits = planned = 0
      for (const path of plan) {
        const f = files.get(path)
        ready += f.bytes
        if (f.hit || f.http) hits += f.bytes
        planned += sizes[path]
      }
    }
    const downloaded = ready - hits,
      left = planned - ready
    let percent = planned ? Math.floor((ready * 100) / planned) : 0
    if (focused && planned) {
      if (planned !== previousTotal || (fraction === 1 && left)) {
        scale = 1 / planned
        if (left && fraction < 1) scale = Math.min(scale, (1 - fraction) / left)
        previousTotal = planned
      }
      fraction = Math.max(0, 1 - left * scale)
      percent = left ? Math.min(99, Math.floor(fraction * 100 + 1e-9)) : 100
    }
    const elapsed = start === null ? 0 : (now() - start) / 1000
    return {
      downloaded,
      cached: hits,
      total: planned,
      left,
      percent,
      seconds: !left ? 0 : elapsed < 1 || downloaded <= 0 ? null : Math.ceil((left * elapsed) / downloaded),
    }
  }
  return {
    observe,
    focus,
    include,
    reserve,
    record,
    read,
    snapshot,
    select,
    stop() {
      observer?.disconnect()
      observer = timing = null
      stopped = true
      plan = null
      requested.clear()
      files.clear()
    },
  }
}

// 標題與帳號回跳只讀公開資源。不建立角色、不碰存檔，點開始即停止派新工作。
export async function prefetch(cache, list, stop) {
  let i = 0
  async function worker() {
    while (cache.canPrime && !stop() && i < list.length) {
      try {
        await cache.request(list[i++], { priority: 'low' })
      } catch {}
    }
  }
  if (cache?.canPrime) await Promise.all([worker(), worker()])
}

export function firstBatch({ sizes, tiers }, q, hints, newGuest = false) {
  const keys = Object.keys(sizes)
  // 測速前只取共同資源。排序以角色與地表為先，再取附近建築和指定檔位的精模。
  const ids =
    q === 'auto' ? tiers.low.filter((i) => tiers.mid.includes(i) && tiers.high.includes(i)) : tiers[q]
  const wanted = ids.map((i) => keys[i])
  const near = new Set(hints.map((n) => 'm/' + n + '.bin'))
  function rank(p) {
    if (/^(tex\/|c\/hero|cc\/)/.test(p)) return 0
    if (near.has(p)) return 1
    if (p.startsWith('m/hq/')) return 2
    if (p.startsWith('m/hqx/')) return 3
    return 4
  }
  // 新玩家停在標題頁時也不搶抓背景精模。創角預設男角，女角在選取時才讀。
  if (newGuest) return wanted.filter(p => rank(p) <= 1 && p !== 'cc/base_f.json').sort((a,b) => rank(a)-rank(b))
  return wanted.sort((a, b) => rank(a) - rank(b))
}
