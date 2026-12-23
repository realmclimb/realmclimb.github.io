import fs from 'node:fs'
export async function go(w){
let {tideAt,gridH,heroFloor,slopeAt,waterAt,waters}=w
for(let t of ['low','mid','high']){
let res={}
for(let X=545;X<610;X+=.25)for(let Y=800;Y<900;Y+=.25){
let a=tideAt(t,X,Y,true),b=tideAt(t,X,Y,false),h=gridH(X,Y);if(a===b)continue
for(let d of [0,.3,.6,1.028,1.108])if((a-h>d)!=(b-h>d)){let k=res[d]??={n:0,ex:null};k.n++;if(!k.ex&&slopeAt(X,Y)<.6&&!w.blocked(X,Y,h,true)&&Math.abs(heroFloor(X,Y,h)-h)<.05)k.ex=[X,Y,h,a,b].map(v=>+v.toFixed(3))}
} console.log(t,JSON.stringify(res),[820.01,819.99,850,870,885].map(y=>[y,waterAt(584-(y-820)*.2,y)]))
}
console.log('waters',waters.length)
let g=waters[0].m.geometry;fs.writeFileSync('river.json',JSON.stringify({p:[...g.attributes.position.array],i:[...g.index.array],b:waters[0].base,f:waters[0].fac}))
}
