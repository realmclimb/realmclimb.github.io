// 土路凹口：從路面每 0.5 公尺朝十六個方向走 14 公尺，回報走進岩石的終點
process.on('unhandledRejection',()=>{})
const W=process.argv[2],{loadWorld}=await import(W+'/map/dev/test/audit/world.mjs');import {readFileSync} from 'node:fs'
const w=await loadWorld({map:W+'/map',models:'/home/claude/fixwork/m_rel'}),m=readFileSync('/dev/shm/cw2/mask.bin'),H=w.gridH
const rock=(x,y)=>m[(((y-932)/.25)|0)*1160+(((x-780)/.25)|0)];const bad={};let n=0,most=0
for(let t=0;t<=1;t+=.0125)for(let k=0;k<16;k++){let x=878-38*t,y=1010.5-28.5*t;const a=k*Math.PI/8;for(let i=0;i<280;i++){const X=x+Math.sin(a)*.05,Y=y+Math.cos(a)*.05;if(w.blocked(X,Y,H(X,Y))||H(X,Y)-H(x,y)>.12)break;x=X;y=Y}n++;if(rock(x,y)){const q=Math.round(x)+','+Math.round(y);let d=0;for(;d<3;d+=.05){let o=false;for(let r=0;r<16;r++)if(!rock(x+Math.sin(r*.3927)*d,y+Math.cos(r*.3927)*d)){o=true;break}if(o)break}bad[q]=Math.max(bad[q]||0,+d.toFixed(2))}}
console.log('走測',n,'停在岩裡',JSON.stringify(bad));process.exit(0)
