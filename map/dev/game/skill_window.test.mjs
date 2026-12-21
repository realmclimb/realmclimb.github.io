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
// 0.17：〈千羽迴信〉也登記解鎖條件（不限等級，只認專屬天賦球；分頁在 v2Setup 才加，專屬球驗收在 stats_v2_017.test.mjs）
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
test('五個分頁，正式版 15 招各出現一次，維持 v0.15 等級',()=>{
  const s = windowFor()
  assert.deepEqual(s.SK_UNLOCK,unlock)
  assert.deepEqual(s.SKW_TABS.map(t=>t[0]),['劍技','弓術','魔法','輔助','道具'])
  assert.deepEqual(s.SKW_TABS.flatMap(t=>t[1]||[]).sort(),Object.keys(levels).sort())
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
