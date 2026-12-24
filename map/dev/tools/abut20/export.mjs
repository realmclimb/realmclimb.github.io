// node dev/tools/abut20/export.mjs 1 > /tmp/abut1.json
import {panels} from './banks.mjs'
import {readFileSync} from 'node:fs'
const id=Number(process.argv[2])
const spec=JSON.parse(readFileSync(process.argv[3]||new URL('./banks.json',import.meta.url)))[id]
console.log(JSON.stringify([id,spec,panels(spec)]))
