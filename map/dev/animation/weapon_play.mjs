// 新版武器姿勢的播放器（資料由 weapons/pose/ 在 Blender 重擺後匯出）。
// 只做四件事：依遊戲目前的片段與時間取出手臂角度、讓武器跟著手或掛在背上、手指照握柄的斜度握緊、換動作時短暫交接。
// 拿著武器的站姿與跑步前傾另有腰腿的差值，要在貼地之前套上（body），其餘在貼地之後（play）。
// 不再用程式反推手臂。沒有專門擺過的動作，手臂照遊戲原動作，武器用預設握法。
import { SHAPE, holding } from './weapon_hold.mjs'
import { leanOf, slantOf } from './weapon_slant.mjs'
const SAME = { U_Block: 'Sword_Block', MH_IDLE: 'Sword_Idle', MH_IDLE0: 'Idle', MH_ROLL: 'Dodge_Forward', MH_BACK: 'Dodge_Backward', MH_BLOCK: 'Sword_Block',
  MH_BLOCKHIT: 'Sword_BlockHit', MH_HITL: 'Hit_Light', MH_HITH: 'Hit_Heavy', MH_DEAD: 'Death_A', MH_STEP: 'Dodge_Left', Dodge_Right: 'Dodge_Left' }
export const FADE = 0.1, SETTLE = 0.2, HEAVY = 0.17 // 出招要快接；站走跑之間慢一點；雙手劍舉起、放下格擋也慢一點，重的武器才不會瞬間換位
export const BODY = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['Left', 'Right'].flatMap((s) => ['UpLeg', 'Leg', 'Foot'].map((k) => s + k))]
export const BODY_WIDTH = 3 + 4 * BODY.length
export { SLANT } from './weapon_slant.mjs' // 舊的匯入位置仍可用
const calm = (id) => /^((up|dn|alt):?(Idle|Sword_Idle|MH_WALK|MH_RUN)|pivot|lift|sling)$/.test(id)
const swing = (id) => /^up:(MH_(A\d|HV|JUDGE|REAP|SPIN|KICK|TURN|THRUST|JUMP$)|1H_)/.test(id)
const full = (n) => SAME[n] || n
// 片段名＋拔收進度 → 資料段名與段內時間。沒有對應的段回傳空字串
export function pick(ranges, p, n, time, dur) {
  if (p > 0 && p < 1) return ['draw', p]
  const key = (p ? 'up:' : 'dn:') + full(n)
  return [Object.hasOwn(ranges, key) ? key : '', Math.max(0, Math.min(1, time / Math.max(0.001, dur)))]
}
// 腰腿：data 裡存的是相對原動作的差值，所以遊戲自己的呼吸、轉身、傾身都還在
export function stance(T, clip, bones) {
  if (!clip.body?.ranges || !bones.Hips) return null
  const { data } = clip, { at, ranges } = clip.body, list = BODY.map((k) => bones[k]), hips = bones.Hips
  const q = new T.Quaternion(), r = new T.Quaternion(), one = new T.Quaternion(), v = new T.Vector3(), m = new T.Matrix4()
  const layers = Object.keys(ranges).map((key) => ({ key, w: 0, u: 0 }))
  let first = true
  return (p, n, action, dt, hero, now = 'up:' + full(n)) => {
    const out = T.MathUtils.smoothstep(p, 0.3, 1)
    let used = false
    for (const L of layers) {
      const on = L.key === now ? out : 0, step = dt / (on ? 0.17 : 0.11)
      if (on) L.u = Math.max(0, Math.min(1, (action?.time || 0) / (action?.getClip().duration || 1)))
      L.w = first ? on : L.w < on ? Math.min(on, L.w + step) : Math.max(on, L.w - step)
      if (!L.w) continue
      used = true
      const [from, count] = ranges[L.key], x = count * L.u, row = Math.min(count - 1, Math.floor(x)), f = x - row
      const a = at + (from + row) * BODY_WIDTH, b = a + BODY_WIDTH, k = L.w * L.w * (3 - 2 * L.w)
      hips.parent.updateWorldMatrix(true, false)
      m.copy(hips.parent.matrixWorld).invert().multiply(hero.matrixWorld).setPosition(0, 0, 0)
      hips.position.add(v.set(data[a] + (data[b] - data[a]) * f, data[a + 1] + (data[b + 1] - data[a + 1]) * f, data[a + 2] + (data[b + 2] - data[a + 2]) * f).multiplyScalar(k).applyMatrix4(m))
      list.forEach((bone, j) => {
        const o = 3 + 4 * j
        q.fromArray(data, a + o).normalize().slerp(r.fromArray(data, b + o).normalize(), f)
        bone.quaternion.multiply(q.slerp(one, 1 - k)).normalize()
      })
    }
    first = false
    return used
  }
}
// 直接過去會從頭邊掃過、或削過大腿的交接，中途先經過這個姿勢（劍盾、弓、法杖）；null＝直接過去最好
const VIA = { 'staffup:Sword_Idle>up:Dodge_Forward': ['up:MH_JUMP_AIR', 0.5], 'staffup:1H_Melee_Attack_Slice_Diagonal>up:1H_Melee_Attack_Slice_Horizontal': ['up:MH_A2', 0.25], 'staffup:MH_JUMP_LAND>up:MH_RUN': ['up:MH_RUN', 0], 'staffup:MH_WALK>up:Dodge_Forward': null, 'swordup:Sword_Block>up:MH_A2': ['up:Sword_Idle', 0], 'swordup:Sword_BlockHit>up:MH_A2': ['up:Sword_Idle', 0], 'swordup:Sword_Block>up:MH_A1': ['up:Sword_Idle', 0], 'swordup:Sword_Block>up:1H_Melee_Attack_Chop': ['up:Sword_Idle', 0], 'swordup:MH_HV>up:MH_JUDGE': ['up:Sword_Idle', 0], 'swordup:Sword_Idle>up:MH_A2': ['up:MH_JUMP', 0.25], 'swordup:MH_RUN>up:MH_JUMP': ['up:MH_A2', 0.25], 'swordup:Sword_Idle>up:MH_TURN': ['up:MH_RUN', 0], 'swordup:MH_A1>up:Dodge_Forward': ['up:Sword_Idle', 0], 'swordup:MH_HV>up:MH_A2': ['up:MH_A1', 0.85], 'staff>up:Dodge_Forward': ['up:MH_RUN', 0], 'sworddraw>up:MH_JUMP': ['up:Sword_Idle', 0], 'staffup:MH_JUMP_LAND>up:Sword_Idle': ['up:Sword_Block', 0], 'staffup:MH_A1>up:Dodge_Forward': ['up:MH_WALK', 0.27], 'staffup:MH_HV>up:Dodge_Forward': ['up:Idle', 0], 'staffup:MH_SPIN>up:Dodge_Forward': ['up:Idle', 0], 'staffup:MH_A1>up:MH_SPIN': ['up:MH_THRUST', 0.2], 'staffup:Running_Strafe_Left>up:1H_Melee_Attack_Chop': ['up:MH_A2', 0.25], 'staffup:Idle>up:1H_Melee_Attack_Chop': ['up:MH_RUN', 0], 'staffup:MH_HV>up:1H_Melee_Attack_Chop': ['up:MH_A2', 0.25], 'staffup:MH_JUMP>up:1H_Melee_Attack_Chop': ['up:MH_A1', 0.2], 'staffup:MH_SPIN>up:MH_A3': ['up:MH_A1', 0.2], 'staffup:MH_SPIN>up:MH_HV': ['up:Idle', 0], 'staffup:Dodge_Forward>up:MH_A1': ['up:MH_RUN', 0], 'staffup:MH_JUMP>up:MH_SPIN': ['up:MH_JUMP', 0.25], 'staffup:MH_JUMP>up:MH_HV': ['up:MH_A1', 0.2], 'staffup:Idle>up:MH_JUMP': ['up:MH_THRUST', 0.2], 'staffup:MH_RUN>up:MH_JUMP': ['up:MH_JUMP', 0.25], 'staffup:Idle>up:1H_Melee_Attack_Slice_Diagonal': ['up:MH_RUN', 0], 'staffup:MH_A2>up:MH_WALK': ['up:MH_RUN', 0], 'staffup:MH_WALK>up:MH_JUMP_AIR': ['up:MH_RUN', 0], 'staffup:Running_Strafe_Left>up:MH_JUMP_AIR': ['up:MH_A2', 0.25], 'staffup:Sword_Idle>up:MH_SPIN': ['up:Sword_Block', 0], 'staffdraw>up:MH_JUMP': ['up:MH_A1', 0.85], 'staffup:MH_RUN>up:MH_SPIN': ['up:MH_TURN', 0.1], 'bowup:MH_A1>up:MH_A3': ['up:Sword_Idle', 0], 'bow>up:MH_SPIN': ['up:Sword_Block', 0], 'bowup:Dodge_Backward>up:Sword_Idle': null, 'bowup:Dodge_Left>up:Sword_Idle': null, 'bowup:1H_Melee_Attack_Slice_Horizontal>up:1H_Melee_Attack_Slice_Diagonal': ['up:MH_A3', 0.3], 'bowup:MH_A3>up:MH_A2': ['up:Sword_Idle', 0], 'swordup:Idle>up:MH_JUDGE': ['up:Sword_Block', 0], 'swordup:Sword_Idle>up:MH_JUDGE': ['up:Sword_Idle', 0], 'swordup:MH_WALK>up:MH_JUDGE': ['up:Sword_Block', 0], 'swordup:MH_RUN>up:MH_JUDGE': ['up:Sword_Block', 0], 'swordup:MH_A1>up:MH_TURN': ['up:Sword_Idle', 0], 'swordup:MH_A3>up:MH_TURN': ['up:MH_JUMP', 0.25], 'swordup:MH_A3>up:MH_JUDGE': ['up:Sword_Block', 0], 'swordup:MH_HV>up:MH_A3': ['up:MH_HV', 0.4], 'swordup:Sword_Block>up:MH_A3': ['up:Sword_Idle', 0], 'swordup:Sword_Block>up:MH_JUDGE': ['up:MH_RUN', 0], 'swordup:Walking_Backwards>up:MH_JUDGE': ['up:Sword_Block', 0], 'swordup:Walking_Backwards>up:MH_JUMP': ['up:MH_JUMP', 0.25], 'swordup:Running_Strafe_Left>up:MH_JUDGE': ['up:Sword_Block', 0], 'swordup:Running_Strafe_Right>up:MH_JUDGE': ['up:Sword_Block', 0], 'swordup:MH_A2>up:MH_REAP': ['up:MH_JUMP', 0.25], 'swordup:MH_A2>up:MH_SPIN': ['up:MH_A2', 0.25], 'swordup:MH_A2>up:MH_JUDGE': ['up:Sword_Idle', 0], 'swordup:MH_A2>up:MH_KICK': ['up:Sword_Block', 0], 'swordup:MH_SPIN>up:MH_TURN': ['up:MH_JUMP', 0.25], 'swordup:MH_SPIN>up:MH_JUMP': ['up:Sword_Idle', 0], 'swordup:MH_JUMP_AIR>up:MH_A1': ['up:Sword_Block', 0], 'swordup:MH_JUMP_AIR>up:MH_A3': ['up:MH_TURN', 0.2], 'swordup:Hit_Light>up:MH_A1': ['up:Sword_Block', 0], 'swordup:Hit_Light>up:MH_A3': ['up:Sword_Idle', 0], 'swordup:Hit_Light>up:MH_TURN': ['up:MH_RUN', 0], 'swordup:Hit_Light>up:MH_JUDGE': ['up:Idle', 0], 'swordup:MH_A2>up:1H_Melee_Attack_Stab': ['up:MH_HV', 0.4], 'swordup:MH_A2>up:Hit_Light': ['up:Sword_Idle', 0], 'swordup:MH_A2>up:Jump_Full_Short': ['up:MH_RUN', 0], 'swordup:MH_A2>up:MH_JUMP_START': ['up:Sword_Idle', 0], 'swordup:MH_JUDGE>up:MH_JUMP_START': ['up:MH_JUMP', 0.25], 'swordup:Walking_Backwards>up:1H_Melee_Attack_Stab': ['up:Sword_Block', 0], 'swordup:Idle>up:MH_JUMP_START': ['up:Sword_Block', 0], 'swordup:Dodge_Forward>up:MH_JUMP_START': ['up:Sword_Idle', 0], 'bowup:MH_A2>up:1H_Melee_Attack_Stab': ['up:MH_A1', 0.2], 'bowup:MH_A2>up:Dodge_Backward': ['up:MH_SPIN', 0.4], 'bowup:MH_A2>up:Dodge_Left': ['up:Sword_Idle', 0], 'bowup:MH_A2>up:Hit_Heavy': ['up:Sword_Idle', 0], 'bowup:MH_A2>up:Hit_Light': ['up:Sword_Idle', 0], 'bowup:MH_A2>up:Idle': ['up:Sword_Idle', 0], 'bowup:MH_A2>up:MH_A1': ['up:Sword_Idle', 0], 'bowup:MH_A2>up:MH_JUDGE': ['up:MH_HV', 0.4], 'bowup:MH_A2>up:MH_JUMP_START': ['up:Idle', 0], 'bowup:MH_A2>up:MH_KICK': ['up:Sword_Idle', 0], 'bowup:MH_A2>up:MH_THRUST': ['up:MH_A3', 0.3], 'bowup:MH_A2>up:Running_Strafe_Left': ['up:Sword_Idle', 0], 'bowup:MH_A2>up:Sword_BlockHit': ['up:MH_A1', 0.2], 'bowup:Hit_Light>up:1H_Melee_Attack_Slice_Diagonal': ['up:MH_A3', 0.3], 'bowup:Hit_Light>up:MH_TURN': ['up:Sword_Idle', 0], 'bowup:Running_Strafe_Right>up:MH_TURN': ['up:MH_THRUST', 0.2], 'bowup:MH_JUDGE>up:MH_A2': ['up:Sword_Idle', 0], 'bowup:Running_Strafe_Left>up:MH_HV': ['up:Sword_Idle', 0], 'bowup:Running_Strafe_Left>up:MH_TURN': ['up:MH_THRUST', 0.2], 'bowup:Walking_Backwards>up:MH_HV': ['up:Sword_Idle', 0], 'bowup:Walking_Backwards>up:MH_REAP': ['up:MH_THRUST', 0.2], 'bowup:Walking_Backwards>up:MH_TURN': ['up:MH_THRUST', 0.2], 'bowup:Idle>up:MH_TURN': ['up:Hit_Light', 0.4], 'bowup:MH_SPIN>up:MH_HV': ['up:Sword_Block', 0], 'bowup:MH_SPIN>up:MH_JUMP_START': ['up:MH_RUN', 0], 'bowup:MH_SPIN>up:Sword_Idle': null, 'bowup:MH_RUN>up:MH_HV': ['up:Sword_Idle', 0], 'bowup:Sword_Block>up:1H_Melee_Attack_Slice_Diagonal': ['up:Idle', 0], 'bowup:Sword_Block>up:MH_JUMP_START': ['up:Sword_Block', 0], 'bowup:Idle>up:MH_A2': ['up:Hit_Light', 0.4], 'bowup:MH_WALK>up:MH_A2': ['up:MH_A1', 0.2], 'bowup:MH_WALK>up:MH_TURN': ['up:MH_THRUST', 0.2], 'bowup:MH_RUN>up:MH_A2': ['up:MH_THRUST', 0.2], 'bowup:MH_RUN>up:MH_REAP': ['up:Sword_Idle', 0], 'bowup:MH_RUN>up:MH_TURN': ['up:MH_THRUST', 0.2], 'bowup:MH_RUN>up:MH_JUMP_START': ['up:MH_JUMP_AIR', 0.5], 'bowup:MH_JUMP>up:1H_Melee_Attack_Chop': ['up:Sword_Block', 0], 'bowup:MH_JUMP>up:1H_Melee_Attack_Slice_Horizontal': ['up:MH_HV', 0.4], 'bowup:MH_JUMP>up:1H_Melee_Attack_Stab': ['up:MH_HV', 0.4], 'bowup:MH_JUMP>up:Dodge_Backward': ['up:Idle', 0], 'bowup:MH_JUMP>up:Dodge_Left': ['up:Idle', 0], 'bowup:MH_JUMP>up:Hit_Heavy': ['up:Sword_Idle', 0], 'bowup:MH_JUMP>up:Hit_Light': ['up:MH_RUN', 0], 'bowup:MH_JUMP>up:MH_A1': ['up:MH_HV', 0.4], 'bowup:MH_JUMP>up:MH_A3': ['up:Hit_Light', 0.4], 'bowup:MH_JUMP>up:MH_HV': ['up:MH_A1', 0.2], 'bowup:MH_JUMP>up:MH_JUDGE': ['up:MH_HV', 0.4], 'bowup:MH_JUMP>up:MH_REAP': ['up:Idle', 0], 'bowup:MH_JUMP>up:MH_SPIN': ['up:MH_HV', 0.4], 'bowup:MH_JUMP>up:MH_THRUST': ['up:Sword_Block', 0], 'bowup:MH_JUMP>up:MH_TURN': ['up:Hit_Light', 0.4], 'bowup:MH_JUMP>up:MH_WALK': ['up:MH_SPIN', 0.4], 'bowup:MH_JUMP>up:Running_Strafe_Left': ['up:MH_HV', 0.4], 'bowup:MH_JUMP>up:Running_Strafe_Right': ['up:MH_RUN', 0], 'bowup:MH_JUMP>up:Spellcast_Shoot': ['up:MH_HV', 0.4], 'bowup:MH_JUMP>up:Sword_BlockHit': ['up:Sword_Idle', 0], 'bowup:MH_JUMP>up:Sword_Idle': ['up:MH_TURN', 0.2], 'bowup:MH_A1>up:1H_Melee_Attack_Slice_Diagonal': ['up:Sword_Block', 0], 'bowup:MH_A3>up:1H_Melee_Attack_Slice_Diagonal': ['up:MH_TURN', 0.2], 'bowup:MH_A2>up:1H_Melee_Attack_Slice_Diagonal': ['up:MH_SPIN', 0.4], 'bowup:MH_A2>up:MH_SPIN': ['up:MH_TURN', 0.2], 'bowup:Running_Strafe_Right>up:1H_Melee_Attack_Slice_Diagonal': ['up:Sword_Idle', 0], 'bowup:Running_Strafe_Left>up:1H_Melee_Attack_Slice_Diagonal': ['up:Sword_Block', 0], 'bowup:Walking_Backwards>up:1H_Melee_Attack_Slice_Diagonal': ['up:Hit_Light', 0.4], 'bowup:Idle>up:1H_Melee_Attack_Slice_Diagonal': ['up:MH_A1', 0.2], 'bowup:MH_SPIN>up:1H_Melee_Attack_Slice_Diagonal': ['up:MH_THRUST', 0.2], 'bowup:Sword_Idle>up:Cheer': ['up:MH_WALK', 0.77], 'bowup:Sword_Idle>up:MH_JUMP_START': ['up:MH_JUMP_AIR', 0.5], 'bowup:MH_RUN>up:1H_Melee_Attack_Slice_Diagonal': ['up:MH_RUN', 0], 'bowup:Dodge_Forward>up:1H_Melee_Attack_Slice_Diagonal': ['up:MH_RUN', 0], 'bowup:Dodge_Forward>up:MH_JUMP_START': ['up:MH_THRUST', 0.2], 'bowup:MH_JUMP>up:1H_Melee_Attack_Slice_Diagonal': ['up:Sword_Block', 0], 'bowup:MH_HV>up:1H_Melee_Attack_Slice_Diagonal': ['up:Sword_Block', 0], 'bowdraw>up:MH_JUMP': ['up:Dodge_Forward', 0.5], 'bowup:MH_JUMP>up:MH_RUN': ['up:Sword_Idle', 0], 'bowup:MH_A2>up:Sword_Idle': ['up:Sword_Idle', 0], 'bowup:MH_RUN>up:MH_JUMP': ['up:Sword_Block', 0], 'bowdn:Idle>dnMH_JUMP_START': ['up:MH_WALK', 0.77], 'bowdnMH_JUMP_AIR>dnMH_JUMP_LAND': ['up:Spellcast_Raise', 0.5], 'bowdnMH_JUMP_START>dnMH_JUMP_AIR': ['up:MH_A1', 0.85], 'bowdraw>dn:MH_RUN': ['up:MH_WALK', 0.27], 'bowup:1H_Melee_Attack_Slice_Diagonal>up:1H_Melee_Attack_Slice_Horizontal': ['up:Dodge_Forward', 0.1], 'bowup:Dodge_Forward>up:Sword_Idle': ['up:Sword_Idle', 0], 'bowup:MH_A1>up:Dodge_Forward': ['up:Hit_Light', 0], 'bowup:MH_A1>up:MH_A2': ['up:MH_HV', 0.12], 'bowup:MH_A2>up:MH_A3': ['up:MH_JUMP', 0.25], 'bowup:MH_HV>up:Sword_Idle': ['up:MH_A2', 0.25], 'bowup:MH_JUDGE>up:Sword_Idle': ['up:MH_A1', 0.2], 'bowup:MH_JUMP_LAND>up:Sword_Idle': ['up:MH_A1', 0.2], 'bowup:MH_JUMP_START>up:MH_JUMP_AIR': ['up:MH_JUMP_AIR', 0.5], 'bowup:MH_RUN>up:MH_SPIN': ['up:MH_A1', 0.2], 'bowup:MH_RUN>up:Sword_Block': ['up:MH_THRUST', 0.2], 'bowup:MH_TURN>up:Sword_Idle': ['up:MH_A1', 0.2], 'bowup:Running_Strafe_Right>up:Walking_Backwards': ['up:Idle', 0], 'bowup:Sword_Block>up:Sword_BlockHit': ['up:Dodge_Forward', 0.1], 'bowup:Sword_Idle>up:Dodge_Forward': ['up:MH_A3', 0.3], 'bowup:Sword_Idle>up:MH_A1': ['up:Sword_Block', 0], 'bowup:Sword_Idle>up:MH_REAP': ['up:MH_TURN', 0.1], 'bowup:Sword_Idle>up:MH_RUN': null, 'bowup:Sword_Idle>up:MH_SPIN': null, 'bowup:Sword_Idle>up:MH_TURN': ['up:MH_A2', 0.5], 'bowup:Sword_Idle>up:Spellcast_Raise': ['up:MH_WALK', 0.77], 'bowup:Sword_Idle>up:Sword_Block': ['up:MH_KICK', 0.3], 'bowup:Sword_Idle>up:Unarmed_Melee_Attack_Kick': ['up:MH_WALK', 0.27], 'bowup:Unarmed_Melee_Attack_Kick>up:Sword_Idle': ['up:Sword_Block', 0], 'staffdn:Idle>dnMH_JUMP_START': ['up:MH_WALK', 0.27], 'staffdnMH_JUMP_AIR>dnMH_JUMP_LAND': ['up:MH_WALK', 0.27], 'staffdnMH_JUMP_START>dnMH_JUMP_AIR': ['up:Dodge_Forward', 0.5], 'staffdraw>up:MH_A1': ['up:MH_THRUST', 0.2], 'staffup:1H_Melee_Attack_Chop>up:Sword_Idle': ['up:MH_TURN', 0.1], 'staffup:1H_Melee_Attack_Slice_Horizontal>up:1H_Melee_Attack_Slice_Diagonal': ['up:MH_A1', 0.85], 'staffup:1H_Melee_Attack_Stab>up:Sword_Idle': ['up:MH_TURN', 0.1], 'staffup:Dodge_Forward>up:Sword_Idle': ['up:Sword_Block', 0], 'staffup:Hit_Light>up:MH_RUN': ['up:MH_RUN', 0], 'staffup:Jump_Full_Short>up:Sword_Idle': ['up:MH_A1', 0.85], 'staffup:MH_A1>up:MH_A2': ['up:Sword_Block', 0], 'staffup:MH_A2>up:Sword_Idle': ['up:MH_A1', 0.85], 'staffup:MH_JUMP>up:Sword_Idle': ['up:Dodge_Forward', 0.5], 'staffup:MH_JUMP_AIR>up:MH_JUMP_LAND': ['up:MH_WALK', 0.77], 'staffup:MH_JUMP_START>up:MH_JUMP_AIR': ['up:MH_JUMP_AIR', 0.5], 'staffup:MH_KICK>up:Sword_Idle': ['up:Sword_Block', 0], 'staffup:MH_RUN>up:Dodge_Forward': ['up:MH_JUMP_AIR', 0.5], 'staffup:MH_RUN>up:Hit_Light': ['up:MH_A1', 0.2], 'staffup:MH_RUN>up:MH_WALK': ['up:MH_WALK', 0.77], 'staffup:Running_Strafe_Left>up:Dodge_Left': ['up:MH_JUMP_AIR', 0.5], 'staffup:Running_Strafe_Right>up:Dodge_Left': ['up:MH_WALK', 0.77], 'staffup:Spellcast_Shoot>up:Sword_Idle': ['up:MH_TURN', 0.1], 'staffup:Sword_Block>up:Sword_BlockHit': ['up:MH_RUN', 0.5], 'staffup:Sword_BlockHit>up:Sword_Block': ['up:MH_RUN', 0.5], 'staffup:Sword_Idle>up:1H_Melee_Attack_Stab': ['up:MH_A2', 0.25], 'staffup:Sword_Idle>up:Cheer': ['up:Hit_Light', 0], 'staffup:Sword_Idle>up:MH_HV': ['up:MH_A3', 0.3], 'staffup:Sword_Idle>up:MH_REAP': ['up:Sword_Block', 0], 'staffup:Sword_Idle>up:MH_RUN': null, 'staffup:Sword_Idle>up:MH_THRUST': ['up:MH_A1', 0.2], 'staffup:Sword_Idle>up:MH_TURN': ['up:MH_A1', 0.85], 'staffup:Sword_Idle>up:MH_WALK': ['up:Idle', 0], 'staffup:Sword_Idle>up:Spellcast_Raise': ['up:Hit_Light', 0], 'staffup:Sword_Idle>up:Spellcast_Shoot': ['up:MH_A2', 0.25], 'staffup:Sword_Idle>up:Throw': ['up:MH_TURN', 0.6], 'staffup:Unarmed_Melee_Attack_Kick>up:Sword_Idle': ['up:MH_A1', 0.85], 'staffup:Walking_Backwards>up:Dodge_Forward': null, 'staffup:Walking_Backwards>up:MH_WALK': ['up:Dodge_Forward', 0.9] }
// 跑著拔收：武器從背後繞到身前時，後踢的腳正好在旁邊。兩條上臂多抬開一點（上臂局部座標的轉軸×角度），握住之後才開始、到身前就收回。男女各自試算（八個步相）
const READY = 0.12, ENTRY = 0 // 拔弓：先到起手點的秒數、起手點在整段的位置
const WIDE = { sword: [0.52, 0, 0.35, 0.17, 0, -0.35] }
export function playback(T, clip, bones, objects, palms, slant = null) {
  slant = slantOf(slant)
  const arms = ['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((k) => bones[s + k]))
  const hands = { L: bones.LeftHand, R: bones.RightHand }, chest = bones.Spine2
  const { data, width, ranges, hold, stow } = clip
  const Q = () => new T.Quaternion(), V = () => new T.Vector3(), M = () => new T.Matrix4(), one = V().set(1, 1, 1)
  // 換動作時的交接：記住舊姿勢和目標差多少、差距正在以多快變化，讓差距平順歸零（慣性式），手不會停一下再走
  const shown = arms.map(Q), last = arms.map(Q), gap = arms.map(() => new T.Vector3()), drift = arms.map(() => new T.Vector3()), r = Q(), q1 = Q(), q2 = Q(), inv = M(), mat = M(), axis = V()
  const gear = objects.map((o, i) => ({ o, side: clip.hand[i], grip: clip.grip[i], stow: clip.stow[i], on: '', p: V(), q: Q(), fromOn: '', fromP: V(), fromQ: Q() }))
  const close = [0, 0], start = [0, 0]
  const touch = holding(T, clip, arms, chest, gear, bones) // 劍盾、弓、法杖的接觸，見 weapon_hold.mjs
  let old = null, age = FADE, fade = FADE, first = true
  // 雙手劍（有 pivot 段的武器）
  const pair = !!ranges.pivot
  const twin = !pair && !touch && gear.length > 1
  const LEG = twin ? 1 : 0.4 // 雙刀握得低，路線先看腿
  const wrist = pair ? wristLimit(T) : null
  const cone = touch ? wristCone(T) : null, firm = [0, 0] // 劍盾、弓、法杖：握著武器的手，手腕上限慢慢生效
  const closeGrip = pair ? gripClosure(T, arms) : null
  const route = pair ? pivotArc(T, data, width, ranges.pivot) : null
  const fling = pair ? pivotArc(T, data, width, ranges.sling) : null
  let ready_ = null, last_ = 0, entry = null
  const reachBack = touch && ranges.draw ? drawArc(T, data, width, ranges.draw, hold.draw, clip.gear[0] === 'staff' ? 0.04 : 0.01) : null
  let entering = false, homing = false, spent = 0, pause = 0, rush = 0, before = 0, join = 1, open = 0, ready = false, now = '', under = '', underU = 0
  const side = { x: 0, v: 0 }, shoulder = { x: 0, v: 0 }
  // 有加速度的推進：起步慢、停得柔，中途反向也不會折返
  function glide(s, want, rate, acc, dt) {
    if (first) { s.x = want; s.v = 0; return }
    const gap = want - s.x, goal = Math.sign(gap) * Math.min(rate, Math.sqrt(2 * acc * Math.abs(gap)))
    s.v += T.MathUtils.clamp(goal - s.v, -acc * dt, acc * dt)
    s.x += s.v * dt
    if ((want - s.x) * gap <= 0 && Math.abs(s.v) <= 2 * acc * dt) { s.x = want; s.v = 0 }
    s.x = T.MathUtils.clamp(s.x, 0, 1)
  }
  // 三個停得住的位置：身前兩手握（出招、格擋、戰鬥架勢）、單手扛在右肩（待機、走路）、兩手拖在右後（跑步）。兩兩之間各有一段專門擺的路，
  // 中途改變主意就沿原路退回，或走到最近的一頭再換路
  const EDGE = { lift: ['front', 'rest'], pivot: ['front', 'drag'], sling: ['rest', 'drag'] }
  const spot = { node: 'front', edge: '', x: 0, v: 0 }
  let midway = false // 剛離肩、還在半路上就出招
  function travel(goal, rates, dt) {
    if (first) { spot.node = goal; spot.edge = ''; spot.v = 0 }
    if (!spot.edge && spot.node !== goal) {
      spot.edge = Object.keys(EDGE).find((k) => EDGE[k].includes(goal) && EDGE[k].includes(spot.node))
      spot.x = EDGE[spot.edge].indexOf(spot.node); spot.v = 0
    }
    // 三段路中途是相通的（sling 就是由另外兩段併成的，數字見 gs_carry.py 的 sling）：改變主意時直接換到能走到目標的那一段，不必先走到頭
    const hop = (edge, x) => { spot.edge = edge; spot.x = T.MathUtils.clamp(x, 0, 1); spot.v = 0 }, ease = (x) => T.MathUtils.smoothstep(x, 0, 1), back = (f, y) => { let a = 0, b = 1; for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if (f(m) < y) a = m; else b = m } return (a + b) / 2 }
    if (spot.edge === 'sling' && goal === 'front') {
      const f = fling(spot.x)
      if (f < 0.42) { hop('lift', 1 - 0.6 * ease(f / 0.62)); midway = spot.x < 0.9 }
      else hop('pivot', back(route, 0.05 + 0.95 * ease((f - 0.26) / 0.74)))
    } else if (spot.edge === 'lift' && goal === 'drag' && spot.x > 0.6) hop('sling', back(fling, 0.62 * back(ease, (1 - spot.x) / 0.6)))
    else if (spot.edge === 'pivot' && goal === 'rest') { const f = 0.26 + 0.74 * back(ease, (route(spot.x) - 0.05) / 0.95); if (f > 0.55) hop('sling', back(fling, f)) }
    if (spot.edge) {
      const ends = EDGE[spot.edge], want = ends.includes(goal) ? ends.indexOf(goal) : ends.indexOf('front')
      glide(spot, want, ...rates[spot.edge], dt)
      if (spot.x === want && !spot.v) { spot.node = ends[want]; spot.edge = '' } else spot.node = ''
    }
    const at = (edge) => (spot.edge === edge ? spot.x : 0), way = (edge) => (spot.edge === edge ? spot.v : 0)
    side.x = spot.node === 'drag' ? 1 : at('pivot') + at('sling'); side.v = way('pivot') + way('sling')
    shoulder.x = spot.node === 'rest' ? 1 : at('lift') + (spot.edge === 'sling' ? 1 - spot.x : 0); shoulder.v = way('lift') - way('sling')
  }
  function turn(p, n, action, dt) {
    let [key, u] = pick(ranges, p, n, action?.time || 0, action?.getClip().duration || 1)
    const name = full(n), goal = p < 1 ? 'front' : name === 'MH_RUN' ? 'drag' : /^(Idle|MH_WALK)$/.test(name) ? 'rest' : 'front', free = p >= 1 && /^(Idle|MH_WALK|MH_RUN|Sword_Idle)$/.test(name), stand = +(p >= 1 && name === 'Idle')
    open = first ? stand : open + T.MathUtils.clamp(stand - open, -7 * dt, 7 * dt)
    before = side.x
    if (!p) { spot.node = 'front'; spot.edge = ''; spot.v = 0 }
    // 收招後先把劍帶回身前，再甩到身後（跑）或扛上肩（站、走）
    if (free && goal !== 'front' && swing(old || '') && spot.node === 'front') pause = goal === 'drag' ? 0.18 : 0.25
    pause = free && goal !== 'front' ? Math.max(0, pause - dt) : 0
    if (spot.node === 'front') entering = goal === 'drag' && old && !/^(up:Idle|draw|pivot)$/.test(old)      // 從戰鬥架勢、收招中起跑，收劍要久一點
    const quick = swing('up:' + name)
    travel(pause ? 'front' : goal, free ? { pivot: entering ? [1.9, 60] : [3, 16], lift: [2.4, 12], sling: [2.9, 15] } : { pivot: [quick || /Dodge/.test(name) ? 8.5 : 6.5, 600], lift: quick ? [/Slice/.test(name) ? 9 : /JUDGE|REAP|SPIN|JUMP|THRUST/.test(name) ? 5.5 : 7, 200] : [4.5, 60], sling: [9, 600] }, dt)
    // 扛著劍出招：劍沿舉劍的路線放回身前，同時併進出招，不會從身體裡抄近路
    if (spot.edge !== 'lift') midway = false
    under = !free && !midway && p > 0 && (spot.node === 'rest' || spot.edge === 'lift') ? 'lift' : ''
    underU = shoulder.x
    // 跑到一半切進格擋、劍技、翻滾、受擊：劍先沿換邊的弧線帶回身前，再接那個動作。直接抄近路會穿過手臂與身體
    homing = !free && (spot.edge === 'pivot' || midway) && spot.x > (key === 'up:MH_A1' ? 0.3 : 0.1) && Object.hasOwn(ranges, key) && !(key === 'up:MH_A1' && (before >= 0.75 || rush))
    if (free) {
      if (spot.edge) { key = spot.edge; u = (spot.edge === 'pivot' ? route : spot.edge === 'sling' ? fling : (x) => x)(spot.x) }
      else if (spot.node === 'rest') key = 'alt:' + name
      else if (spot.node === 'front' && goal !== 'front') key = 'up:Idle'
    }
    if (homing) { key = spot.edge; u = midway ? spot.x : route(spot.x); spent += dt } else if (free) spent = 0
    const last = T.MathUtils.clamp(spot.x - spot.v * dt, 0, 1)
    now = [key, u, key === 'pivot' ? u - route(last) : key === 'sling' ? u - fling(last) : key === 'lift' ? spot.v * dt : null]
  }
  // 雙手劍的前傾與張腿。要在貼地之前套，腳掌才會落在地面
  function posture() {
    bones.Spine.rotateX((side.x * Math.PI * 21) / 180)
    bones.Neck.rotateX((-side.x * Math.PI) / 20)
    if (!open) return false
    const foot = () => (bones.Hips.updateWorldMatrix(true, true), (bones.LeftFoot.matrixWorld.elements[13] + bones.RightFoot.matrixWorld.elements[13]) / 2), before = foot()
    for (const s of ['Left', 'Right']) {
      const spread = (s === 'Left' ? -1 : 1) * open * 0.14
      bones[s + 'UpLeg'].rotateZ(spread).rotateX(-0.065 * open)
      bones[s + 'Leg'].rotateX(0.13 * open)
      bones[s + 'Foot'].rotateX(-0.065 * open).rotateZ(-spread)
    }
    bones.Hips.position.y += (before - foot()) / Math.max(1e-6, bones.Hips.parent.matrixWorld.getMaxScaleOnAxis())
  }
  // 換到另一個掛點（手 ↔ 背）時，把舊位置換算到新掛點的座標，交接才不會跳
  const holder = (on) => hands[on] || chest
  function rebase(g, on) {
    if (g.fromOn === on) return
    mat.compose(g.fromP, g.fromQ, one).premultiply(holder(g.fromOn).matrixWorld)
    mat.premultiply(inv.copy(holder(on).matrixWorld).invert()).decompose(g.fromP, g.fromQ, V())
    g.fromOn = on
  }
  // 握柄在這隻手裡斜了幾成（0＝與指根平行，1、2＝斜到 slant 的第一、第二個角度）。雙手劍的左手也量同一把劍
  function lean(side) {
    const g = gear.find((g) => g.on === side) || (gear.length === 1 && gear[0].on ? gear[0] : null)
    if (!g || !slant) return 0
    axis.set(0, 0, 1).transformDirection(g.o.matrixWorld).transformDirection(inv.copy(hands[side].matrixWorld).invert())
    return leanOf(slant, (Math.atan2(axis.y, axis.z) * 180) / Math.PI)
  }
  const bend = stance(T, clip, bones)
  function body(p, n, action, dt, hero) {
    if (!pair) return bend?.(p, n, action, dt, hero)
    turn(p, n, action, dt)
    ready = true
    bend?.(p, n, action, dt, hero, /^(lift|sling)$/.test(now[0]) ? 'alt:' + full(n) : now[0])
    posture()
    return true
  }
  const vel = V(), spare_ = V()
  const vec = (q, v) => { if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const w = Math.sqrt(Math.max(0, 1 - q.w * q.w)), k = w < 1e-6 ? 2 : (2 * Math.acos(Math.min(1, q.w))) / w; return v.set(q.x * k, q.y * k, q.z * k) }
  const turnBy = (v, q) => { const a = v.length(); return a < 1e-7 ? q.set(0, 0, 0, 1) : q.setFromAxisAngle(axis.copy(v).multiplyScalar(1 / a), a) }
  const at = (key, u, o, q) => { const [s, c] = ranges[key], x = c * Math.max(0, Math.min(1, u)), i = Math.min(c - 1, Math.floor(x)); return q.fromArray(data, (s + i) * width + o).normalize().slerp(r.fromArray(data, (s + i + 1) * width + o).normalize(), x - i) }
  function aim(key, u, j, q) {
    if (!key) q.copy(arms[j].quaternion)
    else at(key, u, 4 * j, q)
    // 放下扛肩的劍接招：右手（握劍）晚一點併進去，左手一開始就伸過去
    if (under) q.slerp(at(under, underU, 4 * j, q2), j < 4 ? T.MathUtils.smoothstep(underU, 0, 0.95) : T.MathUtils.smoothstep(underU, 0, 0.7))
    return q
  }
  // 切換動作時，先試走幾條路（雙手劍、雙刀）：直接過去，或經過一個安全的姿勢。各關節走最短弧時，劍可能反而繞一大圈或穿過身體，
  // 所以實際算出劍在途中的位置，挑不碰頭、軀幹、手臂，而且劍轉得最少的那條
  const WAYS = [null, ['up:Idle', 0.18], ['up:Sword_Idle', 0.1], ['up:MH_A2', 0.5], ['up:Sword_Block', 0], ['up:MH_HV', 0.12], ['pivot', 0.12], ['pivot', 0.3], ['up:MH_A1', 0.1], ['up:MH_TURN', 0.1], ['up:Hit_Light', 0]]
  // 劍的輪廓：沿劍軸的位置、半寬、厚度（柄尾、柄、護手、劍身）
  const BLADE = [[-0.28, 0, 0.045], [-0.2, 0, 0.035], [0.17, 0.165, 0.03], ...[0.3, 0.42, 0.54, 0.66, 0.8, 0.95, 1.1, 1.25].map((z) => [z, 0.075, 0.03]), [1.38, 0, 0.03]]
  const seat = [new T.Vector3(0.046, 0.084, -0.017), new T.Vector3(-0.046, 0.084, -0.017)]
  function survey(key, u, time) {
    const save = arms.map((b) => b.quaternion.clone()), a = arms.map(Q), b = arms.map(Q), c = arms.map(Q), local = (o) => o.getWorldPosition(V()).applyMatrix4(inv)
    chest.updateWorldMatrix(true, true)
    inv.copy(chest.matrixWorld).invert()
    let solid = () => []
    if (bones.Hips && bones.Neck && bones.Head) {
      const head = local(bones.Head), up = V().set(0, 1, 0).transformDirection(bones.Head.matrixWorld).transformDirection(inv)
      const here = [local(bones.Hips), local(bones.Spine1), local(bones.Neck), head.clone().addScaledVector(up, 0.12), head.clone().addScaledVector(up, 0.26)]
      // 頭與腰會轉到新動作的位置（烘焙時量好的），途中取兩者之間
      const there = here.map((p, k) => (clip.torso?.[key] ? V().fromArray(clip.torso[key], 3 * k) : p)), mix = (k, f) => V().lerpVectors(here[k], there[k], f)
      const legs = ['Left', 'Right'].flatMap((s) => ['UpLeg', 'Leg', 'Foot'].map((b) => bones[s + b])).every(Boolean) ? ['Left', 'Right'].flatMap((s) => ['UpLeg', 'Leg', 'Foot'].map((b) => local(bones[s + b]))) : null
      const after = legs?.map((p, k) => (clip.torso?.[key]?.length > 15 ? V().fromArray(clip.torso[key], 15 + 3 * k) : p)), leg = (k, f) => V().lerpVectors(legs[k], after[k], f)
      const limbs = (f) => (legs ? [[0, 1, 0.085], [1, 2, 0.07], [3, 4, 0.085], [4, 5, 0.07]].map(([m, n, r]) => [leg(m, f), leg(n, f), r, true]) : [])
      solid = (f) => [[mix(0, f), mix(1, f), 0.125], [mix(1, f), mix(2, f), 0.12], [mix(3, f), mix(4, f), twin ? 0.31 : 0.235], ...limbs(f)]
    }
    arms.forEach((_, j) => at(key, Math.min(1, u), 4 * j, b[j]))
    // 雙刀：每一把各自跟著自己的手，途中從現在的握法轉到新動作的握法
    const row = data.subarray(ranges[key][0] * width), carried = pair ? [] : gear.flatMap((g, i) => (g.side && g.on === g.side && hold[key][i] ? [{ o: g.side === 'L' ? 0 : 1, pts: SHAPE[clip.gear[i]] || [], p: g.p.clone(), q: g.q.clone(), p1: V().fromArray(row, 34 + 7 * i), q1: Q().fromArray(row, 37 + 7 * i).normalize() }] : []))
    if (!pair && !carried.length) return null
    const held = carried.length ? [...new Set(carried.map((c) => c.o))] : [1]
    const near = (p, m, n, r) => { const d = V().subVectors(n, m), t = T.MathUtils.clamp(V().subVectors(p, m).dot(d) / Math.max(1e-9, d.lengthSq()), 0, 1); return Math.max(0, r - p.distanceTo(V().copy(m).addScaledVector(d, t))) }
    function pose() { // 兩手扣好後，劍軸與各關節在胸口座標的位置
      wrist?.(arms[3].quaternion, 1)
      wrist?.(arms[7].quaternion, -1)
      if (join > 0.5) closeGrip?.()      // 左手還沒握到柄的時候，右手不會被牽動
      const J = [0, 4].map((o) => { const q = Q(), p = V(), l = []; for (let k = 0; k < 4; k++) { p.add(V().copy(arms[o + k].position).applyQuaternion(q)); q.multiply(arms[o + k].quaternion); l.push(p.clone()) } return { l, q } })
      return { d: V().set(0, 0, 1).applyQuaternion(J[1].q), p: V().copy(seat[1]).applyQuaternion(J[1].q).add(J[1].l[3]), J }
    }
    let best = null, low = Infinity
    for (const w of [...WAYS, ...(pair && swing(key) ? [[key, 0.02], [key, 0.14]] : [])]) {
      if (w && !Object.hasOwn(ranges, w[0])) continue
      if (w) arms.forEach((_, j) => at(w[0], w[1], 4 * j, c[j]))
      arms.forEach((bone, j) => bone.quaternion.copy(shown[j]))
      const zero = pose()
      const travel = Math.max(...arms.map((_, j) => (w ? shown[j].angleTo(c[j]) + c[j].angleTo(b[j]) : shown[j].angleTo(b[j]))))
      let last = zero.d, hit = 0, whirl = 0, turned = zero.J
      const len = [0, 0]
      for (let leg = w ? 0 : 1; leg < 2; leg++) for (let i = 1; i <= 9; i++) {
        arms.forEach((bone, j) => bone.quaternion.slerpQuaternions(leg && w ? c[j] : shown[j], r.copy(leg ? b[j] : c[j]), i / 9))
        const { d, p, J } = pose()
        const spin = Math.max(...held.map((o) => turned[o].q.angleTo(J[o].q)))      // 兩手都拿著武器時，看轉得多的那隻
        whirl += spin
        len[leg] += pair ? last.angleTo(d) : spin
        last = d; turned = J
        const body = solid(w ? (leg + i / 9) / 2 : i / 9), wide = V().set(0, 1, 0).applyQuaternion(J[1].q)
        for (const c of carried) {
          const g = J[c.o], arm = J[1 - c.o].l, m = c.p.clone().lerp(c.p1, i / 9), n = c.q.clone().slerp(c.q1, i / 9)
          for (const [px, py, pz, thick] of c.pts) {
            const x = V().set(px, py, pz).applyQuaternion(n).add(m).applyQuaternion(g.q).add(g.l[3])
            for (const [m, n, rad, leg] of body) hit += leg ? LEG * near(x, m, n, rad + thick) : near(x, m, n, rad + thick) + 0.12 * near(x, m, n, rad + thick + 0.05)
            hit += near(x, arm[1], arm[2], 0.045 + thick) + near(x, arm[2], V().lerpVectors(arm[2], arm[3], 0.75), 0.035 + thick)
          }
        }
        if (pair) for (const [z, half, thick] of BLADE) for (const h of half ? [-half, half] : [0]) {
          const x = V().copy(p).addScaledVector(d, z).addScaledVector(wide, h)
          for (const [m, n, rad, leg] of body) hit += leg ? LEG * near(x, m, n, rad + thick) : near(x, m, n, rad + thick) + 0.12 * near(x, m, n, rad + thick + 0.05)      // 留點空隙：頭會隨動作轉
          if (z > 0.12) for (const { l } of J) hit += near(x, l[1], l[2], 0.045 + thick) + near(x, l[2], l[3], 0.035 + thick)
        }
      }
      const cost = hit * 90 + ((len[0] + len[1]) * 0.17) / time + (w ? 0.25 : 0) + 4 * (Math.max(0, travel - (w ? 3.5 : 2)) + 4 * Math.max(0, whirl - 9 * time * 1.7))      // 時間越短，越不能繞遠路；手臂翻得太多、每格轉太快也要扣分
      if (cost < low) { low = cost; best = { mid: w && c.map((q) => q.clone()), at: w ? 0.5 : 0 } }
    }
    // 選定之後再細量一次，分配每格的轉角才準
    const fine = 48, tick = [0]
    let turned = null
    for (let i = 0; i <= fine; i++) {
      const f = i / fine, half = best.at && f < best.at
      arms.forEach((bone, j) => bone.quaternion.slerpQuaternions(best.at && !half ? best.mid[j] : shown[j], r.copy(half ? best.mid[j] : b[j]), best.at ? (half ? f / best.at : (f - best.at) / (1 - best.at)) : f))
      const { J } = pose()
      if (turned) tick.push(tick[i - 1] + Math.max(0.005, ...held.map((o) => turned[o].q.angleTo(J[o].q))))
      turned = J
    }
    best.tick = tick
    arms.forEach((bone, j) => bone.quaternion.copy(save[j]))
    return { ...best, from: shown.map((q) => q.clone()), to: b }
  }
  // 走了幾成 → 路線上的位置。各關節同時轉，武器在途中會忽快忽慢；照武器實際轉過的角度分配，每格轉得一樣多
  function along(tick, f) {
    const d = tick.at(-1) * f
    let j = 1
    while (j < tick.length - 1 && tick[j] < d) j++
    return (j - 1 + (d - tick[j - 1]) / (tick[j] - tick[j - 1])) / (tick.length - 1)
  }
  // 扛肩、舉劍、放下的途中：頭會跟著身體轉過來，劍身離頭太近就把握劍的手往外挪；放下的頭幾格先把劍往外側讓開三公分再往身前帶。劍的方向不變，手肘留在原本那一側
  const REACH_ = 0.14, RUSH_ = 3.8, HEAD = clip.head || 0.3, LOFT = 0.03, aside = V(), blade = [0.2, 0.35, 0.5, 0.65, 0.8, 0.95, 1.1].flatMap((z) => [V().set(0, 0.075, z), V().set(0, -0.075, z)]).concat([V().set(0, 0.165, 0.16), V().set(0, -0.165, 0.16)])
  let loft = 0
  const SHAFT = [-0.27, -0.2, -0.1, 0, 0.1, 0.2, 0.32, 0.45, 0.6, 0.75, 0.9, 1.05, 1.2].flatMap((z) => (z < 0.15 ? [V().set(0, 0, z)] : [V().set(0, 0.07, z), V().set(0, -0.07, z)])).concat([V().set(0, 0.16, 0.16), V().set(0, -0.16, 0.16)])
  const LEGS = ['Left', 'Right'].flatMap((s) => [[bones[s + 'UpLeg'], bones[s + 'Leg'], 0.1], [bones[s + 'Leg'], bones[s + 'Foot'], 0.09]]).concat([[bones.LeftUpLeg, bones.RightUpLeg, 0.13]]).filter((l) => l[0] && l[1])
  // 把 pts（世界座標）推出一根膠囊（起點 lo、向量 d、半徑 r）要移動多少，加進 want
  function push(pts, want, lo, d, r, size, way) {
    let deep = 0.0005 * size, step = null
    for (const p of pts) {
      const x = p.clone().add(want), v = x.clone().sub(V().copy(lo).addScaledVector(d, T.MathUtils.clamp(x.sub(lo).dot(d) / d.lengthSq(), 0, 1))), l = v.length(), over = r * size - l
      if (over > deep && l > 1e-5) { deep = over; step = v.multiplyScalar(over / l) }
    }
    // 腿：柄尾可能已經過了大腿中線，順著最近的方向會被推到腿後面，所以固定往身前上方讓
    if (step && way) step = way.clone().multiplyScalar(Math.min(0.04 * size, deep / Math.max(0.35, step.normalize().dot(way))))
    if (step) want.add(step)
    return !!step
  }
  // 一條手臂：手平移 by，方向不變，手肘留在原本那一側
  function shift([, arm, fore, hand], by, sign) {
    const S = arm.getWorldPosition(V()), E = fore.getWorldPosition(V()), H = hand.getWorldPosition(V()), keep = hand.getWorldQuaternion(Q()), a = S.distanceTo(E), b = E.distanceTo(H)
    const n = H.clone().add(by).sub(S), d = T.MathUtils.clamp(n.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.9995), e = E.clone().sub(S)
    e.addScaledVector(n.normalize(), -e.dot(n)).normalize()
    const c = T.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), F = S.clone().addScaledVector(n, a * c).addScaledVector(e, a * Math.sqrt(1 - c * c))
    const aimAt = (bone, from, to) => { bone.getWorldQuaternion(q1).premultiply(q2.setFromUnitVectors(from.normalize(), to.normalize())); bone.quaternion.copy(bone.parent.getWorldQuaternion(q2).invert().multiply(q1)); bone.updateWorldMatrix(false, true) }
    aimAt(arm, E.clone().sub(S), F.clone().sub(S))
    const E2 = fore.getWorldPosition(V())
    aimAt(fore, hand.getWorldPosition(V()).sub(E2), S.clone().addScaledVector(n, d).sub(E2))
    hand.quaternion.copy(fore.getWorldQuaternion(q1).invert().multiply(keep))
    wrist?.(hand.quaternion, sign)
    hand.updateWorldMatrix(false, true)
  }
  // 雙刀出招、翻滾時兩腿會跨到刀的路上：各自往外側讓開，每隻手分開算
  const outer = [V(), V()], DAGGER = [-0.07, 0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.5].map((z) => V().set(0, 0, z))
  function spread(busy, dt) {
    chest.updateWorldMatrix(true, true)
    const size = chest.matrixWorld.getMaxScaleOnAxis(), turn = chest.getWorldQuaternion(Q()), L = LEGS.map(([m, n, r]) => { const lo = m.getWorldPosition(V()); return [lo, n.getWorldPosition(V()).sub(lo), r + 0.012] })
    gear.forEach((g) => {
      const i = g.side === 'L' ? 0 : 1, hand = hands[g.side], want = V(), side = i ? -1 : 1
      if (busy && g.on === g.side) {
        const pts = DAGGER.map((p) => p.clone().applyQuaternion(g.q).add(g.p).applyMatrix4(hand.matrixWorld)), way = V().set(0.75 * side, 0.3, 0.6).normalize().applyQuaternion(turn)
        for (let k = 0; k < 6; k++) if (!L.map((l) => push(pts, want, ...l, size, way)).some(Boolean)) break
      }
      want.clampLength(0, 0.15 * size).applyQuaternion(turn.clone().invert())
      const gap = want.sub(outer[i]), far = gap.length(), most = (busy ? 3.6 : 1) * size * dt
      outer[i].addScaledVector(gap, far <= most ? 1 : most / far)
      if (outer[i].lengthSq() > 1e-8) shift(arms.slice(4 * i, 4 * i + 4), outer[i].clone().applyQuaternion(turn), i ? 1 : -1)
    })
  }
  // 挪動量不寫回 shown：它自己就是連續的，換動作時不必再交接一次
  function spare(dt, fresh) {
    const want = V(), g = gear[0], hand = arms[7]
    loft = T.MathUtils.clamp(loft + (shoulder.v < 0 && shoulder.x > 0.5 ? dt / 0.045 : -dt / 0.12), 0, 1)
    if (g.on !== 'R') return void aside.set(0, 0, 0)
    chest.updateWorldMatrix(true, true)
    const size = hand.matrixWorld.getMaxScaleOnAxis(), near = shoulder.x > 0.05 && bones.Head, set = (l) => l.map((p) => p.clone().applyQuaternion(g.q).add(g.p).applyMatrix4(hand.matrixWorld))
    if (near) {
      const up = V().set(0, 1, 0).transformDirection(bones.Head.matrixWorld), lo = bones.Head.getWorldPosition(V()).addScaledVector(up, 0.02 * size), d = up.multiplyScalar(0.24 * size), pts = set(blade)
      for (let k = 0; k < 4 && push(pts, want, lo, d, HEAD, size); k++);
      want.multiplyScalar(T.MathUtils.smoothstep(shoulder.x, 0.05, 0.4))
    } else if (LEGS.length && !/MH_RUN|sling|Attack_Stab/.test(now[0]) && !(now[0] === 'up:Dodge_Forward' && now[1] > 0.3)) {      // 跑步與翻滾捲起來的那段本來就擺好了；刺擊手臂伸直，沒有餘地再讓
      const pts = set(SHAFT), L = LEGS.map(([m, n, r]) => { const lo = m.getWorldPosition(V()); return [lo, n.getWorldPosition(V()).sub(lo), r + 0.035] })
      const ahead = V().set(0, 0.6, 0.8).transformDirection(chest.matrixWorld)
      for (let k = 0; k < 6; k++) if (!L.map((l) => push(pts, want, ...l, size, ahead)).some(Boolean)) break
    }
    want.clampLength(0, REACH_ * size).addScaledVector(V().set(-1, 0, 0).transformDirection(chest.matrixWorld), LOFT * size * loft * loft * (3 - 2 * loft))
    // 記在胸口座標，轉身時不會留在原地
    want.applyQuaternion(chest.getWorldQuaternion(q1).invert())
    const gap = want.sub(aside), far = gap.length(), most = (near ? 0.9 : RUSH_) * size * dt
    aside.addScaledVector(gap, fresh || far <= most ? 1 : most / far)
    if (aside.lengthSq() < 1e-10) return
    const by = aside.clone().applyQuaternion(chest.getWorldQuaternion(q1))
    shift(arms.slice(4), by, 1)
    if (join > 0) shift(arms.slice(0, 4), by.multiplyScalar(join * join * (3 - 2 * join)), -1)
    if (join === 1) closeGrip() // 手腕有上限，挪完再把兩掌貼回同一根柄
  }
  let before_ = 0, was = 1 / 60, seenU = 0, wide = 0, detour = null, way = null, chase = false, done = 0, bridge = 0
  const play = (p, n, action, dt) => {
    if (pair && !ready) turn(p, n, action, dt)
    ready = false
    const span = action?.getClip().duration || 1
    let [key, u, move] = pair ? now : pick(ranges, p, n, action?.time || 0, span)
    if (reachBack && key === 'draw') {
      // 弓：跑著、走著、剛落地就拔，手不在腰側，直接照路線伸過去會從弓臂中間切過。先花 0.12 秒到起手點（同時弓收回掛位），之後的路走快一點，拿好的時間不變
      if (clip.show) {
        if (old !== 'draw') ready_ = !first && p < 0.2 && (old !== 'dn:Idle' || touch.tilted?.()) ? { t: 0, at: 0 } : null
        else if (ready_ && p < last_) ready_ = null
        last_ = p
      }
      if (ready_) {
        entry ??= (() => { let x = 0; while (x < 0.3 && reachBack(x) < ENTRY) x += 0.005; return x })()
        if (ready_.t < READY) { ready_.t += dt; ready_.at = p; u = ENTRY }
        else u = reachBack(entry + ((p - ready_.at) / Math.max(1e-3, 1 - ready_.at)) * (1 - entry))
      } else u = reachBack(u)
    }
    const id = key || (p ? 'up' : 'dn') + n
    // 同一段動作裡時間突然跳掉（提早落地、同一招重來）：也當成換動作平順接上，手臂才不會一格轉四十多度
    let leapt = false
    if (touch && old === id && key !== 'draw' && !first) {
      const gone = u - seenU - ((action?.timeScale ?? 1) * dt) / span, d = action?.loop === 2200 ? gone : gone - Math.round(gone)
      leapt = Math.abs(d) > 0.04 && Math.abs(d) * span > 0.06
    }
    seenU = u
    if (old !== id || leapt) {
      if (!first) {
        age = 0
        fade = calm(id) && (touch ? old !== 'draw' : calm(old)) ? SETTLE : pair && p === 1 && !swing(id) ? HEAVY : FADE
        if (key === 'draw') fade = touch ? (ready_ ? 0.14 : 0.16) : FADE
        else if (leapt) fade = 0.24
        else if (clip.both && /Dodge_Forward/.test(id)) fade = 0.3 // 翻滾：杖長，左手要先離開杖身，再跟著身體捲進去
        else if (touch && /Cheer|Raise/.test(id)) fade = 0.42 // 怒吼、治療不趕命中，手慢慢舉起來
        else if (touch && !calm(id)) fade = /A1$|Slice/.test(id) ? 0.15 : /HV|JUMP|JUDGE/.test(id) ? (clip.show && /JUMP$/.test(id) ? 0.33 : 0.29) : /A[23]$|Block/.test(id) ? 0.25 : 0.225 // 第一刀、橫斜斬離命中不到 0.19 秒，其餘 0.21 秒以上：多給一點時間，切進來時手不會甩過去
        // 兩手都握著的交接：從上一格實際的姿勢直接追向正在動的目標，不會選到相反的轉向；刀刃接觸前追完
        chase = pair && !(homing && calm(old)) && !under && !!key && key !== 'draw' && old !== 'draw' && !/^(alt|lift|sling)/.test(key) && (spent > 0 || !/^(alt|lift)/.test(old)) && (spent > 0 || spot.edge === 'pivot' || old === 'sling' || close.every((v) => v > 0.99))
        rush = chase && !spent && id === 'up:MH_A1' && /^(up:MH_RUN|pivot|sling)$/.test(old) && before >= 0.75 ? before : 0
        bridge = chase && old === 'up:Sword_Idle' && id === 'pivot' ? 1 : 0
        way = null
        detour = touch && !leapt && (clip.gear[0] + old + '>' + id in VIA ? VIA[clip.gear[0] + old + '>' + id] : VIA[clip.gear[0] + '>' + id])
        if (chase) {
          fade = rush ? 0.187 : spent && id === 'up:MH_A1' ? Math.max(0.05, 0.183 - spent) : spent && swing(id) ? T.MathUtils.clamp(budget(id) - spent, 0.06, 0.22) : spent ? (/Dodge/.test(id) ? 0.11 : 0.24) : catchUp(old, id)      // 翻滾要趕在身體捲起來之前收好
          done = 0
          if (id === 'pivot' && !homing && !bridge && calm(old)) fade = 0.16
          if (!rush && !bridge && !homing) way = survey(key, u + (id === 'pivot' ? 0.1 : calm(id) ? 0 : (((action?.timeScale ?? 1) * fade) / span)), fade)
        }
        else if (touch && swing(old || '') && calm(id)) fade = clip.show ? 0.45 : 0.26 // 收招回架勢、起步：手從箭袋或揮到底的位置回來，不急（弓要從肩後繞回弦上，再慢一點）
        else if (touch && (/Dodge/.test(old) || (clip.gear[0] !== 'sword' && /JUMP_LAND/.test(old))) && calm(id)) fade = 0.5 // 翻滾起身腿還彎著，武器晚一點放下
        else if (/Block$/.test(old) && calm(id)) fade = 0.26      // 放下格擋是收勢，不急
        // 雙刀：起手到命中有餘裕的招式多給一點時間，手才不會在兩三格內翻過去。三連擊不變
        if (twin && p === 1 && old !== 'draw') fade = Math.max(fade, /JUMP$/.test(id) ? 0.26 : /JUDGE|REAP|SPIN|THRUST/.test(id) ? 0.19 : /HV/.test(id) ? 0.18 : /1H_|KICK|TURN/.test(id) ? 0.15 : /:(Hit|Dodge|Sword_Block)/.test(id) ? 0.13 : 0)
        // 雙刀：直接過去最好就照舊（慣性式）；會掃到頭、軀幹或另一隻手臂時才繞路，並多給一點時間。劍盾、弓、法杖另有 VIA 與 weapon_hold.mjs 的讓開
        if (twin && !/^up:(MH_A\d|Sword_Block|Sword_Idle|Idle|MH_WALK|MH_RUN)$/.test(id) && /^up:/.test(key) && /^up:/.test(old)) {
          const span2 = Math.max(fade, swing(id) ? 0.14 : 0.18), plan = survey(key, u + (calm(id) ? 0 : ((action?.timeScale ?? 1) * span2) / span), span2)
          if (plan?.mid) { way = plan; fade = span2 }
        }
        touch?.handover(shown, last)
        const du = move ?? (id === 'draw' ? 0 : ((action?.timeScale ?? 1) * dt) / span)
        arms.forEach((bone, j) => {
          vec(q1.copy(shown[j]).multiply(aim(key, u - du, j, Q()).invert()), gap[j])
          vec(q1.copy(last[j]).multiply(aim(key, u - 2 * du, j, Q()).invert()), vel)
          drift[j].copy(gap[j]).sub(vel).multiplyScalar(1 / Math.max(0.001, was)).clampLength(0, touch ? 9 : 22)
        })
        for (const g of gear) { g.fromP.copy(g.p); g.fromQ.copy(g.q); g.fromOn = g.on }
        start[0] = close[0]; start[1] = close[1]
      }
      old = id
    }
    was = dt
    age += dt
    if (touch?.instant) age = fade // 只有 pose/tuck.mjs 用
    const t = Math.min(1, age / fade), k = first ? 1 : T.MathUtils.smoothstep(age, 0, fade)
    const lead = spent && way ? 0.6 : key === 'pivot' || key === 'up:MH_A1' ? (way && fade < 0.16 ? 0.85 : 0.48) : 0, reach = chase ? lead * t + (1 - lead) * k : way ? k : 1, still = age < fade
    let part = chase && t < 1 ? (reach - done) / (1 - done) : 1
    done = reach
    // 全速跑急停出第一刀：沿換邊的弧線把劍帶回身側，再追上起手（Astra eb1e7f17）；從架勢起跑經過身側，不掃披肩；其餘照 survey 選的路走
    if (rush && still) {
      const via = fade * 0.545
      if (age <= via) { key = 'pivot'; u = 0.09; part = dt / (via - age + dt) } else { u = 0.26 + (0.13 * (age - via - dt)) / (fade - via); part = dt / (fade - age + dt) }
    } else if (bridge && still) {
      const via = fade * 0.43
      if (age <= via) { key = 'up:MH_A2'; u = 0.5; part = dt / (via - age + dt) } else part = dt / (fade - age + dt)
    }
    const keep = first ? 0 : 1 - 3 * t * t + 2 * t * t * t, run = first ? 0 : fade * t * (1 - t) * (1 - t)
    const fresh = first
    first = false
    let a = -1, b = -1, f = 0, row = 0
    if (key) {
      const [s, c] = ranges[key], x = c * u
      row = Math.min(c - 1, Math.floor(x)); f = x - row; a = (s + row) * width; b = a + width
    }
    const quat = (o, q) => q.fromArray(data, a + o).normalize().slerp(r.fromArray(data, b + o).normalize(), f)
    wide = touch && key === 'draw' ? (age <= dt && n === 'MH_RUN' ? 1 : T.MathUtils.clamp(wide + (n === 'MH_RUN' ? dt : -dt) * 6, 0, 1)) : 0
    const swell = wide && u > 0.367 && WIDE[clip.gear[0]] ? wide * Math.sin(Math.PI * Math.sqrt((u - 0.367) / 0.633)) ** 2 : 0 // 一握住就快快抬開，之後慢慢收回
    arms.forEach((bone, j) => {
      last[j].copy(shown[j])
      aim(key, u, j, shown[j])
      const q = shown[j]
      if (swell && j % 4 === 1) q.multiply(turnBy(vel.fromArray(WIDE[clip.gear[0]], j === 1 ? 0 : 3).multiplyScalar(swell), q1))
      if (way) {
        // 嚴格沿著選好的路走（終點是交接結束那一刻的姿勢），最後才對齊目標當下的位置。每格重新找最短弧，手臂差近半圈時會中途翻向
        if (t < 1) {
          q1.copy(way.to[j]).invert().multiply(q)
          if (q1.w < 0) q1.set(-q1.x, -q1.y, -q1.z, -q1.w)
          q2.identity().slerp(q1, T.MathUtils.smoothstep(reach, 0.75, 1))
          const f = along(way.tick, reach)
          if (f < way.at) q.slerpQuaternions(way.from[j], r.copy(way.mid[j]), f / way.at)
          else q.slerpQuaternions(way.mid ? way.mid[j] : way.from[j], r.copy(way.to[j]), (f - way.at) / (1 - way.at))
          q.multiply(q2)
        }
      } else if (chase) { if (t < 1) q.slerpQuaternions(last[j], r.copy(q), part) }
      else if (k < 1) {
        if (detour) q.slerp(at(detour[0], detour[1], 4 * j, q2), Math.sin(Math.PI * t) ** 2)
        q.premultiply(turnBy(vel.copy(gap[j]).multiplyScalar(keep).addScaledVector(drift[j], run), q1))
      }
      if (wrist && key && j % 4 === 3) wrist(q, j === 3 ? 1 : -1)
      if (cone && j % 4 === 3) {
        const h = j >> 2, on = /^up:/.test(key || '') && !(clip.both && /^up:(Idle|MH_WALK)$/.test(key)) && hold[key].some((g) => g && g[1] === 'LR'[h] && row >= g[0]) // 拄杖時杖尾釘在地上，不動它
        firm[h] = on ? (fresh ? 1 : Math.min(1, firm[h] + dt / 0.12)) : 0
        if (firm[h]) cone(q, firm[h])
      }
      if (fresh) last[j].copy(q)
      bone.quaternion.copy(q)
    })
    for (let j = 0; j < 2; j++) {
      const held = gear.some((g) => g.side === 'LR'[j])
      const to = a < 0 ? (p && held ? 1 : 0.25) : data[a + 32 + j] + (data[b + 32 + j] - data[a + 32 + j]) * f
      close[j] = start[j] + (to - start[j]) * k
    }
    if (closeGrip) {
      // 左手從放開到握住：先沿路伸過去，到了才扣上，不會瞬間貼到柄尾
      const away = /^(alt|lift|sling)/.test(key) || !key || close[1] < 0.99 || (close[0] < 0.99 && !under && !(chase && (join > 0 || rush))), open = under ? 1 - T.MathUtils.smoothstep(underU, 0.05, 0.85) : 1
      join = fresh ? +!away : away ? 0 : Math.min(open, join + dt / (swing(id) ? 0.1 : 0.17))
      if (under || join < 1) close[0] = Math.min(close[0], 0.35 + 0.6 * join * join)
      if (join > 0) {
        if (join < 1) arms.forEach((bone, j) => last[j].copy(bone.quaternion))
        closeGrip()
        const w = join * join * (3 - 2 * join)
        if (join < 1) arms.forEach((bone, j) => bone.quaternion.slerpQuaternions(last[j], q1.copy(bone.quaternion), w))
        arms.forEach((bone, j) => shown[j].copy(bone.quaternion))
      }
    }
    if (pair) spare(dt, fresh)
    if (twin && LEGS.length && !fresh) spread(p === 1 && /^up:/.test(id) && !/^up:(MH_A\d|Sword_Block|Sword_BlockHit|Sword_Idle|Idle|MH_WALK|MH_RUN)$/.test(id), dt)
    chest.updateWorldMatrix(true, true)
    const loose = p <= 0 ? 1 : key === 'draw' ? (ready_ ? 1 - T.MathUtils.smoothstep(ready_.t, 0, READY) : 1 - T.MathUtils.smoothstep(u, 0.28, 0.366)) : 0
    // 邊跑邊拔收：還沒握住的盾照跑步的背法（離身遠一點），不然會被往後踢的腳跟踢到
    const packed = touch && key === 'draw' && ranges['dn:' + n], at0 = packed && (packed[0] + Math.floor(packed[1] * Math.min(1, (action?.time || 0) / span))) * width
    // 邊跑邊拔收：武器照跑步的背法掛著（離頭髮、腳跟遠一點），手就到那裡去握、也收到那裡，握住後才慢慢併回平常的路
    let bent = false
    if (packed) gear.forEach((g, i) => {
      const o = 34 + 7 * i, base = ranges.draw[0] * width + o
      g.runQ ??= Q(); g.runP ??= V()
      g.runQ.fromArray(data, at0 + o + 3).normalize().multiply(q1.fromArray(data, base + 3).normalize().invert()); g.runP.fromArray(data, at0 + o).sub(vel.fromArray(data, base).applyQuaternion(g.runQ))
      const w = g.side && touch.carry ? T.MathUtils.smoothstep(u, clip.show ? 0 : 0.1, clip.show ? 0.16 : 0.33) * (1 - T.MathUtils.smoothstep(u, 0.4, 0.75)) * wide : 0
      if (w > 1e-3) { touch.carry(g.side === 'L' ? 0 : 4, g.runQ, g.runP, w); bent = true }
    })
    gear.forEach((g, i) => {
      const h = key ? hold[key][i] : p && g.side ? [0, g.side] : null
      const on = h && row >= h[0] ? h[1] : ''
      if (a < 0) { const s = on ? g.grip : g.stow; g.p.fromArray(s); g.q.fromArray(s, 3) }
      else {
        // 拔收時握住的那一格前後座標不同，不能跨過去內插
        const o = 34 + 7 * i, step = touch?.cut(g, key, row) || (h && !on && row + 1 >= h[0]) ? 0 : f, keep = f
        f = step
        g.p.set(data[a + o] + (data[b + o] - data[a + o]) * f, data[a + o + 1] + (data[b + o + 1] - data[a + o + 1]) * f, data[a + o + 2] + (data[b + o + 2] - data[a + o + 2]) * f)
        quat(o + 3, g.q)
        f = keep
      }
      g.on = on
      if (touch && key === 'draw') { // 還沒握住：照現在這種步伐的背法（位置與角度都是），握住前平順轉到拔收的起點
        g.pack = T.MathUtils.clamp((age <= dt ? +!!packed : g.pack ?? 0) + (packed ? dt : -dt) * 12, 0, 1)
        if (packed && !on) { vel.copy(g.p).applyQuaternion(g.runQ).add(g.runP); g.p.lerp(vel, g.pack); g.q.slerp(q1.copy(g.runQ).multiply(g.q), g.pack) }
      }
      if (k < 1 && !touch?.jump(g, id)) { rebase(g, on); g.p.lerp(g.fromP, 1 - k); g.q.slerp(g.fromQ, 1 - k) }
    })
    const lift = touch?.rack(loose, p <= 0, dt, n === 'MH_RUN' && p <= 0 && age >= fade && !gear.some((g) => g.seat)) // 跑步的背法量過整圈，掛穩了就不必臨時讓；拔收與剛掛上時照樣讓開頭髮、腳跟
    gear.forEach((g) => {
      const on = g.on
      mat.compose(g.p, g.q, one)
      if (lift && !on) mat.premultiply(lift)
      if (on) mat.premultiply(holder(on).matrixWorld).premultiply(inv.copy(chest.matrixWorld).invert())
      if (touch && g.was && !on && !fresh) { g.seat = 1; g.seatP = g.o.position.clone(); g.seatQ = g.o.quaternion.clone() } // 收回時剛放手：從手上實際的位置滑到背上，不跳
      g.was = on
      mat.decompose(g.o.position, g.o.quaternion, spare_)
      if (g.seat) {
        if (g.seatP) { g.seatP.sub(g.o.position); g.dP = g.seatP; g.dQ = g.seatQ.multiply(q1.copy(g.o.quaternion).invert()); g.seatP = null }
        g.seat = on ? 0 : Math.max(0, g.seat - dt / (clip.show ? 0.1 : 0.2)); const w = g.seat * g.seat * (3 - 2 * g.seat)
        g.o.position.addScaledVector(g.dP, w); g.o.quaternion.premultiply(q1.identity().slerp(g.dQ, w))
      }
      g.o.updateMatrixWorld(true)
    })
    const away = p < before_
    before_ = p
    if (touch?.apply(key, row, dt, close, u, k, away) || bent) arms.forEach((bone, j) => shown[j].copy(bone.quaternion))
    for (let j = 0; j < 2; j++) palms[j](close[j], lean('LR'[j]))      // 手指照握柄的斜度握緊
    return key
  }
  play.body = body
  play.touch = touch
  play.busy = () => age < fade || !!before_ && before_ < 1
  play.reset = () => { first = true; old = null; age = FADE; fade = FADE; for (const g of gear) g.seat = 0; touch?.reset() }
  return play
}
// 在兩個握好的關鍵格之間，各關節分開球面插值，掌心不會沿同一路徑。
// 以兩個鎖骨、兩個上臂的小轉角消掉掌距殘差。不平移骨頭，不再彎手腕。
function gripClosure(T, arms) {
  const vec = () => new T.Vector3(), quat = () => new T.Quaternion()
  const error = vec(), axis = vec(), inverse = quat(), turn = quat(), jac = new T.Matrix3()
  const chain = [0, 4].map((offset, i) => {
    const [collar, arm, fore, hand] = arms.slice(offset, offset + 4)
    const wrist = vec(), fromArm = vec(), fromCollar = vec()
    const grip = i ? vec().set(-.046,.084,-.159) : vec().set(.046,.084,-.017)
    function sample() {
      wrist.copy(grip).applyQuaternion(hand.quaternion).add(hand.position)
      fromArm.copy(wrist).applyQuaternion(fore.quaternion).add(fore.position)
        .applyQuaternion(arm.quaternion).applyQuaternion(collar.quaternion)
      fromCollar.copy(arm.position).applyQuaternion(collar.quaternion).add(fromArm)
      error.addScaledVector(fromCollar, i ? -1 : 1).addScaledVector(collar.position, i ? -1 : 1)
    }
    function rotate(bone, delta, factor) {
      axis.crossVectors(delta, error).multiplyScalar((i ? 1 : -1) * factor)
      const angle = axis.length()
      if (angle < 1e-7) return
      if (bone === arm) axis.applyQuaternion(inverse.copy(collar.quaternion).invert())
      turn.setFromAxisAngle(axis.multiplyScalar(1 / angle), Math.min(.19, angle))
      bone.quaternion.premultiply(turn)
    }
    return { sample, fromArm, fromCollar, apply() {
      rotate(arm, fromArm, 1)
      rotate(collar, fromCollar, .35)
    } }
  })
  function add({x,y,z}, k) {
    const e = jac.elements
    e[0]+=k*(y*y+z*z); e[4]+=k*(x*x+z*z); e[8]+=k*(x*x+y*y)
    e[1]-=k*x*y; e[2]-=k*x*z; e[5]-=k*y*z
  }
  return () => {
    for (let j=0;j<14;j++) {
      error.set(0,0,0)
      chain[0].sample(); chain[1].sample()
      if (error.lengthSq()<1e-6) break
      jac.set(.001,0,0,0,.001,0,0,0,.001)
      for (const part of chain) { add(part.fromArm,1); add(part.fromCollar,.35) }
      const e=jac.elements
      e[3]=e[1]; e[6]=e[2]; e[7]=e[5]
      error.applyMatrix3(jac.invert())
      chain[0].apply(); chain[1].apply()
    }
  }
}

