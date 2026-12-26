// 正式戰鬥的目標狀態。保留 staffSlow 接口和舊端兩種冰系快照。
import { fxOf, fxHit, fxPack, fxRestore, moveMul, armorNow, clearFx, sunderBy } from './skill_rules.mjs'

const clock = () => performance.now()/1000
const allowed = m => m?.cb && m.cb.st!=='dead'
// 任務標記的 boss 不改成守關首領。只把分級交給效果表，不改怪物本身的戰鬥旗標。
function target(m){
  const elite = m.sp==='lynx'||m.sp==='marsh'||m.marsh
  const c=m.cb
  return {st:c.st,elite:elite||c?.elite,boss:!elite&&(m.boss||c?.boss),
    skillFx:c?.skillFx}
}
export function frostDuration(m,id){
  const {elite,boss}=target(m)
  return fxOf(id,elite,boss)[0][2]
}
const cold = id => id==='iceSpear'||id==='frostBloom'
const known = id => fxOf(id,false).length>0
const uint = n => Number.isSafeInteger(n)&&n>=0
const peer = s => typeof s==='string'&&s.length>0&&s.length<=128

export const staffSlow = {
  known, clear:clearFx, elite:m=>!!target(m).elite,
  armor(c){return armorNow(c,clock())},
  left(c){
    const now=clock()
    return c&&sunderBy(c,now)?c.skillFx.on.sunder.twSunder.until-now:0
  },
  hit(m,id,by,seq){
    if(!allowed(m)||!known(id)||!Number.isSafeInteger(seq)||seq<1)return
    const gen=m.net?.gen||0
    const t=target(m)
    if(!fxHit(t,gen,{id,by,cast:seq,i:0,gen},clock()))return
    // 其他招刷新時，也不能因網路延遲補長這一招。
    ;(t.skillFx.revision??={})[id]=t.skillFx.seq
    m.cb.skillFx=t.skillFx
  },
  speed(m){
    if(!allowed(m)||!m.cb.skillFx)return 1
    return moveMul(m.cb,clock())
  },
  // 前三欄沿用 chilled20。完整快照另送，舊端只讀冰系。
  pack(m){
    if(!allowed(m)||!m.cb.skillFx)return
    const [seq,on,seen]=fxPack(m.cb,clock())
    const rows=on.filter(([, ,left])=>left>0)
    if(rows.length)return [m.net.gen,seq,rows,seen,rows.map(([id])=>m.cb.skillFx.revision?.[id]??seq)]
  },
  legacy(row){
    const rows=row[2].filter(([id])=>cold(id))
    if(rows.length)return [row[0],row[1],rows]
  },
  adopt(m,row){
    if(!m?.cb)return
    const prev=m.cb.skillFx
    if(!allowed(m)||!row){clearFx(m.cb);return}
    if(!Array.isArray(row)||![3,5].includes(row.length)||row[0]!==m.net.gen)return
    const [,seq,rows,seen,rev]=row, full=row.length===5
    if(!uint(seq)||!Array.isArray(rows)||rows.length>(full?4:2)||
      !rows.every(r=>Array.isArray(r)&&r.length===3&&(full?known:cold)(r[0])&&
        peer(r[1])&&Number.isFinite(r[2])&&r[2]>0))return
    if(full&&(!Array.isArray(rev)||rev.length!==rows.length||!rev.every(v=>uint(v)&&v<=seq)||
      !Array.isArray(seen)||seen.length>48||!seen.every(r=>Array.isArray(r)&&r.length===3&&
        peer(r[0])&&uint(r[1])&&uint(r[2])&&r[2]<=63)))return
    if(prev&&prev.seq>=seq)return
    const t=target(m)
    if(!fxRestore(t,[seq,rows,seen??[]],clock()))return
    const next=t.skillFx
    next.revision={}
    rows.forEach(([id],i)=>{
      const revision=next.revision[id]=rev?.[i]??seq
      if(prev?.revision?.[id]!==revision)return
      for(const [kind] of fxOf(id,false)){
        const old=prev.on[kind]?.[id]
        if(old)next.on[kind][id].until=Math.min(next.on[kind][id].until,old.until)
        else delete next.on[kind][id]
      }
    })
    m.cb.skillFx=next
  }
}
