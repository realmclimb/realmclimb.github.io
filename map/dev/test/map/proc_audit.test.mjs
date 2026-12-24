import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'

const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
function section(from,to){
 const i=html.indexOf(from),j=html.indexOf(to,i+1)
 assert.ok(i>=0&&j>i,from)
 return html.slice(i,j)
}
function build(loaded){
 const scene=new THREE.Scene(),WALK=[],DKSEG=[],posts=[],walls=[],batches=[]
 const bb=new THREE.Box3(new THREE.Vector3(-.2,-1,-.23),new THREE.Vector3(.2,1,.23))
 const pole=new THREE.Mesh(new THREE.BoxGeometry(.4,2,.46,1,10,1))
 pole.userData.bb=bb
 const original=pole.geometry.attributes.position.array.slice()
 const ctx={THREE,scene,WALK,DKSEG,window:{},A13R:{base:16.594-1.651*12.3/1.902},
  E:(x,y,h)=>new THREE.Vector3(x-600,h,550-y),gridH:()=>6.146,PM:()=>null,
  got:{P28:true,P26:loaded?pole:null},structures:null,
  colBox:(...v)=>walls.push(v),colCircle:(...v)=>posts.push(v),registerScenery:(im)=>batches.push(im)}
 const code=section('function plankGeo(','function deckSides(')+section('function instM(','// v6：近景模型')+
  section('  if(A13R&&got.P28){','  PLANTER=')
 Function(...Object.keys(ctx),code)(...Object.values(ctx))
 assert.deepEqual(pole.geometry.attributes.position.array,original,'不可改到棧道木樁')
 return {WALK,DKSEG,posts,walls,batches,scene,bb}
}
test('外梯 13 柱、7 橫托共批，軸向、尺寸、碰撞與缺模時一致',()=>{
 const a=build(true),b=build(false)
 for(const k of ['posts','walls','WALK'])assert.deepEqual(a[k],b[k])
 assert.equal(a.posts.length,13)
 assert.ok(a.posts.every(v=>v[2]===.15))
 assert.equal(a.walls.length,23)
 assert.equal(a.batches.length,1)
 const [im]=a.batches
 assert.equal(im.count,20)
 const old=b.scene.children.filter(o=>o.material?.color.getHex()===0x8a5530)
 assert.equal(old.length,20)
 old.forEach((mesh,i)=>{
  const matrix=new THREE.Matrix4()
  im.getMatrixAt(i,matrix)
  const box=a.bb.clone().applyMatrix4(matrix),ref=new THREE.Box3().setFromObject(mesh)
  for(const side of ['min','max'])assert.ok(box[side].distanceTo(ref[side])<.0001,'木構件 '+i)
 })
})
test('三塊平台交給 DK1，載入前的走面維持原高',()=>{
 const {WALK,DKSEG}=build(true)
 assert.equal(DKSEG.length,3)
 assert.equal(WALK.length,5)
 DKSEG.forEach((seg,i)=>{
  assert.ok(seg[6].userData.placeholder)
  assert.equal(seg[7],[.16,.16,.12][i])
  assert.ok(Math.abs(seg[5]-[11.37,16.594,16.594][i])<.0001)
  assert.equal(WALK[i].ta,seg[5])
  assert.equal(WALK[i].tb,seg[5])
 })
})
