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
  if(t.back&&!t.m.some(active)){
    return t.m.some(p=>status(p)<0&&peers.get(p).pty?.id===t.id)?'incompatible':'removed'
  }
  let authority=old
  if(!(old===me&&!t.back)&&!active(old)){
    if(pending(old))return 'wait'
    for(const p of t.m){
      if(pending(p))return 'wait'
      if(p===me?!t.back:active(p)&&party(p).v===2){authority=p;break}
    }
    if(authority===old&&!(old===me&&!t.back))return 'wait'
    const first=party(authority)
    if(t.back&&first&&first.ld!==authority&&!active(first.ld))return 'wait'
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
  if(t.back){t.back=false;dirty=true}
  if(t.ld===me){
    const keep=t.m.filter(p=>p===me||joined(p)||!status(p))
    if(keep.length!==t.m.length){t.m=keep;dirty=true}
  }
  return dirty?'change':'keep'
}
