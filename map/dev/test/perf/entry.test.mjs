import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { modelCache } from '../../render/model_cache.mjs'

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8')
const html = read('index.html')
const section = (a,b) => html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)))

test('進場描述包與逐檔內容、版本章相符，舊包或缺檔時退回原路徑', async () => {
  const versions = JSON.parse(read('dev/render/model_versions.json'))
  const entries = JSON.parse(read('dev/render/entry_models.json'))
  const cache = await modelCache(versions)
  const paths = new Set()
  for(const key of ['ACT_MODELS','TOWN_MODELS']){
    const group = section('const '+key+'=[',']')
    for(const [,name] of group.matchAll(/'(\w+)'/g))paths.add('m/'+name+'.json')
  }
  assert.ok(paths.size >= 120)
  for(const path of paths){
    const src = read(path)
    assert.equal(cache.entryText(entries,path),src,path)
    assert.equal(versions[path],createHash('sha256').update(src).digest('hex').slice(0,16))
    assert.equal(cache.entryText(null,path),null)
    assert.equal(cache.entryText({old:src},path),null)
  }
  for(const path of ['cc/cc.js','dev/render/entry_models.json']){
    const hash=createHash('sha256').update(read(path)).digest('hex').slice(0,10)
    assert.ok(html.includes(path+'?v='+hash))
  }
})

test('新增木花箱後重算近景，遠景依目前位置補完，預載和正式放置共用同一筆',async()=>{
  const source=section('function siteDistance(', 'let entryModels=')
  const plans=new Map(),headers=new Map(),P={X:0,Y:0},cache=new Map(),order=[]
  const mdl=n=>{
    if(!cache.has(n)){ order.push(n);cache.set(n,Promise.resolve(n)) }
    return cache.get(n)
  }
  const [prime,start]=new Function('plans','headers','P','mdl','CCMODE',source+';return [primeBuildings,streamBuildings]')(plans,headers,P,mdl,false)
  function add(n,x){
    const stream={n,sites:[[x,0]],slots:[],useMid:true}
    plans.set(n,Promise.resolve({stream}))
    return stream
  }
  add('P34',100)
  add('P2',30)
  add('P1',15)
  add('P3',200)
  add('P4',400)
  await prime()
  assert.deepEqual(order,['P1','P2'])
  const planter=(await plans.get('P34')).stream
  planter.sites.push([10,0])
  const finish=await start(()=>{})
  assert.equal(planter.tpl,'P34')
  assert.deepEqual(order,['P1','P2','P34'])
  P.X=395
  await finish()
  assert.deepEqual(order,['P1','P2','P34','P4','P3'])
  assert.equal(plans.size,0)
})

test('計算河床及沙岸時，候選河涵蓋每個格點的完整影響範圍',()=>{
  const source=section('const SS=(a,b,x)', 'const E=(X,Y,h=')+
    section('const CLIFF=[','const REG=[')+section('const RIV=[','const LAMPS=')+
    section('const STELE=[','// ===================== 網格')
  const full=section('function H(X,Y)','function gridGuess(')
    .replace('function H(', 'function original(')
    .replace('banksAt(X,Y)','RIV')
    .replace('if(Y>600&&Y<905)','')
  const {H,original}=new Function(source+full+';return {H,original}')()
  for(let x=0;x<=1200;x+=2.5)for(let y=0;y<=1100;y+=2.5){
    const before=original(x,y),after=H(x,y)
    if(before!==after)assert.equal(after,before,[x,y].join(','))
  }
})