// 前臂局部座標，沿用 arm.py 的尺偏和掌屈定義。
// 兩個合法四元數間的球面插值仍可能越界，特別是換邊時。
function wristLimit(T) {
  const V = () => new T.Vector3()
  const axis = V().set(0, 1, 0), thumb = V(), y = V(), t = V(), neutral = V(), palm = V(), x = V()
  const basis = new T.Matrix4(), limit = Math.PI / 9
  return (q, sign) => {
    thumb.set(0, 0, 1).applyQuaternion(q)
    y.copy(axis).applyQuaternion(q)
    let d = Math.asin(T.MathUtils.clamp(thumb.y, -1, 1))
    t.set(thumb.x, 0, thumb.z).normalize()
    neutral.copy(axis).multiplyScalar(Math.cos(d)).addScaledVector(t, -Math.sin(d))
    palm.crossVectors(thumb, neutral).multiplyScalar(-sign)
    let e = Math.atan2(y.dot(palm), y.dot(neutral))
    if (Math.max(Math.abs(d), Math.abs(e)) <= limit) return
    d = T.MathUtils.clamp(d, -limit, limit)
    e = T.MathUtils.clamp(e, -limit, limit)
    thumb.copy(t).multiplyScalar(Math.cos(d)).addScaledVector(axis, Math.sin(d))
    neutral.copy(axis).multiplyScalar(Math.cos(d)).addScaledVector(t, -Math.sin(d))
    y.copy(neutral).multiplyScalar(Math.cos(e)).addScaledVector(palm, Math.sin(e))
    q.setFromRotationMatrix(basis.makeBasis(x.crossVectors(y, thumb), y, thumb))
  }
}

