// 穿雲鷹擊。羽片與鷹首畫在同一張透明圖集，飛羽逐片沿翼骨排布。
import {inkGLSL,inkAtlas} from './fx_ink020.mjs'
let paper
function plumage(T){
  if(paper)return paper
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=1024
  const c=canvas.getContext('2d')
  function path(d,fill,stroke,w=3){
    const p=new Path2D(d)
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke(p)}
  }
  function wash(x,y,a,b,...colors){
    const g=c.createLinearGradient(x,y,a,b)
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v))
    return g
  }
  const ivory='#fffde2',honey='#ffc348',amber='#713206'
  c.lineJoin='round'
  // 寬飛羽。先鋪琥珀外線，再畫羽緣、分叉的羽枝和貫穿羽軸。
  const plume='M32 159 Q133 61 395 44 L367 66 Q568 16 811 22 Q931 23 995 45 Q968 92 882 124 L905 103 Q837 156 643 184 L677 155 Q542 210 345 215 L365 195 Q168 236 32 159Z'
  path(plume,wash(0,39,10,222,ivory,honey,'#db7209','#ffc537','#fff4a3'),amber,32)
  c.save();c.clip(new Path2D(plume))
  for(let i=0;i<36;i++){
    const x=i*23+60,y=160-.00011*x*x
    path('M'+x+' '+y+'q56 -24 122 -112 M'+x+' '+y+'q70 11 122 69',null,i%4?'#fff5b765':'#8e410d5e',4)
  }
  path(plume,null,ivory,20)
  path('M31 165 Q594 143 988 45 Q621 175 31 165',ivory)
  c.restore()
  c.translate(0,270)
  // 喙尖、眉骨和胸羽共用一個側影，避免縮小後眼睛淹沒在羽緣內。
  const neck='M41 540 Q6 366 163 302 Q227 123 505 102 L472 77 Q635 102 776 48 L690 133 L983 102 L819 231 L979 231 L850 342 L996 407 L808 438 L920 547 L746 513 L827 645 L644 565 L666 655 Q459 615 350 434 L256 398 Q80 391 41 540Z'
  path(neck,wash(372,102,452,604,ivory,'#fff8b8',honey,'#ca6409','#ffe687'),amber,31)
  c.save();c.clip(new Path2D(neck))
  path(neck,null,ivory,18)
  for(let i=0;i<7;i++){
    const y=242+i*43,dx=285+67*Math.sin(i*7),dy=i*49-163
    path('M'+(414+i*13)+' '+y+'q127 5 '+dx+' '+dy+'q-173 '+(47-dy)+' '+(-dx)+' '+(-dy),i%2?'#ffffddec':'#d16c0796',ivory,6)
  }
  c.restore()
  path('M41 540 Q6 366 163 302 Q238 310 275 398 Q85 386 41 540Z',wash(60,333,159,477,ivory,honey,'#ad4a00'),amber,15)
  path('M45 476 Q46 353 171 317 Q76 366 45 476 M96 398 Q224 334 340 416 Q239 381 96 398',amber)
  path('M185 268 L468 201 Q327 391 185 268','#502004',ivory,12)
  path('M282 254 a42 39 0 1 0 84 -13Z','#ffae12')
  path('M294 256 a26 26 0 1 0 52 -9Z','#301408')
  path('M304 266 a11 11 0 1 0 22 0 a11 11 0 1 0 -22 0',ivory)
  path('M156 293 Q241 171 537 154 L419 205Z',ivory)
  paper=new T.CanvasTexture(canvas);paper.anisotropy=4
  return paper
}
const vs=`
attribute vec4 local;
attribute vec4 paint;
attribute vec3 atlas;
varying vec4 color;
varying vec3 uvw;
void main(){
  vec4 p=modelViewMatrix*vec4(position,1.);
  vec2 dir=(modelViewMatrix*vec4(sin(local.w),0.,cos(local.w),0.)).xy;
  // 圖中喙朝左。正後方視角收窄側影，翼展仍可辨認。
  if(atlas.z==6.)p=modelViewMatrix*vec4(position+vec3(local.x,0.,local.y),1.);
  else p.xy+=vec2(dir.x>0.?-local.x:local.x,local.y);
  p.z+=local.z;
  gl_Position=projectionMatrix*p;
  uvw=atlas;color=paint;
}`
const fs=inkGLSL+`
uniform sampler2D plumage;
varying vec4 color;
varying vec3 uvw;
void main(){
  vec2 p=uvw.xy;vec4 c=color;
  if(uvw.z<1.5){
    vec2 q=vec2(p.x,1.-(uvw.z<.5?p.y*.25:.264+p.y*.69));
    vec4 f=texture2D(plumage,q);
    c*=f;
  }else if(uvw.z<2.5||uvw.z>5.5){
    vec2 d=2.*p-1.;
    c.a*=pow(max(0.,1.-dot(d,d)),3.);
  }else if(uvw.z<3.5){
    vec4 b=inkLong(p,1.);
    c*=inkTone(b,vec3(1.,1.,.89),vec3(1.,.66,.12),vec3(.64,.27,.024));
  }else if(uvw.z>4.5){
    vec4 b=inkLong(p,1.);
    float d=abs(2.*p.y-1.);
    float edge=.53+.16*b.g;
    c.rgb=mix(vec3(1.,.73,.15),vec3(.4,.145,.012),smoothstep(edge-.15,edge,d));
    c.rgb=mix(c.rgb,vec3(1.,1.,.83),(1.-smoothstep(.08,.32,d))*(.65+.35*b.r));
    c.a*=smoothstep(0.,.14,p.x)*(1.-smoothstep(.73,1.,p.x))*(1.-smoothstep(.77,1.,d))*(.76+.24*b.a);
  }else{
    float d=abs(2.*p.y-1.);
    c.rgb=mix(vec3(1.,1.,.96),c.rgb,smoothstep(.06,.42,d));
    c.a*=(1.-smoothstep(.23,1.,d))*(1.-smoothstep(.64,1.,p.x));
  }
  gl_FragColor=c;
}`
const sat=x=>Math.min(1,Math.max(0,x)),gold=0xffce50,white=0xffffff
export function eagleInk(T,scene,height){
  const g=new T.BufferGeometry(),buf=new Float32Array(14*4*1152)
  const data=new T.InterleavedBuffer(buf,14).setUsage(T.DynamicDrawUsage)
  for(const [name,n,i] of [['position',3,0],['local',4,3],['paint',4,7],['atlas',3,11]])
    g.setAttribute(name,new T.InterleavedBufferAttribute(data,n,i))
  const index=[]
  for(let i=0;i<buf.length/14;i+=4)index.push(i,i+1,i+2,i+2,i+1,i+3)
  g.setIndex(index)
  const mat=new T.ShaderMaterial({vertexShader:vs,fragmentShader:fs,transparent:true,side:T.DoubleSide,
    depthWrite:false,uniforms:{ink:{value:inkAtlas(T)},plumage:{value:plumage(T)}}})
  const mesh=new T.Mesh(g,mat)
  mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=8;mesh.name='BO_EAGLE';scene.add(mesh)
  let n=0,p,dir=0
  function quad(id,a,b,c,d,z,col,k,l=0,r=1){
    if(k<=0||n+56>buf.length)return
    function v(pt,x,y){
      buf[n++]=p[0];buf[n++]=p[1];buf[n++]=p[2]
      buf[n++]=pt[0];buf[n++]=pt[1];buf[n++]=z;buf[n++]=dir
      buf[n++]=(col>>16)/255;buf[n++]=(col>>8&255)/255;buf[n++]=(col&255)/255;buf[n++]=k
      buf[n++]=x;buf[n++]=y;buf[n++]=id
    }
    v(a,l,0);v(b,l,1);v(c,r,0);v(d,r,1)
  }
  function stroke(id,x,y,X,Y,w,z,col,k,end=w){
    const a=Math.atan2(Y-y,X-x),u=-Math.sin(a),v=Math.cos(a)
    quad(id,[x+w*u,y+w*v],[x-w*u,y-w*v],[X+end*u,Y+end*v],[X-end*u,Y-end*v],z,col,k)
  }
  const glow=(x,y,w,h,z,k,col=gold)=>stroke(2,x-w,y,x+w,y,h,z,col,k)
  const feather=(x,y,a,r,z,k)=>stroke(0,x,y,x+r*Math.cos(a),y+r*Math.sin(a),r*.152,z,white,k)
  function ring(x,y,w,h,tilt,phase,z,k){
    let a,b
    for(let i=0;i<=28;i++){
      const u=i/28,t=u*5.42+phase,s=Math.sin(t),c=Math.cos(t),r=.053*Math.sin(u*Math.PI)
      const at=d=>[x+(w+d)*c+tilt*s,y+(h+d)*s]
      const A=at(-r),B=at(r)
      if(i)quad(5,a,b,A,B,z,white,k,(i-1)/28,u)
      a=A;b=B
    }
  }
  function wing(x,y,size,lift,z,k){
    // 三層覆羽，外排長飛羽先畫，翼根的短羽最後覆上。
    for(let row=0;row<3;row++){
      const count=7-row
      for(let j=0;j<count;j++){
        const u=(j+.47*row)/6
        const a=lift-1.04+u*1.11
        const span=size*(1.36+.39*u-.09*Math.cos(8*u))*(1-row*.273)
        const X=x+size*(.08+.15*u),Y=y+size*(u-.5)*.32
        stroke(0,X,Y,X+span*Math.cos(a),Y+span*Math.sin(a),size*(.286-row*.035),
          z-.16*u,row===1?0xffdf98:white,k)
      }
    }
  }
  function bird(x,y,s,fold,z,k){
    glow(x+1.12*s,y+.23*s,1.8*s,.84*s,z-.2,k*.54)
    wing(x+.79*s,y+.04*s,s*.84,.18-fold*.28,z-.23,k*.84)
    for(let i=-1;i<=1;i++)feather(x+.64*s,y,i*.16-.12,s*1.96,z-.07,k)
    wing(x+.78*s,y+.09*s,s,1.16-fold*.48,z,k)
    // 長約 2.6 m。頭部佔頭胸圖前 55%，即喙尖至後腦約 0.66 m。
    stroke(1,x,y,x+1.21*s,y,.453*s,z+.05,white,k)
  }
  // 鷹影沿角色朝向出發，不隨鬆弦後回縮的弓尖退回角色原點。
  const launch=(base,d,h)=>[base[0]+Math.sin(dir)*d,base[1]+h,base[2]+Math.cos(dir)*d]
  const lead=.78
  function draw(pose,u,t){
    p=pose.tip
    const b=pose.string||pose.base
    if(!b)return
    // 弓弦擺過視線時仍沿施放朝向，避免側影整隻翻面。
    dir=pose.facing??Math.atan2(p[0]-b[0],p[2]-b[2])
    const k=sat(u*1.36)
    glow(0,0,.58,.26,0,k)
    stroke(4,.42,0,-.27,0,.069,0,gold,k,0)
    if(!pose.base)return
    p=pose.base
    p=[p[0],height(p[0],p[2])+.04,p[2]]
    quad(6,[-1.29,-1.29],[-1.29,1.29],[1.29,-1.29],[1.29,1.29],0,gold,k*.59)
    const lift=sat((u-.65)/.35)
    const v=lift*lift*(3-2*lift)
    // 最後一段先掠到弓前，保持在頭頂上方，再沿箭路俯衝。
    p=launch(pose.base,lead*v,2.34+.18*u)
    bird(-.66,0,1,.22+.78*v+.1*(1-v)*Math.sin(6*t),-.64+.67*v,(.76+.24*v)*k)
    p=pose.base
    for(let i=0;i<3;i++)ring(0,.36+.39*i,1.24-.12*i,.21,.15,t*5+i*2,-.31,k*(1-i*.19))
    for(let j=0;j<9;j++){
      const a=j*2.4+4*t
      feather(1.18*Math.cos(a),.34+(j%4)*.31+.21*Math.sin(a),a+.35,.22+.13*Math.sin(j),-.22,k)
    }
  }
  function fly(a,front,fade,contact){
    dir=a.q.dir
    const t=a.age
    p=a.pose.tip
    for(let i=0;i<2;i++)ring(-.19,0,.34+.07*i,.77+i*.14,.19,9*t+3*i,0,fade*sat(1-t/.38))
    // 貫穿多個目標時只追隨最近一次命中。停頓只改演出的位置，保留原飛箭和收據時鐘。
    const age=contact?.t??Infinity
    const fold=sat((age-.078)/.068)
    const closed=fold*fold*(3-2*fold)
    const pass=sat((age-.107)/.235)
    const travel=pass*pass*(2-pass)
    p=pass<1?contact.p.map((v,i)=>v+(front.p[i]-v)*travel):front.p
    const depth=.03-1.18*(1-sat(travel*4))
    for(let i=0;i<9;i++){
      const h=Math.sin(i*2.4)
      stroke(3,.13,h*.09,Math.min(front.d,2.5+i%4*.64),h*(.25+.066*i),.058,-.18,
        i%3?white:0x99edff,.9*fade*closed,.019)
    }
    if(!contact&&a.pose.base){
      const u=sat((front.d-.9)/4.3)
      // 起點預留的距離在前三公尺逐漸消去。導數至少 1-2*lead/3，始終向前。
      const d=front.d+lead*(1-sat(front.d/3))**2
      p=launch(a.pose.base,d,2.52+(p[1]-a.pose.base[1]-2.52)*u*u*(3-2*u))
    }
    if(age!==0)p=[p[0],Math.max(p[1],height(p[0],p[2])+.44),p[2]]
    const flightFold=1+.19*Math.sin(t*29)
    // 鬆弦前後以同一個頭胸錨點投影，不能在切到飛行時歸零。
    bird(-.66,.16*(1-travel),1,closed*flightFold-.34*(1-closed),depth,fade)
  }
  function impact(e,primary){
    const {t}=e,k=sat(1-t/.44),after=sat((1.34-t)/.48)
    p=e.p
    if(k>0){
      glow(0,0,2.12,1.43,-1.1,k*.84)
      for(let j=0;j<16;j++){
        const a=j*2.4,r=.75+1.63*Math.abs(Math.sin(j*14))
        stroke(4,0,0,r*Math.cos(a),r*Math.sin(a),.084,-1.1,gold,k,0)
      }
      const flash=sat(1-t/.24)
      glow(.37,0,.67,.61,.78,flash*.81)
      for(let j=0;j<8;j++){
        const a=j*Math.PI/4+.36,r=j%2?.36:.73
        stroke(4,.37,0,.37+r*Math.cos(a),r*Math.sin(a),.081,.85,gold,flash,0)
      }
      glow(.37,0,.225,.21,.88,flash,white)
      p=[p[0],height(p[0],p[2])+.08,p[2]]
      glow(0,0,1.94,.22,.18,k)
      p=e.p
    }
    for(let j=0;j<15;j++){
      const a=j*2.4,v=Math.sin(a),d=(1-Math.exp(-7*t))*(1.2+1.68*Math.abs(v))
      const x=d*(.4+Math.cos(a))+.18*Math.sin(7*t+j)
      const y=d*(.37+.42*v)-1.72*t*t
      if(y>-.69)feather(x,y,a+t*3,.31+.16*v,-.66,after*sat((y+.69)*4))
    }
    if(primary&&t>.21){
      const u=t-.21,k=after*sat(u*6),x=-.1-u*1.99,y=.66+1.67*u
      const flap=.79+.49*Math.sin(u*17)
      glow(x,y,.58,.43,-1,k*.8)
      for(const sign of [-1,1])for(let j=0;j<8;j++)
        feather(x,y,sign*(j*.098+flap)+Math.PI/2,.69-.037*j,-1,k)
      feather(x,y,-.85,.29,-1,k)
      stroke(1,x-.17,y,x+.13,y,.12,-.91,white,k)
    }
    return after>0
  }
  return {draw,fly,impact,
    begin(){n=0;mesh.visible=false},
    finish(){
      mesh.visible=n>0;g.setDrawRange(0,n/56*6)
      if(n){data.updateRange.count=n;data.needsUpdate=true}
    },
    dispose(){scene.remove(mesh);g.dispose();mat.dispose()}
  }
}
