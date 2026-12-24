import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {wallPlan,valleyPlan,talusPlan,contour,cliffFoot} from '../../render/cliff.mjs'

const file=(s,b=false)=>readFileSync(new URL('../../../'+s,import.meta.url),b?undefined:'utf8')
const read=(s,b)=>file('m/'+s,b)
const decoder=Function('module','exports',file('cc/meshopt_decoder.js')+';return MeshoptDecoder')({}, {})
await decoder.ready

function mesh(name){
 const d=JSON.parse(read(name+'.json')),raw=read(name+'.bin',true)
 const a=d.bufferViews.map(v=>{
 if(!v.extensions)return Uint8Array.from(raw.subarray(v.byteOffset,v.byteOffset+v.byteLength)).buffer
 const e=v.extensions.EXT_meshopt_compression,b=new Uint8Array(e.byteStride*e.count)
 decoder.decodeGltfBuffer(b,e.count,e.byteStride,raw.subarray(e.byteOffset,e.byteOffset+e.byteLength),e.mode,e.filter);return b.buffer})
 const P=new Int16Array(a[0]),F=new Uint16Array(a[3]),uv=new Uint16Array(a[2]),{min,max,count}=d.accessors[0]
 const v=Array.from({length:count},(_,i)=>min.map((x,j)=>(P[i*4+j]-x)/(max[j]-x)-.5))
 return {v,F,uv,min,max}
}

function terrain(html){
 const section=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);if(i<0||j<=i)throw Error(a);return html.slice(i,j)}
 return Function([
 section('const SS=(a,b,x)','function plen('),section('const noise=(x,y)','const E=(X,Y'),
 section('const CLIFF=[[','const REG=['),section('const RIV=[','const LAMPS=['),
 section('const ROUTES={','// ===================== 地形高度'),
 section('const CP=[[','const gk=(X,Y)'),section('const bridgePlans=[]','function bridge(ax,ay'),
 section('function autoBridges(P)','function cyl('),section('function soleGround(','// 一幀只找一次腳下'),
 section('function footLow(','\n}')+'\n}',
 'for(let j=0;j<NY;j++)for(let i=0;i<NX;i++)G[j*NX+i]=H(i*R,j*R);',
 section('planBridge(626,262','// 出生點原在陡坡上'),
 'const a=RIV[0].P[2],b=RIV[0].P[3];return {G,gridH,cliffY,soleGround,footLow,bridges:bridgePlans,ropes:ROPES,falls:[[a[0],a[1],b[0],b[1],10.5]]}'
 ].join('\n'))()
}

const html=file('index.html'),world=terrain(html)
const cw=wallPlan(world).slots,va=valleyPlan(world),field=await contour(world)

