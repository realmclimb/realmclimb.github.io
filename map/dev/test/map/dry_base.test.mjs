import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'

const read=name=>readFileSync(new URL('../../../'+name,import.meta.url))
const html=read('index.html').toString()
const ground=JSON.parse(read('dev/tools/dry_base/ground.json'))
const versions=JSON.parse(read('dev/render/model_versions.json'))
const {dryRuns,dryFoot}=Function(html.slice(html.indexOf('const dryRuns='),html.indexOf('async function dryModels('))+';return {dryRuns,dryFoot}')()

test('一格只對一段，濕側不參與替換',()=>{
 const found=new Set()
 for(const [x,y,l,vertical,left,right] of ground){
  assert.equal(dryFoot(x,y,l,true),undefined)
  const slot=dryFoot(x,y,l,false)
  if(!slot)continue
  assert.equal(vertical,['East','West'].includes(slot[0]))
  assert.equal(left.length,25)
  assert.equal(right.length,25)
  assert.ok(!found.has(slot.join()))
  found.add(slot.join())
 }
 const count=Object.values(dryRuns).flat().reduce((n,r)=>n+r[2],0)
 assert.equal(found.size,count)
 assert.equal(ground.length,19)
})

function asset(file){
 const data=read(file)
 assert.equal(createHash('sha256').update(data).digest('hex').slice(0,16),versions[file])
 return data
}
test('每列三級皆有材質、顏色、頂排搭接與足夠埋深',()=>{
 asset('m/DryStone.jpg')
 for(const [wall,runs] of Object.entries(dryRuns)){
  const doc=JSON.parse(asset('m/Dry'+wall+'.json'))
  const bytes=asset('m/Dry'+wall+'.bin')
  assert.equal(bytes.length,doc.buffers[0].byteLength)
  for(const [i,[x,y,n,len]] of runs.entries()){
   let last=Infinity
   const rows=ground.filter(([X,Y,l])=>dryFoot(X,Y,l,false)?.slice(0,2).join()===[wall,i].join())
   const bottom=Math.min(...rows.flatMap(r=>[...r[4],...r[5]]))
   for(let k=0;k<3;k++){
    const node=doc.nodes.find(o=>o.name==='Strip'+i+'L'+k)
    const p=doc.meshes[node.mesh].primitives[0]
    const a=doc.accessors[p.attributes.POSITION]
    for(const attr of ['NORMAL','TEXCOORD_0','COLOR_0'])assert.equal(doc.accessors[p.attributes[attr]].count,a.count)
    const axis=rows[0][3]?2:0
    assert.ok(a.max[axis]-a.min[axis]>=n*len)
    assert.ok(a.max[1]>=.13&&a.min[1]+6.11<bottom-.5)
    const tris=doc.accessors[p.indices].count/3
    assert.ok(tris>0&&tris<last)
    last=tris
   }
  }
 }
})
