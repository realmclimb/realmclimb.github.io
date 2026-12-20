import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createInventory} from './inventory.mjs'
import {appearance,readSlots,peerCode,pieces,bonuses,effective} from './cosmetics.mjs'
import {derive} from './act_stats.mjs'
import {createWear} from './cosmetic_wear.mjs'

test('三格組合、錯位物品及舊版 presence',()=>{
  for(let code=0;code<=7;code++){
    const slots=Object.fromEntries(pieces.filter(p=>code&p.bit).map(p=>[p.slot,p.id]))
    assert.equal(appearance(readSlots(slots)),peerCode(code))
  }
  assert.equal(appearance(readSlots({head:'mail_bag',back:'ferry_hat',waist:'coin'})),0)
  for(const value of [undefined,null,8,-1,{},'7',1.5]) assert.equal(peerCode(value),0)
  for(const query of ['','?cosmetic','?cosmetic=1','?cosmetic=demox']) assert.equal(createWear(null,query),null)
})

test('逐角保存、舊檔重設、重讀不疊加、交戰與唯讀禁止穿脫',()=>{
  const data=new Map(),store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}
  let bonus,busy=false
  const make=key=>createInventory({store,key,inCombat:()=>busy,onCosmetics:s=>{bonus=bonuses(s)}})
  const a=make('rc_inv_a')
  assert.equal(a.toggleCosmetic('bad'),false)
  for(const p of pieces)assert.ok(a.toggleCosmetic(p.slot))
  busy=true
  assert.equal(a.toggleCosmetic('head'),false)
  busy=false
  globalThis.RCMP={writable:false}
  try{assert.equal(a.toggleCosmetic('back'),false)}finally{delete globalThis.RCMP}
  assert.equal(appearance(make('rc_inv_b').P.cosmetics),0)
  a.reload();a.reload()
  assert.deepEqual(bonus,{end:3,luk:5,acc:3})
  const base={str:5,end:5,agi:5,luk:5,int:5,acc:5}
  const old=derive(base,1),next=derive(effective(base,bonus),1)
  assert.ok(next.crit>old.crit && next.luck>old.luck && next.maxSt>old.maxSt)
  for(const p of pieces)a.toggleCosmetic(p.slot)
  assert.deepEqual(effective(base,bonus),base)
  assert.equal(appearance(make('rc_inv_a').P.cosmetics),0)
  a.toggleCosmetic('head')
  data.set('rc_inv_a','{"v":2}')
  a.reload()
  assert.equal(appearance(a.P.cosmetics),0)
})

test('角色已切換時拒絕舊背包的穿脫請求',()=>{
  let cid='a'
  const inv=createInventory({store:null,canWear:()=>cid==='a'})
  assert.ok(inv.toggleCosmetic('head'))
  cid='b'
  assert.equal(inv.toggleCosmetic('back'),false)
  assert.equal(appearance(inv.P.cosmetics),1)
})
