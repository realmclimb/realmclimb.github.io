import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {marshFloor,calibratedClip} from '../../game/marsh_rig.mjs'
import {readFileSync} from 'node:fs'
import T from 'three'

test('09 斜岸取繪製三角面，不能用雙線性內插代替',()=>{
  const grid=(x,y)=>x*y
  assert.equal(marshFloor(grid,-599,549),0)
  assert.ok(Math.abs(marshFloor(grid,-598,548)-3.75)<1e-9)
})
test('09 重新取樣不得改寫原本的動作，預警壓低、死亡沉頭',()=>{
  const raw=JSON.parse(readFileSync(new URL('../../../g/marsh_moves.json',import.meta.url)))
  for(const id of ['warn','death']){
    const saved=JSON.stringify(raw[id])
    const clip=calibratedClip(T,id,raw[id])
    assert.equal(JSON.stringify(raw[id]),saved)
    const t=id==='warn'?.48:2
    const pitch=c=>new T.Euler().setFromQuaternion(new T.Quaternion().fromArray(
      c.tracks.find(t=>t.name==='neck1.quaternion').createInterpolant().evaluate(t))).x
    assert.ok(pitch(clip)>pitch(T.AnimationClip.parse(raw[id]))+.1)
  }
})
test('09 實際上色模型的蒙皮、封閉邊、八段動作及戰鬥重排各抽中格和尾格',()=>{
  const script=fileURLToPath(new URL('./marsh_contact.mjs',import.meta.url))
  const rows=JSON.parse(execFileSync(process.execPath,[script,'--quick'],{stdio:['ignore','pipe','pipe']}))
  assert.equal(rows.length,11)
  for(const row of rows){
    for(const key of ['flat','self',...(row.id==='emerge'?['low','mid','high']:['arena'])]){
      assert.ok(row[key].mm<=5,row.id+' '+key)
    }
  }
})
