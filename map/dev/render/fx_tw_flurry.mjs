// 亂舞只取武器掛點，與施放者共用同一個時間軸。每條帶只連同一刀的樣本。
// uv.x 沿刃根到尖，uv.y 是這段刀光的壽命。一般混色先壓住草色，再畫亮芯。
const vertexShader = `
varying vec2 st;
void main(){
  st=uv;
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}`
const fragmentShader = `
varying vec2 st;
uniform float finish, phase;
void main(){
  float x=st.x, a=st.y, t=1.-a;
  float s=sin(10.*a+phase);
  float edge=.88-.28*a*a+.017*s;
  float v=x-edge;
  float taper=smoothstep(0.,.13,t)*smoothstep(-.63,-.06,v);
  float mask=(1.-smoothstep(.01,.115,v))*taper;
  vec3 dark=mix(vec3(.30,.008,.28),vec3(.78,.19,.012),finish);
  vec3 dye=mix(vec3(.98,.036,.47),vec3(1.,.66,.035),finish);
  vec3 core=mix(vec3(1.,.79,.99),vec3(1.,1.,.86),finish);
  float hot=1.-smoothstep(.012,.084+.031*finish,abs(v+.046));
  vec3 col=mix(dark,dye,smoothstep(-.44,-.08,v));
  col=mix(col,core,hot);
  float alpha=mask*(.74+.26*t);
  #if DETAIL >= 1
    float inner=1.-smoothstep(.006,.025,abs(v+.21+.07*sin(4.*a+phase)));
    col=mix(col,core,inner*.66*t);
  #endif
  #if DETAIL >= 2
    float glint=1.-smoothstep(.004,.023,abs(v-.086+.08*a));
    col=mix(col,core,glint);
    alpha=max(alpha,glint*t*.95);
    float cloud=exp(-7.*abs(v+.09))*taper;
    alpha=max(alpha,cloud*.7);
  #endif
  #if DETAIL >= 3
    float split=abs(x-(.32+.12*s+.26*t));
    float filament=1.-smoothstep(.006,.028,split);
    float brush=smoothstep(.25,.9,sin(90.*v+4.*s+phase));
    col=mix(col,dye,brush*(1.-hot)*.34);
    col=mix(col,core,filament*.88);
    alpha=max(alpha,filament*t*.93);
    float aura=exp(-9.*abs(v-.02))*t;
    col+=dye*aura*.43;
    alpha=max(alpha,aura*.7);
  #endif
  #if DETAIL >= 4
    float echo=1.-smoothstep(.003,.014,abs(v+.37+.06*cos(a*7.+phase)));
    float nib=pow(max(0.,sin(18.*a+phase)),5.)*hot;
    col+=core*(echo*.75+nib*.48);
    alpha=max(alpha,echo*t*t*.85);
  #endif
  gl_FragColor=vec4(col,alpha*smoothstep(0.,.14,x)*smoothstep(0.,.24,t));
}`

