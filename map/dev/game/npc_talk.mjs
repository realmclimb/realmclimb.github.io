// 閒聊輪次只留在本頁。任務狀態由呼叫端提供，不寫角色存檔。
import people from './npc_talk.json' with { type: 'json' }

const turns = new Map()
const roster = (id) => (Object.hasOwn(people, id) ? people[id] : null)
export function greeting(npcId) {
  return roster(npcId)?.greeting ?? ''
}

export function pick(npcId, state = {}) {
  const npc = roster(npcId)
  if (!npc || state.dialog || (state.marker?.on === 'talk' && state.marker.id === npcId)) return null
  const progress = state.completed?.length ?? (state.quest === null ? 4 : Number(state.quest || 1) - 1)
  // 每一階段先說當下的事，再回到日常。看過石碑才把潮路話題放在最前面。
  // 12-22：做完五條以上主線時照最後說得出口的階段（原本超出範圍會退回第 0 段，大家又從頭講起）。
  //   0～4＝第一幕各任務之後、5＝第二幕進行中（05～08 之後）、6＝第二幕結束
  const phase = progress >= 9 ? 6 : progress >= 5 ? 5 : progress >= 0 ? Math.floor(progress) : 0
  const pools = [
    [0, 1],
    [2, 0, 1],
    [3, 0, 1],
    [3, 2, 1, 0],
    [4, 0, 1],
    [5, 1, 0],
    [6, 5, 0],
  ]
  const pool = pools[phase]
  const last = turns.get(npcId)
  let i = last?.phase === phase ? (last.i + 1) % pool.length : 0
  if (last?.line === pool[i]) i = (i + 1) % pool.length
  turns.set(npcId, { phase, i, line: pool[i] })
  return npc.lines[pool[i]]
}
