// Run from map/ with node dev/tools/abut20/source.mjs > /tmp/abut.json
import {Shape,relief,abutment,rampway} from '../../render/bridge_base.mjs'
import {readFileSync} from 'node:fs'
const bump=relief(readFileSync('dev/render/bridge_stone.bin'),256,130)
const h=4.563540229797352, rise=(6.7644111442565915-h)/66
// Bank grid sampled in the client, 2.5 m spacing.
const bank=[[5.101936340332031, 4.461909770965576, 2.6545722484588623, 0.3406547009944916, -1.6055489778518677], [4.87354040145874, 4.403540134429932, 2.8555970191955566, 0.545684278011322, -1.467199444770813], [4.87354040145874, 4.403540134429932, 3.054603338241577, 0.7587957382202148, -1.3161461353302002], [4.87354040145874, 4.403540134429932, 3.249213933944702, 0.9750828146934509, -1.154989242553711], [4.87354040145874, 4.403540134429932, 3.4369707107543945, 1.188447117805481, -0.988078236579895], [4.87354040145874, 4.403540134429932, 3.6156468391418457, 1.3926582336425781, -0.820812463760376]]
function ground(x,y){
 const a=(x-622.5)/2.5,b=(y-255)/2.5,i=Math.floor(a),j=Math.floor(b)
 const row=r=>bank[r][i]+(a-i)*(bank[r][i+1]-bank[r][i])
 return row(j)+(b-j)*(row(j+1)-row(j))
}
const base={at:[626,262],ground,step:.16}
const e={...base,dir:[1,0],len:3,half:3.85,top:s=>h-.48+Math.max(0,s)*rise}
const ramp={...base,dir:[-1,0],len:2,half:3.5,top:()=>h}
const S=new Shape(),faces=[]
let start=0
const tri=S.tri.bind(S)
S.tri=(a,b,c)=>{
 if(S.n>start){
  faces.push(S.pos.slice(3*start))
  start=S.n
 }
 tri(a,b,c)
}
abutment(S,bump,e)
rampway(S,bump,ramp)
const grids=faces.map((v,k)=>{
 const n=[49,24,24,49,49,49,49,14,14,7][k]
 if(v.length%(3*n))throw Error('grid '+k)
 return Array.from({length:v.length/(3*n)},(_,j)=>Array.from({length:n},(_,i)=>{
  const [x,z,y]=v.slice((j*n+i)*3,(j*n+i)*3+3)
  return [x-26,288-y,z-h]
 }))
})
const coarse=new Shape()
abutment(coarse,bump,{...e,step:.6})
rampway(coarse,bump,{...ramp,step:.6})
console.error(grids.map(g=>g.length),S.idx.length/3,coarse.idx.length/3)
console.log(JSON.stringify(grids))
