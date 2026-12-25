import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

test('兩把已裝備武器只備各自的演出，後續補載不取代原本的演出',async()=>{
 globalThis.__rcPackMode=true
 try {
  const M=await import('./skill_cast020.mjs')
  const {layers,spells}=await import('./skill_layers020.mjs')
  assert.deepEqual(Object.keys(layers),[])
  await Promise.all(['bo','gs'].map(M.loadLayers))
  assert.equal(typeof layers.createBowFX,'function')
  assert.equal(typeof spells.gsSky,'function')
  assert.equal(layers.withFlurry,undefined)
  assert.equal(spells.meteor,undefined)
  const bow=layers.createBowFX
  await Promise.all(['tw','st'].map(M.loadLayers))
  assert.equal(typeof layers.withFlurry,'function')
  assert.equal(typeof spells.meteor,'function')
  assert.equal(layers.createBowFX,bow)
 }finally{delete globalThis.__rcPackMode}
})
test('創角不能等同一個揭幕後才開始的背包初始化',()=>{
 const html=readFileSync(new URL('../../index.html',import.meta.url),'utf8')
 assert.match(html,/if\(!CCMODE && \(await entryHands\)/)
})
