import fs from 'node:fs'
import {deserialize} from 'node:v8'
import {loadMap,build,compile,rng} from './map/dev/test/mob/navsim/world.mjs'
import {marshCombat} from './map/dev/game/marsh_motion.mjs'
const {caps,MOBS}=loadMap('map/dev/test/mob/navsim/sites.json.gz')
export const level={...deserialize(fs.readFileSync('level')),caps,MOBS}
export const page=fs.readFileSync('map/index.html','utf8')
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
