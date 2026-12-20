// 12-19 宣傳片實卡拍攝：在製作人的顯示卡上逐格渲染鏡頭，超取樣後用瀏覽器內建編碼器存成 H.264，
// 檔案放在本網站自己的瀏覽器儲存空間（OPFS film/），之後由製作人按一次「儲存預告片素材」打包下載。
// 只在開發者手動載入時運作，玩家不會觸發。鏡頭格式與 /home/claude/vid/shots/*.json 相同：
// {hero:[x,y,head],fps,dur,follow,smooth,clean,setup,perframe,acts:[{t,js}],slow:[[t0,t1,k]],keys:[{t,p,look,fov}],zrel}
const st = window.__film || (window.__film = { status: 'idle' })

const ease = u => u * u * (3 - 2 * u)
const cr = (p0, p1, p2, p3, u) => p0.map((a, i) => {
  const b = p1[i], c = p2[i], d = p3[i], u2 = u * u, u3 = u2 * u
  return .5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3)
})
function camAt(K, t) {
  if (t <= K[0].t) return [K[0].p, K[0].look, K[0].fov]
  for (let j = 0; j < K.length - 1; j++) {
    if (K[j].t <= t && t <= K[j + 1].t) {
      const u = ease((t - K[j].t) / (K[j + 1].t - K[j].t))
      const a = K[Math.max(j - 1, 0)], b = K[j], c = K[j + 1], d = K[Math.min(j + 2, K.length - 1)]
      return [cr(a.p, b.p, c.p, d.p, u), cr(a.look, b.look, c.look, d.look, u), b.fov + (c.fov - b.fov) * u]
    }
  }
  const k = K[K.length - 1]; return [k.p, k.look, k.fov]
}

// CRC32（ZIP 打包用，編碼時邊寫邊算）
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return t })()
const crc32 = (crc, buf) => { crc = ~crc; for (let i = 0; i < buf.length; i++) crc = CRC[(crc ^ buf[i]) & 255] ^ (crc >>> 8); return ~crc >>> 0 }

async function dir() { const root = await navigator.storage.getDirectory(); return root.getDirectoryHandle('film', { create: true }) }

export function setSize(w = 1920, h = 816, ss = 2) {
  const d = window.__dbg
  Object.defineProperty(window, 'innerWidth', { get: () => w, configurable: true })
  Object.defineProperty(window, 'innerHeight', { get: () => h, configurable: true })
  Object.defineProperty(window, 'devicePixelRatio', { get: () => ss, configurable: true })
  d.renderer.setPixelRatio(ss)
  window.__filmPx = ss   // 12-20 後製效果（接觸陰影、銳利度、光暈）的取樣距離照超取樣倍數放大
  dispatchEvent(new Event('resize'))
  const c = d.renderer.domElement
  return [c.width, c.height]
}

