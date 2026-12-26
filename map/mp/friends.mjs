// One controller per page. No social state is persisted in saves or presence.
const unavailable={ok:false,reason:'unavailable'}
const empty=()=>({enabled:false,contacts:[],blocked:[],linked:false,code:null})
export function friends(party){
  let wake,data=empty(),client,user,revision=0,room,seq=0,timer,subscription
  const listeners=new Set(),requests=new Map()
  const state=()=>structuredClone(data)
  function publish(next){
    data=next
    for(const fn of listeners)try{fn(state())}catch{}
  }
  function reset(){
    revision++
    clearInterval(timer)
    clearTimeout(wake)
    subscription?.unsubscribe()
    subscription=null
    client=user=null
    for(const finish of requests.values())finish(null)
    publish(empty())
  }
  async function rpc(op,args={}){
    const owner=user
    if(!owner||!client)return unavailable
    try{
      const {data:row,error}=await client.rpc('social',{p:{...args,op,nonce:crypto.randomUUID(),ts:Date.now()}})
      if(owner===user&&!error&&row)return row
    }catch{}
    return unavailable
  }
  function route(peer,cancel){
    return new Promise(resolve=>{
      if(!room?.connected())return resolve(null)
      const id=++seq
      const finish=value=>{clearTimeout(timeout);requests.delete(id);resolve(value)}
      const timeout=setTimeout(()=>finish(null),3200)
      requests.set(id,finish)
      if(!room.social({seq:id,peer,cancel}))finish(null)
    })
  }
  async function refresh(){
    const id=++revision
    const row=await rpc('state')
    if(id!==revision)return
    if(!row.ok){publish(empty());return}
    const reply=row.contacts.some(c=>c.status==='friend')?await route():null
    if(id!==revision)return
    const contacts=row.contacts.map(c=>{
      const peer=reply?.online.find(v=>v.handle===c.handle)?.peer
      return {...c,online:reply&&c.status==='friend'?!!peer:null,peer:peer||null}
    })
    publish({...row,enabled:true,contacts})
  }
  async function start(c,uid){
    reset()
    if(!uid||!c?.rpc)return
    client=c;user=uid
    subscription=c.auth.onAuthStateChange((_,s)=>{if(s?.user?.id!==user)reset()}).data.subscription
    await refresh()
    if(user===uid&&data.enabled)timer=setInterval(refresh,15000)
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
    const result=await rpc(op,args)
    if(result.ok&&owner===user){
      if(op==='block'){
        party.cancel(args.handle,value?.peer??data.contacts.find(c=>c.handle===args.handle)?.peer)
        await route(undefined,args.handle)
      }
      await refresh()
    }
    return result
  }
  const api={state,
    subscribe(fn){listeners.add(fn);fn(state());return ()=>listeners.delete(fn)},
    send:(who,body)=>mutate('send',who,{body}),
    history:(who,before)=>data.enabled?rpc('history',{handle:handle(who),before}):Promise.resolve(unavailable),
    read:(who,through=Number.MAX_SAFE_INTEGER)=>mutate('read',who,{through}),
    async invite(who){
      const h=handle(who),owner=user
      if(!data.enabled||!(await rpc('invite',{handle:h})).ok)return unavailable
      const peer=(await route())?.online.find(x=>x.handle===h)?.peer
      return peer&&owner===user?party.invite(peer):unavailable
    }}
  for(const op of ['add','accept','decline','remove','block','unblock'])api[op]=v=>mutate(op,v)
  return {api,start,reset,attach(r){room=r;r.onConnection(()=>{if(data.enabled)refresh()})},
    receive(d){
      if(d.refresh&&data.enabled){
        clearTimeout(wake)
        wake=setTimeout(refresh,200)
      }else requests.get(d.seq)?.(d)
    }}
}
