import test from 'node:test'
import assert from 'node:assert/strict'
import {createRoom} from './room.js'

// 真的 room.js，假的時鐘與線路。lose 可以吃掉一則封包。
async function world(kinds){
  let t=1000
  const pages={},log=[],timers=new Map(),members=()=>Object.values(pages).filter(p=>p.up).map(p=>({peer:p.id,uid:p.id}))
  for(const [id,old] of Object.entries(kinds)){
    const p=pages[id]={id,up:false,lose:null}
    p.room=createRoom({peerId:id,getUid:async()=>id,now:()=>t,random:()=>0,sticky:old?undefined:['k'],
      setTimeout:(f,ms)=>{const key={};timers.set(key,[f,t+ms]);return key},clearTimeout:k=>timers.delete(k),
      transport:async()=>({name:'ws',start(cb){p.cb=cb},bye(){},destroy(){},send(e,d){
        const raw=JSON.stringify(d);log.push({id,e,d:JSON.parse(raw),bytes:raw.length,t})
        for(const q of Object.values(pages))if(q!==p&&q.up&&!p.lose?.(e,d))q.cb.message(e,JSON.parse(raw))
        return true}})})
  }
  await new Promise(r=>setImmediate(r))
  const run=ms=>{const end=t+ms;while(t<end){t+=50;for(const [k,[f,at]] of [...timers])if(at<=t){timers.delete(k);f()}}}
  const join=id=>{pages[id].up=true;for(const p of Object.values(pages))if(p.up)p.cb.members(members());pages[id].cb.status(true);run(1500)}
  return {pages,log,run,join,drop(id){pages[id].up=false;pages[id].cb.status(false);for(const p of Object.values(pages))if(p.up)p.cb.members(members())},
    seen:(who,of)=>pages[who].room.peers().find(p=>p.peer===of)?.presence.k,
    sent:(id,from=0)=>log.filter(m=>m.id===id&&m.t>from&&m.d.d&&'k' in m.d.d).length,now:()=>t}
}
const look='A'.repeat(624)
test('外觀碼只在加入和改變時送，例行快照不重送，收端不會掉外觀',async()=>{
  const w=await world({a:0,b:0});w.join('a');w.join('b')
  for(const id of ['a','b'])w.pages[id].room.presence({g:'m1',k:look+id,n:id})
  w.run(2000);const from=w.now();w.run(60000)
  assert.equal(w.sent('a',from),0);assert.ok(w.log.filter(m=>m.t>from&&m.id==='a'&&m.e==='f').length>=3)
  assert.equal(w.seen('b','a'),look+'a')
  w.pages.a.room.presence({k:'new'});w.run(1000);assert.equal(w.sent('a',from),1);assert.equal(w.seen('b','a'),'new')
})
test('晚加入、斷線重連、漏封包都補得回來',async()=>{
  const w=await world({a:0,b:0,c:0});w.join('a');w.join('b');w.pages.a.room.presence({k:look});w.run(40000)
  w.join('c');assert.equal(w.seen('c','a'),look)
  w.drop('b');w.pages.a.room.presence({k:'offline-change'});w.run(3000);w.join('b');assert.equal(w.seen('b','a'),'offline-change')
  w.pages.a.lose=(e,d)=>e==='p'&&d.d&&'k' in d.d
  w.pages.a.room.presence({k:'lost'});w.run(500);assert.notEqual(w.seen('b','a'),'lost');w.pages.a.lose=null
  w.run(20000);assert.equal(w.seen('b','a'),'lost');assert.equal(w.seen('c','a'),'lost')
})
test('漏掉換外觀那一則、下一則剛好是例行快照，也會要整份',async()=>{
  const w=await world({a:0,b:0});w.join('a');w.join('b');w.pages.a.room.presence({k:look});w.run(2000)
  w.pages.a.lose=e=>e==='p';w.pages.a.room.presence({k:'lost'})
  while(!w.log.some(m=>m.id==='a'&&m.d.o))w.run(50)
  w.pages.a.lose=null;w.run(3000);assert.equal(w.seen('b','a'),'lost')
})
test('房裡有舊版時照舊整份送，舊版看到的外觀不會變回預設',async()=>{
  const w=await world({a:0,old:1});w.join('a');w.join('old');w.pages.a.room.presence({k:look});w.run(50000)
  assert.ok(w.log.filter(m=>m.id==='a'&&m.e==='f').every(m=>!m.d.o));assert.equal(w.seen('old','a'),look)
})
