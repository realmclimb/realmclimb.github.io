import {chips} from './fx_st_nova.mjs'

// 完整封閉的熔岩球，不依攝影機朝向裁面。表面熱脈在物件空間連續。
// 同畫質共用未上傳的幾何範本。每個施法者獨立持有緩衝與材質，離線時可單獨釋放。
const templates=new WeakMap()
function rockShape(T,tier){
  if(!templates.has(T))templates.set(T,new Map())
  const cache=templates.get(T)
  if(cache.has(tier))return cache.get(tier)
  // 熔岩 shader 只取 position。從 20 個正三角形細分，不生成用不到的法線、貼圖座標。
  const hull=new T.IcosahedronGeometry(1,0),src=hull.attributes.position
  const n=4+tier*2, coords=new Float32Array(20*n*n*9)
  const phi=(1+Math.sqrt(5))/2
  const axis=x=>Math.sign(x)*(Math.abs(x)>.7?phi:1)
  const corner=i=>new T.Vector3(axis(src.getX(i)),axis(src.getY(i)),axis(src.getZ(i)))
  let offset=0
  const emit=p=>{p.toArray(coords,offset);offset+=3}
  for(let k=0;k<src.count;k+=3){
    const a=corner(k+2),b=corner(k),c=corner(k+1)
    let prev
    for(let row=0;row<=n;row++){
      const left=a.clone().lerp(c,row/n),right=b.clone().lerp(c,row/n),m=n-row,line=[]
      for(let j=0;j<=m;j++)line.push(left.clone().lerp(right,j/(m||1)).normalize())
      if(prev)for(let j=0;j<=m;j++){
        emit(prev[j+1]);emit(line[j]);emit(prev[j])
        if(j<m){emit(prev[j+1]);emit(line[j+1]);emit(line[j])}
      }
      prev=line
    }
  }
  hull.dispose()
  const g=new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(coords,3))
  const pos=g.attributes.position
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    const r=.98+.046*Math.sin(6*x+3*y)*Math.cos(7*z)+.031*Math.cos(9*y-4*z)
    pos.setXYZ(i,r*x,r*y,r*z)
  }
  cache.set(tier,g)
  return g
}
export function lavaRock(T,tier){
  const g=new T.BufferGeometry().copy(rockShape(T,tier))
  const mat=new T.ShaderMaterial({
    uniforms:{heat:{value:0}},defines:{RICH:tier>=3?1:0},
    vertexShader:`varying vec3 localP; varying float facing;
      void main(){
        localP=position;
        vec4 v=modelViewMatrix*vec4(position,1.);
        facing=dot(normalize(normalMatrix*position),normalize(-v.xyz));
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`varying vec3 localP; varying float facing; uniform float heat;
      void main(){
        vec3 p=localP;
        float v=.63*sin(p.x*8.+sin(p.y*6.)+2.*p.z)+.6*cos(p.y*9.+cos(p.z*6.+heat*2.))+.33*sin((p.x+p.y)*15.+p.z*6.);
        #if RICH
          v+=.09*sin(28.*p.y+sin(p.z*23.)+p.x*15.)+.044*cos(dot(p,vec3(47.,53.,39.)));
        #endif
        float rim=pow(1.-clamp(facing,0.,1.),3.);
        float d=abs(v)-.44*rim;
        vec3 crust=mix(vec3(.016,.004,.009),vec3(.26,.022,.004),1.-smoothstep(.1,.89,d));
        vec3 c=mix(crust,vec3(1.,.105,.006),1.-smoothstep(.06,.32,d));
        c=mix(c,vec3(1.,.77,.14),1.-smoothstep(.0,.091,d));
        gl_FragColor=vec4(c+rim*vec3(.65,.16,.01),1.);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }`
  })
  const m=new T.Mesh(g,mat)
  m.name='meteor-rock';m.frustumCulled=false;m.visible=false
  return m
}
export function meteor(B,s){
  const {V,tier,polar,ring,streak,light,flash,shake,sound}=B
  const {age:t,target:p,c,tip}=s,gold=0xffb323,flame=0xff4310
  if(t<0){
    for(let i=0;i<9+tier*5;i++){
      const u=(c.t*1.6+i*.618)%1
      const q=polar(tip,.09+u*.25,i*2.4+c.t,.88*u)
      streak(q,polar(q,.045,i,-.19),.026,gold,1-u)
    }
    flash(tip,.23+c.t*.32,flame,.86)
    return true
  }
  if(!p)return t<.8
  const a=t-c.S.delay,r=c.S.shape.r
  if(a>1)return false
  light.at.copy(p).y+=.93;light.col.set(flame)
  if(a<0){
    const u=t/c.S.delay
    ring(p,r,.45,0x97170c,.94,.09)
    ring(p,r*.96,.12,0xff6313,.9,.1)
    ring(p,r*(1-u),.42,0xeb3206,.86,.08)
    ring(p,r,.93,0x9c1609,.48,.07)
    ring(p,r*.85,.078,0x8e140a,.75,.09)
    for(let i=0;i<20;i++){
      const a=i*Math.PI/10
      const x=polar(p,r*.92,a,.10)
      streak(x,polar(p,r*(i%5?.82:.68),a,.10),.052,0xff5315,.92)
    }
    const h=9*(1-u*u)
    const center=V(p.x+h*.31,p.y+.87+h,p.z+h*.42)
    light.k=3*u
    for(let i=0;i<14+tier*7;i++){
      const v=(i*.618+t*2.2)%1,ang=i*2.399+t*3.5
      const len=1.13+v*4.2
      const fire=x=>{
        const f=ang+x*1.45+Math.sin(x*6+i)*.33,z=x*len
        const b=polar(center,(.58+.5*v+.27*Math.sin(x*6+i))*(1-.51*x),f,.02)
        return b.add(V(.31,1,.42).multiplyScalar(z))
      }
      let last=fire(0)
      for(let j=1;j<=6;j++){
        const x=j/6,q=fire(x),w=.31*(.76+.22*Math.sin(i+x*6))
        streak(last,q,w*(1-x+1/6),flame,.77*(1-x+1/6),w*(1-x),flame,.64*(1-x))
        streak(last,q,w*.56*(1-x+1/6),gold,.86*(1-x+1/6),w*.56*(1-x),gold,.86*(1-x))
        last=q
      }
      const ember=polar(center,1.28+.48*v,ang,v*2.35)
      streak(ember,V().copy(ember).add(V(.16,.52,.21)),.023,gold,.87)
    }
    flash(center,2.1,0xff4800,.76)
    const m=B.rock
    m.visible=true;m.scale.setScalar(1);m.position.copy(center)
    m.rotation.set(t*1.8,t*3,-.27)
    m.material.uniforms.heat.value=t
  }else{
    if(!s.impact){s.impact=true;shake?.(.31,.3,1);sound?.('impact',1,.74)}
    const k=Math.min(1,(1-a)*1.8),d=r*(1-(1-Math.min(1,a*3.2))**3)
    light.k=k*6
    ring(p,d,.74,flame,k,.11);ring(p,d*.97,.25,gold,k,.13)
    flash(polar(p,0,0,.43),1.32*k,gold,k)
    // 爆開後沿地面向外翻捲，亮芯短，橘紅薄邊較長。
    for(let i=0;i<12+tier*5;i++){
      const seed=i*2.39996,h=(.32+1.38*Math.cos(i*8.17+a*2)**4)*k
      const tongue=u=>polar(p,d*(.7+.24*Math.sin(i)**2)+h*u*.68,
        seed+.16*Math.sin(u*5+a*9+i)*u,.12+h*u)
      let q=tongue(0)
      for(let j=1;j<=5;j++){
        const x=j/5,b=tongue(x),w=(.4+.22*Math.sin(i+4*x))*k
        streak(q,b,w*(1.2-x),flame,.72*(1.2-x),w*(1-x),0xff8221,.65*(1-x))
        streak(q,b,w*.54*(1.2-x),gold,.97*(1.2-x),w*.54*(1-x),0xffef97,.81*(1-x))
        q=b
      }
      const spark=polar(p,d*.87,seed,h*1.55)
      streak(spark,polar(spark,.22,seed,.29),.027,0xffda56,k)
    }
    chips(B,p,d,a,1,14+tier*8)
  }
  return true
}
