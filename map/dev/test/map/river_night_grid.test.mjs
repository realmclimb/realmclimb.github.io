import {readFileSync} from 'node:fs'
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
function cut(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+1);check(i>=0&&j>i,a);return html.slice(i,j)}
const fragment=cut('float near=smoothstep(8.,30.,cd);','if(uQ>1.5){')
const glsl=fragment.match(/float gridFade=([^;]+);/)?.[1]||'1.'
const factor=new Function('uQ','riverNight','near','mix','return '+glsl)
const mix=(a,b,t)=>a+(b-a)*t
for(const q of [0,1,2,3,4])for(const night of [0,.5,1])for(const d of [0,8,19,30,50]){
 const t=Math.min(1,Math.max(0,(d-8)/22)),near=t*t*(3-2*t)
 const v=factor(q,night,near,mix)
 const want=q===1?1-night*(1-near):1
 check(Math.abs(v-want)<1e-8,'grid fade '+[q,night,d])
}
check(fragment.includes(':gridFade*step(.985,fract(sin(dot(floor(p*6.')&&fragment.match(/gridFade/g)?.length===2,'only random sparkles')
check(fragment.includes('pow(sd,700.)*6.+pow(sd,90.)*.45+')&&fragment.includes('uQ>2.5?smoothstep(.64,.86,l1*.62+l2*.38)*(1.-smoothstep(11.,31.,cd))'),'sun and high tiers')
