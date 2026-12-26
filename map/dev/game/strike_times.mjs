// 普攻的判定時間，全部集中在這裡。傷害、命中停頓、音效、刀光、附魔和遠端玩家的刀光都讀這張表。
// 姿勢不受影響：手臂、腳步、總長、收刀、可接下一刀的時間照原本的 hit、chain、dur。
// 甲：和姿勢的接觸點同時。乙：移到劍尖最快、劍掃過身前的那一格。
export const DEFAULT = '乙' // 換案只改這一行；網址加 ?strike=a 或 ?strike=b 可以臨時切換
const ask = typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('strike')
export const MODE = globalThis.RC_STRIKE || globalThis.process?.env?.RC_STRIKE || { a: '甲', b: '乙' }[ask] || DEFAULT
// 只有男角雙手劍。late＝乙案比接觸姿勢晚幾秒（出招時鐘，攻速 1），負的是提早；pose＝接觸姿勢的片段秒；pace＝判定附近片段走多快
// 第一刀過了接觸點還在往旁邊掃，最快的在後面；重斬到接觸點就煞住，最快的在前面兩格
const WHO = {
  MH_A1: { kind: 'gs', sex: 'm', late: 0.036, pose: 0.188, pace: 1.1345 },
  MH_HV: { kind: 'gs', sex: 'm', late: -0.028, pose: 0.657, pace: 2.367 },
}
const mine = (clip, kind, sex) => (MODE === '乙' && WHO[clip]?.kind === kind && WHO[clip].sex === sex ? WHO[clip] : null)
/** 判定比接觸姿勢晚幾秒（出招時鐘） */
export const strikeDelay = (clip, kind, sex) => mine(clip, kind, sex)?.late ?? 0
/** 遠端玩家只看得到片段時間：判定落在片段第幾秒。at 是原本的接觸點 */
export const strikeClip = (clip, kind, sex, at) => { const w = mine(clip, kind, sex); return w ? w.pose + w.late * w.pace : at }
