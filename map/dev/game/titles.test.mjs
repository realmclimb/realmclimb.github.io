import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createTitles,titleId,titleNode} from './titles.mjs'
import {progressOf,accepts,mergeProgress} from '../../mp/progress.mjs'

function fixture() {
  const values = new Map()
  const storage = {getItem:k=>values.get(k), setItem:(k,v)=>values.set(k,v)}
  return {values,storage,open:(cid,opts)=>createTitles({storage,key:'rc_title_'+cid,...opts})}
}

test('換角、重載與清除稱號不會串檔，雲端快照只包含指定角色',()=>{
  const {values,open} = fixture()
  const a=open('a')
  assert.equal(a.equip('letter'),false)
  assert.ok(a.grant('lamp1') && a.equip('lamp1'))
  assert.equal(open('a').equipped(),'lamp1')
  const b=open('b')
  assert.equal(b.has('lamp1'),false)
  assert.ok(b.grant('lynx') && b.equip('lynx'))
  assert.equal(accepts('rc_title_b','a'),false)
  const snapshot=progressOf({cid:'a',ls:Object.fromEntries(values)})
  assert.deepEqual(snapshot,{rc_cid:'a',rc_title_a:values.get('rc_title_a')})
  assert.ok(a.equip(null))
  assert.equal(open('a').equipped(),null)
  assert.equal(open('b').equipped(),'lynx')
  assert.equal(mergeProgress(snapshot,{...snapshot,rc_title_a:'x'},{...snapshot,rc_title_a:'y'}),null)
})

test('示範稱號不寫入、不排雲端，既有稱號不受影響',()=>{
  const {open}=fixture()
  const a=open('a')
  a.grant('lynx'); a.equip('lynx')
  const demo=open('a',{demo:true,onSave:()=>assert.fail()})
  assert.equal(demo.equipped(),'lynx')
  assert.ok(demo.equip('letter'))
  assert.equal(open('a').equipped(),'lynx')
  assert.equal(open('a').has('letter'),false)
})

test('異常 id 不接受物件原型、陣列或未持有的稱號',()=>{
  const {open,values}=fixture()
  values.set('rc_title_a',JSON.stringify({own:['constructor','ferry','ferry'],on:'letter'}))
  const a=open('a')
  assert.equal(a.equipped(),null)
  for(const id of ['constructor','__proto__','toString',{},['lamp1'],0,'bad']){
    assert.equal(titleId(id),null)
    assert.equal(titleNode(id),null)
    assert.equal(a.grant(id),false)
    assert.equal(a.equip(id),false)
  }
})

test('唯讀與寫入失敗不改名牌，成功才通知存檔與面板，離頁能取消訂閱',()=>{
  let writable=false, saves=0, draws=0, updates=0
  const {open,storage}=fixture()
  const a=open('x',{writable:()=>writable,onSave:()=>saves++,onEquip:()=>updates++})
  const off=a.subscribe(()=>draws++)
  assert.equal(a.grant('lynx'),false)
  writable=true
  assert.ok(a.grant('lynx'))
  off()
  assert.ok(a.equip('lynx'))
  assert.ok(a.equip('lynx'))
  writable=false
  assert.equal(a.equip(null),false)
  writable=true
  storage.setItem=()=>{throw Error('配額不足')}
  assert.equal(a.equip(null),false)
  assert.equal(a.equipped(),'lynx')
  assert.deepEqual([saves,draws,updates],[2,1,1])
})
