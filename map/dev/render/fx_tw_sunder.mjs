import {inkAtlas,inkGLSL} from './fx_ink020.mjs'

// 橙白乾筆和碎甲共用一批。負的筆刷編號留給甲片切面與破盾底色。
const vs=`
attribute vec3 brush;
attribute vec4 paint;
varying vec3 st;
varying vec4 dye;
void main(){
  st=brush;dye=paint;
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}`
const fs=inkGLSL+`
varying vec3 st;
varying vec4 dye;
void main(){
  vec4 c=dye;
  if(st.z>=0.){
    vec4 s=st.z<4.?inkLong(st.xy,st.z):inkChip(st.xy,st.z-4.);
    c*=inkTone(s,vec3(1.,.99,.82),vec3(1.,.48,.13),vec3(.45,.10,.035));
  }
  gl_FragColor=c;
}`
const sat=x=>Math.min(1,Math.max(0,x))
const white=0xfff7d7,orange=0xff9139
function paper(T,scene,camera,order){
  const geo=new T.BufferGeometry(),mat=new T.ShaderMaterial({vertexShader:vs,fragmentShader:fs,
    uniforms:{ink:{value:inkAtlas(T)}},transparent:true,depthWrite:false,side:T.DoubleSide})
  const mesh=new T.Mesh(geo,mat)
  mesh.name='TW_SUNDER';mesh.frustumCulled=false;mesh.renderOrder=order;mesh.visible=false
  scene.add(mesh)
  const attribute=(name,n)=>{
    const a=new T.BufferAttribute(new Float32Array(6144*n),n).setUsage(T.DynamicDrawUsage)
    geo.setAttribute(name,a);return a
  }
  const pos=attribute('position',3),uv=attribute('brush',3),dye=attribute('paint',4)
  const V=()=>new T.Vector3(),right=V(),up=V(),eye=V(),pool=[]
  let n=0,used=0
  function vec(){return pool[used++]??(pool[used-1]=V())}
  function xy(p,x,y,z=0){return vec().copy(p).addScaledVector(right,x).addScaledVector(up,y).addScaledVector(eye,z)}
  function vertex(p,c,k,u=0,v=0,row=-1){
    pos.setXYZ(n,p.x,p.y,p.z);uv.setXYZ(n,u,v,row)
    dye.setXYZW(n++,(c>>16)/255,((c>>8)&255)/255,(c&255)/255,k)
  }
  function tri(a,b,c,col,k){
    if(n+3>pos.count)return
    vertex(a,col,k);vertex(b,col,k);vertex(c,col,k)
  }
  function stroke(path,w,k,row=0,col=0xffffff){
    if(k<=0||path.length<2)return
    let a,b
    const last=path.length-1
    for(let i=0;i<=last;i++){
      const p=path[i],d=vec().subVectors(path[Math.min(i+1,last)],path[Math.max(i-1,0)])
      d.cross(eye).normalize().multiplyScalar(.5*(typeof w==='number'?w:w[i]))
      const c=vec().copy(p).sub(d),e=vec().copy(p).add(d)
      if(i&&n+6<=pos.count){
        const f=(i-1)/last,g=i/last
        vertex(a,col,k,f,0,row);vertex(b,col,k,f,1,row);vertex(c,col,k,g,0,row)
        vertex(c,col,k,g,0,row);vertex(b,col,k,f,1,row);vertex(e,col,k,g,1,row)
      }
      a=c;b=e
    }
  }
  function shard(p,r,a,k){
    const x=Math.cos(a)*r,y=Math.sin(a)*r
    const A=xy(p,-x,-y),B=xy(p,-.35*x-.66*y,-.35*y+.66*x),C=xy(p,x,y)
    const D=xy(p,.44*x+.52*y,.44*y-.52*x),E=xy(p,-.6*x+.38*y,-.6*y-.38*x)
    tri(A,B,C,0xd57935,k);tri(A,C,E,0x331829,k);tri(C,D,E,0x73352b,k)
    stroke([A,B,C],.096,k,2);stroke([C,D,E,A],.064,k,1,orange)
    stroke([B,xy(p,-.13*x,-.13*y)],.032,.75*k,5)
  }
  function begin(){
    used=n=0
    const view=camera?.()
    if(view){
      right.setFromMatrixColumn(view.matrixWorld,0);up.setFromMatrixColumn(view.matrixWorld,1)
      eye.setFromMatrixColumn(view.matrixWorld,2)
    }else{right.set(1,0,0);up.set(0,1,0);eye.set(0,0,1)}
  }
  function end(){
    mesh.visible=n>0;geo.setDrawRange(0,n)
    for(const a of [pos,uv,dye]){a.updateRange.count=n*a.itemSize;a.needsUpdate=!!n}
  }
  return {begin,end,xy,stroke,tri,shard,clear(){mesh.visible=false},dispose(){scene.remove(mesh);mat.dispose();geo.dispose()}}
}

