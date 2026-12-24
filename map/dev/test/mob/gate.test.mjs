import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadWorld } from '../audit/world.mjs'
import { walkGate, railFace } from '../audit/gate_walk.mjs'
import * as surface from '../../animation/mob_surface.mjs'

const map = fileURLToPath(new URL('../../../', import.meta.url))
const ready = existsSync(map + 'm/WG_ARCH.json') && existsSync(map + 'm/TA.json')

// 在橋身三角形上做 5 公分格網的垂直投影，保留重疊石面中最高的一層。
// 兩端最外 5 公分由實走接地檢查。內部格點即使下方有土，也不可漏掉缺面。
function deckDepth(w) {
  const T = w.THREE, M = new T.Matrix4(), pts = [0,1,2].map(() => new T.Vector3())
  const width = 1919, height = 45
  const z = new Float64Array(width * height).fill(-Infinity)
  w.scene.traverse(o => {
    if (o.name !== 'WG_ARCH') return
    const g = o.geometry, ix = g.index.array
    for (let k=0; k<o.count; k++) {
      o.getMatrixAt(k,M)
      M.premultiply(o.matrixWorld)
      for (let i=0; i<ix.length; i+=3) {
        for (let q=0; q<3; q++) {
          const p=pts[q].fromBufferAttribute(g.attributes.position,ix[i+q]).applyMatrix4(M)
          p.x=(p.x-4.05)*20
          p.z=(-p.z-40.9)*20
        }
        const [a,b,c]=pts, bx=b.x-a.x,bz=b.z-a.z,cx=c.x-a.x,cz=c.z-a.z, det=bx*cz-bz*cx
        if (Math.abs(det)<1e-10) continue
        const x1=Math.min(width-1,Math.floor(Math.max(a.x,b.x,c.x))), y1=Math.min(height-1,Math.floor(Math.max(a.z,b.z,c.z)))
        for(let y=Math.max(0,Math.ceil(Math.min(a.z,b.z,c.z)));y<=y1;y++)
          for(let x=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)));x<=x1;x++) {
            const u=((x-a.x)*cz-(y-a.z)*cx)/det, v=((y-a.z)*bx-(x-a.x)*bz)/det
            if(u>=-1e-7 && v>=-1e-7 && u+v<=1.0000001) {
              const j=y*width+x
              z[j]=Math.max(z[j],a.y+u*(b.y-a.y)+v*(c.y-a.y))
            }
          }
      }
    }
  })
  let peak=0,patch=0,where
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const j=y*width+x, X=604.05+x/20,Y=590.9+y/20
    z[j]=w.walkTop(X,Y,99)-z[j]
    if(Math.abs(z[j])>peak){peak=Math.abs(z[j]);where=[X,Y]}
    if(x>=4 && y>=4 && z[j]>.03) {
      let shallow=Infinity
      for(let u=0;u<=4;u++) for(let v=0;v<=4;v++) shallow=Math.min(shallow,z[j-u-v*width])
      patch=Math.max(patch,shallow)
    }
  }
  return {peak,patch,where}
}