// 拔收：伸手去抓、抓到之後揮出來，各自依兩隻手（相對胸口）實際轉過的角度平均分配時間。抓握那一刻不變，
// 不然手會在頭幾格就轉完大半（每格四十多度），後面又慢下來
function drawArc(T, data, width, [start, count], hold, slack) {
  const grab = Math.min(count - 1, Math.max(1, hold.find(Boolean)?.[0] || Math.round(count / 3))), length = [0], q = new T.Quaternion()
  const hand = (i, j) => { const h = new T.Quaternion(); for (let k = 0; k < 4; k++) h.multiply(q.fromArray(data, (start + i) * width + 4 * (j + k)).normalize()); return h }
  const late = grab + slack * count // 法杖伸到背後的路最長，多給一格（1/60 秒）才摸到握柄
  let was = [hand(0, 0), hand(0, 4)]
  for (let i = 1; i <= count; i++) { const now = [hand(i, 0), hand(i, 4)]; length.push(length[i - 1] + 0.06 + Math.max(now[0].angleTo(was[0]), now[1].angleTo(was[1]))); was = now }
  return (u) => {
    const x = Math.max(0, Math.min(1, u)) * count, near = x < late, [a, b] = near ? [0, grab] : [grab, count], d = length[a] + (near ? x / late : (x - late) / (count - late)) * (length[b] - length[a])
    let i = a + 1
    while (i < b && length[i] < d) i++
    return (i - 1 + (d - length[i - 1]) / (length[i] - length[i - 1])) / count
  }
}

