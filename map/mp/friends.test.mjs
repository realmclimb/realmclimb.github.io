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
