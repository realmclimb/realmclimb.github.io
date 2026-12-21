import {test} from 'node:test'
import assert from 'node:assert/strict'
import {normalTitleEarned,appearanceDemo,createTitles,titleId,titleNode,createTitleFlow,TITLE_LIMIT} from './titles.mjs'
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

function flowFixture() {
  let writes=0
  const flow=createTitleFlow()
  const peers=Array.from({length:30},(_,i)=>{
    const r={title:{},tt:i%2?'letter':'eighth',distance:i+1,selected:false}
    r.lab={shown:true,d:{classList:{toggle(key,on){
      assert.equal(key,'flowTitle')
      r.selected=on
      writes++
    }}}}
    return r
  })
  function frame() {
    writes=0
    // 遠方先進入，驗證滿額後仍能被更近的名牌取代。
    for(let i=peers.length-1;i>=0;i--)flow.consider(peers[i],peers[i].distance)
    flow.apply(peers)
    return peers.filter(r=>r.selected)
  }
  return {peers,frame,writes:()=>writes}
}

test('流光保留給最近六個可見稀有或唯一稱號，穩定時不改 DOM',()=>{
  const {peers,frame,writes}=flowFixture()
  assert.equal(TITLE_LIMIT,6)
  assert.deepEqual(frame(),peers.slice(0,6))
  assert.equal(writes(),6)
  frame()
  assert.equal(writes(),0)
  peers[0].lab.shown=false
  peers[1].titleFar=true
  peers[2].tt='lamp1'
  peers[3].title=null
  assert.deepEqual(frame(),peers.slice(4,10))
  assert.equal(writes(),8)
  for(const r of peers) r.lab.shown=false
  assert.deepEqual(frame(),[])
  peers[0].lab.shown=true
  assert.deepEqual(frame(),[peers[0]])
})

test('流光名額邊界保留半公尺，離開後釋放，改名不重新播放',()=>{
  const {peers,frame,writes}=flowFixture()
  frame()
  peers[6].distance=5.75
  peers[5].name='新名字'
  assert.deepEqual(frame(),peers.slice(0,6))
  assert.equal(writes(),0)
  peers[6].distance=5.4
  assert.deepEqual(frame(),[...peers.slice(0,5),peers[6]])
  assert.equal(writes(),2)
  peers.splice(6,1)
  assert.deepEqual(frame(),peers.slice(0,6))
  assert.equal(writes(),1)
})

test('一般稱號只認主線 04 的擊倒步驟及完成紀錄，限量稱號只能選用舊持有',()=>{
  const before={quest:'04',step:4,completed:['03']}
  const kill={...before,step:5}, done={quest:'05',step:0,completed:['04']}
  for(const id of ['lynx','lamp1']){
    assert.equal(normalTitleEarned(id,before),false)
    assert.equal(normalTitleEarned(id,kill),id==='lynx')
    assert.equal(normalTitleEarned(id,done),true)
  }
  const {open,values}=fixture()
  const empty=open('a')
  for(const id of ['letter','ferry','eighth','bad',['lynx']]){
    assert.equal(normalTitleEarned(id,done),false)
    assert.equal(empty.grant(id),false)
  }
  assert.equal(values.size,0)
  values.set('rc_title_b',JSON.stringify({own:['letter']}))
  assert.ok(open('b').equip('letter'))
  assert.equal(open('b').equipped(),'letter')
})

test('外觀和稱號示範只認本機或 Pages 預覽子網域，正式站即使有 dev 也拒絕',()=>{
  for(const kind of ['cosmetic','title']){
    const search='?dev&'+kind+'=demo'
    for(const host of ['realmclimb.github.io','realmclimb.pages.dev','preview.realmclimb.pages.dev.example','badrealmclimb.pages.dev','example.com','']){
      assert.equal(appearanceDemo(kind,search,host),false,host)
    }
    for(const host of ['localhost','127.0.0.1','[::1]','preview.realmclimb.pages.dev','abcd123.realmclimb.pages.dev']){
      assert.equal(appearanceDemo(kind,search,host),true)
      assert.equal(appearanceDemo(kind,'?dev',host),false)
    }
  }
})
