import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
const read = path => readFileSync(new URL(path, import.meta.url))
test('本機、捏臉與多人共用髮型版本，拒絕舊檔並可重試', async t => {
  const index = read('../index.html').toString()
  assert.match(index, /CCX|CCEMBED/)
  assert.match(index, /import\('\.\/cc\/hair_pair.mjs'\)\.then\(m=>m\.hairPair\(/)
  assert.match(read('../mp/avatar_runtime.mjs').toString(), /if \(hair\) return \(await import\('\.\.\/cc\/hair_pair.mjs'\)\)/)
  for (const file of ['cc/hair_pair.mjs','mp/avatar_runtime.mjs']) assert.ok(index.includes('./'+file+'?v='))
  let bad='bin'
  const seen=[]
  t.mock.method(globalThis,'fetch',async path=>{
    seen.push(path)
    const ext=path.includes('.bin')?'bin':'json'
    const bytes=read('./'+path.slice(3).split('?')[0])
    if (bad===ext) bytes[bytes.length-1]^=1
    return new Response(bytes)
  })
  const {hairPair}=await import('./hair_pair.mjs')
  await assert.rejects(hairPair())
  bad='json'
  await assert.rejects(hairPair())
  bad=''
  const [a,b]=await Promise.all([hairPair(),hairPair()])
  assert.notEqual(a,b)
  assert.equal(seen.length,6)
  assert.match(seen[0],/^cc\/h\/h2\.json\?v=[0-9a-f]{8}$/)
  assert.deepEqual(seen,Array(3).fill([seen[0],seen[0].replace('.json','.bin')]).flat())
  assert.match(a.buffers[0].uri,/^blob:/)
  assert.equal(a.buffers[0].byteLength,read('./h/h2.bin').length)
  URL.revokeObjectURL(a.buffers[0].uri)
  const other=await hairPair(12)
  assert.equal(other.buffers[0].byteLength,read('./h/h12.bin').length)
  assert.match(seen.at(-1),/^cc\/h\/h12\.bin\?v=[0-9a-f]{8}$/)
  for(const f of readdirSync(new URL('./h/',import.meta.url)))if(f.endsWith('.json'))await hairPair(f.match(/\d+/)[0])
})
