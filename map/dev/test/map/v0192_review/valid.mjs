import fs from 'fs'
export async function go(w){
const {heroFloor,blocked,slopeAt,gridH,tideAt,waterMat,camera}=w
let rows=fs.readFileSync('contact.csv','utf8').trim().split(/\r?\n/).slice(1),C=JSON.parse(fs.readFileSync('level.json')).cols,O=[]
const lines={HU1:[1707],FL5:[1872],L6P:[1880],L6:[1882,1883],P16:[8035],A47:[8029],WG:[1817,1819],WGbase:[1812,1815,1816,1819],CWC:[1833],VAL:[1885]}
for(let r of rows){
 let [n,...a]=r.split(','),[i,l,x,y,H,d,g,m,side]=a.map(Number),c=C.filter(b=>lines[n].includes(b.l)&&(b.l!==1819||('bot'in b)===(n=='WG')))[i-1]
 let u=[0,1,0,-1][side],v=[1,0,-1,0][side],dx=c.circle?(x-c.x)/(c.r+.35):u*c.c-v*c.s,dy=c.circle?(y-c.y)/(c.r+.35):u*c.s+v*c.c
 function check(t){
 let X=x+t*dx,Y=y+t*dy,h=gridH(X,Y),s=tideAt('mid',X,Y,false),z=heroFloor(X,Y,h)
 if(n==='WG')z=H
 if(s-z>1.108)z=s-1.078
 return [z,+blocked(X,Y,z,true),slopeAt(X,Y),s]}
 let [h,b,s,ws]=check(.002),[h1,b1]=check(.45),[h2,b2]=check(.2),inside=+blocked(x-dx*.002,y-dy*.002,h,true)
 O.push([h,b,s,ws,inside,b1||b2,Math.max(Math.abs(h1-h),Math.abs(h2-h)),dx,dy].join(','))
}
fs.writeFileSync('valid.csv',O.join('\n'))
for(let [x,y,z] of [[565,865,8],[584,820,6],[590,790,7],[652,592,15],[580,844,6],[558,870,8]]){
 for(let t of ['low','high']){tideAt(t,x,y);let a=[]
 for(let i=-80;i<=80;i++){camera.position.set(x-600,z,550-y);camera.lookAt(x-600+Math.sin(i*.01),z-1,550-y-Math.cos(i*.01));camera.updateMatrixWorld();a.push(waterMat.userData.level())}
 let j=a.findIndex((v,i)=>i&&Math.abs(v-a[i-1])>.5);if(j>0)console.log('jump',x,y,t,j-80,a.slice(j-1,j+1))}
}
}
