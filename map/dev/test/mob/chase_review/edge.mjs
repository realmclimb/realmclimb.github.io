import {go,sites} from './audit.mjs'
for(let k of ['tree','pile'])for(let sp of ['boar','lynx','marsh','wolf']){
 let [x,y]=sites[k]
 for(let i=0;i<4;i++){
 sites[k]=[x,y,k==='tree'?1.38:2.65,1.57*i+.2]
 try{let q=go(sp,k,121+i,{static:true,trace:'tr/e'+k+sp+i+'.json'})
 console.log(JSON.stringify(q))}catch(e){console.error(k,sp,e.message)}
 }
}
