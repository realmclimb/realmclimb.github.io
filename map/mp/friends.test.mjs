import test from 'node:test'
import assert from 'node:assert/strict'
import {friends} from './friends.mjs'

test('未登入、沒有安裝 SQL、無中繼，安靜停用',async()=>{
 const c=friends({})
 const api=c.api
 assert.equal(api.state().enabled,false)
 const missing={rpc:async()=>({error:{code:'PGRST202'}}),auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}}
 await c.start(missing,null)
 await c.start(missing,'a')
 for(const op of ['add','accept','decline','remove','block','unblock','send','history','read','invite'])
  assert.equal((await api[op]('abc')).ok,false)
 c.reset()
})
test('舊中繼沒有在線查詢時標未知，登出清資料，不交付遲來的私訊',async()=>{
 let signout,resolve
 const c=friends({})
 const rpc=async(_,args)=>args.p.op==='history'?new Promise(r=>resolve=r):{data:{ok:true,contacts:[{handle:'a',status:'friend'}]}}
 await c.start({rpc,auth:{onAuthStateChange(fn){signout=fn;return {data:{subscription:{unsubscribe(){}}}}}}},'b')
 assert.equal(c.api.state().contacts[0].online,null)
 const result=c.api.history('a')
 signout('SIGNED_OUT',null)
 resolve({data:{ok:true,messages:[{body:'old'}]}})
 assert.equal((await result).ok,false)
 assert.deepEqual(c.api.state().contacts,[])
})

test('安靜一小時才補查，事件不重抓名單，斷線標未知且重連立即補查',async t=>{
 t.mock.timers.enable({apis:['setInterval']})
 const ctrl=friends({})
 let online=true,connection,reads=0
 const room={
  connected:()=>online,
  onConnection(cb){connection=cb},
  social({seq}){ctrl.receive({seq,online:[{handle:'b',peer:'other'}]});return true}
 }
 ctrl.attach(room)
 const rpc=async()=>{
  reads++
  return {data:{ok:true,contacts:[{status:'friend',handle:'b',unread:0}]}}
 }
 const flush=()=>new Promise(resolve=>setImmediate(resolve))
 await ctrl.start({rpc,auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}},'a')
 const first=()=>ctrl.api.state().contacts[0]
 t.mock.timers.tick(3599999)
 assert.equal(reads,1)
 ctrl.receive({presence:{handle:'b',peer:null}})
 assert.equal(first().online,false)
 ctrl.receive({presence:{handle:'stranger',peer:'hidden'}})
 assert.equal(ctrl.api.state().contacts.length,1)
 ctrl.receive({patch:{handle:'b',contact:{status:'friend',handle:'b',unread:1},peer:'new'}})
 assert.equal(first().unread,1)
 assert.equal(first().peer,'new')
 assert.equal(reads,1)
 t.mock.timers.tick(1)
 await flush()
 assert.equal(reads,2)
 online=false;connection(false)
 assert.equal(first().online,null)
 t.mock.timers.tick(3600000)
 assert.equal(reads,2)
 online=true;connection(true)
 await flush()
 assert.equal(reads,3)
 assert.equal(first().online,true)
 ctrl.reset()
 t.mock.timers.tick(3600000)
 assert.equal(reads,3)
})

test('補查中的舊名單不會把剛刪掉的好友加回去',async()=>{
 const ctrl=friends({})
 let done
 const started=ctrl.start({rpc:()=>new Promise(ok=>{done=ok}),auth:{
  onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})
 }},'a')
 ctrl.receive({patch:{handle:'b',contact:null}})
 done({data:{ok:true,contacts:[{handle:'b',status:'friend'}]}})
 await started
 assert.deepEqual(ctrl.api.state().contacts,[])
 ctrl.reset()
})

test('名片：隨名單帶一次，沒變不送，連續升級一分鐘最多一次且送最後的樣子，訪客不送',async t=>{
 t.mock.timers.enable({apis:['Date']})
 let mine={name:'米朵',lv:3,look:'QQ=='},linked=true
 const calls=[]
 const ctrl=friends({card:()=>mine})
 const rpc=async(_,{p})=>{calls.push(p);return {data:p.op==='state'?{ok:true,linked,contacts:[]}:{ok:true,looks:{x:'QQ=='}}}}
 const auth={onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}
 await ctrl.start({rpc,auth},'a')
 assert.deepEqual(calls[0].card,mine)
 for(let i=0;i<9;i++)await ctrl.note()
 assert.equal(calls.length,1)
 mine={...mine,lv:4};await ctrl.note();assert.equal(calls.length,1)
 t.mock.timers.tick(30000);mine={...mine,lv:5};await ctrl.note();assert.equal(calls.length,1)
 t.mock.timers.tick(30000);await ctrl.note();await ctrl.note()
 assert.deepEqual(calls.slice(1).map(c=>[c.op,c.card.lv]),[['card',5]])
 assert.equal((await ctrl.api.looks([{handle:'x'},'y'])).looks.x,'QQ==')
 assert.deepEqual(calls.at(-1).handles,['x','y'])
 linked=false;await ctrl.start({rpc,auth},'b');t.mock.timers.tick(90000);mine={...mine,lv:6};const n=calls.length;await ctrl.note()
 assert.equal(calls.length,n)
 mine=null;await ctrl.start({rpc,auth},'c');assert.equal('card' in calls.at(-1),false)
 ctrl.reset()
})
