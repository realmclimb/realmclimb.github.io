import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const cc=readFileSync(new URL('../../../cc/cc.js',import.meta.url),'utf8')
const earAux=Function('window',cc.slice(cc.indexOf('function earAux('),cc.indexOf('function defNormals('))+';return earAux')({})

test('收耳遮罩只在有內容時展開，重疊取最大值，切回空罩不殘留',()=>{
  let image, releases=0
  const canvas={width:1,height:1}
  const mx={canvas,
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:md=>image=md.data,
    fillRect:()=>image=Uint8ClampedArray.of(0,0,0,255)}
  const face={mx,mtex:{dispose(){releases++}},TW:4,TH:2}
  const c={face,sk:{geometry:{index:{array:[]},setIndex(){}}},defData:{}}
  const set=tex=>{
    c.earTuck=tex?{aux:{tex}}:null
    earAux(c)
    assert.equal(face.mtex.needsUpdate,true)
    assert.equal(image.length,4*canvas.width*canvas.height)
    return [...image].filter((v,i)=>i%4===2)
  }
  assert.deepEqual(set(null),[0])
  assert.deepEqual(set([1,4,64,2,2,128,3,2,3]),[0,64,128,128,64,0,0,0])
  assert.deepEqual(set([7,1,77]),[0,0,0,0,0,0,0,77])
  assert.deepEqual(set(null),[0])
  assert.equal(releases,2)
  assert.ok(!('md' in face))
})

test('頭皮重新取樣保持綁定位置、法線與像素編號',()=>{
  const fn=cc.slice(cc.indexOf('function sampleScalp()'),cc.indexOf('// 皮膚參考色'))
  const sample=Function(`
    const W=[1,2,3,4,5,6,7,8,9],NW=[0,0,1,0,1,0,1,0,0],I=[0,1,2],hw=[1,1,1]
    const TW=4,TH=4,noseY=0,r=1,U=i=>i===1?4:0,Vv=i=>i===2?4:0
    ${fn}
    return sampleScalp
  `)()
  const a=sample(),b=sample()
  assert.ok(a.T.length>0)
  assert.equal(a.P.length,3*a.T.length)
  assert.deepEqual(a,b)
  assert.notEqual(a.P.buffer,b.P.buffer)
})
