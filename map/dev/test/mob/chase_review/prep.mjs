import {loadWorld} from './map/dev/test/map/world.mjs'
import {serialize} from 'node:v8'
import fs from 'node:fs'
process.on('unhandledRejection',()=>{})
const w=await loadWorld({map:process.cwd()+'/map'})
const {G,SL,COLS,CVG,rockGrid,WALK,PLAZA,WALKERS,SPEC,TREES}=w
console.log(JSON.stringify(w.FOOT.filter(a=>['A18','W3','W1','W2','P25a'].includes(a.asset)).map(a=>[a.asset,a.X,a.Y])))
console.log('deck',JSON.stringify(WALK.filter(o=>o.hl>4&&o.x>680&&o.x<860&&o.y>500&&o.y<675).map(o=>[o.x,o.y,o.hl,o.hw,o.c,o.s,o.ta,o.tb])))
console.log('spec',Object.keys(SPEC).map(k=>[k,SPEC[k].len,SPEC[k].v,SPEC[k].r]))
console.log('tree',TREES.filter(t=>t.x>250&&t.x<330&&t.y>315&&t.y<335).slice(0,8))
const plain=a=>a.map(o=>Object.fromEntries(Object.entries(o).filter(([k,v])=>typeof v==='number'||typeof v==='boolean')))
fs.writeFileSync('level',serialize({G,SL,COLS,CVG,rockGrid,WALK:plain(WALK),PLAZA:plain(PLAZA),WALKERS:WALKERS.map(({X,Y,y})=>({X,Y,y})),SPEC:plain(Object.values(SPEC)),K:Object.keys(SPEC)}))
process.exit()