// 烘好的姿勢手腕都在 20 度內，但換動作時前臂與手的差距各自歸零，疊起來會超過。超過的部分連同武器一起轉回來。
function wristCone(T) {
  const up = new T.Vector3(0, 1, 0), y = new T.Vector3(), axis = new T.Vector3(), turn = new T.Quaternion(), limit = (19.7 * Math.PI) / 180
  return (q, w) => {
    const a = y.copy(up).applyQuaternion(q).angleTo(up)
    if (a > limit && a < 3.1) q.premultiply(turn.setFromAxisAngle(axis.crossVectors(y, up).normalize(), (a - limit) * w))
  }
}

// 依換邊時最忙的關節重新分配取樣時間。保持起訖點，正放、倒放和中途反向使用同一條曲線。
function pivotArc(T, data, width, [start, count]) {
  const length = [0], a = new T.Quaternion(), b = new T.Quaternion()
  for (let i = 0; i < count; i++) {
    let turn = .055
    const hand = [a, b].map((_, k) => { const q = new T.Quaternion(), c = new T.Quaternion(); for (let j = 4; j < 8; j++) q.multiply(c.fromArray(data, (start + i + k) * width + 4 * j).normalize()); return q })
    turn = Math.max(.055, turn * .5, hand[0].angleTo(hand[1]) * .7, Math.acos(Math.min(1, new T.Vector3(0, 0, 1).applyQuaternion(hand[0]).dot(new T.Vector3(0, 0, 1).applyQuaternion(hand[1])))))      // 劍實際轉過的角度也要平均，不在中途突然甩快
    for (let j = 0; j < 8; j++) {
      const at = (start + i) * width + 4 * j
      turn = Math.max(turn, a.fromArray(data, at).normalize().angleTo(b.fromArray(data, at + width).normalize()))
    }
    length.push(length[i] + turn)
  }
  return t => {
    const d = length[count] * (t)
    let j = 1
    while (j < count && length[j] < d) j++
    return (j - 1 + (d - length[j - 1]) / (length[j] - length[j - 1])) / count
  }
}