// 渲染一個鏡頭。name：輸出檔名（不含副檔名）。回傳後 window.__film 會更新進度。
export async function render(name, spec, opt = {}) {
  const d = window.__dbg, fps = spec.fps || 24, N = Math.round(fps * spec.dur)
  const W = opt.w || 1920, H = opt.h || 816, SS = opt.ss || 2, QP = opt.qp ?? 16
  Object.assign(st, { status: 'setup', name, frame: 0, frames: N, error: null, log: null, t0: performance.now() })
  try {
    window.__fp = null; window.__fh = null; window.__fb = 0; window.__lampOn = 0; window.__farOn = 0
    d.manual(true)
    // 12-20 連拍好幾個鏡頭時，上一個鏡頭按住的方向鍵、加在場景上的燈光／霧色設定會留到下一個鏡頭（主角自己跑走、塔景變成黃昏）。
    // 每個鏡頭開拍前把按鍵全部放開，拍完把這個鏡頭加上的逐格設定拿掉
    if (d.keys) for (const k in d.keys) d.keys[k] = false
    const pre = d.scene.userData.pre, preN = pre ? pre.length : 0
    st.cleanup = () => { if (pre) pre.length = preN; if (d.keys) for (const k in d.keys) d.keys[k] = false }
    // 12-20 製作人：成片要比遊戲的極限畫質更好。拍攝前把自動保護拉回最高一級（倒影、光暈、完整雲層、最大陰影），逐格拍攝時它不會再降；
    // 陰影貼圖再加大到 8192（顯示卡支援時），近處的影子更細
    if (d.guard?.select) d.guard.select(d.quality)
    const real = setSize(W, H, SS)
    const sun = d.sun, cap = d.renderer.capabilities.maxTextureSize
    if (sun && (opt.shadow ?? 8192) > sun.shadow.mapSize.x && cap >= (opt.shadow ?? 8192)) {
      const n = opt.shadow ?? 8192
      sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null
    }
    st.shadow = sun?.shadow.mapSize.x; st.guard = d.guard?.status?.()
    const [hx, hy, hh] = spec.hero
    d.teleport(hx, hy); d.P.head = hh; d.cam.yaw = hh; d.frame(6, 1 / 12)
    const g = spec.zrel === false ? 0 : d.gridH(hx, hy)
    if (spec.setup) new Function('d', spec.setup)(d)
    const acts = (spec.acts || []).slice().sort((a, b) => a.t - b.t).map(a => ({ t: a.t, f: new Function('d', a.js), done: false }))
    const per = spec.perframe ? new Function('d', spec.perframe) : null
    const SLOW = spec.slow || []
    const shotAt = t => { const [p, l, fov] = camAt(spec.keys, t); return { p: [p[0], p[1], p[2] + g], t: [l[0], l[1], l[2] + g], fov, clean: !!spec.clean } }
    if (spec.follow) { d.shot = null; d.frame(6, 1 / fps) } else { d.shot = shotAt(0); d.frame(4, 1 / fps) }

    const out = document.createElement('canvas'); out.width = W; out.height = H; st.out = out
    const cx = out.getContext('2d', { alpha: false }); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high'
    // 12-20 opt.dry：只跑畫面和縮圖表，不編碼不存檔（雲端無頭瀏覽器沒有 H.264 編碼器，用來先檢查走位）
    const fd = opt.dry ? null : await dir()
    const fh = opt.dry ? null : await fd.getFileHandle(name + '.h264', { create: true })
    const ws = opt.dry ? null : await fh.createWritable()
    let crc = 0, bytes = 0, pending = Promise.resolve(), encErr = null
    const enc = opt.dry ? { encode() {}, encodeQueueSize: 0, async flush() {}, close() {} } : new VideoEncoder({
      output: chunk => { const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); crc = crc32(crc, b); bytes += b.length; pending = pending.then(() => ws.write(b)) },
      error: e => { encErr = e }
    })
    if (!opt.dry) enc.configure({ codec: 'avc1.640033', width: W, height: H, framerate: fps, hardwareAcceleration: 'prefer-hardware', latencyMode: 'quality', bitrateMode: 'quantizer', avc: { format: 'annexb' } })
    st.status = 'render'; st.canvas = real
    // 動態模糊：每格在快門打開的時間內渲染 SUB 張再平均（SUB=1 就是一般逐格）
    const SUB = opt.sub || 1, SHUT = opt.shutter ?? .5
    // 慢動作：固定段落（spec.slow）乘上臨時慢動作（perframe 設 window.__filmSlowUntil＝遊戲秒數），速度變化平滑過渡
    const slowK = t => { for (const [a, b, k] of SLOW) if (a <= t && t < b) return k; return 1 }
    let cur = -1 / fps, k0 = spec.smooth ?? .12, kNow = slowK(0)
    st.game = 0; window.__filmSlowUntil = 0
    const stepTo = tt => {
      const dtOut = Math.max(0, tt - cur)
      const kT = slowK(tt) * (st.game < (window.__filmSlowUntil || 0) ? (window.__filmSlowK || .3) : 1)
      kNow += (kT - kNow) * (1 - Math.pow(1 - (spec.ramp ?? .3), dtOut * fps))
      const gdt = Math.max(1e-4, dtOut * kNow), g1 = st.game + gdt
      for (const a of acts) if (!a.done && a.t <= g1) { a.done = true; a.f(d) }
      if (per) per(d)
      if (spec.follow) {
        const [pp, ll, fov] = camAt(spec.keys, tt), P = d.P
        const k = 1 - Math.pow(1 - k0, Math.max(0, tt - cur) * fps)
        const F = window.__fp || (window.__fp = [P.X, P.Y]); F[0] += (P.X - F[0]) * k; F[1] += (P.Y - F[1]) * k
        const gz = d.gridH(F[0], F[1])
        let ox = pp[0], oy = pp[1], lx = ll[0], ly = ll[1]
        if (spec.rel === 'head' || spec.rel === 'lock') {   // 偏移量以主角面向為準：[右, 前, 高]（越肩鏡頭）
          // 12-20 rel:'lock'：改以「主角→鎖定目標」的方向為準。主角翻滾、轉身打背後的狼時鏡頭不會跟著甩到正面拍臉
          const L = spec.rel === 'lock' && d.CB && d.CB.lock && !(d.CB.lock.cb && d.CB.lock.cb.st === 'dead') ? d.CB.lock : null
          const want = L ? Math.atan2(L.X - P.X, L.Y - P.Y) : P.head
          const kh = 1 - Math.pow(1 - (spec.hsmooth ?? .08), Math.max(0, tt - cur) * fps)
          if (window.__fh == null) window.__fh = want
          let dh = want - window.__fh; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); window.__fh += dh * kh
          const h = window.__fh, fx = Math.sin(h), fy = Math.cos(h), rx = -Math.cos(h), ry = Math.sin(h)
          ox = rx * pp[0] + fx * pp[1]; oy = ry * pp[0] + fy * pp[1]; lx = rx * ll[0] + fx * ll[1]; ly = ry * ll[0] + fy * ll[1]
        }
        let lift = 0
        if (spec.avoid) {   // 有怪物擋在鏡頭和主角之間時，鏡頭平滑升高越過牠（像攝影師舉高機器）
          const cx0 = F[0] + ox, cy0 = F[1] + oy, vx = P.X - cx0, vy = P.Y - cy0, L2 = vx * vx + vy * vy || 1
          let block = 0
          for (const m of d.MOBS || []) {
            if (!m.g || !m.g.visible || (m.cb && m.cb.st === 'dead')) continue
            const t = ((m.X - cx0) * vx + (m.Y - cy0) * vy) / L2
            if (t < (spec.avoid.t0 ?? -.15) || t > .9) continue
            const dd = Math.hypot(m.X - (cx0 + vx * t), m.Y - (cy0 + vy * t))
            block = Math.max(block, 1 - dd / (spec.avoid.r || 1.9))
          }
          const kb = 1 - Math.pow(1 - (spec.avoid.k || .12), Math.max(0, tt - cur) * fps)
          window.__fb = (window.__fb || 0) + (Math.max(0, block) - (window.__fb || 0)) * kb
          lift = window.__fb * (spec.avoid.up || 2.4)
        }
        d.shot = { p: [F[0] + ox, F[1] + oy, gz + pp[2] + lift], t: [F[0] + lx, F[1] + ly, gz + ll[2] + lift * (spec.avoid && spec.avoid.look != null ? spec.avoid.look : -.1)], fov, clean: !!spec.clean }
      } else d.shot = shotAt(tt)
      d.frame(1, gdt)
      cur = tt; st.game = g1
    }
    for (let i = 0; i < N; i++) {
      if (st.stop) throw new Error('已停止')
      if (encErr) throw encErr
      for (let j = 0; j < SUB; j++) {
        const tt = SUB === 1 ? i / fps : i / fps + ((j + .5) / SUB - .5) * SHUT / fps
        stepTo(tt)
        cx.globalAlpha = 1 / (j + 1)
        cx.drawImage(d.renderer.domElement, 0, 0, W, H)
      }
      cx.globalAlpha = 1
      if (!opt.dry) {
        const vf = new VideoFrame(out, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) })
        enc.encode(vf, { keyFrame: i % (fps * 2) === 0, avc: { quantizer: QP } })
        vf.close()
      }
      if (opt.log) (st.log || (st.log = [])).push(opt.log(d, i, st.game))
      while (enc.encodeQueueSize > 3) await new Promise(r => setTimeout(r, 2))
      st.frame = i + 1
      if (opt.peekAt === i) peek()
      if (opt.sheet && opt.sheet.includes(i)) sheetAdd(opt.sheet.indexOf(i), opt.sheet.length, i)
      if (i % 12 === 11) await new Promise(r => setTimeout(r, 0))
    }
    await enc.flush(); enc.close(); await pending
    if (opt.dry) { Object.assign(st, { status: 'done' }); return { dry: true, frames: N } }
    await ws.close()
    const meta = { name, fps, frames: N, w: W, h: H, ss: SS, qp: QP, sub: SUB, shutter: SHUT, bytes, crc, ms: Math.round(performance.now() - st.t0), at: new Date().toISOString() }
    const mh = await fd.getFileHandle(name + '.json', { create: true }); const mw = await mh.createWritable(); await mw.write(JSON.stringify(meta)); await mw.close()
    Object.assign(st, { status: 'done', meta })
    return meta
  } catch (e) {
    Object.assign(st, { status: 'error', error: String(e && e.stack || e) })
    throw e
  } finally {
    st.cleanup?.(); st.cleanup = null
  }
}

