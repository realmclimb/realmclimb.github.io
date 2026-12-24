// 只調整 Web Audio 解碼後的播放副本。容許不同取樣率與解碼器的首尾填充。
// 從兩端檢查 50ms 窗，越過無聲尾巴（薩洛坡中間還有一個短脈衝）。
export const fadeSeconds = 2.4
export function playbackRange(b, once) {
  const { sampleRate: hz, length, numberOfChannels } = b
  if (!hz || !numberOfChannels || b.duration < 16) return { offset: 0, start: 0, end: b.duration }
  const channels = Array.from({ length: numberOfChannels }, (_, i) => b.getChannelData(i))
  const size = Math.round(hz / 20)
  function trim(back) {
    for (let n = 0; n < 120; n++) {
      let energy = 0
      const first = back ? length - (n + 1) * size : n * size
      for (const pcm of channels) for (let j = first; j < first + size; j++) energy += pcm[j] * pcm[j]
      if (energy > size * numberOfChannels * 0.00025) return n * size
    }
    return 0
  }
  const head = trim(false),
    end = length - trim(true)
  const offset = Math.max(0, head / hz - 0.12)
  if (once) return { offset, start: 0, end: end / hz }
  // 最後一個取樣接回開頭重疊區的下一個取樣，硬體原生循環，不依賴頁面計時器。
  const span = Math.min(Math.round(hz * fadeSeconds), Math.floor((end - head) / 2))
  for (let i = 0; i < span; i++) {
    const angle = (Math.PI * 0.5 * i) / (span - 1)
    const a = Math.cos(angle),
      c = Math.sin(angle)
    for (const pcm of channels) pcm[end - span + i] = pcm[end - span + i] * a + pcm[head + i] * c
  }
  return { offset, start: (head + span) / hz, end: end / hz }
}
