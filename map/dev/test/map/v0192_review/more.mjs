import fs from 'fs'
export async function go(w){
let {gridH,tideAt,blocked,heroFloor,slopeAt}=w
for(let [x,y] of [[621,590],[621,591],[652,592],[584,820],[576.048,862.905],[580,853],[563.75,842.75],[564,840.5],[606,725],[735.3875,460.2],[925,1088.45],[980.30584,978.79942]]){
 let h=gridH(x,y),g=heroFloor(x,y,h+10);console.log('test',x,y,h,g,blocked(x,y,g,true),...['low','mid','high'].map(t=>tideAt(t,x,y)))}
let events=[]
for(let x=604;x<=700.0001;x+=.02)for(let s of [-1,1]){
let z=heroFloor(x,592,20);events.push([x,s,z,+blocked(x,592+1.169*s,z,true),+blocked(x,592+1.171*s,z,true)])}
console.log('inside',events.filter(r=>r[3]).length,events.filter(r=>!r[4]).length)
let data=[]
for(let n of ['low','mid','high']){
 for(let c of [...new Set([...w.COLS.values()].flat())].filter(c=>c.l===8035||c.l===8029)){
 let {x,y}=c;data.push([n,x,y,tideAt(n,x,y),gridH(x,y)])}
}
console.log(JSON.stringify(data))
}
