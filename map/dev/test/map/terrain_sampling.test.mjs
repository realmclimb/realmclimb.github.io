import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const src=html.slice(html.indexOf('terrMat=new THREE.MeshLambertMaterial'),html.indexOf('weatherFX?.ground(terrMat'))
function compile(webgl2,tex,deriv,lod){
 const renderer={capabilities:{isWebGL2:webgl2,maxTextures:tex},extensions:{has:k=>k==='OES_standard_derivatives'?deriv:k==='EXT_shader_texture_lod'&&lod}}
 const mat=Function('renderer','const THREE={MeshLambertMaterial:class{userData={}}},TX={},GT={},UT={},UZONE={};let terrMat;\n'+src+'\nreturn terrMat')(renderer)
 const sh={vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\nvoid main(){\n#include <color_fragment>\n}',uniforms:{}}
 mat.onBeforeCompile(sh)
 return [mat,sh.fragmentShader]
}
test('地形所有常數 smoothstep 都遞增，反向權重用補數',()=>{
 const [,s]=compile(true,16,true,true)
 let count=0
 for(const [,a,b] of s.matchAll(/smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)){
  assert.ok(+a<+b,'reversed '+a+' '+b);count++
 }
 assert.ok(count>=12)
 assert.ok(s.includes('1.-smoothstep(0.5,0.78,rn.y)'))
 const smooth=(a,b,y)=>{const t=Math.max(0,Math.min(1,(y-a)/(b-a)));return t*t*(3-2*t)}
 for(let i=-1000;i<=1000;i++)assert.ok(Math.abs(smooth(.78,.5,i/1000)-(1-smooth(.5,.78,i/1000)))<1e-12)
})
test('WebGL 1/2 高低貼圖數，分支內不使用隱式導數，側投影雜訊不裁切',()=>{
 for(const tex of [8,16])for(const [gl,d,l] of [[true,false,false],[false,true,true],[false,true,false],[false,false,true],[false,false,false]]){
  const [mat,s]=compile(gl,tex,d,l)
  assert.equal(s.includes('#define tCl2 tCl'),tex<12)
  const grad=gl||d&&l
  assert.equal(!!mat.defines?.RC_GRAD,grad)
  assert.equal(!!mat.extensions?.shaderTextureLOD,grad)
  assert.equal(!!mat.defines?.RC_SLOPE,gl||d)
  const body=s.slice(s.indexOf('void main()')).replace(/\/\/[^\n]*/g,'')
  let depth=0
  for(const line of body.split(/[;\n]/)){
   if(/\b(texture2D|tt|terrainTap|dFdx|dFdy)\(/.test(line)){
    assert.equal(depth,1,line)
    assert.ok(!/\bif\s*\(|\?/.test(line),line)
   }
   depth+=(line.match(/\{/g)||[]).length-(line.match(/\}/g)||[]).length
  }
  assert.equal(depth,0)
  assert.ok(body.includes('float yw=vWp.y+(texture2D(tG,'))
  const tap=s.slice(s.indexOf('vec3 terrainTap'),s.indexOf('vec3 tt('))
  assert.ok(/dFdx\(uv\),dy=dFdy\(uv\);\s*if\(!needed\)return vec3\(0\.\);\s*return texture2DGradEXT\(t,uv,dx,dy\)/.test(tap))
  assert.ok(/#else\s*return texture2D\(t,uv\)\.rgb;\s*#endif/.test(tap))
 }
})
