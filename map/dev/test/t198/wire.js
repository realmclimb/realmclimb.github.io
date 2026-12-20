// 在收件端模擬端到端的訊息延遲與遺失，保留握手和中繼控制訊息。
;(() => {
  const w = (window.wire = {
    up: 0,
    down: 0,
    count: 0,
    loss: 0,
    weak: false,
    reset() {
      this.up = this.down = this.count = this.loss = 0
      this.start = performance.now()
      this.sec = {}
    },
  })
  const enc = new TextEncoder()
  function bucket() {
    const second = Math.floor((performance.now() - w.start) / 1000)
    return (w.sec[second] ??= { up: 0, down: 0, count: 0, max: 0 })
  }
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args)
      if (!this.url.includes('/room/')) return
      w.ws = this
      this.fresh = true
      this.addEventListener('message', (e) => {
        if (e.delivered) return
        const s = e.data
        const bytes = enc.encode(s).length
        w.down += bytes
        if (w.sec) bucket().down += bytes
        if (!w.weak || s === 'pong' || JSON.parse(s).t !== 'm') return
        e.stopImmediatePropagation()
        if (++w.count % 50 === w.offset) {
          w.loss++
          return
        }
        setTimeout(() => {
          if (this.readyState === 1)
            this.dispatchEvent(Object.assign(new MessageEvent('message', { data: s }), { delivered: true }))
        }, 150)
      })
    }
    send(s) {
      const bytes = enc.encode(s).length
      w.up += bytes
      if (w.sec) {
        const sample = bucket()
        sample.up += bytes
        sample.max = Math.max(sample.max, bytes)
        sample.count++
      }
      // 比對重連後送出的第一筆角色座標與本機位置，排除重播離線前的舊位置。
      if (this.fresh && s !== 'ping') {
        const pose = JSON.parse(s).d?.d?.s
        if (pose && window.__dbg) {
          this.fresh = false
          const { X, Y } = __dbg.P
          ;(w.first ??= []).push([Date.now(), pose[0], pose[1], X, Y])
        }
      }
      super.send(s)
    }
  }
})()
