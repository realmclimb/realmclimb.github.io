import { clamp, ease } from './timing.mjs'
// 演出與僵直的對時表。只決定「這一刻播哪段原片的第幾秒」，不改位置、判定與計時。
// 每列：片段、[演出秒, 原片秒] 的折線。相鄰兩段接點靠接續層（handoff）混。
export const SHOWS = {
  // 夜鉤猞登場：縮身、人立、前掌重踏（原片 0.49 秒）、壓低咆哮、起身。原片 0.67 秒太快，拉到 0.94 秒
  roar: {
    length: 2.9,
    beat: 0.73,
    parts: [
      ['L_leopard_skill_baoyin_start', [0, 0], [0.2, 0.1], [0.62, 0.4], [0.73, 0.49], [0.94, 0.66]],
      ['L_leopard_skill_baoyin_loop', [0.94, 0], [1.84, 0.9]],
      ['L_leopard_skill_baoyin_end', [1.84, 0], [2.9, 1.32]],
    ],
    // 12-22 製作人退件：咆哮段原片下巴朝天。前掌落地後低頭 30 度（遊戲裡站立本來就比原片多抬約 5 度），眼睛正對玩家；人立那段保留抬頭
    bow: { angle: (30 * Math.PI) / 180, from: 0.64, full: 0.82, hold: 2.35, end: 2.82 },
  },
  // 灰狼發現玩家：帶頭那隻抬頭長嚎，同群其他隻壓低警戒。嚎叫的抬頭是刻意的，不低頭
  howl: { length: 1.85, beat: 0.3, parts: [['M_wolf_idle1', [0, 2.95], [1.85, 4.8]]] },
  low: { length: 1.85, parts: [['M_wolf_idle1', [0, 0.45], [0.35, 1], [1.85, 2.4]]] },
}
// 重受擊、僵直：0.12 秒內縮進去、中段撐住、最後站回來。原片 2 秒，硬直多長都對得上
export function cower(t, length) {
  const back = Math.min(0.32, length * 0.34),
    enter = Math.min(0.13, length * 0.25)
  if (t < enter) return 0.3 * (t / enter)
  if (t < length - back) return 0.3 + 1.2 * ((t - enter) / (length - back - enter))
  return 1.5 + 0.49 * clamp((t - length + back) / back)
}
export function showAt(id, t) {
  const s = SHOWS[id]
  let i = 0
  while (i < s.parts.length - 1 && t >= s.parts[i][s.parts[i].length - 1][0]) i++
  const p = s.parts[i]
  let k = 1
  while (k < p.length - 2 && t > p[k + 1][0]) k++
  const [a, x] = p[k],
    [b, y] = p[k + 1]
  return { part: i, clip: p[0], time: x + (y - x) * clamp((t - a) / (b - a)) }
}
export function bowAt(id, t) {
  const b = SHOWS[id].bow
  return b ? b.angle * ease((t - b.from) / (b.full - b.from)) * (1 - ease((t - b.hold) / (b.end - b.hold))) : 0
}
// 咆哮循環原片幾乎不動、嘴也不會張開。頭快速左右甩、逐漸收小，力道靠這個帶出來
export function shakeAt(id, t) {
  const b = SHOWS[id].bow
  if (!b) return 0
  const u = (t - b.from) / 1.25
  return u <= 0 || u >= 1 ? 0 : 0.13 * Math.sin((t - b.from) * 34) * ease(u / 0.15) * (1 - ease((u - 0.45) / 0.55))
}
// 低頭以身體左右軸為準，neck1 分四成、head 分六成。回傳還原函式
export function bow(T, root) {
  const parts = [['neck1', 0.4], ['head', 0.6]].map(([n, k]) => ({ b: root.getObjectByName(n), k, q: new T.Quaternion() }))
  const axis = new T.Vector3(), parent = new T.Quaternion(), turn = new T.Quaternion()
  let on = false
  return {
    restore() {
      if (on) for (const p of parts) p.b.quaternion.copy(p.q)
      on = false
    },
    apply(angle, heading, shake = 0) {
      if ((!angle && !shake) || parts.some((p) => !p.b)) return
      on = true
      for (const p of parts) {
        p.q.copy(p.b.quaternion)
        axis.set(Math.cos(heading), 0, -Math.sin(heading))
        p.b.parent.getWorldQuaternion(parent).invert()
        p.b.quaternion.premultiply(turn.setFromAxisAngle(axis.applyQuaternion(parent), angle * p.k))
        p.b.updateMatrixWorld(true)
        if (shake) {
          p.b.parent.getWorldQuaternion(parent).invert()
          p.b.quaternion.premultiply(turn.setFromAxisAngle(axis.set(0, 1, 0).applyQuaternion(parent), shake * p.k))
          p.b.updateMatrixWorld(true)
        }
      }
    },
  }
}
