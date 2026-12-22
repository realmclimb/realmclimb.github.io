import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {tracks} from '../../animation/weapon_tracks.mjs'
import {playback} from '../../animation/weapon_play.mjs'
const T=createRequire(import.meta.url)('three'),V=(...a)=>new T.Vector3(...a)
const offsets=[[.034252,.008604,.004389],[-.003643,.110425,.001565],[0,.184395,0],[0,.173045,0],[-.0382,.011221,.004668],[-.003643,.105345,-.001565],[0,.184395,0],[0,.173045,0]]
// 男角原骨架，單位公尺。用播放器實際輸出量柄尾，包含片段交接。
for (const fps of [30, 60, 120]) test('男角雙手劍握距與手腕限制，含起停、轉向中斷和連擊 '+fps+' fps', () => {
  const b={Spine2:new T.Bone()},sword=new T.Group()
  let j=0
  for(const s of ['Left','Right']){let p=b.Spine2;for(const k of ['Shoulder','Arm','ForeArm','Hand']){let n=b[s+k]=new T.Bone();p.add(n);n.position.fromArray(offsets[j++]);p=n}}
  b.Spine2.add(sword)
  const t=tracks.gsm,arr=Float32Array.from(new Int16Array(new Uint8Array(readFileSync(new URL('../../weapons/gsm.bin',import.meta.url))).buffer),v=>v/16000)
  const fingers = [0,0]
  const play = playback(T,{...t,data:arr,width:41},b,[sword],fingers.map((_,i)=>v=>{fingers[i]=v}))
  const seq = ['Idle','MH_WALK','MH_RUN','Idle','MH_RUN','MH_WALK','MH_RUN','Sword_Idle','MH_A1','MH_A2','MH_A3','MH_HV','Sword_Block','Sword_BlockHit','MH_JUDGE','MH_REAP','MH_KICK','1H_Melee_Attack_Chop','1H_Melee_Attack_Stab','1H_Melee_Attack_Slice_Diagonal','1H_Melee_Attack_Slice_Horizontal','Dodge_Forward','Dodge_Left','Dodge_Backward','Hit_Light','Hit_Heavy','Walking_Backwards']
  for (const [idx,name] of seq.entries()) {
    const n=idx===4 ? Math.round(.16*fps) : fps
    for(let i=0;i<n;i++){
      play(1,name,{time:i/(fps-1),getClip:()=>({duration:1})},1/fps)
      b.Spine2.updateMatrixWorld(true)
      const pt=V(.046,.084,-.017).applyMatrix4(b.LeftHand.matrixWorld)
      const at=V(0,0,-.133).applyMatrix4(sword.matrixWorld)
      const id=name+' '+i
      assert.ok(fingers.every(v=>v>.99),id+' 鬆手')
      assert.ok(at.distanceTo(pt)<.002,id+' 左掌偏離 '+at.distanceTo(pt))
      for(const bone of [b.LeftHand,b.RightHand]){
        const z=V(0,0,1).applyQuaternion(bone.quaternion)
        const y=V(0,1,0).applyQuaternion(bone.quaternion)
        const x=V(-z.z,0,z.x).normalize()
        assert.ok(Math.abs(Math.asin(z.y))<=Math.PI/9+1e-6,id+' 尺偏')
        assert.ok(Math.abs(Math.atan2(y.dot(x),y.dot(x.cross(z))))<=Math.PI/9+1e-6,id+' 掌屈')
      }
    }
  }
})
