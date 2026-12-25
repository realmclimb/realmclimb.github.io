import {judge,skillRows,report} from '../../test/hero/arm_natural.mjs'
import fs from 'node:fs'
for(let f of process.argv.slice(2)){
let j=JSON.parse(fs.readFileSync(f));let n=Object.keys(j.clips)[0]
for(let s of 'mf'){let l=await judge(skillRows(n,s,j),s,60,false);const bad=l.filter(k=>k.bad.length); console.log(n,s,l.length,report(bad)); if(bad.length)process.exitCode=1}
}
