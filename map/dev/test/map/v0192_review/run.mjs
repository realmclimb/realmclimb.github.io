import {loadWorld} from './map/dev/test/audit/probe.mjs'
process.on('unhandledRejection',()=>{})
const w=await loadWorld({map:process.cwd()+'/map'})
const {scene,A17PH,THREE:T,PLACE,P,tryMove,gridH,walkTop}=w
console.log('top',A17PH.top,'fallback',A17PH.gate.map(o=>+o.visible),w.notes.filter(n=>/gate|WG_|FL5|HU1/.test(n)).slice(0,8))
console.log(PLACE.filter(p=>['HU1','FL5'].includes(p.k)).map(p=>[p.k,p.X,p.Y,p.a,p.g.visible]))
scene.updateMatrixWorld(true)
scene.traverse(o=>{if(o.name.startsWith('WG_'))console.log(o.name,o.count,o.geometry.index?.count/3)})
try{await import('./'+(process.argv[2]||'test')+'.mjs').then(m=>m.go(w))}catch(e){throw e}
process.exit()
