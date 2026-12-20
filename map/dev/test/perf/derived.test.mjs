import test from 'node:test'
import assert from 'node:assert/strict'
import {derived, pack, restore} from '../../render/derived.mjs'

function memory() {
  const rows = new Map()
  const cache = {
    match: key => rows.get(key)?.clone(),
    put: (key,value) => rows.set(key,value),
  }
  return { rows, outputs:derived('test',{caches:{open:()=>cache}}) }
}

test('地表混用不同位寬和非對齊起點，短檔不能只還原一半', () => {
  const a = [new Float32Array([1.1,-0]),new Int8Array([-1]),new Float32Array([3.14])]
  const b = a.map(x=>new x.constructor(x.length))
  const bytes = pack(a)
  assert.equal(restore(bytes.slice(0,-1),b),false)
  assert.equal(b[0][0],0)
  assert.ok(restore(bytes,b))
  assert.deepEqual(b,a)
})

test('地形只接受相同版本、引擎和潮位，覆寫同一槽位並拒絕破損內容', async () => {
  const {rows,outputs} = memory()
  const a = new Uint8Array([1,2,3])
  await outputs.put('a','height:128:mid',a)
  for (const v of ['height:128:low','new:128:mid','height:129:mid'])
    assert.equal(await outputs.get('a',v),undefined)
  assert.deepEqual(await outputs.get('a','height:128:mid'),a)
  await outputs.put('a','new',a)
  assert.equal(rows.size,1)
  const [key,value] = rows.entries().next().value
  rows.set(key,new Response(new Uint8Array([1,3,2]),{headers:value.headers}))
  assert.equal(await outputs.get('a','new'),undefined)
})

test('停用儲存或空間不足時仍能回原算法', async () => {
  for (const storage of [{},{caches:{open:()=>({put(){throw Error('quota')}})}}]) {
    const outputs = derived('test',storage)
    await outputs.put('a','v',new Uint8Array([1]))
    assert.equal(await outputs.get('a','v'),undefined)
  }
})
