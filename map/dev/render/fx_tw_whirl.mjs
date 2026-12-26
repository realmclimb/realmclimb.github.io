import {inkAtlas,inkGLSL} from './fx_ink020.mjs'
import {sheet020} from './fx_plane020.mjs'

const vertexShader=`
varying vec2 st;
varying float width;
void main(){
  // 筆頭收窄處先按筆幅插值，避免亮芯沿三角形對角線折成鋸齒。
  width=min(1.,uv.x*5.)*(1.-.68*uv.x*uv.x);
  st=vec2(uv.x,uv.y*width);
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}`
const fragmentShader=inkGLSL+`
varying vec2 st;
varying float width;
uniform float row,fade;
void main(){
  float across=st.y/max(.0001,width);
  vec4 brush=inkLong(vec2(.13+.87*st.x,across),row);
  vec4 c=inkTone(brush,vec3(1.,.84,.48),vec3(.78,.41,1.),vec3(.30,.09,.43));
  // 尾段保留乾筆的纖維，疏開墨色。
  float tail=smoothstep(.31,.91,st.x);
  float grain=across+.018*sin(15.*st.x+row);
  float hair=sin(51.*grain)+.5*sin(83.*grain+row);
  float dry=smoothstep(-.55,.1,hair+1.7-2.45*tail);
  c.a*=fade*(1.-tail*.31)*dry*(1.-smoothstep(.85,1.,st.x));
  gl_FragColor=c;
}`

// 取動作時間，攻速與命中停頓只影響播放速度。每把刀獨立留約三分之一圈。
const life=.063, cap=24, sub=4
function trail(T,scene,hand){
  const geometry=sheet020(T,1,1,1,(cap-1)*sub)
  const {position,uv}=geometry.attributes
  position.setUsage(T.DynamicDrawUsage)
  uv.setUsage(T.DynamicDrawUsage)
  const fade={value:0}
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,
    uniforms:{ink:{value:inkAtlas(T)},row:{value:hand?3:1},fade},
    transparent:true,depthWrite:false,side:T.DoubleSide})
  const mesh=new T.Mesh(geometry,material)
  mesh.name='TW_WHIRL';mesh.renderOrder=7;mesh.frustumCulled=false
  scene.add(mesh)
  const V=()=>new T.Vector3(), tip=V(),axis=V(),edge=V()
  const path=Array.from({length:cap},()=>({tip:V(),axis:V(),t:0}))
  let count=0
  function clear(){count=0;mesh.visible=false}
  clear()
  function sample(t,blade,k){
    if(count && (t<path[0].t || t-path[0].t>life || path[0].tip.distanceToSquared(blade.tip)>16))clear()
    if(!count || t-path[0].t>.0005){
      const head=path.pop()
      path.unshift(head)
      head.t=t
      count=Math.min(cap,count+1)
    }
    path[0].tip.copy(blade.tip)
    path[0].axis.subVectors(blade.root,blade.tip).normalize()
    while(count>2 && path[count-2].t<t-life)count--
    if(count<2){mesh.visible=false;return}
    let n=0
    for(let i=0;i<count-1;i++){
      const a=path[Math.max(0,i-1)],b=path[i],c=path[i+1],d=path[Math.min(count-1,i+2)]
      for(let j=0;j<=sub;j++){
        if(i && !j)continue
        const u=j/sub,v=1-u,age=(t-b.t+u*(b.t-c.t))/life
        if(age>1)break
        // Catmull-Rom 穿過每一格刀尖；刃根只決定筆幅，不另外推算旋轉角。
        const ab=a.t===c.t?0:(b.t-c.t)/(a.t-c.t)
        const cd=b.t===d.t?0:(b.t-c.t)/(b.t-d.t)
        tip.copy(b.tip).lerp(c.tip,u*u*(3-2*u))
          .addScaledVector(c.tip,ab*u*v*v).addScaledVector(a.tip,-ab*u*v*v)
          .addScaledVector(d.tip,-cd*u*u*v).addScaledVector(b.tip,cd*u*u*v)
        axis.copy(b.axis).lerp(c.axis,u)
        axis.y+=hand?-.48:.48
        // 筆頭兩邊在當格刀尖交會，避免圖集留白讓筆尖離刃。
        axis.normalize().multiplyScalar(.34*Math.min(1,age*5)*(1-.68*age*age))
        tip.addScaledVector(axis,-.24)
        position.setXYZ(n,tip.x,tip.y,tip.z);uv.setXY(n++,age,0)
        edge.copy(tip).add(axis)
        position.setXYZ(n,edge.x,edge.y,edge.z);uv.setXY(n++,age,1)
      }
    }
    fade.value=k
    geometry.setDrawRange(0,(n/2-1)*6)
    position.needsUpdate=uv.needsUpdate=true
    mesh.visible=n>2
  }
  return {sample,clear,dispose(){scene.remove(mesh);geometry.dispose();material.dispose()}}
}

export function withWhirl(base,T,scene,opt){
  const fx=Object.create(base)
  let cast=null, pair
  function clear(){cast=null;pair?.forEach(p=>p.clear())}
  Object.defineProperty(fx,'live',{get:()=>!!cast||base.live})
  return Object.assign(fx,{
    supports:id=>id==='twWhirl'||base.supports(id),
    clearWhirl:clear,
    cue(name,c,...args){
      if(c.id!=='twWhirl')return base.cue(name,c,...args)
      if(opt.tier<3||base.gone||typeof document==='undefined')return false
      if(name==='start'){
        clear()
        pair??=[trail(T,scene,0),trail(T,scene,1)]
        cast=c
      }
      if(name==='end'&&cast===c)clear()
      return true
    },
    update(dt,blades,...args){
      base.update(dt,blades,...args)
      if(!cast)return
      const t=cast.t/cast.time.k,[up,down]=cast.S.air
      if(t<=up||t>=down||!blades?.[0]||!blades[1]){
        pair.forEach(p=>p.clear())
        return
      }
      const k=Math.min(1,(t-up)/.055,(down-t)/.075)
      for(let i=0;i<2;i++)pair[i].sample(t,blades[i],k)
    },
    interrupt(){clear();base.interrupt()},
    reset(){clear();base.reset()},
    dispose(){clear();pair?.forEach(p=>p.dispose());pair=null;base.dispose()}
  })
}
