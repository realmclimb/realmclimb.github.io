// 沿用 HUD 的整數讀值。武器欄是種類索引，不含款式。
const hands=['sw','gs','tw','bo','st']
// 顯示封包的防呆界線，不回寫戰鬥數值。
function gauge(value,limit){
  if(!Number.isSafeInteger(limit)||limit<1||limit>99999)return [null,null]
  return [Number.isFinite(value)?Math.max(0,Math.min(limit,Math.trunc(value))):null,limit]
}
export function vitals(H){
  const c=H?.CB,s=H?.partyStats
  if(!c||!s)return null
  const w=hands.indexOf(s.weapon)
  return [...gauge(Math.ceil(c.hp),s.maxHp),...gauge(Math.floor(c.mp),s.maxMp),w,+!!c.dead]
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
  const [h,Hmax,m,Mmax,w,dead]=Array.isArray(row)&&row.length===6?row:[]
  const [hp,maxHp]=gauge(h,Hmax),[mp,maxMp]=gauge(m,Mmax)
  const dx=x-H.P.X,dy=y-H.P.Y
  const pos=Number.isFinite(x)&&Number.isFinite(y)
  const dist=pos?Math.hypot(dx,dy):null
  const a=Math.atan2(dx,dy)-H.partyYaw
  return {hp,maxHp,mp,maxMp,weapon:Number.isInteger(w)?hands[w]??null:null,dead:dead===1||dead===0?!!dead:null,dist,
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
  // m 永遠維持入隊順序。隊長置頂只在 state() 做。
  t.term++
  t.inv=[]
}
export function reconcile(t,me,peers,present,version){
  const status=p=>version(peers.get(p))
  const party=p=>status(p)===1?peers.get(p)?.pty:null
  const joined=p=>party(p)?.id===t.id
  const active=p=>joined(p)&&!party(p).back
  const pending=p=>p!==me&&present.has(p)&&!status(p)
  const old=t.ld
  let dirty=false
  // 重連端先不參選。等房間名單中仍在線的隊友送到首包，避免把慢到的隊長視為離線。
  if(t.back&&t.m.some(pending))return 'wait'
  if(t.back){
    // 先詢問已確認的隊長，缺席時只採用舊名單第一位在線的新版成員。
    const witness=active(old)?old:t.m.find(p=>active(p)&&party(p).v===2)
    if(!witness){
      if(t.m.some(p=>status(p)<0&&peers.get(p)?.pty?.id===t.id))return 'incompatible'
      // 借用一次快照給地圖與分經驗，絕不覆寫本機的正式名單、任期或選舉順序。
      if(t.trial){
        const q=party(t.trial.ld)
        if(active(t.trial.ld)&&q.ld===t.trial.ld&&q.v===2&&roster(q)&&
           Number.isSafeInteger(q.term)&&q.term>=t.trial.term&&!q.m.includes(me))return 'removed'
        return 'wait'
      }
      // 原隊長回來時若並未收過這位陌生人，不能讓待確認者替他背書。
      if(old===me&&t.m.some(p=>joined(p)&&party(p).back&&party(p).ld===me&&
         party(p).trial&&!t.m.includes(party(p).trial))){
        t.back=false
        return 'change'
      }
      if(!t.m.some(p=>p!==me&&present.has(p))){
        const candidates=[...peers.keys()].filter(p=>{
          const q=party(p)
          return active(p)&&q.v===2&&q.ld===p&&roster(q)&&q.m.includes(me)&&
            Number.isSafeInteger(q.term)&&q.term>t.term
        })
        if(candidates.length===1){
          const q=party(candidates[0])
          t.trial={ld:q.ld,m:q.m.slice(),term:q.term}
          return 'change'
        }
      }
      // 所有舊席位都宣告重連、也沒有新成員維持隊伍，才知道曾全員離線。
      return t.m.every(p=>p===me||party(p)?.back&&joined(p))&&
        ![...peers.keys()].some(active)?'removed':'wait'
    }
    const q=party(witness)
    if(q.v!==2||!roster(q)||!q.m.includes(witness)||!Number.isSafeInteger(q.term)||
       q.term<t.term+(q.ld===old?0:1))return 'wait'
    // 移交可以跨過本機未見的入隊事件。見證人和新隊長必須各自送來相同快照。
    if(q.ld!==witness){
      const lead=party(q.ld)
      if(!active(q.ld)||lead.v!==2||lead.ld!==q.ld||lead.term!==q.term||
         !roster(lead)||lead.m.length!==q.m.length||!q.m.every((p,i)=>lead.m[i]===p))return 'wait'
    }
    if(!q.m.includes(me))return 'removed'
    Object.assign(t,{trial:null,ld:q.ld,term:q.term,m:q.m.slice(),inv:[],back:false,established:true})
    return 'change'
  }
  let authority=old
  if(!(old===me&&!t.back)&&!active(old)){
    if(pending(old))return 'wait'
    for(const p of t.m){
      if(pending(p))return 'wait'
      if(p===me?!t.back:active(p)&&party(p).v===2){authority=p;break}
    }
    if(authority===old&&!(old===me&&!t.back))return 'wait'
    t.established=true
    transfer(t,authority);dirty=true
  }
  // 不比較隊員自報的任期。只有已確認的隊長或依本機舊名單算出的接任者可發布名單。
  const source=party(authority)
  if(source?.id===t.id&&source.v===2&&roster(source)&&Number.isSafeInteger(source.term)&&
     source.term>=t.term&&source.m.includes(authority)&&
     (source.ld===authority||(source.term>t.term||t.back)&&t.m.includes(source.ld)&&active(source.ld)||
      source.term>t.term&&source.ld===me&&!t.back)){
    if(!source.m.includes(me))return 'removed'
    if(t.term!==source.term||t.m.join()!==source.m.join()||t.ld!==source.ld){
      t.term=source.term;t.ld=source.ld;t.m=source.m.slice();t.inv=[];dirty=true
    }
  }
  if(t.ld===me){
    const keep=t.m.filter(p=>p===me||joined(p)||!status(p))
    if(keep.length!==t.m.length){t.m=keep;dirty=true}
  }
  return dirty?'change':'keep'
}