// CPU 對照 vertex shader。按頂點變形後的直線邊插值，不對邊上的各點重做非線性位移。
// L6P 用 placeM 未套 footLow 的高度上界，實際只可能埋得更深。
const {sin,cos,hypot,min,max,PI}=Math
const ss=(a,b,x)=>{let t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
function profile(x,z){
  let i=min(1060,max(0,(x+330)*2)),j=min(180,max(0,z*2)),a=i|0,b=j|0
  let p=4*(b*1061+a),u=i-a,v=j-b,h=a===1060?0:4,k=b===180?0:4244,D=field.data
  const ch=l=>((1-u)*D[p+l]+u*D[p+h+l])*(1-v)+((1-u)*D[p+k+l]+u*D[p+k+h+l])*v
  return [850+(256*ch(0)+ch(1))/512,ch(2)/255,ch(3)*.5]
}
function project(s,p,after){
  const X=(s.mirror?-1:1)*p[0]*s.w,H=p[1]*s.h,D=p[2]*s.depth
  const a=s.a,c=cos(a),d=sin(a),u=cos(s.lean||0),v=sin(s.lean||0)
  let x,y,z
  if(s.lean===undefined){
    const q=s.x-600+X,t=s.z+H
    const l=q+.55*sin(t*.27+q*.09)+.24*sin(t*.51-q*.22)
    const m=t+1.25*sin(q*.206+t*.115)+.65*sin(q*.411-t*.223)+.42*cos(q*.62)
    const [g,b,top]=profile(l,m)
    const fold=(2.3*(.5+.5*sin(l*.113+sin(m*.055+l*.021)*1.4))+3.1*(.5+.5*sin(l*.047+1.7+m*.018)))*ss(20,36,m)
    x=l+600;y=g+2.6+(-3.65+.19*sin(l*.49-m*.28)+.21*cos(l*.32+m*.42))*ss(0,.8,b)-fold-D;z=min(m,top)
  }else{
    const out=D*u-H*v
    x=s.x+c*X+d*out;y=s.y+d*X-c*out;z=s.z+H*u+D*v
  }
  if(after&&s.foot&&p[1]<-.32){
    const w=1-ss(-.46,-.32,p[1]),h=s.foot[0]*s.h,k=s.foot[1]*s.depth,out=k*u-h*v
    x+=(s.x+c*X+d*out-x)*w;y+=(s.y+d*X-c*out-y)*w;z+=(s.z+h*u+k*v-z)*w
  }
  return [x,y,z]
}
function rim({v,F}){
  const edges=new Map()
  for(let i=0;i<F.length;i+=3){
    const a=v[F[i]],b=v[F[i+1]],c=v[F[i+2]]
    if(max(a[1],b[1],c[1])>-.46)continue
    for(const [p,q] of [[a,b],[b,c],[c,a]]){
      const key=[p.join(),q.join()].sort().join('/')
      if(edges.has(key))edges.delete(key)
      else edges.set(key,[p,q])
    }
  }
  if(edges.size<10)throw Error('missing rim')
  return [...edges.values()]
}
function scan(s,edges,after){
  let peak=-Infinity,length=0,x,y,count=0
  for(const [p,q] of edges){
    const a=project(s,p,after),b=project(s,q,after),len=hypot(a[0]-b[0],a[1]-b[1]),n=max(1,Math.ceil(len/.5))
    let prev
    for(let j=0;j<=n;j++){
      const t=j/n,X=a[0]+(b[0]-a[0])*t,Y=a[1]+(b[1]-a[1])*t,Z=a[2]+(b[2]-a[2])*t
      const gap=Z-min(world.gridH(X,Y),world.soleGround(X-600,550-Y))
      if(!Number.isFinite(gap))throw Error('terrain')
      if(gap>peak){peak=gap;x=X;y=Y}
      if(j&&max(gap,prev)>.05)length+=len/n*(min(gap,prev)>.05?1:(max(gap,prev)-.05)/Math.abs(gap-prev))
      prev=gap;count++
    }
  }
  return {peak,x,y,length,count}
}
const pillars=JSON.parse(html.match(/for\(const\[x,y\]of(\[\[904,995.*?\]\])\)/)[1])
function pillar(x,y,m){
  const a=(x*7+y*3)%6.283,k=9.6/(m.max[1]-m.min[1]),w=k*(m.max[0]-m.min[0]),depth=k*(m.max[2]-m.min[2])
  let base=world.gridH(x,y)
  for(const i of [-.4,.4])for(const j of [-.4,.4])base=min(base,world.gridH(x+i*w*cos(a)+j*depth*sin(a),y+i*w*sin(a)-j*depth*cos(a)))
  return {x,y,a,z:base-.15-1+4.8,h:9.6,w,depth,lean:0}
}
const models=['CW1','CW1f','L6P','L6Pf'].map(mesh),edges=models.map(rim)
const all=[...cw,...va,...pillars.map(([x,y])=>pillar(x,y,models[2]))]
const rocks=talusPlan(),rockModels=[1,2,3].map(i=>[mesh('RK'+i),mesh('RK'+i+'f')])
const rows=[]
for(const [i,s] of all.entries()){
  const group=i<cw.length?'W':i<cw.length+va.length?'V':'P'
  if(group!=='P'){
    s.a=group==='W'?0:(s.yaw??-s.side*PI/2)+s.turn
    s.foot=cliffFoot(s,world).map(Math.fround)
  }
  for(let lod=0;lod<2;lod++){
    const e=edges[lod+(group==='P'?2:0)]
    rows.push({i,group,lod,s,b:scan(s,e,false),f:scan(s,e,true)})
  }
}
const top=rows.filter(r=>!r.lod).sort((a,b)=>b.b.peak-a.b.peak)

// 谷西步道中心與左右 2.6 m。沿路每 25 cm 取一條橫線。
const trail=[[876,1009.5],[842,984],[836,975],[831,967],[820,958]],walk=[]
for(let i=1;i<trail.length;i++){
  const [x,y]=trail[i-1],dx=trail[i][0]-x,dy=trail[i][1]-y,l=hypot(dx,dy),n=Math.ceil(l/.25)
  for(let j=0;j<=n;j++)for(let k=-10;k<=10;k++){
    const X=x+dx*j/n-dy/l*k*.26,Y=y+dy*j/n+dx/l*k*.26
    walk.push([X,Y,world.gridH(X,Y)])
  }
}
function crossings(body=false,visible=body){
  let hits=0,ids=new Set()
  const checks=body?rows.concat(rocks.flatMap((s,i)=>[0,1].map(lod=>({s,i:'RK'+i,lod,group:'V'})))):rows
  for(const {s,i,lod,group} of checks){
    if(body&&!visible&&!s.shoulder)continue   // 右肩收尖處另驗雙線性走面
    if(group!=='V'||(body&&s.row<10&&!s.shoulder))continue
    const pts=walk.filter(([x,y,z])=>Math.abs(x-s.x)<21&&Math.abs(y-s.y)<21&&z<s.z+(body?s.h:0)&&(s.rk||z+3>s.z+s.foot[0]*s.h*cos(s.lean)+s.foot[1]*s.depth*sin(s.lean)))
    if(!pts.length)continue
    const cells=new Map()
    for(const pt of pts){
      const key=Math.floor(pt[0])*2048+Math.floor(pt[1])
      if(!cells.has(key))cells.set(key,[])
      cells.get(key).push(pt)
    }
    const {F,v}=s.rk?rockModels[s.rk-1][lod]:s.farOnly?models[1]:models[lod],P=v.map(p=>project(s,p,true))
    for(let t=0;t<F.length;t+=3){
      const a=F[t],b=F[t+1],c=F[t+2]
      if(!body&&min(v[a][1],v[b][1],v[c][1])>=-.32)continue
      const [x,y,z]=P[a],[X,Y,Z]=P[b],[u,w,h]=P[c],det=(X-x)*(w-y)-(Y-y)*(u-x)
      if(Math.abs(det)<1e-10)continue
      const left=min(x,X,u),right=max(x,X,u),bottom=min(y,Y,w),top=max(y,Y,w)
      for(let A=Math.floor(left);A<=right;A++)for(let D=Math.floor(bottom);D<=top;D++)for(const [px,py,g] of cells.get(A*2048+D)||[]){
        if(px<left||px>right||py<bottom||py>top)continue
        const B=((px-x)*(w-y)-(py-y)*(u-x))/det,C=((py-y)*(X-x)-(px-x)*(Y-y))/det
        if(B<0||C<0||B+C>1)continue
        const ground=visible?world.soleGround(px-600,550-py):g
        const d=z+(Z-z)*B+(h-z)*C-ground
        if(d>(body ? .32 : 0)&&d<2.4){hits++;ids.add(i)}
      }
    }
  }
  return [hits,[...ids]]
}

test('CW1 / L6P 全部近遠底緣，露底不超過 2 cm，豁免 0',()=>{
  assert.deepEqual([cw.length,va.length,pillars.length],[180,386,6])
  assert.equal(rows.length,1144)
  assert.ok(rows.some(r=>r.b.peak>50))
  for(const {i,lod,f} of rows){
    assert.ok(f.count>0 && f.peak<=.02,JSON.stringify({i,lod,f}))
  }
  const shader=file('dev/render/cliff.mjs')
  for(const token of ['smoothstep(-.46,-.32,position.y)','vec3(position.x,cwBed.xy)','cwBed.setXYZ(m.count,s.foot[0],s.foot[1],s.single?1:0)','texture2D(cwStone'])
    assert.ok(shader.includes(token),token)
  assert.ok(html.includes('soleGround,rock:GT.cliff'))
})
test('谷西山徑左右 2.6 m，高 2.4 m，兩級崖腳均不入侵',()=>{
  assert.deepEqual(crossings(),[0,[]])
})
test('谷口岩塊驗可見地表，新調路肩另驗走面，上方 32 cm 到 2.4 m 保持淨空',()=>{
  assert.deepEqual(crossings(true),[0,[]])
  assert.deepEqual(crossings(true,false),[0,[]])
})
if(process.env.CLIFF_CSV)(await import('node:fs')).writeFileSync(process.env.CLIFF_CSV,csv(rows))
function csv(rows){
  const lines=['id,zone,lod,x,y,z,peak_x,peak_y,before_m,over_5cm_m,after_peak_x,after_peak_y,after_m,samples_before,samples_after']
  for(const {i,group,lod,s,b,f} of rows)lines.push([i,group,lod,...[s.x,s.y,s.z,b.x,b.y,b.peak,b.length,f.x,f.y,f.peak].map(x=>x.toFixed(5)),b.count,f.count].join(','))
  return lines.join('\n')+'\n'
}

// 從指定眼位向北投射。用透視除法後的倒數深度，判斷岩面是否真的擋在地形前。
// 每個 2.5 m 格的兩個三角形各分成 64² 個等面積小三角形，取重心，按斜面積加權。
function exposed(model,lod){
  const eye=world.gridH(850,985)+1.65
  const screen=([x,y,z])=>[(x-850)/(y-985),(z-eye)/(y-985),1/(y-985)]
  const bins=new Map(),key=(x,y)=>x*1024+y
  for(let x=840;x<865;x+=2.5)for(let y=987.5;y<1010;y+=2.5){
    for(const sign of [1,-1]){
      const a=sign===1?x:x+2.5,b=sign===1?y:y+2.5,d=2.5*sign
      const h=world.gridH(a,b),u=world.gridH(a+d,b)-h,w=world.gridH(a,b+d)-h
      if(hypot(u,w)<2.5*1.1)continue
      const n=64,area=1.25*hypot(2.5,u,w)/(n*n)
      for(let i=0;i<n;i++)for(let j=0;j<n;j++){
        let r=(i+1/3)/n,t=(j+1/3)/n
        if(r+t>1){r=1-r;t=1-t}
        const z=h+u*r+w*t
        if(z>=24)continue
        const [X,Y,Z]=screen([a+d*r,b+d*t,z])
        if(Math.abs(X)>1||Y<-.32||Y>.8)continue
        const k=key(Math.floor(32*X),Math.floor(32*Y))
        if(!bins.has(k))bins.set(k,[])
        bins.get(k).push({X,Y,Z,area})
      }
    }
  }
  for(const s of [...va,...rocks]){
    const {v,F}=s.rk?rockModels[s.rk-1][lod]:s.farOnly?models[1]:model
    if(s.y+17<987.5||s.y-17>1010||Math.abs(s.x-850)>42)continue
    const p=v.map(pt=>screen(project(s,pt,true)))
    for(let i=0;i<F.length;i+=3){
      const [x,y,z]=p[F[i]],[a,b,c]=p[F[i+1]],[d,e,f]=p[F[i+2]]
      if(min(z,c,f)<=0)continue
      const det=(a-x)*(e-y)-(b-y)*(d-x)
      if(Math.abs(det)<1e-12)continue
      const left=Math.floor(32*max(-1,min(x,a,d))),right=Math.floor(32*min(1,max(x,a,d)))
      const low=Math.floor(32*max(-.32,min(y,b,e))),high=Math.floor(32*min(.8,max(y,b,e)))
      for(let j=left;j<=right;j++)for(let k=low;k<=high;k++){
        const samples=bins.get(key(j,k))
        if(!samples)continue
        for(const q of samples){
          if(!q.area)continue
          const r=((q.X-x)*(e-y)-(q.Y-y)*(d-x))/det
          const t=((q.Y-y)*(a-x)-(q.X-x)*(b-y))/det
          if(r>=0&&t>=0&&r+t<=1&&z+r*(c-z)+t*(f-z)>q.Z)q.area=0
        }
      }
    }
  }
  let area=0
  for(const list of bins.values())for(const q of list)area+=q.area
  return area
}
test('界門谷 (850,985) 向北，近遠兩級未被岩壁遮住的陡坡各低於 0.05 平方公尺',()=>{
  const areas=models.slice(0,2).map(exposed)
  console.log('谷口陡坡未遮面積（平方公尺）',areas)
  for(const area of areas)assert.ok(area<.05,area+' m²')
})

test('谷口不再縮小岩牆當散石，近模全數送繪時相對原 376 塊增加不超過八萬面',()=>{
  assert.equal(va.filter(s=>s.row===10).length,6)
  assert.ok(va.every(s=>s.row<=10))
  const far=va.filter(s=>s.farOnly).length
  assert.equal(far,9)
  const delta=(va.length-far-376)*models[0].F.length/3+far*models[1].F.length/3+rocks.reduce((sum,s)=>sum+rockModels[s.rk-1][0].F.length/3,0)
  assert.ok(delta<=80000,delta+' 面')
})

// 固定眼位朝指定的裸坡取樣。把視線當成深度軸，插值交點與眼位的距離。
// 只量中間是否有岩石，地形本身不計入遮蔽物。
function covered(lod,ex,ey,x,y){
  const ez=world.gridH(ex,ey)+1.65,dx=x-ex,dy=y-ey,dz=world.soleGround(x-600,550-y)-ez
  const d2=dx*dx+dy*dy
  for(const s of [...va,...rocks]){
    if(hypot(s.x-x,s.y-y)>18)continue
    const {v,F}=s.rk?rockModels[s.rk-1][lod]:models[s.farOnly?1:lod]
    const p=v.map(pt=>{
      const [X,Y,Z]=project(s,pt,true)
      const t=((X-ex)*dx+(Y-ey)*dy)/d2
      return [(X-ex)*dy-(Y-ey)*dx,Z-ez-t*dz,t]
    })
    for(let i=0;i<F.length;i+=3){
      const [a,b,c]=p[F[i]],[d,e,f]=p[F[i+1]],[g,h,k]=p[F[i+2]]
      const det=(d-a)*(h-b)-(g-a)*(e-b)
      if(Math.abs(det)<1e-10)continue
      const u=(b*g-a*h)/det,w=(a*e-b*d)/det
      if(u<0||w<0||u+w>1)continue
      const t=c+u*(f-c)+w*(k-c)
      if(t>0&&t<1)return true
    }
  }
  return false
}

test('玩家眼位朝崖端，兩級均有岩面遮住裸坡取樣點',()=>{
  const points=[
    [968,1094,1002,1097],[969,1084,1002,1094],[966,1095,997,1097],
    [881,1095,847,1096],
    [762,1025,780,1025],[762,1025,781,1025],[762,1025,782,1025],
  ]
  for(const lod of [0,1])for(const p of points)assert.ok(covered(lod,...p),[lod,...p].join(','))
})

// 山徑斜切岩面時，最底圈已埋入仍可能露出半空中的尖角。驗完整三角面，
// 包括跨過地形格線的大三角形，兩級都按最長邊每 5 cm 細分。
test('山徑右肩收尖後，近遠模都留在可見斜坡下',()=>{
  const ids=va.flatMap((s,i)=>s.shoulder?[i]:[])
  assert.deepEqual(ids,[335,337,339,346,348,351,352])
  for(const i of ids)for(const lod of [0,1]){
    const {v,F}=models[lod],p=v.map(pt=>project(va[i],pt,true))
    const len=(a,b)=>hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
    let peak=-Infinity
    for(let k=0;k<F.length;k+=3){
      const a=p[F[k]],b=p[F[k+1]],c=p[F[k+2]]
      const n=max(1,Math.ceil(max(len(a,b),len(a,c),len(b,c))/.05))
      for(let j=0;j<=n;j++)for(let l=0;l<=n-j;l++){
        const u=j/n,w=l/n,t=1-u-w
        const x=t*a[0]+u*b[0]+w*c[0],y=t*a[1]+u*b[1]+w*c[1],z=t*a[2]+u*b[2]+w*c[2]
        peak=max(peak,z-world.soleGround(x-600,550-y))
      }
    }
    console.log('路肩最高點相對坡面',i,lod,peak)
    assert.ok(peak<-.1,JSON.stringify({i,lod,peak}))
  }
})
