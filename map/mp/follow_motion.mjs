const idle = /(?:^|_)idle[0-9]*$/i
// 純顯示。先取原本時間環內插值，短缺包才外推；remoteLegs 直接讀最後的畫面位移。
// 外推只走水平，避免預測起跳、落地或跨層。相鄰封包黏在一起時不要除以極小的時間差。
export function followMotion(r, now, delay, interpolate) {
  const x = r.x, y = r.y
  const dt = Math.min(50, now - r.coastAt)
  r.coastAt = now
  interpolate(r, now)
  if (r.ns < 2 || !(dt > 0)) return

  const size = r.tm.length
  const i = (r.hd + size - 1) % size
  const age = now - delay - r.tm[i]
  if (age > 0 && age <= 300 && !idle.test(r.aq.ln) && !r.aq.lastOnce) {
    const j = (i + size - 1) % size
    const span = r.tm[i] - r.tm[j]
    if (span >= 55 && span <= 450) {
      const vx = (r.tx[i] - r.tx[j]) / span, vy = (r.ty[i] - r.ty[j]) / span
      const speed = Math.hypot(vx, vy)
      if (speed > .0002 && speed < .011) {
        r.coastX = vx
        r.coastY = vy
        r.coastSpeed = speed
        r.x += vx * age
        r.y += vy * age
      }
    }
  }
  if (!r.coastSpeed) return

  // 補包可能整批到達。若已超前同向封包，等時間環追上，不播放倒帶。
  // 對方真的停下或轉身時仍須回到權威位置；長斷線也要平順收回預測。
  const dx = r.x - x, dy = r.y - y
  const dist = Math.hypot(dx, dy)
  const j = (i + size - 1) % size
  const direction = (r.tx[i] - r.tx[j]) * r.coastX + (r.ty[i] - r.ty[j]) * r.coastY
  const limit = dt * r.coastSpeed * (direction < 0 ? 2 : 1.35)
  if (age <= 0 && direction > 0 && dx * r.coastX + dy * r.coastY < 0) {
    r.x = x
    r.y = y
  } else if (dist > limit) {
    r.x = x + dx * limit / dist
    r.y = y + dy * limit / dist
  } else if (age > 300 || age <= 0) r.coastSpeed = 0
}