test('水門模型與碰撞', {skip: !ready,timeout:180000}, async t=>{
  let fallback,partial,disposed=0
  const w=await loadWorld({map,async gateProbe({scene,A17PH,gateModels,THREE:T}){
    // 在第一片端牆故障，前面兩組必須回收。傳 2 禁止計時器再試。
    const proto=T.InstancedMesh.prototype, orig=proto.setMatrixAt
    proto.setMatrixAt=function(...args){
      if(this.count===6)throw Error('端牆故障測試')
      if(!args[0])this.geometry.addEventListener('dispose',()=>disposed++)
      return orig.apply(this,args)
    }
    try { await gateModels(2) } finally { proto.setMatrixAt=orig }
    fallback=A17PH.gate.filter(m=>m.visible && m.name==='WG_RAIL_BACKUP').length
    partial=0
    scene.traverse(o=>{if(/^WG_/.test(o.name)&&o.isInstancedMesh)partial++})
  }})
  w.scene.updateMatrixWorld(true)
  await t.test('G08 失敗回收並保留六段護欄，重試後只留完整模型',()=>{
    assert.deepEqual([fallback,partial,disposed],[6,0,2])
    assert.ok(w.A17PH.gate.every(m=>!m.visible))
    assert.equal(w.scene.getObjectByName('WG_ARCH').parent.name,'WG_GATE')
  })
  await t.test('G02、G07 單點不得超過六公分，20×20 公分不得整片下陷超過三公分',()=>{
    const d=deckDepth(w)
    t.diagnostic(JSON.stringify(d))
    assert.ok(d.peak<=.06 && d.patch<=.03,JSON.stringify(d))
  })
  await t.test('G03、G07 實體護欄與角色外緣',()=>{
    const faces=railFace(w)
    assert.equal(w.GATE_RAIL[0],1.48)
    assert.equal(faces.length,384)
    assert.ok(faces.every(f=>f[2]>=w.GATE_RAIL[0]-.01))
  })
  await t.test('06 西坡殘柵半埋、窗下封箱四角著地，留出繞欄走線與窗台',()=>{
    const {THREE:T,scene}=w
    const grate=scene.getObjectByName('ServiceGrate'),box=scene.getObjectByName('WickCase')
    assert.ok(grate&&box)
    function vertices(obj){
      const pts=[]
      obj.updateMatrixWorld(true)
      obj.traverse(o=>{
        if(!o.isMesh)return
        const p=o.geometry.attributes.position
        for(let i=0;i<p.count;i++){
          const v=new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld)
          pts.push({x:v.x+600,y:550-v.z,h:v.y-w.soleGround(v.x,v.z)})
        }
      })
      return pts
    }
    // 蠟印背面應貼住封紙，不以地面為基準。
    const seal=box.children.find(o=>o.geometry?.type==='LatheGeometry')
    const paper=box.children.find(o=>o.geometry?.type==='BufferGeometry')
    box.updateMatrixWorld(true)
    const axis=new T.Vector3(0,1,0).transformDirection(seal.matrixWorld)
    const back=seal.getWorldPosition(new T.Vector3()).addScaledVector(axis,-.03)
    const hit=new T.Raycaster(back,axis,0,.06).intersectObject(paper)[0]
    assert.ok(hit&&Math.abs(hit.distance-.03)<.01)
    const bars=vertices(grate),crate=vertices(box)
    assert.ok(bars.every(v=>v.x>601.5&&v.x<603&&v.y>592+w.PR))
    assert.ok(bars.some(v=>v.h<-.6)&&bars.some(v=>v.h>1))
    const wall=new T.Box3().setFromObject(w.A17PH.house)
    assert.ok(new T.Box3().setFromObject(box).max.x<wall.min.x)
    assert.ok(crate.every(v=>Math.hypot(v.x-614.05,v.y-603)<1.5))
    for(const a of [-1,1])for(const b of [-1,1]){
      const low=Math.min(...crate.filter(v=>(v.x-613.27)*a>0&&(v.y-603)*b>0).map(v=>v.h))
      assert.ok(low>=-.01&&low<=0,'箱腳離地 '+low)
    }
  })
  await t.test('06 從埃德蒙與護欄外沿菱形上橋、查燈、繞回燈房，沿用原互動圈',()=>{
    const {targets}=JSON.parse(readFileSync(map+'dev/game/quests_act2.json','utf8'))
    const {P}=w
    // 全高度投影到地面，以物件朝向量外框。斜柵西北角外的空地也在世界軸包圍盒內。
    const clues=['ServiceGrate','WickCase'].map(n=>{
      const obj=w.scene.getObjectByName(n),bb=new w.THREE.Box2()
      obj.updateMatrixWorld(true)
      const project=v=>{
        v.sub(obj.position).applyAxisAngle(new w.THREE.Vector3(0,1,0),-obj.rotation.y)
        return new w.THREE.Vector2(v.x,v.z)
      }
      obj.traverse(o=>{
        if(!o.isMesh)return
        const p=o.geometry.attributes.position
        for(let i=0;i<p.count;i++)bb.expandByPoint(project(new w.THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld)))
      })
      return {n,min:Infinity,distance:()=>bb.distanceToPoint(project(w.E(P.X,P.Y)))}
    })
    for(const [X,Y] of [[603,588.5],[619.8,588.6],[628.32,588.12]]){
      Object.assign(P,{X,Y,vy:0,onG:true,swim:false,climb:null})
      P.y=w.heroFloor(X,Y,99)
      for(const target of ['a2Service','a2Lamp6','a2Ledger']){
        const {x,y,radius,minZ}=targets[target]
        for(let i=0;i<700&&Math.hypot(P.X-x,P.Y-y)>=radius;i++){
          const [a,b]=w.gateGuide({target,radius},x,y)||[x,y]
          const h=Math.atan2(a-P.X,b-P.Y)
          w.walkSlide(Math.sin(h)*.15,Math.cos(h)*.15,1/30)
          P.y=w.heroFloor(P.X,P.Y,P.y+.05)
          for(const c of clues)c.min=Math.min(c.min,c.distance())
        }
        assert.ok(Math.hypot(P.X-x,P.Y-y)<radius&&(!minZ||P.y>=minZ),JSON.stringify({target,X,Y,at:[P.X,P.Y,P.y]}))
      }
    }
    for(const c of clues){
      t.diagnostic(c.n+' 最近中心距離 '+c.min)
      assert.ok(c.min>w.PR+.075,c.n+' 伸入任務走線') // 15 公分取樣，另留半步餘裕
    }
  })
  await t.test('G04 包含兩端接地的三潮位實走',()=>{
    const r=walkGate(w)
    t.diagnostic(JSON.stringify(r))
    assert.ok(r.step<=.06)
    assert.deepEqual([...r.stop,...r.cross],[])
  })
  await t.test('G06a 夜鉤猞順向可過、窄道內不可原地穿欄轉身',()=>{
    for(const x of [610,652,695]){
      const m={sp:'lynx',spec:{len:4.4},rig:{},X:x,Y:592,y:w.walkTop(x,592,99),head:Math.PI/2,r:.78}
      assert.ok(w.gateTurn(surface,m,m.head+.05))
      for(const angle of [Math.PI/4,0,-Math.PI/2])assert.equal(w.gateTurn(surface,m,angle),false)
    }
  })
  await t.test('G09a 端牆近遠分級、遲滯和切回',()=>{
    const near=w.scene.getObjectByName('WG_END'), far=w.scene.getObjectByName('WG_ENDf')
    assert.ok(far && near)
    assert.equal(near.geometry.index.count,30000)
    assert.ok(far.geometry.index.count<=9000)
    assert.equal(far.material,near.material)
    for(const [d,close] of [[0,true],[110,false],[85,false],[70,true],[85,true]]){
      w.camera.position.set(52,15,-42+d)
      w.gateView()
      assert.equal(near.visible,close)
      assert.equal(far.visible,!close)
    }
  })
})
