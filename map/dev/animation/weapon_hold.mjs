// 手與武器的接觸（劍盾、弓、法杖）。播放器混合完兩臂、擺好武器之後才呼叫，所以換動作的途中手也真的在武器上。
// 法杖 both＝雙手握的格數：左手沿杖身滑到搆得到的位置，到了才握緊。
// 弓 nock＝箭在弦上的格數：右手先到弦的原位勾住，再一起往後拉；弦的中點、箭尾、指腹永遠是同一點。
import { FOLD } from './weapon_strap.mjs'
import { HOOK, STRING, stringer } from './weapon_bow.mjs'
const JOIN = 0.14, DRAG = 0.18, MEET = 0.5 // 左手握上杖、右手從伸手到拉定的秒數；MEET＝第幾成碰到弦
const within = (list, key, row) => (list?.[key] || []).some(([a, b]) => row >= a && row <= b)
export function holding(T, clip, arms, chest, gear) {
  const strap = gear.map((g) => g.o.getObjectByName('shieldStrap'))
  if (!clip.both && !clip.show && !strap.some(Boolean)) return null
  const V = () => new T.Vector3(), Q = () => new T.Quaternion(), M = () => new T.Matrix4()
  const shaft = clip.show && gear[clip.gear.indexOf('arrow')], bow = shaft && gear[0], cord = bow?.o.getObjectByName('bowString'), pull = cord ? stringer(T, cord) : () => {}
  const S = V(), E = V(), H = V(), P = V(), n = V(), e = V(), A = V(), B = V(), W = V(), hit = V(), aim = V(), rod = V(), q = Q(), qh = Q(), turn = Q(), par = Q(), inv = M(), mat = M()
  const fold = gear.map(() => 0), palmL = V().set(0.046, 0.084, -0.017), hook = V().fromArray(HOOK.hand), thumb = V().set(0, 0, 1), ahead = V().set(0, 0, 1)
  let pinch = 0, tug = 0, seen = false, fresh = true
  // 一條手臂：手上的 grip 點移到 to，手肘留在原本那一側。dir＝順便把拇指方向轉到世界方向
  function reach(i, grip, to, w, dir) {
    const [, arm, fore, hand] = arms.slice(i, i + 4)
    S.setFromMatrixPosition(arm.matrixWorld); E.setFromMatrixPosition(fore.matrixWorld); H.setFromMatrixPosition(hand.matrixWorld)
    hand.getWorldQuaternion(qh)
    if (dir) { A.copy(thumb).applyQuaternion(qh); turn.setFromUnitVectors(A, dir); q.copy(turn).multiply(qh); qh.slerp(q, w) }
    const size = hand.matrixWorld.getMaxScaleOnAxis(), a = S.distanceTo(E), b = E.distanceTo(H)
    W.copy(grip).multiplyScalar(size).applyQuaternion(qh); P.copy(to).sub(W); W.lerpVectors(H, P, w)
    n.subVectors(W, S); const d = T.MathUtils.clamp(n.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.9995)
    n.normalize(); e.subVectors(E, S); e.addScaledVector(n, -e.dot(n))
    if (e.lengthSq() < 1e-10) return
    e.normalize()
    const c = T.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)
    P.copy(S).addScaledVector(n, a * c).addScaledVector(e, a * Math.sqrt(1 - c * c)) // 新的手肘
    A.subVectors(E, S).normalize(); B.subVectors(P, S).normalize(); turn.setFromUnitVectors(A, B)
    arm.getWorldQuaternion(q).premultiply(turn); arm.quaternion.copy(arm.parent.getWorldQuaternion(par).invert().multiply(q)); arm.updateWorldMatrix(false, true)
    E.setFromMatrixPosition(fore.matrixWorld); H.setFromMatrixPosition(hand.matrixWorld)
    A.subVectors(H, E).normalize(); B.copy(S).addScaledVector(n, d).sub(E).normalize(); turn.setFromUnitVectors(A, B)
    fore.getWorldQuaternion(q).premultiply(turn); fore.quaternion.copy(fore.parent.getWorldQuaternion(par).invert().multiply(q)); fore.updateWorldMatrix(false, true)
    hand.quaternion.copy(fore.getWorldQuaternion(par).invert().multiply(qh)); hand.updateWorldMatrix(false, true)
  }
  // 左手握杖
  function twoHands(key, row, dt, close) {
    const want = within(clip.both, key, row) ? 1 : 0
    pinch = fresh ? want : T.MathUtils.clamp(pinch + (want ? dt : -dt) / JOIN, 0, 1)
    if (!pinch) return false
    const w = pinch * pinch * (3 - 2 * pinch), staff = gear[0].o
    aim.set(0, 0, 1).transformDirection(staff.matrixWorld); rod.setFromMatrixPosition(staff.matrixWorld)
    hit.copy(palmL).applyMatrix4(arms[3].matrixWorld); S.setFromMatrixPosition(arms[1].matrixWorld)
    const size = arms[3].matrixWorld.getMaxScaleOnAxis(), long = S.distanceTo(E.setFromMatrixPosition(arms[2].matrixWorld)) + E.distanceTo(H.setFromMatrixPosition(arms[3].matrixWorld)) + 0.075 * size
    const mine = rod.distanceTo(P.set(-0.046, 0.084, -0.017).applyMatrix4(arms[7].matrixWorld)) * Math.sign(P.sub(rod).dot(aim) || 1), lo = mine + 0.1 * size, hi = Math.max(lo, 0.36 * size) // 不和右手重疊
    let t = T.MathUtils.clamp(hit.sub(rod).dot(aim), lo, hi)
    const ts = S.sub(rod).dot(aim), off = Math.sqrt(Math.max(0, S.lengthSq() - ts * ts)), span = Math.sqrt(Math.max(0, long * long - off * off))
    t = T.MathUtils.clamp(T.MathUtils.clamp(t, ts - span, ts + span), lo, hi)
    reach(0, palmL, hit.copy(rod).addScaledVector(aim, t), w, aim)
    close[0] = Math.min(close[0], 0.3 + 0.7 * w * w)
    return true
  }
  // 右手勾弦、箭、弦
  function archery(key, row, dt) {
    const show = within(clip.show, key, row), nock = show && within(clip.nock, key, row)
    let moved = false
    tug = !nock ? 0 : fresh ? 1 : Math.min(1, tug + dt / DRAG)
    if (nock && tug < 1) {
      hit.copy(hook).applyMatrix4(arms[7].matrixWorld); rod.set(0, 0, -STRING.back).applyMatrix4(bow.o.matrixWorld)
      const s = tug < MEET ? tug / MEET : (tug - MEET) / (1 - MEET), w = s * s * (3 - 2 * s)
      if (tug < MEET) aim.lerpVectors(hit, rod, w)
      else aim.lerpVectors(rod, hit, w)
      reach(4, hook, aim, 1); moved = true
    }
    const on = nock && tug >= MEET
    shaft.o.visible = show && (!nock || tug > 0.25)
    if (nock) {
      inv.copy(chest.matrixWorld).invert()
      hit.copy(hook).applyMatrix4(arms[7].matrixWorld); shaft.o.position.copy(hit).applyMatrix4(inv)
      aim.set(HOOK.side, HOOK.lift, 0).applyMatrix4(bow.o.matrixWorld).applyMatrix4(inv).sub(shaft.o.position).normalize()
      shaft.o.quaternion.setFromUnitVectors(ahead, aim)
      shaft.o.updateMatrixWorld(true)
      shaft.on = ''; shaft.p.copy(shaft.o.position); shaft.q.copy(shaft.o.quaternion)
      hit.applyMatrix4(mat.copy(bow.o.matrixWorld).invert())
    }
    pull(on ? hit : null, dt)
    seen = show
    return moved
  }
  return {
    // 箭：上一格沒出現的話直接就位，不從箭袋滑過去；飛出、取箭的前後兩格也不內插
    jump: (g) => g === shaft && !seen,
    cut: (g, key, row) => g === shaft && within(clip.show, key, row) !== within(clip.show, key, row + 1),
    // 回傳是否動了手臂
    apply(key, row, dt, close) {
      gear.forEach((g, i) => { if (strap[i]) strap[i].scale.z = FOLD + (1 - FOLD) * (fold[i] += ((g.on ? 1 : 0) - fold[i]) * Math.min(1, dt * 16)) }) // 盾背皮件：掛著時壓平，握住時撐開
      const moved = clip.both ? twoHands(key, row, dt, close) : shaft ? archery(key, row, dt) : false
      fresh = false
      return moved
    },
  }
}
