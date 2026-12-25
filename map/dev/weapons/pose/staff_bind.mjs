// solver 用同一套原生截面和關節基準，避免用單手的範圍解雙手武器。
const {body,nativeTwo} = await import(new URL("arm_natural.mjs",process.argv[3]))
import { writeFileSync } from 'node:fs'
for(const sex of 'mf'){
  const {bind,idx,skinOf,rest,scale}=await body(sex)
  const {range}=await nativeTwo(sex)
  writeFileSync(process.argv[2]+'/staff_'+sex+'.json',JSON.stringify({bind,idx,skinOf,rest,scale,range}))
}
