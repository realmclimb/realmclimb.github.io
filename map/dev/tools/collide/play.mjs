// 照正式遊戲的一格走：走路貼著滑、重力、騰空、落地、陡坡下滑、游泳、推出，順序和 index.html 的 step() 相同，移動函式全部用正式的
export const WALK = 5.04, RUN = 9.94, DT = 1 / 60
export function spawn(w, x, y, h, swim) { const P = w.P, F = w.FREE; P.X = x; P.Y = y; P.y = h; P.vy = 0; P.onG = true; P.swim = !!swim; P.climb = null; w.jam.t = w.jam.glide = w.jam.n = w.jam.gx = w.jam.gy = w.jam.dx = w.jam.dy = 0; w.jam.side = 1; F.it = 0; F.ok = false; F.go = null; F.hold = null; F.t = 0; F.guard = F.rep = F.bk = F.back = F.sum = F.side = F.gl = F.hu = F.hv = F.tu = F.tv = 0; if (F.at) F.at.length = F.pt.length = F.loop = 0; F.ex = x; F.ey = y; F.eh = h; F.trail.length = 0; w.heroFree(DT) }
export function jump(w) { const P = w.P; if (P.onG && !P.swim && (!w.heroJumpOk || w.heroJumpOk())) { P.vy = w.JV0; P.onG = false } }
// 一格：朝 (ux,uy) 以每秒 v 公尺移動；roll＝翻滾、突進（tryMoveSwept）
export function tick(w, ux, uy, v, dt = DT, roll = false) {
  const P = w.P; if (v) { if (roll) w.tryMoveSwept(P.X + ux * v * dt, P.Y + uy * v * dt); else w.walkSlide(ux * v * dt, uy * v * dt, dt) } else w.jam.t = w.jam.glide = 0
  const g = w.landingFloor(P.X, P.Y, P.y, w.heroFloor(P.X, P.Y, P.y + .05)), ws = w.heroWater(P.X, P.Y, P.y), dep = ws - g
  if (w.FREE.go?.back) P.swim = false; else if (!P.swim && dep > 1.108) P.swim = true; else if (P.swim && dep < 1.028) P.swim = false
  if (P.swim) { w.FREE.hold = null; P.y = Math.max(g, P.y + (ws - 1.078 - P.y) * Math.min(1, dt * 6)); P.vy = 0; P.onG = true } else w.heroFall(dt, g)
  w.heroFree(dt)
}
// 抖動：按住跑步、每 50 格起跳一次，共 170 格。倒退＝這一格往輸入反方向退超過 1 公分；左右＝側向位移一正一負來回；單格＝最大水平位移
export function shake(w, [x, y, h], a, hop = true, n = 170) {
  const P = w.P, u = Math.cos(a), v = Math.sin(a); let back = 0, flip = 0, side = 0, far = 0; spawn(w, x, y, h)
  for (let i = 0; i < n; i++) { if (hop && i % 50 === 0) jump(w); const X = P.X, Y = P.Y; tick(w, u, v, RUN); const dx = P.X - X, dy = P.Y - Y, f = dx * u + dy * v, s = dy * u - dx * v; if (f < -.01) back++; if (Math.abs(s) > .01) { if (side && Math.sign(s) !== side) flip++; side = Math.sign(s) } far = Math.max(far, Math.hypot(dx, dy)) }
  return { back, flip, jump: far }
}