export async function list() {
  const fd = await dir(), r = []
  for await (const [n, h] of fd.entries()) { if (h.kind === 'file') { const f = await h.getFile(); r.push([n, f.size]) } }
  return r.sort()
}
export async function remove(n) { const fd = await dir(); await fd.removeEntry(n) }

// 不壓縮的 ZIP（store）：檔案本身已是 H.264，直接收在一起。
async function zipBlob() {
  const fd = await dir(), parts = [], cen = []
  let off = 0
  const enc = new TextEncoder()
  const files = []
  for await (const [n, h] of fd.entries()) if (h.kind === 'file' && n.endsWith('.json')) files.push(n.slice(0, -5))
  files.sort()
  for (const base of files) {
    const meta = JSON.parse(await (await (await fd.getFileHandle(base + '.json')).getFile()).text())
    for (const [fname, file, crc] of [[base + '.h264', await (await fd.getFileHandle(base + '.h264')).getFile(), meta.crc], [base + '.json', await (await fd.getFileHandle(base + '.json')).getFile(), null]]) {
      const nb = enc.encode(fname), size = file.size
      const c = crc ?? crc32(0, new Uint8Array(await file.arrayBuffer()))
      const lh = new DataView(new ArrayBuffer(30))
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true)
      lh.setUint32(14, c, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, nb.length, true)
      parts.push(lh.buffer, nb, file)
      const ch = new DataView(new ArrayBuffer(46))
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true)
      ch.setUint32(16, c, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, nb.length, true); ch.setUint32(42, off, true)
      cen.push(ch.buffer, nb)
      off += 30 + nb.length + size
    }
  }
  const cenSize = cen.reduce((s, b) => s + (b.byteLength ?? b.length), 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, cen.length / 2, true); end.setUint16(10, cen.length / 2, true)
  end.setUint32(12, cenSize, true); end.setUint32(16, off, true)
  return new Blob([...parts, ...cen, end.buffer], { type: 'application/zip' })
}

