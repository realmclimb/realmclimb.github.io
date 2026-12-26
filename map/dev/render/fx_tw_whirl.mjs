import {inkAtlas,inkGLSL} from './fx_ink020.mjs'
import {sheet020} from './fx_plane020.mjs'

const vertexShader=`
varying vec2 st;
void main(){
  st=uv;
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}`
const fragmentShader=inkGLSL+`
varying vec2 st;
uniform float row,fade;
void main(){
  float u=st.x,v=st.y;
  vec4 brush=inkLong(vec2(.16+.72*u,v),row);
  float fiber=v+.022*sin(11.*u+row)+.009*sin(23.*u);
  float d=abs(fiber-.5);
  float core=1.-smoothstep(.035,.155,d);
  float tail=smoothstep(.38,.94,u);
  float dry=smoothstep(-.45,.22,sin(fiber*48.)+.55*sin(fiber*93.+row)+1.65-2.1*tail);
  // 圖集只控制毛邊與飛白，前段的墨脊一路連到刀尖。
  float body=max(1.-smoothstep(.19,.39,d),brush.a*.88);
  float rake=sin(65.*fiber+row)+.56*sin(104.*fiber+4.*u);
  float cap=1.-smoothstep(.09,.24,d-sqrt(u)*1.36);
  float edge=smoothstep(.09,.36,d);
  float alpha=body*cap*mix(1.,dry,tail)*(1.-smoothstep(.82,1.,u));
  alpha*=mix(1.,smoothstep(-1.,.38,rake+.45*brush.a),edge*.88);
  vec3 dye=mix(vec3(.39,.16,.59),vec3(.76,.49,.98),body);
  vec3 color=mix(dye,vec3(1.,.87,.94),.67*core+.24*brush.r+.09*rake);
  gl_FragColor=vec4(color,fade*.88*alpha*(1.-smoothstep(.39,.5,d)));
}`

// 按刀尖實際繞行角度保留四分之一圈。命中停頓不縮短筆畫，反轉時從折返處重起。
const arc=Math.PI/2, steps=32, cap=64
function trail(T,scene,hand,camera){
  const geometry=sheet020(T,1,1,1,steps)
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
  const path=Array.from({length:cap},()=>({a:0,r:0,y:0}))
  const normal=new T.Vector3(),view=new T.Vector3(),tangent=new T.Vector3()
  let count=0,dir=0,last=0
  function clear(){count=dir=0;mesh.visible=false}
  clear()
  function sample(t,blade,k,center){
    const tip=blade.tip,x=tip.x-(center?.x??0),z=tip.z-(center?.z??0)
    const angle=Math.atan2(x,z),radius=Math.hypot(x,z)
    if(t<last||t-last>.12)clear()
    last=t
    const delta=angle-path[0].a,turn=Math.atan2(Math.sin(delta),Math.cos(delta))
    if(count&&Math.abs(turn)>.0001){
      if(dir*turn<0)count=1
      dir=Math.sign(turn)
      const a=path[0].a+turn
      path.unshift(path.pop())
      path[0].a=a
      count=Math.min(count+1,cap)
    }else if(!count){path[0].a=angle;count=1}
    path[0].r=radius;path[0].y=tip.y
    if(count<2)return
    const extent=Math.min(arc,Math.abs(path[0].a-path[count-1].a))
    const eye=camera?.()?.position
    let j=1
    for(let i=0;i<=steps;i++){
      const u=i/steps,a=path[0].a-dir*extent*u
      while(j<count-1&&dir*(a-path[j].a)<0)j++
      const b=path[j-1],c=path[j],v=(a-b.a)/(c.a-b.a)
      const r=b.r+(c.r-b.r)*v,y=b.y+(c.y-b.y)*v
      const sn=Math.sin(a),cs=Math.cos(a)
      const px=i?(center?.x??0)+sn*r:tip.x,pz=i?(center?.z??0)+cs*r:tip.z
      tangent.set(cs,0,-sn)
      if(eye)view.set(eye.x-px,eye.y-y,eye.z-pz).normalize()
      else view.set(0,1,0)
      normal.crossVectors(tangent,view).normalize().multiplyScalar(.14*(1-.82*u))
      position.setXYZ(2*i,px-normal.x,y-normal.y,pz-normal.z)
      position.setXYZ(2*i+1,px+normal.x,y+normal.y,pz+normal.z)
      uv.setXY(2*i,u,0);uv.setXY(2*i+1,u,1)
    }
    fade.value=k
    geometry.setDrawRange(0,steps*6)
    position.needsUpdate=uv.needsUpdate=true
    mesh.visible=true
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
        pair??=[trail(T,scene,0,opt.camera),trail(T,scene,1,opt.camera)]
        cast=c
      }
      if(name==='end'&&cast===c)clear()
      return true
    },
    update(dt,blades,...args){
      base.update(dt,blades,...args)
      if(!cast)return
      const t=cast.t/cast.time.k,[up,down]=cast.S.air
      if(t>=down||!blades?.[0]||!blades[1]){
        pair.forEach(p=>p.clear())
        return
      }
      // 起轉前保留上一格刀尖，離地第一格就能落筆。
      if(t<=up){
        for(let i=0;i<2;i++){
          pair[i].clear()
          pair[i].sample(t,blades[i],0,args[0])
        }
        return
      }
      const k=Math.min(1,(t-up)/.055,(down-t)/.075)
      for(let i=0;i<2;i++)pair[i].sample(t,blades[i],k,args[0])
    },
    interrupt(){clear();base.interrupt()},
    reset(){clear();base.reset()},
    dispose(){clear();pair?.forEach(p=>p.dispose());pair=null;base.dispose()}
  })
}
