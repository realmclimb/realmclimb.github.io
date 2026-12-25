// 以含雙手持握標準的 v0.20 共用量尺讀回成品。
import {readFileSync} from 'node:fs'
const {judge,skillRows,report}=await import(new URL('arm_natural.mjs',process.argv[3]))
const data=JSON.parse(readFileSync(process.argv[2]))
for(const [name] of Object.entries(data.clips))for(const sex of 'mf'){
  const result=await judge(skillRows(name,sex,data),sex,60,process.argv[4]==='two')
  console.log(name,sex,report(result))
  if(result.some(r=>r.bad.length))process.exitCode=1
}
