// 照正式遊戲的一格走：走路貼著滑、重力、騰空、落地、陡坡下滑、游泳、推出，順序和 index.html 的 step() 相同，移動函式全部用正式的
export const WALK = 5.04, RUN = 9.94, DT = 1 / 60
export function spawn(w, x, y, h, swim) { const P = w.P, F = w.FREE; P.X = x; P.Y = y; P.y = h; P.vy = 0; P.onG = true; P.swim = !!swim; P.climb = null; w.jam.t = w.jam.glide = 0; w.jam.side = 1; F.ok = false; F.go = null; F.hold = null; F.t = 0; F.trail.length = 0; w.heroFree(DT) }
export function jump(w) { const P = w.P; if (P.onG && !P.swim) { P.vy = w.JV0; P.onG = false } }
// 一格：朝 (ux,uy) 以每秒 v 公尺移動；roll＝翻滾、突進（tryMoveSwept）
export function tick(w, ux, uy, v, dt = DT, roll = false) {
  const P = w.P; if (v) { if (roll) w.tryMoveSwept(P.X + ux * v * dt, P.Y + uy * v * dt); else w.walkSlide(ux * v * dt, uy * v * dt, dt) } else w.jam.t = w.jam.glide = 0
  const g = w.landingFloor(P.X, P.Y, P.y, w.heroFloor(P.X, P.Y, P.y + .05)), ws = w.waterAt(P.X, P.Y), dep = ws - g
  if (!P.swim && dep > 1.108) P.swim = true; else if (P.swim && dep < 1.028) P.swim = false
  if (P.swim) { w.FREE.hold = null; P.y = Math.max(g, P.y + (ws - 1.078 - P.y) * Math.min(1, dt * 6)); P.vy = 0; P.onG = true } else w.heroFall(dt, g)
  w.heroFree(dt)
}
