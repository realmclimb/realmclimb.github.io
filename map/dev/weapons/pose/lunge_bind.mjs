// solver 用同一套原生截面和關節基準，避免用單手的範圍解雙手武器。
import { body, nativeTwo } from '../../test/hero/arm_natural.mjs'
import { writeFileSync } from 'node:fs'
for(const sex of 'mf'){
  const {bind,idx,skinOf,rest,scale}=await body(sex)
  const {range}=await nativeTwo(sex)
  writeFileSync(process.argv[2]+'/lunge_'+sex+'.json',JSON.stringify({bind,idx,skinOf,rest,scale,range}))
}
