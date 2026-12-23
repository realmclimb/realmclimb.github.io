// 從谷中央往兩側走，回報停下的位置與岩面的距離
process.on('unhandledRejection',()=>{})
const W=process.argv[2],{loadWorld}=await import(W+'/map/dev/test/audit/world.mjs');import {readFileSync} from 'node:fs'
const w=await loadWorld({map:W+'/map',models:'/home/claude/fixwork/m_rel'}),m=readFileSync('/dev/shm/cw2/mask.bin')
const rock=(x,y)=>m[(((y-932)/.25)|0)*1160+(((x-780)/.25)|0)]
let gap=[],into=0
for(let y=960;y<=1094;y+=.5)for(const s of[-1,1]){let x=925+s*30;while(Math.abs(x-925)<100&&!w.blocked(x+s*.05,y,w.gridH(x,y)))x+=s*.05;let d=0;while(d<6&&!rock(x+s*d,y))d+=.05;gap.push([d,x,y]);if(rock(x,y)){into++;console.log('裡',x.toFixed(2),y)}}
gap=gap.filter(g=>g[2]>978&&!(g[1]<866&&g[2]<1006));gap.sort((a,b)=>b[0]-a[0]);console.log('停在岩裡',into,'離岩最遠',gap.slice(0,8).map(g=>g.map(v=>v.toFixed(2)).join(' ')).join(' | '),'中位',gap[gap.length>>1][0].toFixed(2));process.exit(0)
