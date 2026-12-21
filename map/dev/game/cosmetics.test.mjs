import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createInventory} from './inventory.mjs'
import {appearance,readSlots,peerCode,pieces,bonuses,effective} from './cosmetics.mjs'
import {derive} from './act_stats.mjs'
import {createWear} from './cosmetic_wear.mjs'

test('三格組合、錯位物品及舊版 presence',()=>{
  for(let code=0;code<=7;code++){
    const slots=Object.fromEntries(pieces.filter(p=>code&p.bit).map(p=>[p.slot,p.id]))
    assert.equal(appearance(readSlots(slots,Object.values(slots))),peerCode(code))
  }
  assert.equal(appearance(readSlots({head:'mail_bag',back:'ferry_hat',waist:'coin'})),0)
  for(const value of [undefined,null,8,-1,{},'7',1.5]) assert.equal(peerCode(value),0)
  for(const query of ['','?cosmetic','?cosmetic=1','?cosmetic=demox']) assert.equal(createWear(null,query),null)
})

test('逐角保存、舊檔重設、重讀不疊加、交戰與唯讀禁止穿脫',()=>{
  const data=new Map(),store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}
  let bonus,busy=false
  const make=key=>createInventory({canGrantCosmetic:()=>true,store,key,inCombat:()=>busy,onCosmetics:s=>{bonus=bonuses(s)}})
  const a=make('rc_inv_a')
  assert.equal(a.toggleCosmetic('bad'),false)
  for(const p of pieces){assert.ok(a.grantCosmetic(p.id));assert.ok(a.toggleCosmetic(p.slot))}
  busy=true
  assert.equal(a.toggleCosmetic('head'),false)
  busy=false
  globalThis.RCMP={writable:false}
  try{assert.equal(a.toggleCosmetic('back'),false)}finally{delete globalThis.RCMP}
  assert.equal(appearance(make('rc_inv_b').P.cosmetics),0)
  a.reload();a.reload()
  assert.deepEqual(bonus,{end:6,luk:0,acc:2,str:3,agi:3,int:0})
  const base={str:5,end:5,agi:5,luk:5,int:5,acc:5}
  assert.deepEqual(effective(base,bonus),{str:8,end:11,agi:8,luk:5,int:5,acc:7})
  const old=derive(base,1),next=derive(effective(base,bonus),1)
  assert.ok(next.crit>old.crit && next.luck===old.luck && next.maxSt>old.maxSt)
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
  const inv=createInventory({store:null,cosmeticDemo:true,current:()=>cid==='a'})
  assert.ok(inv.toggleCosmetic('head'))
  cid='b'
  assert.equal(inv.toggleCosmetic('back'),false)
  assert.equal(appearance(inv.P.cosmetics),1)
})

const zero={str:0,agi:0,end:0,int:0,acc:0,luk:0}
test('每件單穿、全穿、全卸都提供六個有限數值',()=>{
  const all=Object.fromEntries(pieces.map(p=>[p.slot,p.id]))
  for(const [slots,expected] of [
    [{head:'ferry_hat'},{str:2,end:2}],
    [{back:'mail_bag'},{agi:3,end:2,str:1}],
    [{waist:'tide_lamp'},{acc:2,end:2}],
    [all,{str:3,end:6,acc:2,agi:3}],
    [{},{}],
  ]){
    const b=bonuses(slots)
    assert.deepEqual(b,{...zero,...expected})
    assert.deepEqual(effective({},b),b)
    assert.ok(Number.isFinite(5+b.end))
  }
  assert.deepEqual(effective(),zero)
})

test('沒發獎前不可穿，舊檔、偽造欄位和重複獎勵都不會得到額外物品',()=>{
  let json=JSON.stringify({cosmetics:{head:'ferry_hat',back:'mail_bag'}})
  const store={getItem:()=>json,setItem:(key,v)=>{json=v}}
  const inv=createInventory({store,canGrantCosmetic:()=>true})
  assert.equal(appearance(inv.P.cosmetics),0)
  for(const p of pieces)assert.equal(inv.toggleCosmetic(p.slot),false)
  assert.equal(inv.grantCosmetic('fake'),false)
  assert.ok(inv.grantCosmetic('ferry_hat'))
  assert.equal(inv.grantCosmetic('ferry_hat'),false)
  assert.deepEqual(JSON.parse(json).ownedCosmetics,['ferry_hat'])
  assert.ok(inv.toggleCosmetic('head'))
  json=JSON.stringify({...JSON.parse(json),cosmetics:{head:'ferry_hat',back:'mail_bag'}})
  inv.reload()
  assert.equal(appearance(inv.P.cosmetics),1)
  store.setItem=()=>{throw Error('空間不足')}
  assert.equal(inv.grantCosmetic('mail_bag'),false)
  assert.equal(inv.ownsCosmetic('mail_bag'),false)
  assert.equal(inv.toggleCosmetic('head'),false)
  assert.equal(appearance(inv.P.cosmetics),1)
})

