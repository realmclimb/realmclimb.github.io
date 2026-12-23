import {loadWorld} from '../../map/world.mjs'
import {serialize} from 'node:v8'
import fs from 'node:fs'
const w=await loadWorld({map:process.cwd()+'/map'})
const {G,SL,COLS,CVG,rockGrid,WALK,PLAZA,WALKERS,SPEC,TREES}=w
const plain=a=>a.map(o=>Object.fromEntries(Object.entries(o).filter(([k,v])=>typeof v==='number'||typeof v==='boolean')))
fs.writeFileSync(process.argv[2],serialize({G,SL,COLS,CVG,rockGrid,WALK:plain(WALK),PLAZA:plain(PLAZA),WALKERS:WALKERS.map(({X,Y,y})=>({X,Y,y})),SPEC:plain(Object.values(SPEC)),K:Object.keys(SPEC)}))
process.exit()
