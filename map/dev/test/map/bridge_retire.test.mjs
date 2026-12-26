import {readFileSync} from 'node:fs'
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
function cut(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+1);check(i>=0&&j>i,a);return html.slice(i,j)}
const code=cut('let bridgeQuality=', 'function buildWaterfall(')
 .replace("import('./dev/render/bridge_base.mjs')","Promise.resolve(api)")
 .replace("import('./dev/render/rigging.mjs')","Promise.resolve({rigging:()=>null})")
for(const merged of [true,false])for(const fail of [true,false]){
 const resource=()=>({calls:0,dispose(){this.calls++}})
 const stone=resource(),wood=resource(),tex=resource(),boxG=resource(),cylinder=resource(),ramp=resource()
 stone.map=wood.map=tex;cylinder.type='CylinderGeometry';ramp.userData={mergeOK:1}
 const bridgeOld=[{geometry:boxG,material:stone},{geometry:cylinder,material:wood},{geometry:ramp,material:stone}]
 const batch={geometry:resource(),material:{...resource(),map:tex}}
 const live=new Set(merged?[batch]:bridgeOld)
 const scene={remove:o=>live.delete(o),getObjectByName:()=>merged?batch:null}
 const api={async createBridgeBases(){if(fail)throw Error('offline');return []},setBridgeQuality(){}}
 const run=new Function('api','bridgeOld','scene','boxG','batch','merged',`
 const entryWest=()=>false,afterReveal=null,bounded=p=>p,asset=()=>{},QN='high',THREE={},renderer={},BRPLAN=[],gridH=()=>0,mPhong=()=>{},console={warn(a,b){if(b!=="offline")throw Error(b)}}
 `+code+`
 if(merged&&typeof bridgeBatch!=='undefined')bridgeBatch={mesh:batch,geometry:batch.geometry,material:batch.material}
 return buildBridgeBases()
 `)
 await run(api,bridgeOld,scene,boxG,batch,merged)
 check(bridgeOld.length===(fail?3:0),'retained bridgeOld')
 check(live.size===(fail?(merged?1:3):0),'wrong scene')
 check([boxG,stone,wood,tex].every(x=>!x.calls),'shared resource')
 check([cylinder,ramp].every(x=>x.calls===+!fail),'source geometry')
 check([batch.geometry,batch.material].every(x=>x.calls===+(merged&&!fail)),'batch')
}
check(html.includes('if(tint)bridgeBatch={mesh:mm,geometry:mg,material:mat}'),'batch ownership')
