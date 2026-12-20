// 只記錄前景遊戲幀。使用真實時間戳，避免遊戲為物理運算截短長幀。
export function frameHistory() {
  const times = new Float64Array(16384)
  let end = 0, size = 0
  function clear() { end = size = 0 }
  function frame(t) {
    times[end] = t
    end = (end + 1) % times.length
    if (size < times.length) size++
  }
  function read(now) {
    if (size < 2) return null
    // 以最後一個已畫出的畫面為終點。跨過十秒邊界的長幀仍算一次，不能漏掉卡頓。
    const last = times[(end + times.length - 1) % times.length]
    if (now - last > 10000) return null
    let next = last, count = 0, longest = 0
    for (let i = 2; i <= size && next > last - 10000; i++) {
      const t = times[(end + times.length - i) % times.length]
      longest = Math.max(longest, next - t)
      count++
      next = t
    }
    if (!longest) return null
    const ms = Math.min(10000, last - next)
    return { seconds: ms/1000, average: 1000*count/ms, low: 1000/longest }
  }
  return { frame, clear, read }
}

export function browser(ua) {
  for (const [name, key] of [['Edge','Edg'], ['Opera','OPR'], ['Firefox','Firefox'], ['Chrome','Chrome'], ['Safari','Version']]) {
    const version = ua.match(new RegExp(key + '/([0-9]{1,4})'))
    if (version) return name + ' ' + version[1]
  }
  return '無法辨識'
}

function gpu(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    if (name) return name.replace(/^ANGLE \(([^,]+), (.+?), [^,]+\)$/, '$2').slice(0, 120)
  } catch { /* 瀏覽器可限制顯示卡資訊 */ }
  return '瀏覽器未提供'
}

export function details({ version, tier, auto, guard, zone, x, y, quest, online, connected, gl, fps, errors }, env) {
  const quality = { low:'低', mid:'中', high:'高', ultra:'超高', extreme:'極限' }[tier]
  const protection = !guard ? '未啟用' : !guard.enabled ? '關閉' : !guard.active ? '開啟（此畫質不適用）'
    : guard.level ? '已調整至第 ' + guard.level + ' 級' : '開啟（未調降）'
  const hz = guard?.hz ? '約 ' + Math.round(guard.hz) + ' Hz' : '更新率未知'
  const rate = fps ? '平均 ' + fps.average.toFixed(1) + '、最低 ' + fps.low.toFixed(1) + ' fps' +
    (fps.seconds < 9.9 ? '（取樣 ' + fps.seconds.toFixed(1) + ' 秒）' : '') : '取樣中'
  const task = !quest ? '尚未載入' : quest.quest === null ? '已完成' :
    quest.title + ' · 第 ' + (quest.step + 1) + ' 步　' + (quest.objective || '').slice(0, 80) +
    (quest.total > 1 ? '（' + quest.count + '/' + quest.total + '）' : '')
  const room = !connected ? '未連線' : (online > 1 ? '多人' : '單人') + '，房內 ' + online + ' 人（含自己）'
  return [
    '登界 ' + version + '　' + (auto ? '自動選擇' : '') + quality + '畫質',
    '自動保護　' + protection,
    '近 10 秒　' + rate,
    '螢幕　' + env.screen.width + ' × ' + env.screen.height + '　' + hz,
    '瀏覽器　' + browser(env.navigator.userAgent),
    '顯示卡　' + gpu(gl),
    '位置　' + zone + '（X ' + Math.round(x) + '，Y ' + Math.round(y) + '）',
    '任務　' + task,
    '連線　' + room,
    '最近錯誤　' + (errors.length ? errors.slice(-5).join('／') : '未記錄到錯誤'),
  ].join('\n')
}

// 玩家自行輸入的描述不作持久化。避免不小心貼進登入連結或聯絡資料。
export function message(note, info) {
  const clean = note.trim().replace(/\s+/g, ' ')
    .replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+|(?:帳號|密碼|電話|密鑰|token)\s*[:：=]?\s*\S+|\d[\d -]{7,}\d/gi, '〔已隱藏〕')
  return ('【問題】' + clean.slice(0, 240) + '\n\n' + info).slice(0, 1500)
}

export function setupReport(get, snapshot) {
  const field = get('Description'), preview = get('Details'), button = get('Copy')
  const history = frameHistory()
  document.addEventListener('visibilitychange', history.clear)
  let fps, generation = 0, info = ''
  function reset() {
    generation++
    info = field.value = preview.value = ''
    get('Notice').textContent = ''
    button.disabled = false
  }
  function edit() {
    generation++
    button.disabled = false
    get('Notice').textContent = ''
    preview.value = info
  }
  field.oninput = edit
  button.onclick = async () => {
    if (!field.value.trim()) {
      get('Notice').textContent = '請先寫一句遇到的問題。'
      field.focus()
      return
    }
    const text = message(field.value, info), id = ++generation
    button.disabled = true
    try {
      await navigator.clipboard.writeText(text)
      if (generation === id) get('Notice').textContent = '已複製！請貼到 LINE 或 Discord 給製作人。'
    } catch {
      if (generation !== id) return
      preview.value = text
      preview.focus()
      preview.select()
      get('Notice').textContent = '瀏覽器無法自動複製，已選取全文。請按 Ctrl+C 或 ⌘C。'
    } finally {
      if (generation === id) button.disabled = false
    }
  }
  return {
    frame: history.frame, reset,
    capture() { fps = history.read(performance.now()) },
    open() {
      info = details({ ...snapshot(), fps }, window)
      edit()
      field.focus()
    },
  }
}
