import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as core from './act_stats.mjs'
import { bonuses } from './cosmetics.mjs'

// 使用實際注入的資料表與判斷函式，讓未來調整解鎖等級、分頁或配點時能抓到差異。
const src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
function section(from, to) {
  const i = src.indexOf(from), j = src.indexOf(to, i)
  assert.ok(i >= 0 && i < j)
  return src.slice(i, j)
}
const levels = {cleave:1,dash:2,quake:3,flurry:4,pierce:5,kick:6,judge:7,reap:8,wall:3,heal:4,blade:5,fire:6,warcry:7,blink:8,missile:9}
// 0.17：〈千羽迴信〉也登記解鎖條件（不限等級，只認專屬天賦球；專屬球驗收在 stats_v2_017.test.mjs）
const unlock = {...levels,thousand_cranes:1}
const all = {head:'ferry_hat',back:'mail_bag',waist:'tide_lamp'}
function windowFor(search='', save=()=>true) {
  const g = {core,st:{str:9,agi:9,end:12,acc:13,int:5,luk:5},orb:5,sk:[],lv:5}
  const run = new Function('GROW','SK','location','window','growSave','toast',[
    section('let wearBonus=', 'function growApply('),
    section('const SK_UNLOCK=', 'function trySkill(').split('\n').slice(0,2).join('\n'),
    section('const SKW2=', 'function refreshLearning('),
    'return {SK_UNLOCK,SKW_TABS,SKW2_PLAN,skillRequirement,skillEligible,skillConditions,learnSkill,growStats,wear:b=>wearBonus=b}'
  ].join('\n'))
  const win = {RCMP:{writable:true}}
  return {...run(g,levels,{search},win,save,()=>{}),g,win}
}
test('五個分頁，獨特登記千羽，依學習狀態顯示，維持 v0.15 等級',()=>{
  const s = windowFor()
  assert.deepEqual(s.SK_UNLOCK,unlock)
  assert.deepEqual(s.SKW_TABS.map(t=>t[0]),['劍技','弓術','魔法','輔助','獨特'])
  assert.deepEqual(s.SKW_TABS.flatMap(t=>t[1]||[]).sort(),Object.keys(unlock).sort())
  assert.deepEqual(s.SKW_TABS[1][1],[])
  for(const [k,lv] of Object.entries(levels))assert.equal(s.skillRequirement(k).lv,lv)
})
test('正式 15 招只檢查等級與球，能力未配點也能學',()=>{
  for(const [k,lv] of Object.entries(levels)){
    const s=windowFor()
    Object.assign(s.g,{lv:lv-1,orb:1,st:{str:5,agi:5,end:5,acc:5,luk:5,int:5}})
    assert.deepEqual(s.skillRequirement(k),{lv,req:{}})
    if(lv>1)assert.equal(s.learnSkill(k),false)
    s.g.lv=lv
    assert.equal(s.learnSkill(k),true,k)
    assert.equal(s.g.orb,0)
    assert.deepEqual(s.g.sk,[k])
  }
})
test('示範只讀、失敗回復、唯讀分頁與未實裝招式不扣球',()=>{
  for(const [search,mode] of [['?skw=v2','demo'],['','readonly'],['','fitting'],['','fail']]){
    let writes=0
    const s=windowFor(search,()=>{writes++;return false})
    s.wear(bonuses(all))
    s.win.RCMP.writable=mode!=='readonly'
    s.win.__inv={INV:{cosmeticDemo:mode==='fitting'}}
    assert.equal(s.skillEligible(s.skillRequirement('cleave'),s.growStats()),true)
    assert.equal(s.learnSkill('cleave'),false)
    assert.equal(s.learnSkill('triple'),false)
    assert.equal(s.g.orb,5)
    assert.deepEqual(s.g.sk,[])
    assert.equal(writes,mode==='fail'?1:0)
  }
})
test('新角 Lv.1 直接學重斬，穿戴無法跳級或免球',()=>{
  const s=windowFor()
  Object.assign(s.g,{lv:1,orb:1,st:{str:5,agi:5,end:5,acc:5,luk:5,int:5}})
  assert.equal(s.learnSkill('cleave'),true)
  s.wear(bonuses(all))
  s.g.orb=1
  assert.equal(s.learnSkill('cleave'),false)
  assert.equal(s.learnSkill('dash'),false)
  assert.equal(s.g.orb,1)
  s.g.lv=2
  s.g.orb=0
  assert.equal(s.learnSkill('dash'),false)
})

test('千羽只在獨特顯示，殘留快捷格學會後才可用', async () => {
  const { SENBA_ID: id, SENBA_SKILL } = await import('./senba.mjs')
  for (const search of ['', '?skw=v2']) {
    const skw = { hidden:false, querySelector:()=>({}), querySelectorAll:()=>[] }
    const GROW = { sk:[], lv:10, orb:3, core }
    const HB = [{ t:'sk', id }]
    const env = { GROW, HB, skw, location:{search}, window:{}, hbPick:null, growStats:()=>({}),
      SK:{ [id]:SENBA_SKILL, cleave:{name:'重斬'}, fire:{name:'測試密技',source:'hidden'} },
      skIc:()=>'', skwDesc:k=>k, hbName:q=>env.SK[q.id].name, hbIcon:()=>'', skwToggle(){} }
    const ui = Function(...Object.keys(env), [
      'let WS=null,LO=null;const handKind=()=>"sw",swapEdit=()=>{}',
      section('const SK_UNLOCK=', 'function trySkill(').split('\n').slice(0,2).join('\n'),
      section('const SKW2=', 'function refreshLearning('),
      section('function undiscovered(', 'function hbRender('),
      section('function skwRender(', "addEventListener('rc:open-skills'"),
      'let skwTab=0; return {render(i){skwTab=i;legacySkillPreview();return skw.innerHTML},slot:()=>hbSlot(HB[0],0),tabs:SKW_TABS}'
    ].join('\n'))(...Object.values(env))
    const tabs = () => ui.tabs.map((_,i)=>ui.render(i))
    assert.match(ui.render(0), /重斬/)
    assert.doesNotMatch(tabs().slice(0,4).join('')+ui.slot(), /千羽|唯一|測試密技|thousand_cranes|專屬天賦球|道具/)
    assert.match(ui.render(4),/需要專屬獨特天賦球/)
    assert.doesNotMatch(ui.render(4),/Lv\.|每升|任務|唯一|對應天賦球/)
    assert.match(ui.slot(), /sk empty/)
    assert.equal(HB[0].id,id)
    GROW.sk.push(id)
    assert.match(ui.render(4), /row got.*千羽迴信.*快捷列下排第 1 格/)
    assert.doesNotMatch(tabs().slice(0,4).join(''), /千羽迴信/)
    assert.match(ui.slot(), /data-k="thousand_cranes" title="千羽迴信"/)
  }
})
