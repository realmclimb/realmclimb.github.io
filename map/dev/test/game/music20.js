async () => {
  const { createAudio } = await import('./dev/game/audio.mjs')
  const hz = 44100
  function inspect(b, skip = 0) {
    let peak = 0,
      quiet = 0,
      run = 0
    const [l, r] = [b.getChannelData(0), b.getChannelData(1)]
    for (let i = Math.floor(skip * hz); i < l.length; i += hz / 20) {
      let sum = 0
      for (let j = i; j < Math.min(l.length, i + hz / 20); j++) {
        sum += l[j] ** 2 + r[j] ** 2
        peak = Math.max(peak, Math.abs(l[j]), Math.abs(r[j]))
      }
      run = sum < (0.00001 * hz) / 10 ? run + 0.05 : 0
      quiet = Math.max(quiet, run)
    }
    if (peak >= 1 || quiet > 1) throw Error(JSON.stringify({ peak, quiet }))
    return [+(20 * Math.log10(peak)).toFixed(2), +quiet.toFixed(2)]
  }
  const c = new OfflineAudioContext(2, hz * 540, hz)
  let zone = '艾柏城',
    night = false,
    boss = null,
    combat = false,
    spot = null
  Object.defineProperty(performance, 'now', { value: () => c.currentTime * 1000 })
  const names = new Set(),
    jobs = [],
    requests = []
  const get = window.fetch
  let loading = 0
  window.fetch = async (url) => {
    if (!url.includes('/bgm/')) return get(url)
    if (url.includes('mist_boss')) {
      requests.push('mist_boss')
      throw Error('禁止播放')
    }
    loading++
    requests.push(url)
    return get(url)
  }
  const decode = c.decodeAudioData.bind(c)
  c.decodeAudioData = async (data) => {
    try {
      return await decode(data)
    } finally {
      loading--
    }
  }
  const make = c.createBufferSource.bind(c)
  c.createBufferSource = () => {
    const s = make(),
      start = s.start.bind(s)
    s.start = (time, offset) => {
      start(time, offset)
      queueMicrotask(() => {
        const name = audio.music.cur
        console.log(time.toFixed(2), name, offset.toFixed(3))
        if (names.has(name)) return
        names.add(name)
        if (!s.loop) return
        const test = new OfflineAudioContext(2, hz * 6, hz)
        const t = test.createBufferSource()
        t.buffer = s.buffer
        t.loop = true
        t.loopStart = s.loopStart
        t.loopEnd = s.loopEnd
        t.connect(test.destination)
        t.start(0, t.loopEnd - 4)
        jobs.push(test.startRendering().then((b) => console.log('loop', name, ...inspect(b))))
      })
    }
    return s
  }
  const audio = createAudio({
    ctx: () => c,
    sfxOn: () => false,
    musicOn: () => true,
    zone: () => zone,
    night: () => night,
    combat: () => combat,
    elite: () => !!boss,
    bossTrack: () => boss,
    spot: () => spot,
    calm: () => true,
  })
  await audio.init()
  const wait = async () => {
    do {
      await new Promise((r) => setTimeout(r, 10))
    } while (loading)
  }
  audio.startMusic()
  await wait()
  const events = [
    [3, () => (night = true)],
    [7, () => (night = false)],
    [11, '梅朵原'],
    [15, '薩洛坡'],
    [19, '迷斯林'],
    [23, '葛雷高地・惠斯崖'],
    [27, '瑞德灣・霍姆洲'],
    [31, '波默園'],
    [35, () => (spot = 'gate')],
    [39, () => (spot = 'sneak')],
    [43, () => (spot = 'laite')],
    [47, () => (spot = null)],
    [51, () => (combat = true)],
    [55, () => (combat = false)],
    [59, () => (combat = true)],
    [63, () => (boss = 'elite')],
    [67, () => (boss = 'storm_boss')],
    [
      71,
      () => {
        boss = null
        combat = false
      },
    ],
    [75, () => audio.story('ending')],
    [280, () => audio.story('act2_ending')],
  ]
  // 預先排好停點，在音訊時鐘暫停時完成本機下載、解碼，避免受測試機快慢影響。
  const points = []
  for (let i = 1; i < 5400; i++) if (i < 810 || i % 5 === 0) points.push([i, c.suspend(i / 10)])
  const rendered = c.startRendering()
  for (const [i, p] of points) {
    await p
    if (events.length && i >= 10 * events[0][0]) {
      const [, action] = events.shift()
      if (typeof action === 'string') zone = action
      else action()
    }
    audio.syncMusic()
    if (loading) await wait()
    await c.resume()
  }
  const out = await rendered
  await Promise.all(jobs)
  console.log('mix', ...inspect(out, 0.5), 'tracks', names.size, 'requests', requests.length)
  if (names.size !== 17 || requests.length !== 17 || audio.music.cur !== 'east') throw Error('漏曲或結尾沒有返回')
}
