import {sheet020} from './fx_plane020.mjs'
// 亂舞只取武器掛點，與施放者共用同一個時間軸。每條帶只連同一刀的樣本。
// uv.x 沿刃根到尖，uv.y 沿單刀的取樣順序。一般混色先壓住草色，再畫亮芯。
const vertexShader = `
varying vec2 st;
uniform float finish;
attribute vec3 across;
void main(){
  st=uv;
  vec4 eye=viewMatrix*vec4(position,1.);
  // 金色雙刃近乎側對鏡頭時，只把亮芯兩旁撐開，兩邊各最多 6 cm。
  vec2 a=mat2(viewMatrix)*across.xy+viewMatrix[2].xy*across.z;
  float n=length(a);
  eye.xy+=a/max(.0001,n)*clamp(.47-n,0.,.12)*(uv.x-.5)*finish*smoothstep(0.,.45,uv.x);
  gl_Position=projectionMatrix*eye;
}`
const fragmentShader = `
varying vec2 st;
uniform float phase, finish, fade;
void main(){
  float u=st.y;
  float fan=pow(max(0.,sin(3.14159*u)),.57);
  float brush=sin(23.*u+phase)+.5*sin(47.*u-phase);
  float axis=.685+fan*(.035*(1.-u)+.016*brush);
  float d=(st.x-axis)/max(.008,fan);
  float grain=sin(89.*d+4.*brush)+.6*sin(137.*d+7.*u);
  float radius=.25+.046*finish+.029*grain;
  float a=abs(d);
  float mask=1.-smoothstep(radius-.075,radius+.025,a);
  vec3 deep=mix(vec3(.19,.006,.29),vec3(.77,.20,.006),finish);
  vec3 dye=mix(vec3(.72,.035,.91),vec3(1.,.66,.008),finish);
  vec3 hot=mix(vec3(1.,.77,1.),vec3(1.,1.,.85),finish);
  vec3 col=mix(dye,deep,smoothstep(.04,.26,a));
  float glow=exp(-10.*a);
  float core=1.-smoothstep(.012,.042+.015*finish,a);
  #if DETAIL>=1
    col+=dye*.16*grain;
    mask=max(mask,.55*glow);
  #endif
  #if DETAIL>=2
    float fiber=1.-smoothstep(.002,.019,abs(a-.15-.025*brush));
    col+=hot*fiber*.53;
    mask=max(mask,.38*(1.-smoothstep(.22,.38,a)));
  #endif
  #if DETAIL>=3
    float rake=sin(177.*d+7.*brush+phase);
    float chip=smoothstep(.4,1.,rake)*smoothstep(.15,.31,a);
    mask*=1.-chip;
    col+=hot*glow*.65+dye*.19*rake;
    float split=1.-smoothstep(.003,.014,abs(d+.31-.035*brush));
    mask=max(mask,split*.88);
    col+=dye*split;
  #endif
  #if DETAIL>=4
    float silk=smoothstep(.55,1.,sin(235.*d+18.*u+brush*3.));
    col+=dye*.42*silk+hot*.2*glow;
    mask=max(mask,silk*.7*(1.-smoothstep(.13,.34,a)));
  #endif
  // 握把到刃光間只上一層淡色，消失在實際刃根。
  float veil=smoothstep(0.,.24,st.x)*(1.-smoothstep(.51,.74,st.x))*fan*(.16+.036*grain);
  float alpha=mask+(1.-mask)*veil;
  vec3 glaze=mix(dye*.86+hot*.14,mix(col,hot,core),mask/max(.001,alpha));
  gl_FragColor=vec4(glaze,fade*alpha*smoothstep(0.,.16,fan));
}`

export function withFlurry(base,T,scene,{tier=1,sound=()=>{},shake=()=>{}}) {
  const V=()=>new T.Vector3(), cap=48, fine=[2,3,4,5,7][tier]
  const group=new T.Group()
  group.name='TW_FLURRY'
  group.visible=false
  scene.add(group)
  let cast=null, prime=false, lamp=null, elapsed=0
  function ribbon() {
    const n=cap*fine+1, g=sheet020(T,1,1,1,n-1)
    const {position:p,uv}=g.attributes
    const across=new T.BufferAttribute(new Float32Array(p.array.length),3).setUsage(T.DynamicDrawUsage)
    g.setAttribute('across',across)
    p.setUsage(T.DynamicDrawUsage)
    uv.setUsage(T.DynamicDrawUsage)
    const uniforms={fade:{value:1},finish:{value:0},phase:{value:0}}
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
      const last=swing===5, life=last?.26:.30
      if(count){
        const age=(elapsed-rows[count-1].t)/life
        uniforms.fade.value=1-T.MathUtils.smoothstep(age,0,1)
        if(age>=1) clear()
      }
      mesh.visible=count>=2
      if(!mesh.visible) return count>0
      // 首尾兩頂點實際合一，兩側沿刀軸張開，最短兩筆也保留中間一列。
      let index=0
      for(let j=0;j<count-1;j++) {
        const k=j+1
        for(let h=0;h<fine+(k===count-1?1:0);h++) {
          const u=h/fine, along=(j+u)/(count-1)
          w.copy(point('a',j,k,u))
          point('b',j,k,u).sub(w)
          const size=along<=0||along>=1?0:Math.min(1,Math.sqrt(Math.min(along,1-along)*5))
          const left=.685*(1-size)
          w.addScaledVector(v,left)
          if(last){
            across.setXYZ(index,v.x,v.y,v.z)
            across.setXYZ(index+1,v.x,v.y,v.z)
          }
          p.setXYZ(index,w.x,w.y,w.z)
          uv.setXY(index++,left,along)
          w.addScaledVector(v,size)
          p.setXYZ(index,w.x,w.y,w.z)
          uv.setXY(index++,left+size,along)
        }
      }
      g.setDrawRange(0,(index/2-1)*6)
      if(last)across.needsUpdate=true
      p.needsUpdate=uv.needsUpdate=true
      return true
    }
    return {step,clear,lit:()=>swing===5&&mesh.visible,warm(){mesh.visible=true;p.array.fill(0);p.needsUpdate=true;g.setDrawRange(0,6)},dispose(){g.dispose();m.dispose()}}
  }
  const bands=Array.from({length:7},ribbon)
  const clear=()=>{cast=lamp=null;pulse.k=0;prime=group.visible=false;for(const b of bands)b.clear()}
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
      for(let k=0;k<bands.length;k++){
        const j=k===5?0:k===6?1:k%2
        const active=on&&(k===i||final&&k===6)&&blades?.[j]&&blades[j].root.distanceToSquared(blades[j].tip)>.001
        if(bands[k].step(active?i:-1,blades?.[j]))visible=true
        if(active&&(tier>=3||final)){
          if(final&&at) pulse.at.copy(at).lerp(blades[j].root,.54)
          else pulse.at.copy(blades[j].tip)
          pulse.col.setHex(final?0xffbe40:0xff3298)
          pulse.k=(final?4.6:.9)*Math.max(0,1-Math.abs(delta)*(final?6:13))
          lamp=pulse
        }
      }
      if(!lamp&&bands[5].lit()&&at){
        pulse.k*=Math.exp(-dt*19)
        if(pulse.k>.03)lamp=pulse
      }
      group.visible=visible
    },
    interrupt(){clear();base.interrupt()},
    reset(){clear();base.reset()},
    dispose(){clear();scene.remove(group);for(const b of bands)b.dispose();base.dispose()}
  })
}
