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
    if(id==='warn')assert.ok(pitch(clip)>pitch(T.AnimationClip.parse(raw[id]))+.1)
    else{
      const roll=clip.tracks.find(t=>t.name==='root.quaternion').createInterpolant()
      const up=new T.Vector3(0,1,0).applyQuaternion(new T.Quaternion().fromArray(roll.evaluate(t)))
      assert.ok(up.y<0&&up.x>.8,'death must roll past the shoulder')
    }
  }
})
test('09 實際上色模型的蒙皮、封閉邊、八段動作及戰鬥重排抽驗關節、咬合與著地',()=>{
  const script=fileURLToPath(new URL('./marsh_contact.mjs',import.meta.url))
  const rows=JSON.parse(execFileSync(process.execPath,[script,'--quick'],{stdio:['ignore','pipe','pipe']}))
  assert.equal(rows.length,13)
  const death=rows.find(r=>r.id==='death'),bite=rows.find(r=>r.id==='lunge')
  assert.ok(death.restMm.every(x=>Math.abs(x)<5),'chin and tail must settle')
  assert.ok(bite.openMm-bite.closeMm>200,'upper and lower lip vertices must separate')
  const walk=rows.find(r=>r.id==='walk')
  for(const [name,min] of Object.entries({spine:2,shoulder:1.5,chest:1,knee:12,ankle:10,foot:3,toe:2})){
    assert.ok(walk.excursionDeg[name]>min,name)
  }
  for(const row of rows){
    assert.ok(row.changedWeights<=63)
    for(const joint of ['knee','ankle','foot','toe','head','snout','tip'])assert.ok(row.excursionDeg[joint]>.05,row.id+' '+joint)
    for(const key of ['flat','self',...(row.id==='emerge'?['low','mid','high']:['arena'])]){
      assert.ok(row[key].mm<=5,row.id+' '+key)
    }
  }
})

test('09 四肢各自彎曲，單側有動不能掩蓋另一條僵直的腿',()=>{
  const raw=JSON.parse(readFileSync(new URL('../../../g/marsh_moves.json',import.meta.url)))
  const clip=calibratedClip(T,'walk',raw.walk)
  for(const leg of ['front','rear'])for(const side of ['L','R']){
    for(const [joint,min] of Object.entries({Lwr:15,Horselink:20,Foot:4,Toe0:3,Toe1:3,Toe2:3,Toe3:3})){
      const name=leg+joint+side+'.quaternion'
      const track=clip.tracks.find(t=>t.name===name)
      const q=new T.Quaternion().fromArray(track.values)
      const peak=Math.max(...track.times.map((_,i)=>
        q.angleTo(new T.Quaternion().fromArray(track.values,i*4))*180/Math.PI))
      assert.ok(peak>min,name+' '+peak)
    }
  }
})

test('09 追擊與步行的接觸滑移上限、衝咬吻端行程',()=>{
  const script=fileURLToPath(new URL('./marsh_contact.mjs',import.meta.url))
  execFileSync(process.execPath,[script,'--gait'])
})

test('09 連續轉向與跨兩界換腳，20／24／30／60 Hz 四足世界位移不跳格',()=>{
  const script=fileURLToPath(new URL('./marsh_contact.mjs',import.meta.url))
  execFileSync(process.execPath,[script,'--turn'])
})
