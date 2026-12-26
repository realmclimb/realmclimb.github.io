// Never read identity from presence. Actor and target come from live, JWT-verified sockets.
export const CHANNEL='rc.friend.1'
export const verified=a=>!!a?.verifiedUntil && a.verifiedUntil>Date.now()&&!a.left&&!a.replaced
const active=room=>room.env.SOCIAL_ENABLED==='1'&&room.cfg.auth==='required'
async function routes(env,actor,targets,nearby=null){
  if(!targets.length)return {}
  const key=env.SOCIAL_SERVICE_KEY
  if(!key||!env.SUPABASE_URL?.startsWith('https://'))return {}
  const res=await fetch(env.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/rpc/social_route',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(2500),
    headers:{apikey:key,Authorization:'Bearer '+key,'content-type':'application/json'},
    body:JSON.stringify({actor,nearby,targets:[...new Set(targets)]})
  })
  if(!res.ok)throw Error('social unavailable')
  return await res.json()
}
function pair(room,ws){
  return room.members(ws).filter(x=>verified(x.a)&&x.a.uid!==room.info(ws).uid)
}
const near=(a,b)=>a&&b&&Math.hypot(a[0]-b[0],a[1]-b[1])<=40
export async function social(room,ws,m,lookup=routes){
  const a=room.info(ws),req=m.d
  if(!active(room)||!verified(a)||!Number.isSafeInteger(req?.seq))return
  const clock=room.socialClock??=new WeakMap()
  const now=Date.now()
  const recent=(clock.get(ws)||[]).filter(t=>now-t<10000)
  if(recent.length>=15)return
  clock.set(ws,[...recent,now])
  const members=pair(room,ws)
  const target=members.find(x=>x.a.peer===req.peer)
  const answer={seq:req.seq,online:[]}
  try{
    const nearby=target&&near(room.positions?.get(ws),room.positions?.get(target.ws))?target.a.uid:null
    const map=await lookup(room.env,a.uid,members.map(x=>x.a.uid),nearby)
    const unique=new Set()
    for(const x of members){
      if(!verified(x.a)||!room.live(x.ws))continue
      const r=map[x.a.uid]
      if(!r?.handle)continue
      if(x===target&&near(room.positions?.get(ws),room.positions?.get(x.ws))){answer.handle=r.handle;answer.code=r.code}
      if(req.cancel===r.handle&&!r.allowed){
        for(const own of room.members()){
          if(own.a.uid!==a.uid)continue
          withdraw(room,own,x)
          withdraw(room,x,own)
        }
      }
      if(!r.allowed||!r.friend||unique.has(x.a.uid))continue
      unique.add(x.a.uid)
      answer.online.push({handle:r.handle,peer:x.a.peer})
    }
  }catch{return}
  if(verified(a)&&room.live(ws))room.send(ws,{t:'m',from:'@social',e:CHANNEL,d:answer})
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

// Only invalidate friends' snapshots on the first connection / last disconnection.
// No subject, presence list or token is sent in this notice.
export async function presenceChanged(room,ws,a,lookup=routes){
  if(!active(room)||!a.verifiedUntil)return
  const live=room.members(ws).filter(x=>verified(x.a))
  if(!live.length||live.some(x=>x.a.uid===a.uid))return
  try{
    const graph=await lookup(room.env,a.uid,live.map(x=>x.a.uid))
    for(const x of live){
      const r=graph[x.a.uid]
      if(verified(x.a)&&room.live(x.ws)&&r?.allowed&&r.friend)
        room.send(x.ws,{t:'m',from:'@social',e:CHANNEL,d:{refresh:true}})
    }
  }catch{} // periodic client refresh also handles DO restarts
}
