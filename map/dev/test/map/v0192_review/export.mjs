import fs from 'fs'
export async function go(w){
let {waterMat:m,waters,gridH,tideAt:wa,heroFloor,blocked,slopeAt,camera}=w;let data={vs:m.vertexShader,fs:m.fragmentShader,waters:waters.slice(0,7).map(({m,base,fac,f,y0})=>({base,fac,f,y0,a:Object.fromEntries(Object.entries(m.geometry.attributes).map(([k,v])=>[k,[...v.array]])),i:[...m.geometry.index.array]}))}
fs.writeFileSync('map/wet.json',JSON.stringify(data))
let out=[]
for(let y=808;y<=890;y+=.25)for(let x=545;x<=608;x+=.25){let old=wa('low',x,y,true),low=wa('low',x,y),hi0=wa('high',x,y,true),hi=wa('high',x,y),g=gridH(x,y);if(low<-100)continue;let z=heroFloor(x,y,g);out.push([x,y,g,z,old,low,hi0,hi,+blocked(x,y,z,true),slopeAt(x,y)].join(','))}
fs.writeFileSync('tide.csv',out.join('\n'))
for(let [x,y] of [[594,830],[585,820],[584,820],[558,870],[585,845],[652,592],[640,650],[840,660],[872,897],[561,850],[565,865]]){
wa('low',x,y);let a=[];for(let i=-314;i<=314;i++){camera.position.set(x-600,gridH(x,y)+8,550-y);camera.lookAt(x-600+Math.sin(i*.01),1,550-y-Math.cos(i*.01));camera.updateMatrixWorld();a.push(m.userData.level())}
let j=a.findIndex((v,i)=>i&&Math.abs(v-a[i-1])>.24&&Math.min(v,a[i-1])>-10&&Math.max(v,a[i-1])<camera.position.y-.05);if(j>=0)console.log('switch',x,y,j-314,a.slice(j-1,j+1));}
}