// 只追蹤收到命中的那一代。畫在肩側，留出頭頂血條與跳字的位置。
export function sunderMarks(T,scene,camera,stamp){
  const marks=new Map(),B=paper(T,scene,camera,12),{xy,tri,stroke}=B
  const identity=m=>stamp?stamp(m):m.net?.gen??m.g
  // 甲片沿肩膀分成兩半。從破甲剩餘時間取相位，不延長施放或狀態。
  function splitMail(m,r,age){
    const k=sat((.48-age)*4)
    if(!k)return
    const spread=sat((age-.025)*5),w=Math.min(.85,r/.60)
    const center=xy(m.g.position,-.16*r,(m.cb.h||.7)*1.12,r+.27)
    const pt=(x,y)=>xy(center,x*w,y*w)
    for(const side of [-1,1]){
      for(let i=0;i<3;i++){
        const x=side*(.16+spread*(.35+.19*i)+.018*i)
        const y=.30-i*.30+spread*(.46-.26*i)-.68*spread*spread
        const a=.52+side*(i*.08+spread*3),plate=[]
        for(let j=0;j<6;j++){
          const t=a+j*Math.PI/3
          plate.push(pt(x+.20*Math.cos(t),y+.17*Math.sin(t)))
        }
        const mid=pt(x-.042,y+.027)
        for(let j=0;j<6;j++)tri(plate[j],plate[(j+1)%6],mid,plate[j].y>mid.y?0x813b21:0x331929,k)
        stroke([...plate,plate[0]],.058,k,1)
      }
    }
    const seam=[[.07,.66],[-.09,.29],[.04,.19],[-.065,.04],[.09,-.04],[-.09,-.28],[-.04,-.49]].map(v=>pt(...v))
    stroke(seam,.26,k,0,0xff5e16)
    stroke(seam,[0,.09,.054,.14,.08,.08,0],k,2)
    for(const side of [-1,1])for(let i=0;i<2;i++){
      const p=seam[1+i*3]
      stroke([p,xy(p,side*.15,.11),xy(p,side*.22,.076),xy(p,side*.42,.22)],.082,k,0)
    }
  }
  function badge(p,k){
    const pt=(x,y)=>xy(p,x*.016,y*.016)
    const left=[[-7,5],[-1,7],[-3,.5],[0,0],[-2,-7],[-6,-3]]
    const right=[[1,7],[7,5],[6,-3],[.1,-7],[3,1],[0,2]]
    for(const [side,line] of [[-1,left],[1,right]]){
      const points=line.map(([x,y])=>pt(x,y)),mid=pt(side*4,1)
      for(let i=0;i<points.length;i++)tri(points[i],points[(i+1)%points.length],mid,i<2?0x683424:0x341c24,k)
      points.push(points[0]);stroke(points,.052,k,0);stroke(points,.022,k,1,white)
    }
    stroke([pt(1,9),pt(-1,1),pt(2,.5),pt(-2,-8)],.046,k,2)
  }
  return {
    hit(m,dur,late){
      if(!m?.g||late>=dur||m.cb?.st==='dead')return
      const id=identity(m),prev=marks.get(m)
      if(!prev||prev.id!==id||prev.left<dur-late)marks.set(m,{id,left:dur-late,start:dur,body:m.g})
    },
    update(dt,remaining){
      B.begin()
      for(const [m,q] of marks){
        q.left=remaining?remaining(m.cb):q.left-dt
        if(q.left<=1e-6||!m.g||m.g!==q.body||identity(m)!==q.id||m.cb?.st==='dead'||m.cb?.hp<=0){
          marks.delete(m);continue
        }
        if(!m.g.visible)continue
        const r=m.cb?.body||.55
        splitMail(m,r,q.start-q.left)
        badge(xy(m.g.position,.19*r,(m.cb?.h||.7)+.27,r+.16),sat(q.left*6))
      }
      B.end();return marks.size
    },
    dispose(){marks.clear();B.dispose()}
  }
}