test('試戴不寫入，其他背包變動也不會帶入試穿或覆蓋原穿戴',()=>{
  let json=JSON.stringify({ownedCosmetics:['mail_bag'],cosmetics:{back:'mail_bag'}}), writes=0
  const store={getItem:()=>json,setItem:(key,v)=>{writes++;json=v}}
  const demo=createInventory({store,cosmeticDemo:true})
  for(const p of pieces)assert.ok(demo.toggleCosmetic(p.slot))
  assert.equal(appearance(demo.P.cosmetics),5)
  assert.equal(writes,0)
  demo.save()
  const live=createInventory({store})
  assert.deepEqual(live.P.ownedCosmetics,['mail_bag'])
  assert.equal(appearance(live.P.cosmetics),2)
})

test('發獎與穿脫遇到寫入失敗都回復原狀，不派發加成',()=>{
  let fail=true,changes=0
  const store={getItem:()=>null,setItem(){if(fail)throw new Error('quota')}}
  const inv=createInventory({store,canGrantCosmetic:()=>true,onCosmetics:()=>changes++})
  assert.equal(inv.grantCosmetic('mail_bag'),false)
  assert.equal(inv.ownsCosmetic('mail_bag'),false)
  fail=false
  assert.ok(inv.grantCosmetic('mail_bag'))
  fail=true
  assert.equal(inv.toggleCosmetic('back'),false)
  assert.equal(appearance(inv.P.cosmetics),0)
  assert.equal(changes,1)
})

test('交易、換裝與試戴共用背包，切換角色後各自保留外觀與收據',()=>{
  const data=new Map(),store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}
  let cid='a',code
  const open=(id,cosmeticDemo=false)=>createInventory({
    canGrantCosmetic:()=>true,store,key:'rc_inv_'+id,ledger:'rc_ledger_'+id,cosmeticDemo,
    current:()=>cid===id,onCosmetics:s=>{code=appearance(s)}
  })
  const a=open(cid)
  assert.ok(a.grantCosmetic('ferry_hat') && a.toggleCosmetic('head'))
  const pay={receipt:'side:s01',gold:60,items:[['qpot',1]]}
  assert.ok(a.trade(pay).ok)
  const demo=open(cid,true)
  assert.equal(code,1)
  assert.ok(demo.toggleCosmetic('back'))
  assert.ok(demo.trade({receipt:'bounty:1',gold:20}).ok)
  cid='b'
  const b=open(cid)
  assert.equal(code,0)
  assert.deepEqual(b.P.ownedCosmetics,[])
  assert.equal(a.toggleCosmetic('head'),false)
  assert.equal(b.toggleCosmetic('head'),false)
  assert.ok(b.trade(pay).ok)
  assert.equal(b.P.gold,60)
  cid='a'
  const again=open(cid)
  assert.equal(code,1)
  assert.deepEqual(again.P.ownedCosmetics,['ferry_hat'])
  assert.ok(again.toggleCosmetic('head'))
  const saved=JSON.parse(data.get('rc_inv_a'))
  assert.deepEqual(saved.rcpt,['side:s01','bounty:1'])
  assert.deepEqual(JSON.parse(data.get('rc_ledger_a')).inv,saved.rcpt)
  assert.deepEqual(JSON.parse(data.get('rc_ledger_b')).inv,['side:s01'])
  assert.ok(open(cid).trade(pay).already)
  assert.equal(saved.gold,80)
  assert.equal(again.count('qpot'),1)
})

test('0.16 預設不發外觀，公開背包快照也不能改持有與穿戴',()=>{
  let json=JSON.stringify({ownedCosmetics:['mail_bag'],cosmetics:{back:'mail_bag'}})
  const inv=createInventory({store:{getItem:()=>json,setItem:(_,v)=>{json=v}}})
  for(const p of pieces)assert.equal(inv.grantCosmetic(p.id),false)
  inv.P.ownedCosmetics.push('ferry_hat')
  inv.P.cosmetics.head='ferry_hat'
  assert.equal(inv.ownsCosmetic('ferry_hat'),false)
  assert.equal(inv.toggleCosmetic('head'),false)
  assert.ok(inv.toggleCosmetic('back'))
  assert.ok(inv.toggleCosmetic('back'))
  inv.reload()
  assert.deepEqual(JSON.parse(json).ownedCosmetics,['mail_bag'])
  assert.equal(appearance(inv.P.cosmetics),2)
})