// 製作人按一次就把 film/ 全部打包下載。
export async function saveButton() {
  document.getElementById('filmSave')?.remove()
  const fl = await list()
  const total = fl.reduce((s, [, n]) => s + n, 0)
  const b = document.createElement('button')
  b.id = 'filmSave'
  b.textContent = `儲存預告片素材（${fl.filter(([n]) => n.endsWith('.h264')).length} 段，${Math.round(total / 1e6)} MB）`
  b.style.cssText = 'position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);z-index:99999;font-size:28px;padding:22px 36px;border-radius:14px;border:2px solid #f3d27a;background:#1d2733;color:#f3d27a;cursor:pointer;box-shadow:0 8px 30px #0008'
  b.onclick = async () => {
    b.disabled = true; b.textContent = '打包中…'
    try {
      const blob = await zipBlob(), url = URL.createObjectURL(blob)
      const a = document.createElement('a'); a.href = url; a.download = '登界_預告片素材.zip'; document.body.appendChild(a); a.click(); a.remove()
      window.__filmZipUrl = url   // 不回收：存檔視窗可能要等好幾個小時才有人按，分頁開著時檔案都要還在
      b.textContent = '已交給瀏覽器下載，完成後可關閉這個分頁'; st.saved = new Date().toISOString()
    } catch (e) { b.textContent = '打包失敗：' + e.message; b.disabled = false }
  }
  document.body.appendChild(b)
  return { files: fl.length, mb: Math.round(total / 1e6) }
}

// 檢查用：把最後輸出的一格蓋在畫面最上層（截圖看構圖與畫質），再呼叫一次就收起來。
export function peek(off) {
  let c = document.getElementById('filmPeek')
  if (off) { c?.remove(); return }
  if (!st.out) return
  if (!c) { c = document.createElement('canvas'); c.id = 'filmPeek'; c.style.cssText = 'position:fixed;left:0;top:0;width:100vw;z-index:99998;background:#000'; document.body.appendChild(c) }
  c.width = st.out.width; c.height = st.out.height; c.getContext('2d').drawImage(st.out, 0, 0)
}

// 檢查用縮圖表：指定的幾格排成三欄蓋在畫面上（截圖一次看整段）
function sheetAdd(k, n, i) {
  let c = document.getElementById('filmSheet')
  const cols = 3, tw = 640, th = Math.round(tw * st.out.height / st.out.width), rows = Math.ceil(n / cols)
  if (!c || k === 0) { c?.remove(); c = document.createElement('canvas'); c.id = 'filmSheet'; c.width = tw * cols; c.height = th * rows; c.style.cssText = 'position:fixed;left:0;top:0;width:100vw;z-index:99998;background:#000'; document.body.appendChild(c) }
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'
  x.drawImage(st.out, (k % cols) * tw, Math.floor(k / cols) * th, tw, th)
  x.fillStyle = '#ff0'; x.font = '28px sans-serif'; x.fillText(String(i), (k % cols) * tw + 8, Math.floor(k / cols) * th + 32)
}
export function hideSheet() { document.getElementById('filmSheet')?.remove(); document.getElementById('filmPeek')?.remove() }

// 依名稱拍 shots.json 裡的鏡頭（預設：每格 4 張動態模糊、快門 0.35、QP 18）
export async function shot(name, opt = {}) {
  const all = await (await fetch('./dev/film/shots.json?r=' + Date.now())).json()
  const spec = all[name]
  if (!spec) throw new Error('沒有這個鏡頭：' + name)
  return render(name, spec, Object.assign({ sub: 4, shutter: .35, qp: 18 }, spec.render || {}, opt))
}
