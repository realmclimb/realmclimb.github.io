// One controller per page. No social state is persisted in saves or presence.
const unavailable={ok:false,reason:'unavailable'}
const empty=()=>({enabled:false,contacts:[],blocked:[],linked:false,code:null})
export function friends(party){
  let wake,data=empty(),client,user,revision=0,room,seq=0,timer,subscription
  let pending=null,sent='',sentAt=0
  const listeners=new Set(),requests=new Map()
  const state=()=>structuredClone(data)
  function publish(next){
    data=next
    for(const fn of listeners)try{fn(state())}catch{}
  }
  // 自己的名字、等級、外觀碼。存在伺服器，只有好友和收到邀請的人看得到。
  function card(){
    try{
      const c=party.card?.()
      return c&&{name:c.name,lv:c.lv,look:c.look}
    }catch{return null}
  }
  // 內容沒變就不送。升級、改名可能連著來，最多一分鐘一次，送的是最後的樣子。
  async function note(){
    if(!data.enabled||!data.linked)return
    const mine=card(),text=JSON.stringify(mine)
    if(!mine||text===sent||Date.now()-sentAt<60000)return
    sent=text;sentAt=Date.now()
    await rpc('card',{card:mine})
  }
  function reset(){
    pending=null
    sent='';sentAt=0
    revision++
    clearInterval(timer)
    clearTimeout(wake)
    subscription?.unsubscribe()
    subscription=null
    client=user=null
    for(const finish of requests.values())finish(null)
    publish(empty())
  }
  async function rpc(op,args={},nonce=crypto.randomUUID()){
    const owner=user
    if(!owner||!client)return unavailable
    try{
      const {data:row,error}=await client.rpc('social',{p:{...args,op,nonce,ts:Date.now()}})
      if(owner===user&&!error&&row)return row
    }catch{}
    return unavailable
  }
  function route(peer,cancel,event){
    return new Promise(resolve=>{
      if(!room?.connected())return resolve(null)
      const id=++seq
      const finish=value=>{clearTimeout(timeout);requests.delete(id);resolve(value)}
      const timeout=setTimeout(()=>finish(null),3200)
      requests.set(id,finish)
      if(!room.social({seq:id,peer,cancel,event}))finish(null)
    })
  }
  async function refresh(){
    const id=++revision
    const queue=pending=[]
    const mine=card()
    const row=await rpc('state',mine?{card:mine}:{})
    if(id!==revision)return
    if(!row.ok){
      pending=null
      if(data.enabled)for(const event of queue)apply(event)
      return
    }
    if(mine){sent=JSON.stringify(mine);sentAt=Date.now()}
    const result=row.contacts.some(c=>c.status==='friend')?await route():null
    if(id!==revision)return
    const reply=result?.failed?null:result
    const contacts=row.contacts.map(c=>{
      const peer=reply?.online.find(v=>v.handle===c.handle)?.peer
      return {...c,online:reply&&c.status==='friend'?!!peer:null,peer:peer||null}
    })
    pending=null
    publish({...row,enabled:true,contacts})
    for(const event of queue)apply(event)
  }
  async function start(c,uid){
    reset()
    if(!uid||!c?.rpc)return
    client=c;user=uid
    subscription=c.auth.onAuthStateChange((_,s)=>{if(s?.user?.id!==user)reset()}).data.subscription
    await refresh()
    if(user===uid)timer=setInterval(()=>{if(data.enabled&&room?.connected())refresh()},3600000)
  }
  function apply({patch,presence}){
    if(!data.enabled)return
    const {handle,peer}=patch||presence
    const prev=data.contacts.find(c=>c.handle===handle)
    const next=patch?patch.contact:prev
    if(!patch&&(!prev||prev.status!=='friend'||(prev.peer===peer&&prev.online===!!peer)))return
    const item=next&&{...next,peer:peer||null,online:next.status==='friend'?!!peer:null}
    const contacts=data.contacts.flatMap(c=>c.handle!==handle?[c]:item?[item]:[])
    if(item&&!prev)contacts.push(item)
    let blocked=data.blocked||[]
    if(typeof patch?.blocked==='boolean'){
      blocked=blocked.filter(h=>h!==handle)
      if(patch.blocked)blocked.push(handle)
    }
    publish({...data,contacts,blocked})
  }
  const handle=v=>typeof v==='string'?v:v?.handle
  async function mutate(op,value,fields){
    if(!data.enabled)return unavailable
    const owner=user
    let args={handle:handle(value),...fields}
    if(value?.peer&&!value.handle&&['add','block'].includes(op)){
      const target=await route(value.peer)
      if(!target?.handle||user!==owner)return unavailable
      args={handle:target.handle,code:target.code}
    }else if(op==='add')args={code:typeof value==='string'?value:value?.code}
    if(['accept','decline','remove'].includes(op))
      args.id=value?.id??data.contacts.find(c=>c.handle===args.handle)?.id
    const nonce=crypto.randomUUID()
    const result=await rpc(op,args,nonce)
    if(result.ok&&owner===user){
      if(op==='block'){
        party.cancel(args.handle,value?.peer??data.contacts.find(c=>c.handle===args.handle)?.peer)
      }
      if(op==='read'&&Number.isSafeInteger(result.unread)){
        publish({...data,contacts:data.contacts.map(c=>c.handle===args.handle?{...c,unread:result.unread}:c)})
      }else{
        const ack=await route(undefined,undefined,nonce)
        if(!ack?.applied&&owner===user){
          if(op==='block')await route(undefined,args.handle)
          await refresh()
        }
      }
    }
    return result
  }
  const api={state,
    subscribe(fn){listeners.add(fn);fn(state());return ()=>listeners.delete(fn)},
    send:(who,body)=>mutate('send',who,{body}),
    history:(who,before)=>data.enabled?rpc('history',{handle:handle(who),before}):Promise.resolve(unavailable),
    read:(who,through=Number.MAX_SAFE_INTEGER)=>mutate('read',who,{through}),
    // 傳代號陣列，回傳 looks[代號]＝外觀碼。contact.face 換了才需要再要一次。
    looks:list=>data.enabled?rpc('looks',{handles:list.map(handle).slice(0,50)}):Promise.resolve(unavailable),
    async invite(who){
      const h=handle(who),owner=user
      if(!data.enabled||!(await rpc('invite',{handle:h})).ok)return unavailable
      const peer=(await route())?.online.find(x=>x.handle===h)?.peer
      return peer&&owner===user?party.invite(peer):unavailable
    }}
  for(const op of ['add','accept','decline','remove','block','unblock'])api[op]=v=>mutate(op,v)
  function attach(r){
    room=r
    r.onConnection(connected=>{
      if(!user)return
      if(connected){refresh();return}
      revision++;pending=null
      for(const finish of requests.values())finish(null)
      publish({...data,contacts:data.contacts.map(c=>({...c,online:null,peer:null}))})
    })
  }
  return {api,start,reset,attach,note,
    receive(d){
      if(d.patch||d.presence){
        if(pending)pending.push(d)
        else apply(d)
      }else if(d.refresh&&data.enabled){
        clearTimeout(wake)
        wake=setTimeout(refresh,200)
      }else requests.get(d.seq)?.(d)
    }}
}
