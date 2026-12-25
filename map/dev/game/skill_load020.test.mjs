import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as M from './skill_cast020.mjs'
import {skillPacks} from './skill_load020.mjs'
const urls=Object.fromEntries(['bo','tw','gs','st'].map(k=>[k,new URL('../../c/cast_'+k+'.json',import.meta.url)]))
test('空手及單手劍不讀技能包，換手與遠端同時需要只取一次',async()=>{
 const calls=[]
 const {data,request}=skillPacks(M,u=>{calls.push(u);return JSON.parse(readFileSync(u))},urls)
 await Promise.all(['sw','','sh',undefined].map(request))
 assert.equal(calls.length,0)
 await Promise.all(['bo','bo','gs'].map(request))
 assert.equal(calls.length,2)
 assert.equal(Object.keys(data.clips).length,15)
 await Promise.all(['tw','st','bo'].map(request))
 assert.equal(calls.length,4)
 assert.deepEqual(Object.keys(data.clips).sort(),Object.values(M.READY).map(s=>s.clip).sort())
 for(const k of Object.keys(data.clips))for(const sex of 'mf')assert.ok(data.clips[k][sex].hips.length)
})
test('殘缺檔不污染播放資料，下次可重試',async()=>{
 let n=0
 const {data,request}=skillPacks(M,u=>{let a=JSON.parse(readFileSync(u));if(!n++)a.pop();return a},urls)
 await assert.rejects(request('bo'))
 assert.deepEqual(data.clips,{})
 await request('bo')
 assert.equal(Object.keys(data.clips).length,8)
})
