import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import decoder from '../../../cc/meshopt_decoder.js'
await decoder.ready
import {bakeStride} from '../../animation/hero_stride.mjs'

const read = path => readFileSync(new URL('../../../' + path, import.meta.url))
const clips = JSON.parse(read('c/hero.json'))

// 與瀏覽器一樣從兩款身體取鞋底與逆綁定矩陣，不用估算腿長或鞋厚。
function rig(sex) {
  const gl = JSON.parse(read('cc/base_' + sex + '.json'))
  const buf = read('cc/base_' + sex + '.bin')
  const data = i => {
    const a = gl.accessors[i], v = gl.bufferViews[a.bufferView]
    const A = a.componentType === 5121 ? Uint8Array : Float32Array
    const c = v.extensions?.EXT_meshopt_compression
    if (c) {
      const dest = new Uint8Array(v.byteLength)
      decoder.decodeGltfBuffer(dest,c.count,c.byteStride,buf.subarray(c.byteOffset,c.byteOffset+c.byteLength),c.mode,c.filter)
      return new A(dest.buffer)
    }
    return new A(buf.buffer, buf.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0), v.byteLength / A.BYTES_PER_ELEMENT)
  }
  const skin = gl.skins[0], inv = data(skin.inverseBindMatrices)
  const bones = skin.joints.map(i => ({name:gl.nodes[i].name.replaceAll(':','')}))
  const boneInverses = bones.map((_,i)=>new T.Matrix4().fromArray(inv,16*i))
  const attr = gl.meshes[0].primitives[0].attributes
  const attributes = {
    position:new T.BufferAttribute(data(attr.POSITION),3),
    skinIndex:new T.BufferAttribute(data(attr.JOINTS_0),4),
    skinWeight:new T.BufferAttribute(data(attr.WEIGHTS_0),4),
  }
  const body = {isSkinnedMesh:true,geometry:{attributes},skeleton:{bones,boneInverses},bindMatrix:new T.Matrix4()}
  return {scale:{y:1},getObjectByName:()=>body}
}
for (const sex of ['m','f']) test(sex+' 側步左右各兩週期，承重腳反向移動、雙腳不交叉',()=>{
  const root=rig(sex), {bones,boneInverses}=root.getObjectByName().skeleton
  for (const side of ['Left','Right']) {
    const clip=T.AnimationClip.parse(clips['Running_Strafe_'+side])
    assert.ok(bakeStride(T,root,clip))
    assert.equal(clip.stepRate,4)
    assert.ok(Math.abs(clip.duration * clip.stepRate / 2 - .9) < .001)
    const source = n=>boneInverses[bones.findIndex(b=>b.name==='mixamorig'+n)].clone().invert()
    const tracks=new Map(clip.tracks.map(t=>[t.name,t.createInterpolant()]))
    const value=(n,t,k='quaternion')=>tracks.get('mixamorig'+n+'.'+k).evaluate(t)
    function foot(leg,t) {
      const m=new T.Matrix4().compose(new T.Vector3().fromArray(value('Hips',t,'position')),
        new T.Quaternion().fromArray(value('Hips',t)),new T.Vector3(1,1,1))
      let prev=source('Hips')
      for(const part of ['UpLeg','Leg','Foot']) {
        const n=leg+part,b=source(n),p=new T.Vector3().setFromMatrixPosition(prev.invert().multiply(b))
        m.multiply(new T.Matrix4().compose(p,new T.Quaternion().fromArray(value(n,t)),new T.Vector3(1,1,1)))
        prev=b
      }
      return new T.Vector3().setFromMatrixPosition(m)
    }
    for(let i=0;i<192;i++){
      const t=i*clip.duration/192
      const left=foot('Left',t), right=foot('Right',t)
      assert.ok(left.x > right.x)
      assert.ok(left.distanceTo(right) >= .18)
      assert.ok(left.distanceTo(right)<=.80, String(left.distanceTo(right)))
    }
    for (const leg of ['Left','Right']) for(const cycle of [0,1]){
      const t=(cycle+(leg===side?.22:.72))*clip.duration/2
      const speed=(foot(leg,t+.001).x-foot(leg,t-.001).x)/.002
      assert.ok(Math.abs(speed-(side==='Left'?-3.76:3.76))<.18, String(speed))
    }
  }
})
