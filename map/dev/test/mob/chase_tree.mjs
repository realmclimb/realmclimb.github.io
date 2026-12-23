// T121 灰狼繞樹重現。只讀取 navsim 的骨架量測和物種參數，地圖、植被與碰撞一律現建。
// node map/dev/test/mob/chase_tree.mjs [2a28326f]
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {loadWorld} from '../map/world.mjs'
import {loadMap,build,compile} from './navsim/world.mjs'

const map=fileURLToPath(new URL('../../../',import.meta.url))
const base=process.argv[2]
if(base)assert.match(base,/^[0-9a-f]{7,40}$/)
const html=base?execFileSync('git',['show',base+':map/index.html'],{cwd:map,encoding:'utf8',maxBuffer:2e6}):readFileSync(map+'index.html','utf8')
process.on('unhandledRejection',()=>{}) // 離線場景不載入畫面模組
const {caps,MOBS}=loadMap(new URL('./navsim/sites.json.gz',import.meta.url))
const {G,SL,COLS,CVG,rockGrid,WALK,PLAZA,WALKERS}=await loadWorld({map,html})
const level={caps,MOBS,G,SL,COLS,CVG,rockGrid,WALK,PLAZA,WALKERS}
const factory=compile(html)
const failures=[]
for(const steps of [40,120,400])for(const [x,y,dy=0] of [
  [256.56953716583996,259.9900316446973],
  [535.4304227826327,414.5827683688061],
  [261.92,220.65],
  [204.8503953343492,646.5820930253631,1.75],
]){
  const sim=build(factory,level,{steps})
  const m=sim.spawn('wolf',x-13,y+dy,Math.PI/2)
  Object.assign(sim.P,{X:x,Y:y,y:sim.gridH(x,y)})
  if(dy)assert.ok(sim.mobClipN(x-13,y,m,m.head)>0,'舊起點的樹幹位置或獸身尺寸改變')
  assert.equal(sim.mobClipN(m.X,m.Y,m,m.head),0)
  assert.ok(sim.wildCover(x,y,0,0,0,.35))
  const path=[[m.X,m.Y]]
  let attack=0,stall=0,clips=0,plans=0,last
  for(let i=1;i<=240;i++){
    sim.stepMobs(1/30)
    sim.navTick()
    if(last!==m.cb.route&&m.cb.route)plans++
    last=m.cb.route
    clips+=sim.mobClipN(m.X,m.Y,m,m.head)
    if(m.cb.st==='wind'){attack=i/30;break}
    for(let j=i-1;j>=0&&Math.hypot(m.X-path[j][0],m.Y-path[j][1])<.2;j--)
      stall=Math.max(stall,(i-j)/30)
    path.push([m.X,m.Y])
  }
  const row={x,y,dy,steps,attack,stall,clips,plans,move:m.cb.mv,end:[m.X,m.Y]}
  console.log(JSON.stringify(row))
  if(!attack||attack>8||stall>.8||clips||m.cb.mv!=='wolf_snap'||sim.chaseClear(m,m.X,m.Y,x,y))failures.push(row)
}
assert.deepEqual(failures,[])
process.exit(0)
