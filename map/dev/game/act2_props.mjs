import {hookFly} from './act2.mjs'
// 第二幕個人場景。載入者由地圖傳入，沿用模型佇列和材質快取；不寫任務進度。
const smooth = x => x*x*(3-2*x)
const clamp = v => Math.min(1,Math.max(0,v))
export function propState(v){
  const active = v?.quest==='07' && v.step>=2 && v.step<=4
  return {
    chest:v?.quest==='06' && v.step>=3 && v.step<=5,
    board:active,taut:active&&v.step===3,
    pull:!active||v.step===2?0:v.step===4?3:Math.min(2,v.count||0)
  }
}
function model(T,source,length,depth=1,hang=false){
  // LID1、HOOK1 修補過網格，交付檔未附法線。只替缺少法線的模型計算一次。
  source.traverse(o=>{if(o.isMesh&&!o.geometry.attributes.normal)o.geometry.computeVertexNormals()})
  const obj=source.clone(true),box=new T.Box3().setFromObject(obj)
  const size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3())
  const scale=length/(hang?size.y:size.x)
  const holder=new T.Group()
  obj.position.set(-center.x,hang?-box.max.y:-box.min.y,-center.z)
  holder.add(obj)
  holder.scale.set(scale,scale,scale*depth)
  return {holder,height:size.y*scale,depth:size.z*scale*depth}
}
export async function chest({THREE:T,mdl,gridH,E}){
  const [body,cover]=await Promise.all(['CRATE1','LID1'].map(n=>mdl(n)))
  const box=model(T,body,.90,.78),lid=model(T,cover,.90)
  const root=new T.Group(),hinge=new T.Group()
  // 燈房已移至 (617,603)，讓箱蓋朝牆掀起，保留窗下空間。
  root.position.copy(E(613.37,603,gridH(613.37,603)-.018))
  root.rotation.y=-Math.PI/2
  root.add(box.holder,hinge)
  // 以實際外框對齊後緣。關閉時留半毫米，轉軸對準背後金屬包角，避免開啟後懸空。
  const coverDepth=box.depth+.004
  lid.holder.scale.z*=coverDepth/lid.depth
  const pivot=box.depth*.464
  hinge.position.set(0,box.height+.0005,-pivot)
  lid.holder.position.z=pivot
  hinge.add(lid.holder)
  return {root,hinge,pose(seconds){
    const t=clamp(seconds/.86)
    hinge.rotation.x=-1.90*smooth(t)+.045*Math.sin(Math.PI*t*3)*t*(1-t)
  }}
}
export async function fishing({THREE:T,mdl,gridH,waterAt}){
  const [h,p]=await Promise.all(['HOOK1','PLANK1'].map(n=>mdl(n)))
  const iron=model(T,h,.25,1,true).holder,board=model(T,p,.80).holder
  const hook=new T.Group(),root=new T.Group()
  // 模型歸一後的實測點，單位公尺。HOOK1 3356 是鉤眼最上緣，118 是斜扣時爪內緣。
  // PLANK1 2495 位於中段繩結，不能用板中心或自由繩頭當落點。
  const ring=new T.Vector3(.001472518,0,-.018642994)
  const claw=new T.Vector3(-.06469924,-.215727714,-.055879391).sub(ring)
  const knot=new T.Vector3(.016577654,.192718284,-.008679464)
  iron.position.copy(ring).negate()
  hook.add(iron)
  root.add(hook,board)
  hook.visible=false
  const eye=new T.Vector3(),grab=new T.Vector3(),axis=new T.Vector3()
  const up=new T.Vector3(0,1,0),slope=new T.Quaternion(),tilt=new T.Quaternion()
  const lean=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),.8)
  const arm=claw.clone().applyQuaternion(lean).negate()
  const zero=Math.atan2(arm.x,arm.z)
  const route=[[615,725],[611.6,725.2],[608.6,725.42],[605,724.4]]
  const surface=(x,y)=>Math.max(gridH(x,y)-.012,waterAt(x,y)-.072)
  function pose(progress,tip){
    const u=Math.min(3,Math.max(0,progress)),i=Math.min(2,Math.floor(u)),t=smooth(u-i)
    const a=route[i],b=route[i+1],x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t
    // 水域外的 waterAt 回傳哨兵值。最後一拉以離水點和落點插值，兩端垂直速度為零。
    const lift=i===2?.53*Math.sin(Math.PI*t):0
    const z=i===2?surface(a[0],a[1])*(1-t)+(gridH(b[0],b[1])-.012)*t+lift:surface(x,y)
    board.position.set(x-600,z,550-y)
    board.rotation.set(.06*lift,.22+.26*t*(i===2),-.35*lift)
    if(i===2){
      const gx=(gridH(605.2,724.4)-gridH(604.8,724.4))/.4
      const gy=(gridH(605,724.6)-gridH(605,724.2))/.4
      slope.setFromUnitVectors(up,axis.set(-gx,1,gy).normalize())
      board.quaternion.premultiply(tilt.identity().slerp(slope,t*t))
    }
    grab.copy(knot).applyQuaternion(board.quaternion).add(board.position)
    // 在板面切平面上朝竿尖偏轉，繞繩結固定接觸點，最後反求鉤眼。
    if(tip)axis.subVectors(tip,grab).applyQuaternion(tilt.copy(board.quaternion).invert())
    else axis.set(-1,0,0)
    hook.quaternion.setFromAxisAngle(up,Math.atan2(axis.x,axis.z)-zero)
      .multiply(lean).premultiply(board.quaternion)
    return eye.copy(claw).applyQuaternion(hook.quaternion).negate().add(grab)
  }
  function end(point){
    hook.visible=!!point
    if(point)hook.position.copy(point)
  }
  const home=new T.Vector3(),hanging=new T.Quaternion()
  function connect(wire,tip,fly){
    const u=smooth(fly)
    home.copy(tip)
    home.y-=.38
    eye.lerp(home,1-u)
    eye.y+=1.6*Math.sin(Math.PI*u)
    hook.quaternion.slerp(hanging,1-u)
    traceLine(wire,tip,eye,.07*u)
    end(eye)
    wire.visible=true
  }
  return {root,hook,board,pose,end,connect}
}

