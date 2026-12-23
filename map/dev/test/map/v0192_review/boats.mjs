import fs from 'fs'
export async function go(w){
const {gridH,heroFloor,blocked,slopeAt,tideAt,THREE:T}=w
let sl=w.LAZY.A47n.slots[0],m=sl.mk(await w.mdl('A47n'));sl.g.add(m);w.scene.updateMatrixWorld(true)
m.traverse(o=>{if(!o.isMesh)return;let v=new T.Vector3(),idx=o.geometry.index.array,out=new Float64Array(idx.length*3);for(let [j,i] of idx.entries()){v.fromBufferAttribute(o.geometry.attributes.position,i).applyMatrix4(o.matrixWorld);out.set([v.x+600,550-v.z,v.y],j*3)}fs.writeFileSync('boat.geo',Buffer.from(out.buffer))})
let lines=fs.readFileSync('adjust.csv','utf8').trim().split(/\r?\n/).slice(1).filter(r=>/^(P16|A47),/.test(r)),O=[]
for(let r of lines){let [n,...a]=r.split(','),[i,l,x,y,h,d,g,s,side,oc,ic,ap,dz,dx,dy]=a.map(Number)
let c=[...new Set([...w.COLS.values()].flat())].filter(c=>c.l===l)[i-1]
function base(t){let z=tideAt(t,c.x,c.y),b=gridH(c.x,c.y);return n=='P16'?Math.max(z-.3,b-.05):Math.max(z-.95,b)}
for(let t of ['low','mid','high']){
let f=base(t)-base('mid')
function at(u){let X=x+dx*u,Y=y+dy*u,z=heroFloor(X,Y,gridH(X,Y)),ws=tideAt(t,X,Y);if(ws-z>1.108)z=ws-1.078;return [z,+blocked(X,Y,z,true)]}
let [z,b]=at(.002),[q,a1]=at(.2),[v,a2]=at(.45)
O.push([n,t,i,x,y,z,f,+(b==0&&!a1&&!a2&&Math.abs(q-z)<.4&&Math.abs(v-z)<.4&&s<1.15&&blocked(x-.002*dx,y-.002*dy,z,true))].join(','))}}
fs.writeFileSync('boats.txt',O.join('\n'))
}
