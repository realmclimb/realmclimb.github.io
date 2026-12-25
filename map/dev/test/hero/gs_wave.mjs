// 僅讀獨立片段，合併時不需修改共用技能庫。
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {judge,skillRows,report} from './arm_natural.mjs'
import {startCast,clipTime} from '../../game/skill_rules.mjs'

const read=p=>JSON.parse(readFileSync(new URL('../../../c/'+p+'.json',import.meta.url)))
const data=read('gs_wave')
assert.deepEqual(data.parts,read('skill020').parts)
assert.deepEqual(Object.keys(data.clips),['GS_WAVE'])
assert.equal(data.fps,60)
for(const atkSpeed of [.7,1,1.5,2]){
  const c=startCast('gsWave',{d:{atkSpeed},me:{X:0,Y:0,head:0}})
  assert.deepEqual([c.S.charge,c.S.at,c.S.cast],[1,1.1,1.45])
  for(let i=0;i<=60;i++){
    c.t=i/60
    assert.equal(clipTime(c),c.t)
  }
  c.t=c.time.at
  assert.ok(Math.abs(clipTime(c)*60-66)<1e-6)
}
for(const sex of 'mf'){
  const clip=data.clips.GS_WAVE[sex]
  assert.equal(clip.dur,1.45)
  assert.equal(clip.hips.length,88*3)
  for(const a of [clip.hips,...clip.rot]){
    assert.ok(a.every(Number.isSafeInteger))
    assert.deepEqual(a.slice(0,a.length/88),a.slice(-a.length/88))
  }
  const checks=await judge(skillRows('GS_WAVE',sex,data),sex,60,true)
  assert.ok(checks.every(x=>!x.bad.length),report(checks))
  console.log(sex,checks.length,'項自然度通過')
}