test('揭幕後才啟動首曲，等待音訊就緒和創角完成，交接一次',()=>{
  const source=html.split('\n').find(line=>line.includes('RCA.startMusic(fadeTitleMusic)'))
  const calls=[],window={},title=()=>{},RCA={ready:false,startMusic:f=>calls.push(f)}
  let tick,hidden=true,creating=true
  const document={getElementById:id=>id==='load'?{classList:{contains:k=>k==='out'&&!hidden}}:null,
    body:{classList:{contains:k=>k==='ccm'&&creating}}}
  new Function('RCA','document','window','setInterval','clearInterval','fadeTitleMusic',source)(
    RCA,document,window,fn=>tick=fn,id=>{assert.equal(id,tick);tick=null},title)
  tick()
  RCA.ready=true
  tick()
  hidden=false
  tick()
  assert.deepEqual(calls,[])
  creating=false
  tick()
  assert.equal(tick,null)
  assert.equal(window.RC_INGAME_MUSIC,true)
  assert.deepEqual(calls,[title])
  assert.doesNotMatch(html,/\bpreloadMusic\(/)
})

test('西門到郵局沿途 12 個 NPC 先到，攤販兩個站位共用同一批，碼頭留給後續', () => {
  const route = new Function(
    section('const HOME0=', ';')+';'+section('const NPCS=[','];')+'];'+
    section('function onMailRoute(', 'function siteDistance(')+
    'const firstTrip=true;'+section('const routeNames=new Set',' if(firstTrip){')+
    ';return NPCS.filter(routeNPC).map(([n])=>n).sort()'
  )()
  assert.deepEqual(route,['elaine','lumi','gavin','kyle','mira','selene','fishv','ropev','vegv','fishv','ropev','vegv'].sort())
})

test('郵路前方小物超出鏡頭半徑也在首批，共用遠近級，非沿線物件解鎖後才取', async()=>{
  const source=section('function siteDistance(', 'let entryModels=')
  const order=[], P={X:0,Y:0}
  const plans=new Map(['P2','P3'].map((n,i)=>[n,Promise.resolve({stream:{n,sites:[[100,i*50]],slots:[],useMid:true}})]))
  const stream=new Function('plans','headers','P','mdl','CCMODE',source+';return streamBuildings')(
    plans,new Map(),P,async n=>{order.push(n);return n},true)
  const later=await stream(()=>{},()=>{},(x,y)=>y===0)
  assert.deepEqual(order,['P2'])
  await later()
  assert.deepEqual(order,['P2','P3'])
})

test('創角先等橋與近景。進場前仍須等郵局人物、沿路建物，缺預取時回到完整等待',async()=>{
  const load=new Function('firstTrip','ENTRY_NEAR','MREG','buildings','previewBridge','mail','shown','entryWest',
    'return (async()=>{'+section(' const early=',' await Promise.all([towerReady,bridgeReady]);')+
    'shown();'+section(' let mailDone=!mail',' const prepared=')+
    'return {scenery,routeReady,done:()=>mailDone}})()')
  for(const preloaded of [true,false])for(const fresh of [true,false]){
    let bridge,finish,shown=false,later=0
    const near=new Promise(ok=>bridge=ok),all=new Promise(ok=>finish=ok)
    const result=load(fresh,['A'],preloaded?{A:Promise.resolve()}: {},all,near,fresh?Promise.resolve():null,()=>{shown=true},()=>true)
    const tick=()=>new Promise(ok=>setImmediate(ok))
    await tick()
    assert.equal(shown,false)
    bridge()
    await tick()
    assert.equal(shown,preloaded)
    if(preloaded)assert.equal((await result).done(),false)
    finish(()=>later++)
    const stage=await result
    await stage.routeReady
    assert.equal(stage.done(),true)
    assert.equal(later,0)
    await stage.scenery()
    assert.equal(later,1)
  }
})

test('新角一開始就登記橋、植被與九款人物的實際二進位檔，續玩不登記',()=>{
  const load=new Function('firstTrip','arrivalMeter',
    section('const HOME0=', ';')+';'+section('const NPCS=[','];')+'];'+
    'const firstFiles=new Set(),firstRefs=new Map();'+section('function requireEntry(', 'let LOWTEX=')+
    section('function onMailRoute(', 'function siteDistance(')+';planMail()')
  const files=new Set(),meter={include:p=>files.add(p)}
  load(false,meter)
  assert.equal(files.size,0)
  load(true,meter)
  assert.equal(files.size,9+3+20)
  for(const file of files){
    const doc=JSON.parse(read(file.replace(/\.bin$/,'.json')))
    assert.ok(doc.buffers.some(b=>b.uri===file.split('/').pop()),file)
  }
})

test('創角用同份進度，含快取。下載結束仍等場景組裝後才顯示完成',()=>{
  const label={},bar={},box={hidden:true,firstElementChild:label,querySelector:()=>bar}
  const update=new Function('ccEl','arrivalMeter','prepared','clearInterval',
    section(' let worldTimer',' finishArrival=async')+';return creatorProgress')
  let done=false,stopped=false
  const snap={total:1e7,downloaded:2e6,cached:1e6,percent:30}
  const tick=update(()=>box,{snapshot:()=>snap},()=>done,()=>{stopped=true})
  tick()
  assert.equal(box.hidden,false)
  assert.match(label.textContent,/30%.*3\.0 MB/)
  snap.percent=100
  tick()
  assert.equal(bar.value,99)
  assert.equal(stopped,false)
  done=true
  tick()
  assert.equal(bar.value,100)
  assert.equal(stopped,true)
})