// 出招後最晚幾秒要追上動作：不超過刀刃接觸的時刻（直劈、刺擊多給 0.02 秒，那時劍還在往前送）
function budget(id) {
  const [, s] = [[/1H_/, 0.235], [/JUMP/, 0.32], [/JUDGE/, 0.27], [/SPIN|REAP/, 0.32], [/THRUST/, 0.26], [/HV/, 0.3], [/TURN/, 0.19]].find(([k]) => k.test(id)) || [0, 0.18]
  return s
}

// 雙手劍各種交接的長度。從戰鬥架勢收劍起跑要久一點；接第一刀必須在刀刃接觸前追完。
function catchUp(from, to) {
  if (to === 'pivot') return from === 'up:Sword_Idle' ? 0.29 : from === 'up:MH_RUN' ? 0.09 : calm(from) ? 0.115 : 0.17
  if (to === 'up:MH_A1') return 0.168
  if (/Block$/.test(from) && calm(to)) return 0.28
  if (/Slice/.test(to)) return 0.15
  if (/^up:(1H_|MH_(JUDGE|REAP|SPIN|THRUST|JUMP))/.test(to)) return 0.165      // 這幾招命中在 0.2 秒以後，不必趕
  return /^up:(MH_|1H_)/.test(to) && swing(to) ? 0.115 : 0.17
}