export function withFlurry(base,T,scene,{tier=1,sound=()=>{},shake=()=>{}}) {
  const V=()=>new T.Vector3(), cap=48, fine=[1,2,3,5,7][tier]
  const group=new T.Group()
  group.name='TW_FLURRY'
  group.visible=false
  scene.add(group)
  let cast=null, prime=false, lamp=null, elapsed=0
  function ribbon() {
    const n=cap*fine+1, g=new T.PlaneGeometry(1,1,1,n-1)
    const {position:p,uv}=g.attributes
    p.setUsage(T.DynamicDrawUsage)
    uv.setUsage(T.DynamicDrawUsage)
    const uniforms={finish:{value:0},phase:{value:0}}
    const m=new T.ShaderMaterial({vertexShader,fragmentShader,defines:{DETAIL:tier},uniforms,
      transparent:true,depthWrite:false,side:T.DoubleSide})
    const mesh=new T.Mesh(g,m)
    mesh.frustumCulled=false
    mesh.renderOrder=7
    group.add(mesh)
    const rows=Array.from({length:cap},()=>({a:V(),b:V(),t:0}))
    let count=0, swing=-1, prev=-1
    const tail={a:V(),b:V()}
    const clear=()=>{count=0; swing=prev=-1; mesh.visible=false}
    const v=V(), w=V()
    function point(key,j,k,u) {
      const a=rows[Math.max(0,j-1)][key], b=rows[j][key], c=rows[k][key], d=rows[Math.min(count-1,k+1)][key]
      const t=u*u, r=t*u
      return v.copy(b).multiplyScalar(1-2.5*t+1.5*r).addScaledVector(a,t-.5*(r+u))
        .addScaledVector(c,.5*u+2*t-1.5*r).addScaledVector(d,.5*(r-t))
    }
    function step(i,blade) {
      if(i>=0 && blade) {
        if(i!==swing) {
          count=0
          // 低幀率時起刀可能只取到一個點，補入同一把刀上一格的位置。
          if(prev>=0 && elapsed-prev>=.045 && elapsed-prev<.11) {
            rows[0].a.copy(tail.a); rows[0].b.copy(tail.b); rows[0].t=prev
            count=1
          }
          swing=i; uniforms.finish.value=+(i===5); uniforms.phase.value=i*1.87 }
        if(count===cap) rows.push(rows.shift()), count--
        const q=rows[count++]
        q.a.copy(blade.root)
        q.b.copy(blade.tip)
        q.t=elapsed
      }
      if(blade) { tail.a.copy(blade.root); tail.b.copy(blade.tip); prev=elapsed }
      const last=swing===5, life=last?.195:.12
      while(count && elapsed-rows[0].t>life) { rows.push(rows.shift()); count-- }
      mesh.visible=count>=2
      if(!mesh.visible) return count>0
      // 寬帶兩端沿刀軸延展，亮芯留在刀尖一側，收尾兩刃分別取樣。
      let index=0
      for(let j=0;j<count-1;j++) {
        const k=j+1
        for(let h=0;h<fine+(k===count-1?1:0);h++) {
          const u=h/fine, age=(elapsed-T.MathUtils.lerp(rows[j].t,rows[k].t,u))/life
          w.copy(point('a',j,k,u))
          point('b',j,k,u).sub(w)
          const size=last?1.46:1.16
          w.addScaledVector(v,last?-.21:-.06)
          p.setXYZ(index,w.x,w.y,w.z)
          uv.setXY(index++,0,age)
          w.addScaledVector(v,size)
          p.setXYZ(index,w.x,w.y,w.z)
          uv.setXY(index++,1,age)
        }
      }
      g.setDrawRange(0,(index/2-1)*6)
      p.needsUpdate=uv.needsUpdate=true
      return true
    }
    return {step,clear,warm(){mesh.visible=true;p.array.fill(0);p.needsUpdate=true;g.setDrawRange(0,6)},dispose(){g.dispose();m.dispose()}}
  }
  const bands=[ribbon(),ribbon()]
  const clear=()=>{cast=lamp=null;prime=group.visible=false;for(const b of bands)b.clear()}
  const pulse={at:V(),col:new T.Color(),far:3,k:0}
  const fx=Object.create(base)
  Object.defineProperties(fx,{
    live:{get:()=>base.live||group.visible},
    lamp:{get:()=>lamp||base.lamp}
  })
  return Object.assign(fx,{
    supports:id=>id==='twFlurry'||base.supports(id),
    warm(rocks){
      base.warm(rocks)
      if(!base.gone&&!group.visible){prime=group.visible=true;for(const b of bands)b.warm()}
    },
    cue(name,c,i,at,dir){
      if(c?.id!=='twFlurry') return base.cue(name,c,i,at,dir)
      if(base.gone)return false
      if(name==='start'){clear();cast=c;group.visible=true}
      if(cast!==c)return false
      if(name==='swing'){
        sound('cut',i===5?1:.67,i===5?.83:1.07+.04*i)
        if(i===5)shake(.075,Math.sin(dir),Math.cos(dir))
      }
      if(name==='end')cast=null
      return true
    },
    update(dt,blades,at,dir){
      base.update(dt,blades,at,dir)
      if(!group.visible)return
      if(prime){prime=false;return}
      elapsed+=dt
      const t=cast?cast.t/cast.time.k:-1
      const i=cast?Math.round((cast.t-cast.time.at)/cast.time.gap)+0:-1
      const final=i===5, delta=cast?t-(cast.time.at+i*cast.time.gap)/cast.time.k:0
      const on=i>=0&&i<=5&&delta>-(final?.075:.067)&&delta<(final?.072:.055)
      let visible=!!cast
      lamp=null
      for(let j=0;j<2;j++){
        const active=on&&(final||j===i%2)&&blades?.[j]&&blades[j].root.distanceToSquared(blades[j].tip)>.001
        if(bands[j].step(active?i:-1,blades?.[j]))visible=true
        if(active&&tier>=3){
          pulse.at.copy(blades[j].tip)
          pulse.col.setHex(final?0xffbe40:0xff3298)
          pulse.k=(final?2.2:.9)*Math.max(0,1-Math.abs(delta)*13)
          lamp=pulse
        }
      }
      group.visible=visible
    },
    interrupt(){clear();base.interrupt()},
    reset(){clear();base.reset()},
    dispose(){clear();scene.remove(group);for(const b of bands)b.dispose();base.dispose()}
  })
}