// 以動作秒數取樣，第 14 格交叉，第 15～20 格雙手張開。
export function withSunder(base,T,scene,opt){
  const fx=Object.create(base),fine=opt.tier>=3&&typeof document!=='undefined'
  const history=[[],[]],center=new T.Vector3()
  let cast=null,B=null,split=false
  function clear(){
    cast=null;split=false;history[0].length=history[1].length=0;B?.clear()
  }
  function paint(blades){
    const {stroke,xy,shard}=B
    const t=cast.t/cast.time.k,age=t-cast.S.at
    B.begin()
    if(!blades?.[0]||!blades[1]||blades.some(b=>b.root.distanceToSquared(b.tip)<.001)){B.end();return}
    if(!split){
      center.copy(blades[0].tip).lerp(blades[1].tip,.5)
      if(age>=0)split=true
    }
    for(let j=0;j<2;j++){
      const {tip,root}=blades[j],h=history[j],side=j?-1:1
      // 每一筆從當格刃尖回到前幾格的世界座標，兩手各自留筆。
      const q=h.length===20?h.pop():{p:new T.Vector3()}
      q.t=t;q.p.copy(tip);h.unshift(q)
      while(h.length&&t-h.at(-1).t>.125)h.pop()
      const width=age<0?.34:.49,k=sat(t*12)*sat((.445-t)*13)
      const path=h.map(o=>o.p)
      stroke(path,width,k,j)
      stroke(path,.045,k,j+2)
      stroke([tip,root],.084,sat((.45-t)*15),j+2)
      if(age<0){
        const v=sat((t-.01)*14)*sat(-age*18)
        const curl=[tip]
        for(let i=1;i<=12;i++){
          const u=i/12
          curl.push(xy(tip,-(.96+.29*j)*Math.sin(u*3.1),side*(.57*u*u-.21*u)+.16*u,.48*Math.sin(u*2.8)))
        }
        stroke(curl,.32,v,2+j)
        stroke(curl.map(p=>xy(p,side*.055,.052)),.036,v*.83,1)
      }
      if(age>0){
        const u=sat(age/.1),power=sat(age*26)*sat((.24-age)*13)
        // 撕開時留兩道不對稱的反鉤，筆根不離刀尖。
        const arc=[tip]
        for(let i=1;i<=18;i++){
          const f=i/18,a=f*2.96*u
          const anchor=xy(tip,0,0).lerp(center,sat(a*.48))
          arc.push(xy(anchor,side*((j?1.46:1.13)*Math.sin(a)+.105*a),.61*(1-Math.cos(a))-.16*Math.sin(2*a),.87*Math.sin(a*.86)))
        }
        stroke(arc,.53,power,j)
        for(let i=3;i<=15;i+=3){
          const p=arc[i]
          stroke([p,xy(arc[i+2],side*(.12+.03*(i%4)),.13)],.07,power,4+i%8)
        }
        stroke(arc.map((p,i)=>xy(p,side*.095*Math.sin(i*.2),.055)),.08,power,3)
        stroke(arc.map((p,i)=>xy(p,side*.19*Math.sin(i*.2),.10)),.062,power*.88,2)
      }
    }
    if(age>=0&&age<.245){
      const flash=sat(1-age/.125)
      const crack=[[.11,.74],[-.048,.28],[.055,.21],[-.063,.04],[.046,-.08],[-.096,-.29],[-.042,-.58]].map(([x,y])=>xy(center,x,y,.15))
      stroke(crack,.27,flash,1,0xffb266)
      stroke(crack,.115,flash,2)
      stroke(crack,[0,.047,.02,.073,.036,.052,0],flash,3,white)
      for(let j=0;j<6;j++){
        const s=j%2?1:-1,p=crack[1+j%5]
        stroke([p,xy(p,.17*s,.12),xy(p,.24*s,.09),xy(p,.42*s,.24)],.045,flash,0)
      }
      for(const side of [-1,1]){
        shard(xy(center,.21*side,.24*side,.09),.17,side*.66,flash)
      }
      const fan=sat((age-.018)/.16),fade=sat((.245-age)*15)
      for(let i=0;i<(opt.tier===4?38:28);i++){
        const a=i*2.4,r=(.31+1.11*fan)*(.55+(i%7)*.21)
        const x=Math.cos(a),y=Math.sin(a)
        const p=xy(center,x*r,y*r*.74+.13,.16)
        stroke([p,xy(p,x*(.11+.047*(i%4)+.15*flash),y*(.11+.047*(i%4)+.15*flash))],.045+.021*(i%3),fade,4+i%8)
      }
      if(fade>0&&fan>0)for(let i=0;i<15;i++){
        const sign=i%2?1:-1,a=i*3.87
        const x=sign*(.2+fan*(.58+1.45*Math.abs(Math.cos(a))+.13*(i%4)))
        const y=fan*(.48+1.47*Math.sin(a))-.48*fan*fan
        const p=xy(center,x,y,.11+.25*Math.sin(a))
        if(opt.height)p.y=Math.max(p.y,opt.height(p.x,p.z)+.09)
        shard(p,(.094+.052*(i%5))*Math.min(1,fan*5),a+sign*fan*2,fade)
      }
    }
    B.end()
  }
  Object.defineProperty(fx,'live',{get:()=>!!cast||base.live})
  return Object.assign(fx,{
    supports:id=>id==='twSunder'||base.supports(id),
    clearSunder:clear,
    cue(name,c,...args){
      if(c.id!=='twSunder')return base.cue(name,c,...args)
      if(!fine||base.gone)return false
      if(name==='start'){clear();cast=c;B??=paper(T,scene,opt.camera,10)}
      if(name==='end'&&cast===c)clear()
      return true
    },
    update(dt,blades,...args){
      base.update(dt,blades,...args)
      if(cast)paint(blades)
    },
    interrupt(){clear();base.interrupt()},
    reset(){clear();base.reset()},
    dispose(){clear();B?.dispose();B=null;base.dispose()}
  })
}
