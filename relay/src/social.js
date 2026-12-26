// Never read identity from presence. Actor and target come from live, JWT-verified sockets.
export const CHANNEL='rc.friend.1'
export const verified=a=>!!a?.verifiedUntil && a.verifiedUntil>Date.now()&&!a.left&&!a.replaced
const active=room=>room.env.SOCIAL_ENABLED==='1'&&room.cfg.auth==='required'
async function routes(env,actor,targets,nearby=null){
  if(!targets.length)return {}
  return rpc(env,'social_route',{actor,nearby,targets:[...new Set(targets)]})
}
async function rpc(env,name,args){
  const key=env.SOCIAL_SERVICE_KEY
  if(!key||!env.SUPABASE_URL?.startsWith('https://'))throw Error('social disabled')
  const res=await fetch(env.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/rpc/'+name,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(2500),
    headers:{apikey:key,Authorization:'Bearer '+key,'content-type':'application/json'},
    body:JSON.stringify(args)
  })
  if(!res.ok)throw Error('social unavailable')
  return await res.json()
}
function pair(room,ws){
  return room.members(ws).filter(x=>verified(x.a)&&x.a.uid!==room.info(ws).uid)
}
const near=(a,b)=>a&&b&&Math.hypot(a[0]-b[0],a[1]-b[1])<=40
// One small, private adjacency list per signed-in account. The actual online
// set always comes from Room.members(), including after a DO wake-up.
const books=room=>room.friendBooks??=new Map()
const tell=(room,ws,d)=>room.send(ws,{t:'m',from:'@social',e:CHANNEL,d})
function book(room,uid){
  const all=books(room),old=all.get(uid)
  if(old&&old.until>Date.now())return old.ready
  const rec={until:Date.now()+3600000}
  rec.ready=rpc(room.env,'social_route',{actor:uid,targets:null}).then(map=>{
    if(!map)throw Error('missing contacts')
    return map
  }).catch(err=>{
    if(all.get(uid)===rec)all.delete(uid)
    throw err
  })
  all.set(uid,rec)
  return rec.ready
}
function live(room,uid){
  return room.members().filter(x=>verified(x.a)&&x.a.uid===uid)
}
async function dispatch(room,a,id){
  if(typeof id!=='string'||!/^[-a-f0-9]{36}$/i.test(id))return false
  const notice=await rpc(room.env,'social_notice',{actor:a.uid,event_id:id})
  if(!notice)return false
  const {target,pair,notify,blocked,withdraw:cancel}=notice
  const sides=[live(room,a.uid),live(room,target)]
  if(cancel)for(const x of sides[0])for(const y of sides[1]){
    withdraw(room,x,y)
    withdraw(room,y,x)
  }
  for(const i of [0,1]){
    const uid=i?target:a.uid,other=i?a.uid:target
    const {handle,contact}=pair[i]
    const friend=contact?.status==='friend'
    const record=books(room).get(uid)
    if(record){
      const map=await record.ready.catch(()=>null)
      if(map){
        if(friend)map[other]=handle
        else delete map[other]
      }
    }
    if(i&&!notify)continue
    const peer=friend?live(room,other)[0]?.a.peer:null
    const patch={handle,contact,peer:peer||null}
    if(!i)patch.blocked=blocked
    for(const x of live(room,uid))tell(room,x.ws,{patch})
  }
  return true
}
export async function social(room,ws,m,lookup=routes){
  const a=room.info(ws),req=m.d
  if(!active(room)||!verified(a)||!Number.isSafeInteger(req?.seq))return
  const clock=room.socialClock??=new WeakMap()
  const now=Date.now()
  const recent=(clock.get(ws)||[]).filter(t=>now-t<10000)
  if(recent.length>=15)return
  clock.set(ws,[...recent,now])
  const answer={seq:req.seq,online:[]}
  try{
    if(req.event){
      // Serialize receipts, including removals racing earlier private messages.
      const queued=(room.notices||Promise.resolve()).catch(()=>{}).then(()=>dispatch(room,a,req.event))
      room.notices=queued
      answer.applied=await queued
    }else if(req.peer||req.cancel){
      const members=pair(room,ws)
      const target=members.find(x=>x.a.peer===req.peer)
      const nearby=target&&near(room.positions?.get(ws),room.positions?.get(target.ws))?target.a.uid:null
      const targets=req.cancel?members.map(x=>x.a.uid):nearby?[nearby]:[]
      const map=await lookup(room.env,a.uid,targets,nearby)
      for(const x of members){
        if(!verified(x.a)||!room.live(x.ws))continue
        const r=map[x.a.uid]
        if(!r?.handle)continue
        if(x===target&&nearby&&near(room.positions?.get(ws),room.positions?.get(x.ws))){answer.handle=r.handle;answer.code=r.code}
        if(req.cancel===r.handle&&!r.allowed)for(const own of live(room,a.uid)){
          withdraw(room,own,x)
          withdraw(room,x,own)
        }
      }
    }else{
      const graph=await book(room,a.uid),seen=new Set()
      for(const x of pair(room,ws)){
        const handle=graph[x.a.uid]
        if(!handle||seen.has(handle))continue
        const other=books(room).get(x.a.uid)
        if(other&&!(await other.ready.catch(()=>null))?.[a.uid])continue
        if(!graph[x.a.uid]||!verified(x.a)||!room.live(x.ws))continue
        seen.add(handle)
        answer.online.push({handle,peer:x.a.peer})
      }
    }
  }catch{answer.failed=true}
  if(verified(a)&&room.live(ws))tell(room,ws,answer)
}
// Ordinary presence patch understood even by 0.19 clients. Never disclose the reason.
function withdraw(room,from,to){
  const offer=from.a.offers?.find(v=>v.to===to.a.peer)
  if(!offer||offer.dead||!verified(from.a)||!verified(to.a))return
  offer.dead=true
  room.setInfo(from.ws,from.a)
  room.send(to.ws,{t:'m',from:from.a.peer,e:'p',d:{u:from.a.peer,d:{pinv:[]}}})
}
// Filter both legs of the existing party protocol, including legacy full snapshots.
export async function guardParty(room,ws,m,lookup=routes){
  if(!active(room)||!['f','p'].includes(m.e))return
  const d=m.d?.d,a=room.info(ws)
  if(!d||typeof d!=='object')return
  delete d.__proto__
  if(Array.isArray(d.s)&&Number.isFinite(d.s[0])&&Number.isFinite(d.s[1]))
    (room.positions??=new WeakMap()).set(ws,d.s.slice(0,2))
  const invitations=Array.isArray(d.pinv)?d.pinv.slice(0,5):[]
  const answers=Array.isArray(d.pans)?d.pans.slice(0,12):d.pans?[d.pans]:[]
  if('pinv' in d&&!invitations.length&&a.offers?.length){
    a.offers=[]
    room.setInfo(ws,a)
  }
  if(!invitations.length&&!answers.length)return
  const targets=new Set([...invitations,...answers].map(v=>v?.to))
  const members=pair(room,ws).filter(x=>targets.has(x.a.peer))
  let graph={}
  try{
    if(verified(a))graph=await lookup(room.env,a.uid,members.map(x=>x.a.uid))
  }catch{} // keep movement; fail closed on invitations
  if(!verified(a)||!room.live(ws))return
  const now=Date.now()
  function target(v){
    const x=members.find(x=>x.a.peer===v?.to)
    return x&&verified(x.a)&&room.live(x.ws)&&graph[x.a.uid]?.allowed?x.a:null
  }
  // Remember the block generation of each granted offer across DO hibernation.
  if('pinv' in d){
    const offers=[]
    d.pinv=invitations.filter(v=>{
      const b=target(v)
      if(!v||typeof v.id!=='string'||v.id.length>80||!Number.isSafeInteger(v.n)||!Number.isFinite(v.t))return false
      const old=a.offers?.find(o=>o.to===v.to&&o.id===v.id&&o.n===v.n)
      const rev=b&&graph[b.uid].revoked
      if(!b||(old?(old.dead||old.uid!==b.uid||old.rev!==rev||old.until<=now):v.t<=rev)){
        offers.push({to:v.to,id:v.id,n:v.n,dead:true})
        return false
      }
      offers.push(old||{to:v.to,uid:b.uid,id:v.id,n:v.n,rev,until:now+60000})
      return true
    })
    a.offers=offers
    room.setInfo(ws,a)
  }
  if('pans' in d)d.pans=answers.filter(v=>{
    const b=target(v)
    const offer=b?.offers?.find(o=>o.to===a.peer&&o.id===v.id)
    return offer&&offer.uid===a.uid&&!offer.dead&&offer.until>now&&offer.rev===graph[b.uid].revoked
  })
}

// A tab closing may change the selected peer without changing online status.
export async function presenceChanged(room,ws,a){
  if(!active(room)||!a.verifiedUntil)return
  const uid=a.uid,joining=room.live(ws)&&!room.info(ws).left
  const others=live(room,uid).filter(x=>x.ws!==ws)
  if(joining&&others.length)return
  try{
    // Never fetch a database snapshot on disconnect, even after an eviction.
    const graph=await (joining?book(room,uid):books(room).get(uid)?.ready)
    const peer=live(room,uid)[0]?.a.peer||null
    for(const x of room.members()){
      if(x.a.uid===uid||!verified(x.a)||(graph&&!graph[x.a.uid]))continue
      // Require mutual edges. A cold viewer has no cached handle; the
      // subject's own handle is available from the same trusted query.
      const other=books(room).get(x.a.uid)
      const map=other?await other.ready.catch(()=>null):null
      const handle=map?map[uid]:graph?.[uid]
      if(handle&&verified(x.a)&&room.live(x.ws)&&(!graph||graph[x.a.uid]))
        tell(room,x.ws,{presence:{handle,peer}})
    }
  }catch{}finally{
    if(!live(room,uid).length)books(room).delete(uid)
  }
}
