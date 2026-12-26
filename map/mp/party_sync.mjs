// 沿用 HUD 的整數讀值。武器欄是種類索引，不含款式。
const hands=['sw','gs','tw','bo','st']
export const grace=60000
export function vitals(H){
  const c=H?.CB,s=H?.partyStats
  if(!c||!s)return null
  const w=hands.indexOf(s.weapon)
  const row=[Math.ceil(Math.max(0,c.hp)),s.maxHp,Math.floor(Math.max(0,c.mp)),s.maxMp,w,+!!c.dead]
  return row.every(Number.isSafeInteger)?row:null
}
export function publisher(){
  let last,after=0
  return (H,room,now)=>{
    if(now<after)return
    const row=vitals(H)
    if(!row||last&&row.every((n,i)=>n===last[i]))return
    after=now+500
    last=row
    room.presence({pv20:row})
  }
}
export function describe(H,row,x,y){
  const valid=Array.isArray(row)&&row.length===6&&row.every(Number.isSafeInteger)&&
    row.slice(0,4).every(n=>n>=0)&&row[1]>0&&(row[5]===0||row[5]===1)
  const [hp,maxHp,mp,maxMp,w,dead]=valid?row:[null,null,null,null,-1,null]
  const dx=x-H.P.X,dy=y-H.P.Y
  const pos=Number.isFinite(x)&&Number.isFinite(y)
  const dist=pos?Math.hypot(dx,dy):null
  const a=Math.atan2(dx,dy)-H.partyYaw
  return {hp,maxHp,mp,maxMp,weapon:hands[w]??null,dead:valid?!!dead:null,dist,
    angle:pos&&Number.isFinite(a)?dist?Math.atan2(Math.sin(a),Math.cos(a)):0:null,
    region:pos?H.partyRegion?.(x,y)??null:null,far:pos?dist>40:null}
}

// 同一間房重連保留 peer。只有已確認的成員參與選舉，舊端只認自己原本的隊長。
export function roster(q){
  return Array.isArray(q?.m)&&q.m.length>0&&q.m.length<=6&&q.m.includes(q.ld)&&
    q.m.every(p=>typeof p==='string'&&p)&&new Set(q.m).size===q.m.length
}
export function transfer(t,to){
  t.ld=to
  t.m=[to,...t.m.filter(p=>p!==to)]
  t.term++
  t.inv=[]
}
export function reconcile(t,me,peers,now,version){
  const status=p=>version(peers.get(p))
  const party=p=>status(p)===1?peers.get(p)?.pty:null
  const joined=p=>party(p)?.id===t.id
  const capable=p=>p===me||joined(p)&&party(p).v===2
  const old=t.ld
  let dirty=false
  for(const p of t.away.keys())if(!t.m.includes(p))t.away.delete(p)
  for(const p of t.m){
    if(p===me)continue
    if(!status(p)){
      if(!t.away.has(p))t.away.set(p,now)
    }else t.away.delete(p)
  }
  if(t.until&&now>=t.until)return 'expired'
  // 重連先等名單，不讓舊隊長在別人的首包前搶回權限。
  if(t.until&&t.m.some(p=>p!==me&&status(p)<0&&peers.get(p).pty?.id===t.id)&&
     !t.m.some(joined))return 'incompatible'
  if(t.until&&!t.m.some(p=>p!==me&&joined(p)))return 'wait'
  let source=party(old)
  const returning=!!t.until
  if(returning){
    const reports=t.m.map(party).filter(q=>q?.id===t.id&&q.v===2&&roster(q)&&
      t.m.includes(q.ld)&&Number.isSafeInteger(q.term)&&q.term>=t.term)
    const live=reports.filter(q=>q===party(q.ld)).sort((a,b)=>b.term-a.term)[0]
    // 隊員的快照可能比新隊長先到。先等隊長自己的名單，不拿舊名單覆寫。
    const newer=reports.some(q=>q.ld!==me&&(!live||q.term>live.term))
    if(newer||!live&&old!==me&&!joined(old)){
      t.collect ||= now
      if(now-t.collect<2000)return 'wait'
    }
    if(live)source=live
    t.collect=0
    t.until=0
  }
  // 歷次移交由前任發布；新隊長尚未確認時，不採用他上一次的舊名單。
  if(source?.id===t.id&&source.v===2&&roster(source)&&Number.isSafeInteger(source.term)&&
     source.term>=t.term&&(returning||source.ld===old||source.term>t.term&&t.m.includes(source.ld))){
    if(!source.m.includes(me))return 'removed'
    if(t.term!==source.term||t.m.join()!==source.m.join()||old!==source.ld){
      t.term=source.term;t.ld=source.ld;t.m=source.m.slice();t.inv=[];dirty=true
    }
  }
  if(t.ld!==me&&!joined(t.ld)){
    const next=t.m.find(capable)
    if(!next)return 'removed'
    t.inherited=true
    transfer(t,next);dirty=true
  }
  if(t.ld===me){
    const keep=t.m.filter(p=>p===me||joined(p)||!status(p)&&now-t.away.get(p)<grace)
    if(keep.length!==t.m.length){t.m=keep;dirty=true}
  }
  return dirty?'change':'keep'
}
