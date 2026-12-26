import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as rules from './party_sync.mjs'

const src=readFileSync(new URL('./mp.js',import.meta.url),'utf8')
const block=src.slice(src.indexOf('const publishVitals='),src.indexOf('function onPeers(list)'))
const H={P:{X:0,Y:0},partyYaw:0,partyRegion:()=> '山谷',CB:{hp:30.4,mp:17.6},partyStats:{maxHp:40,maxMp:20,weapon:'tw'}}
function squad(count=3,skew={}){
  let now=100000
  const all={}
  for(const peer of 'abcdefg'){
    const pr={mv:15,pv20:rules.vitals(H)},remotes=new Map()
    const room={peerId:peer,presence:patch=>Object.assign(pr,structuredClone(patch))}
    const vm=runInNewContext(block+';({api:window.RC_PARTY,drop(){connected=false;ptOffline()},up(){connected=true},ptTick,partyPeers})',{
      ...rules,reconcileParty:rules.reconcile,H,room,remotes,connected:true,window:{__mobSync:{version:15},dispatchEvent(){},...(peer in skew?{__relayNow:()=>now}:{})},
      CustomEvent:class{},setInterval:()=>1,clearInterval(){},Date:{now:()=>now+(skew[peer]||0)},myLook:()=>'look-'+peer,myLv:()=>7,myName:()=>peer})
    all[peer]={...vm,peer,pr,remotes}
  }
  function pump(ms=0){
    now+=ms
    for(let i=0;i<5;i++){
      const live=Object.values(all).filter(c=>c.api.online)
      const list=live.map(c=>({peer:c.peer,presence:structuredClone(c.pr)}))
      for(const c of live){
        c.remotes.clear()
        for(const p of list)if(p.peer!==c.peer)c.remotes.set(p.peer,{...p.presence,peer:p.peer,name:p.peer,look:'look-'+p.peer,lastS:[40,0],lv:7,ns:1})
        c.partyPeers(list)
      }
    }
  }
  pump()
  for(const p of 'bcdef'.slice(0,count-1)){
    assert.ok(all.a.api.invite(p).ok);pump()
    assert.ok(all[p].api.accept('a'));pump()
  }
  function check(players,leader,members){
    for(const p of players){
      const s=all[p].api.state()
      assert.equal(s.leader,leader,p)
      assert.equal(s.members.map(m=>m.peer).join(''),members,p)
    }
  }
  return {...all,pump,check}
}
test('隊長斷線後不搶回，同 peer 歸隊',()=>{
  const {a,b,pump,check}=squad()
  a.drop();pump();check('bc','b','bac')
  assert.equal(b.api.state().members[1].online,false)
  pump(59999);a.up();pump();check('abc','b','bac')
})
test('同時少兩人，隔天仍能歸隊',()=>{
  const {a,b,c,pump,check}=squad(4)
  a.drop();b.drop();pump();check('cd','c','cabd')
  b.up();pump(2000);check('bcd','c','cabd')
  pump(86400000);check('bcd','c','cabd')
  a.up();pump();check('abcd','c','cabd')
})
test('六人含保留位、只有隊長可移交、移交後可踢人',()=>{
  const {a,b,f,pump,check}=squad(6)
  f.drop();pump()
  assert.equal(a.api.invite('g').ok,false)
  assert.equal(a.api.promote('f').ok,false)
  assert.equal(b.api.promote('c').ok,false)
  assert.ok(a.api.promote('b').ok);pump();check('abcde','b','bacdef')
  b.api.kick('c');pump();check('abde','b','badef')
})
test('移交同時對方離隊，其他人保有隊籍',()=>{
  const {a,b,pump,check}=squad()
  a.api.promote('b');b.api.leave();pump();check('ac','a','ac')
  a.api.leave();pump();check('c','c','c')
})
test('舊版無新欄位，隊長不同不互踢',()=>{
  const {a,b,c,pump,check}=squad()
  c.partyPeers=()=>{}
  c.pr.pty={id:c.pr.pty.id,ld:'a'};delete c.pr.pv20;pump()
  assert.equal(a.api.promote('c').ok,false)
  a.api.promote('b');pump();check('ab','b','bac')
  assert.equal(b.api.nearby().find(m=>m.peer==='c').hp,null)
  assert.equal(a.api.state().members[2].dead,null)
})
test('兩個 API 同一份讀值、距離、鏡頭角與區名，損壞資料回傳未知',()=>{
  const {a}=squad()
  for(const r of [a.api.nearby()[0],a.api.state().members[1]]){
    assert.deepEqual([r.lv,r.hp,r.maxHp,r.mp,r.maxMp,r.dead,r.weapon,r.dist,r.far,r.angle,r.region],
      [7,31,40,17,20,false,'tw',40,false,Math.PI/2,'山谷'])
  }
  const r=rules.describe({...H,partyYaw:Math.PI/2},[1],41,0)
  assert.equal(r.far,true);assert.equal(r.angle,0);assert.equal(r.hp,null)
})
test('只送變更、500ms 節流，最後狀態不漏',()=>{
  const send=rules.publisher(),calls=[],host={...H,CB:{...H.CB},partyStats:{...H.partyStats,maxHp:1000}}
  for(let t=0;t<=2000;t++){
    if(t<980)host.CB.hp=t
    send(host,{presence:p=>calls.push([t,p.pv20[0]])},t)
  }
  assert.deepEqual(calls,[[0,0],[500,500],[1000,979]])
})
test('重連先收到隊員快照時，等新隊長的名單',()=>{
  const {a,c,pump,check}=squad()
  a.drop();pump();a.up()
  a.remotes.clear();a.remotes.set('c',c.pr)
  a.partyPeers([{peer:'c',presence:c.pr}])
  pump();check('abc','b','bac')
})
test('兩端先後失聯，名單下一位接任，原隊長最後回來',()=>{
  const {a,b,pump,check}=squad(4)
  a.drop();pump();b.drop();pump();check('cd','c','cabd')
  b.up();pump();a.up();pump();check('abcd','c','cabd')
})
test('兩人隊只剩接任者，保留舊隊長的位置',()=>{
  const {a,b,pump,check}=squad(2)
  a.drop();pump();pump(60001);check('b','b','ba')
  assert.ok(b.api.invite('c').ok)
})
test('發邀請等版本，拒絕異版；收邀請等版本且不吞序號',()=>{
  const {a,b,pump}=squad(1)
  delete b.pr.mv;pump()
  assert.equal(a.api.invite('b').ok,false)
  b.pr.mv=14;pump()
  assert.equal(a.api.invite('b').msg,'雙方遊戲版本不同，請更新後再組隊。')
  b.pr.mv=15;pump();assert.ok(a.api.invite('b').ok)
  delete a.pr.mv;pump();assert.equal(b.api.state().incoming.length,0)
  a.pr.mv=15;pump();assert.equal(b.api.state().incoming.length,1)
  b.remotes.get('a').mv=14
  assert.equal(b.api.accept('a'),false)
  assert.equal(b.pr.pans,undefined)
})
test('異版舊端的邀請不入列，未知的接受回覆等版本再確認',()=>{
  const {a,b,c,pump,check}=squad(1)
  c.pr.mv=13;c.pr.pinv=[{to:'b',id:'x',n:1}];pump()
  assert.equal(b.api.state().incoming.length,0)
  a.api.invite('b');pump();b.api.accept('a')
  delete b.pr.mv;pump()
  check('a','a','a')
  b.pr.mv=15;pump();check('ab','a','ab')
})
test('接受後才發現異版，隊長不入列',()=>{
  const {a,b,pump}=squad(1)
  a.api.invite('b');pump();b.api.accept('a');b.pr.mv=14;pump()
  assert.equal(a.api.state().members.length,0)
})
test('重連未知版本不接任，異版不能復位或接任',()=>{
  const {a,b,c,pump,check}=squad()
  b.drop();pump();delete b.pr.mv;b.up();pump()
  assert.equal(a.api.state().members[1].online,false)
  assert.equal(a.api.promote('b').ok,false)
  b.pr.mv=13;pump();check('ac','a','ac')
  a.drop();pump();a.pr.mv=14;a.up();pump()
  check('c','c','c')
  assert.equal(c.api.promote('a').ok,false)
})
test('C 自報高任期不能趁 B 重連把他踢掉',()=>{
  const {a,b,c,pump,check}=squad()
  b.drop();pump()
  c.partyPeers=()=>{}
  c.pr.pty={...c.pr.pty,ld:'c',term:99999,m:['c','a']}
  b.up();pump(200)
  check('ab','a','abc')
  assert.equal(b.pr.pty.term,a.pr.pty.term)
})
test('離線仍占六人，踢除後才釋位，重連不能復會',()=>{
 const {a,f,pump,check}=squad(6)
 f.drop();pump();pump(86400000)
 assert.equal(a.api.state().members[5].online,false)
 assert.equal(a.api.invite('g').ok,false)
 assert.ok(a.api.kick('f'));pump()
 assert.ok(a.api.invite('g').ok)
 f.up();pump();check('abcde','a','abcde');assert.equal(f.api.state().id,'')
})
test('接任依入隊順序，移交過的隊長不插隊',()=>{
 const {a,b,c,d,pump,check}=squad(4)
 a.api.promote('d');pump();d.api.promote('c');pump()
 c.drop();pump();check('abd','a','abcd')
 a.drop();pump();check('bd','b','bacd')
 c.up();pump();a.up();pump();check('abcd','b','bacd')
})
test('所有人均斷線，重連不復會',()=>{
 const {a,b,c,pump}=squad()
 a.drop();b.drop();c.drop();pump()
 a.up();b.up();c.up();pump()
 for(const p of [a,b,c])assert.equal(p.api.state().id,'')
})
test('異常生命魔力各自限幅，過大上限當未知',()=>{
 for(const [row,want] of [
   [[-3,120,400,80],[0,120,80,80]],[[200,120,-1,80],[120,120,0,80]],
   [[10,1e9,30,80],[null,null,30,80]],[[30,100,8,1e12],[30,100,null,null]],
   [[Infinity,0,1,-4],[null,null,null,null]]]){
   const {hp,maxHp,mp,maxMp}=rules.describe(H,[...row,1,0],0,0)
   assert.deepEqual([hp,maxHp,mp,maxMp],want)
 }
})
test('離線後才入隊的 C 由原隊長 A 確認，B 保留席位',()=>{
 const {a,b,c,pump,check}=squad(2)
 b.drop();pump();a.api.invite('c');pump();c.api.accept('a');pump()
 a.api.promote('c');pump();a.drop();pump()
 b.up();pump(86400000)
 assert.equal(b.api.state().pending,true)
 assert.equal(b.api.state().members.length,3)
 assert.equal(b.api.state().provisional,true)
 a.up();pump();check('abc','c','cab')
 assert.equal(b.api.state().pending,false)
})
test('陌生隊長和舊隊員的名單不一致，不能刪除回來的 B',()=>{
 const {a,b,c,pump}=squad(2)
 b.drop();pump();a.api.invite('c');pump();c.api.accept('a');pump()
 a.api.promote('c');pump()
 a.partyPeers=c.partyPeers=()=>{}
 c.pr.pty.m=['a','c']
 b.up();pump()
 assert.ok(b.api.state().id)
 assert.ok(b.api.state().pending)
 c.pr.pty.m=['a','b','c'];pump()
 assert.equal(b.api.state().leader,'c')
})
test('原隊長不在線，舊隊員 D 可見證新入隊的 C 接任',()=>{
 const {a,b,c,d,pump,check}=squad(2)
 a.api.invite('d');pump();d.api.accept('a');pump()
 b.drop();pump();a.api.invite('c');pump();c.api.accept('a');pump()
 a.api.promote('c');pump();a.drop();pump();b.up();pump()
 check('bcd','c','cabd')
})
function absentFounder(){
 const s=squad(2),{a,b,c,pump}=s
 b.drop();pump();a.api.invite('c');pump();c.api.accept('a');pump()
 a.drop();pump();b.up();pump()
 return s
}
test('B 待確認時看得到接任的 C，能分經驗但不接受換人、改任期或移交',()=>{
 const {a,b,c,pump,check}=absentFounder()
 check('bc','c','cab')
 const view=b.api.state()
 assert.ok(view.provisional&&view.pending&&view.members[0].online&&c.api.state().members[2].online)
 assert.equal(b.api.distance('c'),40)
 const code=readFileSync(new URL('mobsync.mjs',import.meta.url),'utf8')
 const credit=runInNewContext('('+code.slice(code.indexOf('function credit()'),code.indexOf('function solo()'))+')',
   {window:{RC_PARTY:b.api},me:'b',P:{X:0,Y:0},SHARE_R:40})
 assert.equal(credit.call({follow:true,book:new Map([['c',3]]),deathX:5,deathY:0}),2)
 c.api.invite('d');pump()
 const before=c.pr.pty
 c.partyPeers=()=>{}
 c.pr.pty={...before,m:['a','b','c','d'],ld:'d',term:999};pump()
 check('b','c','cab')
 c.pr.pty=before;a.up();pump();check('abc','c','cab')
 assert.equal(b.api.state().pending,false)
})
test('冒牌 C 未獲見證，原隊長重連後 B 回到 AB 且不繼承假任期',()=>{
 const {a,b,c,pump,check}=squad(2)
 b.drop();a.drop();pump()
 c.partyPeers=()=>{}
 c.pr.pty={...b.pr.pty,back:false,ld:'c',m:['a','b','c'],term:999}
 b.up();pump();assert.ok(b.api.state().provisional)
 a.up();pump();check('ab','a','ab')
 assert.equal(b.api.state().pending,false)
 assert.equal(b.pr.pty.term,0)
})
test('待確認隊長只可移出 B，不能藉此把 B 交給陌生人',()=>{
 const {b,c,pump}=absentFounder()
 assert.ok(c.api.kick('b'));pump()
 assert.equal(b.api.state().id,'')
})

