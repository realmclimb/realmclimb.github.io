// PROFILE=1 node --expose-gc --import ./dev/game/skill_peak020.mjs dev/game/skill_perf020.mjs
// 測試專用。每格保留最慢單次呼叫的名稱與耗時，含子呼叫，不能疊加。
import { registerHooks } from 'node:module'
import {readFileSync} from 'node:fs'
let longest=0,label='',paint='',paintMs=0
globalThis.peak020=(name,fn)=>{
 const t=performance.now()
 try{return fn()}finally{
   const ms=performance.now()-t
   if(!name.includes('.')&&ms>paintMs){paint=name;paintMs=ms}
   if(ms>longest){longest=ms;label=name}
 }
}
globalThis.clearPeak020=()=>{longest=0;label='';paint='';paintMs=0}
globalThis.readPeak020=()=>({longest,label,paint,paintMs})
registerHooks({load(url,ctx,next){
 if(!/\/(skill_perf020|fx_staff)\.mjs$/.test(url))return next(url,ctx)
 let source=readFileSync(new URL(url),'utf8')
 if(url.endsWith('/fx_staff.mjs')){
   source=source.replace('!s.paint(brush,s,dt)','!peak020(s.paint.name,()=>s.paint(brush,s,dt))')
 }else{
   source=source.replace('const start=performance.now()', 'clearPeak020();const start=performance.now()')
     .replace('peaks.push({tier','peaks.push({...readPeak020(),tier')
   for(const part of ['w.C.tick(dt)','w.C.step(dt)','w.host.mixer().update(dt)','w.C.late()','r.show20.pose(now)','r.mix.update(dt)','r.show20?.draw(dt)','scene.updateMatrixWorld()']){
     if(!source.includes(part))throw Error(part)
     source=source.replace(part,'peak020('+JSON.stringify(part)+',()=>'+part+')')
   }
 }
 return {format:'module',source,shortCircuit:true}
}})
