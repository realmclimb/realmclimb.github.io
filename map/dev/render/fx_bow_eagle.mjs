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
  const ivory='#fffde2',honey='#ffc348',amber='#a25109'
  c.lineJoin='round'
  const plume='M22 217 Q120 152 244 129 L214 153 Q360 94 543 105 L495 124 Q740 72 1003 22 Q852 95 747 164 L789 125 Q665 207 468 237 L512 211 Q318 266 190 237 L238 222 Q120 240 22 217Z'
  path(plume,wash(0,91,23,255,ivory,honey,'#d37710','#ffe585',ivory),amber,12)
  path(plume,null,ivory,6)
  c.save();c.clip(new Path2D(plume))
  for(let i=0;i<68;i++){
    const x=i*13+60,y=216-.00018*x*x
    path('M'+x+' '+y+'q46 -16 119 -95 M'+x+' '+y+'q55 1 130 56',null,i%4?'#fff5b746':'#88410951',2+i%3)
  }
  c.restore()
  path('M12 220 Q698 160 995 26 Q676 185 12 220',ivory)
  c.translate(0,270)
  const neck='M38 540 Q14 389 149 333 Q239 150 475 153 L410 124 Q625 133 805 46 L691 147 L981 65 L730 236 L955 208 L704 323 L993 390 L663 402 L853 542 L564 478 L670 628 L426 506 L456 598 Q271 472 207 422 Q82 410 38 540Z'
  path(neck,wash(256,134,388,517,ivory,'#fff3a1','#fcbf36','#c76a09',honey),amber,15)
  path(neck,null,ivory,8)
  for(let i=0;i<9;i++){
    const y=318+i*13,dx=295+80*Math.sin(i*7),dy=i*55-212
    path('M'+(282+i*9)+' '+y+'q127 5 '+dx+' '+dy+'q-173 '+(30-dy)+' '+(-dx)+' '+(-dy),i%2?'#fffde5cd':'#e6860b88',ivory,3)
  }
  path('M38 540 Q13 384 149 333 Q213 361 230 413 Q91 397 38 540Z',wash(76,351,168,470,ivory,honey,amber),ivory,6)
  path('M160 304 L388 265 Q255 379 160 304','#663305',ivory,8)
  path('M233 302 q17 44 51 -7Z',ivory)
  path('M136 335 Q221 234 485 227 L336 272Z',ivory)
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
  p.xy+=vec2(dir.x>0.?-local.x:local.x,local.y);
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
  }else if(uvw.z<2.5){
    vec2 d=2.*p-1.;
    c.a*=pow(max(0.,1.-dot(d,d)),3.);
  }else if(uvw.z<3.5){
    vec4 b=inkLong(p,1.);
    c*=inkTone(b,vec3(1.,1.,.89),vec3(1.,.66,.12),vec3(.64,.27,.024));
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
      const u=i/28,t=u*5.42+phase,s=Math.sin(t),c=Math.cos(t),r=.069*Math.sin(u*Math.PI)
      const at=d=>[x+(w+d)*c+tilt*s,y+(h+d)*s]
      const A=at(-r),B=at(r)
      if(i)quad(3,a,b,A,B,z,white,k,(i-1)/28,u)
      a=A;b=B
    }
  }
  function wing(x,y,size,lift,z,k){
    // 三層覆羽，外排長飛羽先畫，翼根的短羽最後覆上。
    for(let row=0;row<3;row++){
      const count=10-row*2
      for(let j=0;j<count;j++){
        const u=j/(count-1),a=lift-.92+u*.98
        const length=size*(1.41+.49*u+.09*Math.cos(9*u))*(1-row*.246)
        const X=x+size*(.15+.25*u),Y=y+size*(u-.5)*.26
        stroke(0,X,Y,X+length*Math.cos(a),Y+length*Math.sin(a),size*(.17-row*.029),
          z-.22*u,row===1?0xffe398:white,k)
      }
    }
  }
  function bird(x,y,s,fold,z,k){
    glow(x+.88*s,y+.23*s,1.8*s,.84*s,z-.2,k*.66)
    wing(x+.57*s,y+.03*s,s*.84,.12-fold*.32,z-.23,k*.81)
    for(let i=-2;i<=2;i++)feather(x+.42*s,y,i*.13,s*1.6,z-.07,k)
    wing(x+.48*s,y+.06*s,s,1.03-fold*.54,z,k)
    stroke(1,x,y,x+s,y,s*.35,z+.05,white,k)
  }
  function draw(pose,u,t){
    p=pose.tip
    const b=pose.string||pose.base
    if(!b)return
    dir=Math.atan2(p[0]-b[0],p[2]-b[2])
    const k=sat(u*1.36)
    glow(0,0,.58,.26,0,k)
    stroke(4,.42,0,-.27,0,.069,0,gold,k,0)
    if(!pose.base)return
    p=pose.base
    bird(-.84,1.82+.17*u,.83+.15*u,.22+.1*Math.sin(6*t),-.64,.59*k)
    glow(0,.045,1.27,.19,-.08,k*.8)
    for(let i=0;i<3;i++)ring(0,.14+.49*i,1.24-.12*i,.21,.15,t*5+i*2,-.31,k*(1-i*.19))
    for(let j=0;j<9;j++){
      const a=j*2.4+4*t
      feather(1.18*Math.cos(a),.15+(j%4)*.31+.21*Math.sin(a),a+.35,.22+.13*Math.sin(j),-.22,k)
    }
  }
  function fly(a,front,fade){
    dir=a.q.dir
    const t=a.age
    p=a.pose.tip
    for(let i=0;i<2;i++)ring(-.19,0,.34+.07*i,.77+i*.14,.19,9*t+3*i,0,fade*sat(1-t/.38))
    p=front.p
    const s=.76+.16*sat(front.d/3)
    for(let i=0;i<9;i++){
      const h=Math.sin(i*2.4)
      stroke(3,.13,h*.09,Math.min(front.d,2.5+i%4*.64),h*(.25+.066*i),.058,-.18,
        i%3?white:0x99edff,.9*fade,.019)
    }
    bird(0,0,s,1+.19*Math.sin(t*29),.03,fade)
  }
  function impact(e,primary){
    const {t}=e,k=sat(1-t/.44),after=sat((1.34-t)/.48)
    p=e.p
    if(k>0){
      const spread=.82+.34*sat(t/.13)
      glow(0,0,2.12,1.43,-1.1,k*.84)
      wing(0,0,spread,.91+.29*t,-1.15,k)
      wing(0,-.03,spread*.91,.23,-1.22,k*.87)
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