test('邀請剩餘秒數：兩邊電腦時鐘差很多、收到得晚，倒數仍一致，同時失效',()=>{
  const g=squad(1,{a:-400000,g:900000})
  const left=()=>[g.a.api.state().invited[0]?.left,g.g.api.state().incoming[0]?.left]
  assert.ok(g.a.api.invite('g').ok)
  g.pump();assert.deepEqual(left(),[60,60])
  g.pump(17300);assert.deepEqual(left(),[43,43])
  // 對方重新整理，17 秒後才又看到同一張邀請
  g.g.drop();g.g.up();g.pump(12000);assert.deepEqual(left()[0],31)
  g.pump(31000);for(const c of [g.a,g.g])c.ptTick()
  g.pump();assert.deepEqual(left(),[undefined,undefined])
})
test('邀請：晚進房的人看到的是真正剩下的秒數，亂填的到期時間不採信',()=>{
  const g=squad(1,{a:0,f:5000,g:0})
  g.f.drop();assert.ok(g.a.api.invite('g').ok);g.pump(20000)
  assert.equal(g.g.api.state().incoming[0].left,40)
  for(const x of [undefined,'x',NaN,1,1e15]){
    g.b.pr.pinv=[{to:'g',id:'q'+x,n:++g.serial||(g.serial=1),t:0,x}];g.pump()
    assert.equal(g.g.api.state().incoming.find(v=>v.peer==='b').left,60,String(x))
    g.b.pr.pinv=[];g.pump()
  }
})
test('隊員與附近玩家帶外觀碼，離線隊友保留最後的樣子',()=>{
  const all=squad(3),{pump}=all
  const look=p=>all.a.api.state().members.find(m=>m.peer===p).look
  assert.deepEqual(['a','b'].map(look),['look-a','look-b'])
  assert.equal(all.a.api.nearby().find(n=>n.peer==='g').look,'look-g')
  all.b.drop();pump(1000)
  assert.equal(all.a.api.state().members.find(m=>m.peer==='b').online,false);assert.equal(look('b'),'look-b')
})
