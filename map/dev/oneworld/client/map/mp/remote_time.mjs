/* 遠端玩家的畫面時間。更新越少，畫面要延後越多才有兩筆可以內插；切換分級時慢慢調，不會瞬移。
   分級：0＝舊中繼（維持 150 毫秒）；1 近每秒 10 次；2 中每秒 3.3 次；3 遠每秒 1 次。
   hz＝伺服器目前允許的上傳頻率：單一物件人多降頻時，再近的人也只有這麼多資料，要跟著延後。註解只用區塊註解。 */
const LAG = [150, 220, 450, 1200], GAP = [100, 100, 300, 1000]
export const gapOf = (tier, hz) => Math.max(GAP[tier] || GAP[0], tier && hz > 0 ? 1000 / hz : 0)
export const lagOf = (tier, hz) => Math.max(LAG[tier] || LAG[0], tier && hz > 0 ? 1000 / hz + 150 : 0)
/* 每秒最多調 300 毫秒：畫面上只是稍微快一點或慢一點走 */
export const ease = (lag, want, dt) => lag + Math.max(-300 * dt, Math.min(300 * dt, want - lag))
