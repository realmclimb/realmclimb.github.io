import fs from 'node:fs'
import {buildValley} from './map/dev/render/cliff.mjs'
export async function go(w){
let {THREE:T,scene,gridH,walkTop,waterAt,BRM,CWSEG,BWSEG,G}=w,write=(p,o)=>fs.writeFileSync(p,JSON.stringify(o,(k,v)=>k=='ph'?undefined:v))
let cols=[...new Set([...w.COLS.values()].flat())].filter(c=>c.l&&!c.mesh&&!c.tree)
console.log('cols',cols.length,cols.slice(0,1),BRM.map(o=>o.segs.length),w.notes.filter(x=>/fail|ok/.test(x)).slice(-8))
write('level.json',{cols,CWSEG,BWSEG,WALK:w.WALK.map(({x,y,c,s,hl,hw,pad,ta,tb})=>({x,y,c,s,hl,hw,pad,ta,tb})),top:w.A17PH.top,bases:[-1,1].map(i=>w.gateRamp(i,w.A17PH.top).base),RIV:w.RIV})
fs.writeFileSync('G.bin',Buffer.from(G.buffer))
let list=[],gids=new Map()
function add(name,g,m){if(!gids.has(g)){let k=gids.size;gids.set(g,k);let a=g.attributes.position.array,idx=g.index?.array||a.map((_,i)=>i).slice(0,a.length/3),b=new Float32Array(idx.length*3);for(let i=0;i<idx.length;i++)for(let j=0;j<3;j++)b[i*3+j]=a[idx[i]*3+j];fs.writeFileSync(k+'.geo',Buffer.from(b.buffer))}list.push([name,gids.get(g),m.elements])}
scene.traverse(o=>{if(!o.isMesh)return;let p=o,n=o.name;while(p){if(p.userData.asset)n=p.userData.asset;p=p.parent}
if(o.name.startsWith('WG_')){for(let i=0;i<o.count;i++){let m=new T.Matrix4();o.getMatrixAt(i,m);add(o.name,o.geometry,m)}}else if(/^(HU1|P16|A47|FL5|L6[PGDE])$/.test(n))add(n,o.geometry,o.matrixWorld)})
for(let {segs,ims} of BRM){let o=ims[0];for(let s of segs)add(o.name,o.geometry,s.M.clone().multiply(o.userData.loc))}
write('list.json',list)
let models=[];let v=await buildValley(T,scene,w.camera,w,async name=>{let a=w.s1Geo(await w.mdl(name),new T.Matrix4());models.push(a);return a})
for(let s of v.slots)add('VAL',models[0].g,s.mirror?s.matrix.clone().scale(new T.Vector3(-1,1,1)):s.matrix)
write('list.json',list);console.log('valley',v.slots.length)
await import('./water.mjs').then(m=>m.go(w))
}
