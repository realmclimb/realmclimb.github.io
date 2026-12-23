import fs from 'node:fs'
import {deserialize} from 'node:v8'
import {loadMap,build,compile,rng} from '../navsim/world.mjs'
import {marshCombat} from '../../../game/marsh_motion.mjs'
const {caps,MOBS}=loadMap('map/dev/test/mob/navsim/sites.json.gz')
export const level={...deserialize(fs.readFileSync(process.argv[2])),caps,MOBS}
import {execFileSync} from 'node:child_process'
// 三版共用地形與玩家。只在記憶體替換戰鬥區段。
const v=Number(process.argv[3])
const base=execFileSync('git',['show',(v===0?'9b0e35bc':'b9e1b24f')+':map/index.html'],{encoding:'utf8',maxBuffer:16<<20})
const region=/\/\/ ===== COMBAT BEGIN =====[\s\S]*?\/\/ ===== COMBAT END =====/
if(!region.test(base))throw Error('找不到戰鬥區段')
const page=v===2?base.replace(region,()=>fs.readFileSync('map/dev/combat/combat.js','utf8').trim()):base
export const make=compile(page)
export function setup(real){let W=build(make,level,{steps:120,real});return W}
export function spawn(W,sp,x,y,h,z){
 let m=W.spawn(sp,x,y,h)
 m.y=z
 if(sp==='marsh'){
 m.marsh={advance(){},combat:marshCombat({},m.cb)};m.cb.moves=m.marsh.combat.moves;m.cover=make.marshCover
 }
 if(sp==='deer')m.cb.hp=m.cb.max*.48
 return m
}
export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
export {rng}