// 在竿尖的世界座標更新後呼叫。直接改原本 13 點線段，鉤頂用相同末點。
export function traceLine(line,tip,eye,sag){
  const p=line.geometry.attributes.position
  for(let i=0;i<p.count;i++){
    const t=i/(p.count-1)
    p.setXYZ(i,tip.x+(eye.x-tip.x)*t,
      tip.y+(eye.y-tip.y)*t-Math.sin(t*Math.PI)*sag,tip.z+(eye.z-tip.z)*t)
  }
  p.needsUpdate=true
}

// 任務狀態是唯一依據。非同步完成時再讀最新狀態，快速切步驟不會把上一幕物件加回來。
export function createProps(ctx){
  const {scene}=ctx
  let current={},box,line,lastWire,opening=-1,progress=0,disposed=false
  const loading={}
  let flight=0,elapsed=0,settle=0
  function load(key,build,attach){
    if(loading[key])return
    loading[key]=build(ctx).then(obj=>{
      if(disposed)return
      obj.root.visible=!!current[key]
      scene.add(obj.root)
      attach(obj)
    }).catch(e=>{
      delete loading[key]
      console.warn('第二幕模型載入失敗',key,e.message)
    })
  }
  function sync(v){
    if(disposed)return
    const s=propState(v)
    if(!s.board&&lastWire)lastWire.visible=false
    if(!current.board||s.pull<progress)progress=s.pull
    if(!s.chest){opening=-1;box?.pose(0)}
    if(!s.board){flight=elapsed=settle=0}
    current=s
    if(s.chest&&!box)load('chest',chest,obj=>{box=obj})
    if(s.board&&!line)load('board',fishing,obj=>{line=obj;line.pose(progress)})
    if(box)box.root.visible=s.chest
    if(line)line.root.visible=s.board
  }
  function tick(dt,rod,wire,casting){
    if(disposed)return
    if(box&&current.chest&&opening>=0){
      opening=Math.min(.86,opening+dt)
      box.pose(opening)
    }
    if(!line||!current.board)return
    progress=Math.min(current.pull,progress+dt*1.38)
    line.pose(progress,rod.tip)
    lastWire=wire
    if(!rod.on||progress>=3){
      if(wire)wire.visible=false
      line.end(null)
      return
    }
    // 舊線段的兩端分別從竿尖與水下起算，這裡以同一鉤眼重建全段。
    if(casting){
      elapsed=Math.max(elapsed+dt,rod.cast||0)
      flight=hookFly(elapsed)
      // 場景每 0.25 秒才重新同步，等結果進來再收回失手的鉤子。
      settle=.28
    }else{
      elapsed=0
      if(current.taut||current.pull>0)flight=1
      else if(settle>0)settle-=dt
      else flight=Math.max(0,flight-dt/.45)
    }
    if(wire)line.connect(wire,rod.tip,flight)
  }
  function open(){if(current.chest&&opening<0)opening=0}
  function dispose(){
    disposed=true
    if(lastWire)lastWire.visible=false
    if(box)scene.remove(box.root)
    if(line)scene.remove(line.root)
  }
  return {sync,tick,open,dispose}
}
