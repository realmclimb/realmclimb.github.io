import {createRequire} from 'module'
import {flip} from './map/dev/render/river_mirror.mjs'
import {sheet,at,impacts} from './map/dev/render/waterfall.mjs'
import fs from 'fs'
const T=createRequire(import.meta.url)('./map/vendor/three-0.128.0/three.min.js'),grid=new Float32Array(fs.readFileSync('G.bin').buffer)
function raw(x,y){x/=2.5;y/=2.5;let i=Math.floor(x)+481*Math.floor(y);x%=1;y%=1;return (grid[i]*(1-x)+grid[i+1]*x)*(1-y)+(grid[i+481]*(1-x)+grid[i+482]*x)*y}
const ground = (x, y) => Math.max(raw(x, y), raw(x + 1.1, y), raw(x - 1.1, y), raw(x, y + 1.1), raw(x, y - 1.1))
for(let pool of [4.2,4.32]){let r=sheet(ground,pool,{ half: 9.0, cols: 36, rows: 96, speed: 2.6, lift: 0.35, seed: 1 }),ends=r.lines.map(a=>a.at(-1)),s=ends.map(a=>a[0]),h=ends.map(a=>a[1]);console.log(pool,'s',Math.min(...s),Math.max(...s),'h',Math.min(...h),Math.max(...h),'cutoff',s.filter(z=>z>40).length,'hits',impacts(r.lines).length)}
for(let pitch of [-30,0,25,27.5,28,35,55]){
let c=new T.PerspectiveCamera(55,16/9,.2,9000),f=new T.PerspectiveCamera();c.position.set(0,2,0);c.rotation.x=pitch*Math.PI/180;c.updateMatrixWorld();flip(T,c,0,f);let p=[-1,1,5,15].map(h=>new T.Vector3(0,h,-15).project(f).z.toFixed(3));console.log(pitch,p)}
