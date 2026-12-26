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
