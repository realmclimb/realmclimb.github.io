// node map/dev/test/map/placement.mjs f1fd6c00
// 兩版都用本工作樹的模型。比較原始抽樣序列、存活實例的順序與碰撞，不比接合分支調整的海拔和傾角。
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadWorld } from './world.mjs'
import * as contact from '../../animation/mob_surface.mjs'

const map = fileURLToPath(new URL('../../../', import.meta.url))
const base = process.argv[2] || 'f1fd6c00'
assert.match(base, /^[0-9a-f]{7,40}$/)
process.on('unhandledRejection', () => {}) // 離線場景不載入的模組
const unique = grid => new Set([...grid.values()].flat())
const xy = o => o.x.toFixed(6) + ',' + o.y.toFixed(6)
const shape = e => [e.t,e.s,e.r,e.u].join(',')
async function sample(source, current) {
  const draws = [], narrow=[]
  // 記下亂數流名稱與每次抽出的整數，不以最後一個 seed 代替全序列。
  const html = source.replace(/return (seed|sd|s2|s3)\/2147483647/g, (_, k) =>
    `globalThis.tracePlacement('${k}',${k});return ${k}/2147483647`)
  globalThis.tracePlacement = (name, n) => draws.push(name,n)
  const w = await loadWorld({map,html})
  assert.ok(draws.length > 200000)
  const cols = [...unique(w.COLS)]
  const rocks = []
  for (const {im} of w.rockLevels) {
    const set = w.scenerySets.find(s => s.im === im)
    assert.equal(set.src.length,16*set.balls.length)
    assert.equal(im.count,set.balls.length)
    for (let i=0; i<im.count; i++) {
      const p = set.balls[i].center
      const x = p.x+600, y = 550-p.z
      assert.ok(Math.hypot(set.src[i*16+12]-p.x,set.src[i*16+14]-p.z)<.0001)
      rocks.push(xy({x,y}))
    }
  }
  assert.deepEqual(new Set(rocks),new Set([...unique(w.rockGrid)].map(xy)))
  if (current) {
    const trees = new Set(cols.filter(c=>c.tree).map(xy))
    for (const e of w.TREES) assert.ok(trees.has(xy(e)),xy(e))
    assert.equal(trees.size,w.TREES.length+1) // 另有舊郵筒旁的單株 S1W
    const plants = unique(w.CVG)
    assert.equal(plants.size,w.COVER.length)
    for (const e of w.COVER) assert.ok(plants.has(e))
    const mail = w.FOOT.filter(f=>f.asset==='A31')
    assert.equal(mail.length,4)
    for (const {X,Y} of mail) assert.ok(cols.some(c=>c.circle&&c.x===X&&c.y===Y&&c.r===.5))
    w.prepare(contact)
    let zones = 0
    for (const [sp,X,Y,,r] of w.SPAWN) {
      if (!['wolf,200,650','deer,360,460','porc,480,650'].includes([sp,X,Y].join(','))) continue
      zones++
      const m={sp,spec:w.SPEC[sp],X,Y,cover:true}
      let free=0
      for(let x=X-r;x<=X+r;x++)for(let y=Y-r;y<=Y+r;y++){
        if((x-X)**2+(y-Y)**2>r*r)continue
        const h=w.walkTop(x,y,99)
        if(w.blocked(x,y,h,true))continue
        if(![0,1,2,3].some(i=>w.mobFree(x,y,m,i*Math.PI/4,h)))narrow.push([sp,x,y])
        free++
      }
      assert.ok(free>.8*Math.PI*r*r)
      console.log(sp,X,Y,'可站格',free)
    }
    assert.equal(zones,3)
  }
  return {draws,rocks,narrow,spawn:w.SPAWN,main:w.MAIN,trees:w.TREES.map(e=>[shape(e),e.x,e.y]),
    cover:w.COVER.map(e=>shape(e)+','+xy(e)),circles:cols.filter(c=>c.circle).map(xy)}
}
function subset(before,after) {
  let i=0
  for(const id of after){
    i=before.indexOf(id,i)
    assert.ok(i>=0,'新增或亂序 '+id)
    i++
  }
}
const old=await sample(execFileSync('git',['show',base+':map/index.html'],{cwd:map,encoding:'utf8',maxBuffer:1e7}),false)
const now=await sample(readFileSync(map+'index.html','utf8'),true)
assert.equal(old.draws.length,now.draws.length)
for(let i=0;i<old.draws.length;i++)assert.equal(old.draws[i],now.draws[i],'亂數 '+i)
assert.deepEqual(now.spawn,old.spawn)
assert.deepEqual(now.main,old.main)
subset(old.rocks,now.rocks)
subset(old.cover,now.cover)
subset(old.trees.map(a=>a[0]),now.trees.map(a=>a[0]))
const positions=new Map(old.trees.map(([key,x,y])=>[key,[x,y]]))
let moved=0
for(const [key,x,y] of now.trees){
  const [a,b]=positions.get(key)
  if(x===a&&y===b)continue
  const original=Math.hypot(a-200,b-650)<39||Math.hypot(a-480,b-650)<24
  const added=Math.hypot(a-144.5452,b-720.7079)<.001||Math.hypot(a-446.9678,b-469.1358)<.001
  assert.ok((original||added)&&Math.hypot(x-a,y-b)<=(added?2.001:4.501))
  moved++
}
if(base==='2a28326f'){
  assert.deepEqual(now.cover,old.cover)
  assert.equal(now.trees.length,old.trees.length)
  assert.equal(moved,3)
  assert.deepEqual(old.rocks.filter(id=>!now.rocks.includes(id)),['395.300000,220.600000'])
  for(const [a,b] of [['374.650000,300.050000','372.000000,295.000000'],
    ['373.930000,300.230000','370.000000,298.000000'],['372.430000,301.680000','369.000000,301.000000']]){
    assert.ok(old.circles.includes(a)&&!now.circles.includes(a)&&now.circles.includes(b))
  }
}
const kept=new Set(now.rocks), oldCircles=new Set(old.circles), newCircles=new Set(now.circles)
for(const id of old.rocks)assert.equal(newCircles.has(id),kept.has(id)&&oldCircles.has(id),id)
console.log('亂數',now.draws.length/2,'移樹',moved,'保留樹、散石、地被',now.trees.length,now.rocks.length,now.cover.length)
// 最後才判定四軸窄點，單一領地失敗也要跑完亂數、出生點、模型與碰撞比對。
assert.deepEqual(now.narrow,[],'三區仍有四軸窄點 '+JSON.stringify(now.narrow))
process.exit(0)
