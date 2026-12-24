import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import T from 'three'

// 直接建正式頁的幾何，檢查每一段（含彎道），不要另抄一份河道或網格算法。
const page = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
function section(start, stop) {
  const i = page.indexOf(start), j = page.indexOf(stop, i)
  assert.ok(i >= 0 && j > i, start)
  return page.slice(i, j)
}
const build = new Function('THREE', 'scene', 'waterMat', 'L', 'CL', 'gridH', [
  section('const RIV=[', 'const BELO='),
  section('const BELO=', ';') + ';',
  section('const tf=s=>', 'let tide='),
  section('const waters=[];', 'function buildWater()'),
  section(' RIV.forEach(r=>ribbon', '\n}'),
  'function tide(o) {',
  section(' for(const w of waters){if(w.base)', '\n document.querySelectorAll'),
  '} return {waters, RIV, TIDE, tide}',
].join('\n'))
const { waters, RIV, TIDE, tide } = build(T, new T.Scene(), new T.MeshBasicMaterial(),
  (a,b,t) => a+(b-a)*t, T.MathUtils.clamp, (x,y) => 2*Math.sin(x+y))

test('六條河與四片水域沒有反向面或零面積三角形，水面邊界連同端點全部收淡', () => {
  assert.equal(RIV.length, 6)
  assert.equal(waters.length, RIV.length + 4)
  for (const {m} of waters) {
    const g = m.geometry, { position, bank, flow } = g.attributes
    assert.equal(position.count, bank.count)
    assert.equal(position.count, flow.count)
    const edges = new Map(), seen = new Map(), turn = g.attributes.turn
    const point = i => new T.Vector3().fromBufferAttribute(position, i)
    // 轉角那一排頂點放兩份（前後流向不同），位置與離岸距離必須完全重合，邊界照位置判斷
    const same = Array.from({ length: position.count }, (_, i) => {
      const k = point(i).toArray().join(',')
      if (!seen.has(k)) seen.set(k, i)
      const first = seen.get(k)
      for (let j = 0; j < 3; j++) assert.equal(bank.array[i*3+j], bank.array[first*3+j])
      return first
    })
    assert.equal(turn.count, position.count)
    for (let i = 0; i < g.index.count; i += 3) {
      const tri = g.index.array.slice(i, i+3)
      const [a,b,c] = Array.from(tri, point)
      assert.ok(b.sub(a).cross(c.sub(a)).y > 0, '折回或退化的水面 ' + tri)
      for (let j = 0; j < 3; j++) {
        const pair = [same[tri[j]], same[tri[(j+1)%3]]].sort((x,y)=>x-y)
        const key = pair.join(',')
        if (edges.has(key)) edges.delete(key)
        else edges.set(key, pair)
      }
    }
    assert.ok(edges.size > 2)
    for (const [i,j] of edges.values()) {
      // 必須是同一分量在兩端為零，否則端點之間內插後仍會露出硬邊。
      assert.ok([0,1,2].some(k => bank.array[i*3+k] === 0 && bank.array[j*3+k] === 0))
    }
  }
})

test('河道轉彎：同一片三角形裡流向固定，只在轉角那一排由前段換到後段', () => {
  let bends = 0
  for (const {m} of waters.slice(0, RIV.length)) {
    const { flow, turn } = m.geometry.attributes, idx = m.geometry.index
    for (let i = 0; i < idx.count; i += 3) {
      const t = [0,1,2].map(k => idx.getX(i+k))
      for (const k of t) {
        assert.equal(flow.getX(k), flow.getX(t[0]))
        assert.equal(flow.getY(k), flow.getY(t[0]))
        if (t.some(q => turn.getZ(q) > 0)) {
          assert.equal(turn.getX(k), turn.getX(t[0]))
          assert.equal(turn.getY(k), turn.getY(t[0]))
        }
      }
      if (t.some(q => turn.getZ(q) > 0)) bends++
    }
  }
  assert.ok(bends > 30)
})

test('三種潮位來回切換，兩岸到河心都保持同一潮高，端點以外不挖空', () => {
  for (const offset of [TIDE.high,TIDE.low,TIDE.mid,TIDE.high]) {
    tide(offset)
    for (const {m,base,fac} of waters.filter(w => w.base)) {
      const { position, bank } = m.geometry.attributes
      assert.equal(position.count, base.length)
      for (let i=0; i<base.length; i+=4) {
        const h = base[i]+offset*fac[i]
        for (let k=0;k<4;k++) assert.ok(Math.abs(position.getY(i+k)-h)<1e-5,
          '岸邊不能折出水面側壁')
        if (i>0 && i<base.length-4) {
          const center = new T.Vector3().fromBufferAttribute(bank,i+1)
            .lerp(new T.Vector3().fromBufferAttribute(bank,i+2), .5)
          assert.ok(Math.min(...center.toArray()) >= 1.65)
        }
      }
    }
  }
})

test('塔腳取樣到外圈，河岸的塔基與牆基都伸入河床、接齊最下層石材', async () => {
  const make = new Function('THREE','loadGLB','gridH','box',`
    const scene=new THREE.Scene(), wallLOD=()=>{}, E=(x,y,h)=>new THREE.Vector3(x-600,h,550-y)
    const dryTowerSites=[],towerStone=()=>{};let TOWERM, WALLM
    const quayWet=()=>false, quayBase=()=>{}   // 岸牆模型另有 quay_fit 測試，這裡只驗原本的石砌基座
    const TSEG=[[632,276,6.2,[],null]], WSEG=[[632,285,632,296,6.2,[{}]]]
    ${section('async function towerModels(n=0)', "console.log('tower model fail")}throw e}}
    ${section('function seamNormals(', '\nasync function wallModels()')}
    ${section('async function wallModels()', "console.log('wall model fail")}throw e}}
    return Promise.all([towerModels(), wallModels()])
  `)
  const bases = []
  // 在塔的最外 0.3 m 才下降的斜岸，舊取樣範圍會漏掉。
  await make(T, async () => ({scene:new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial())}),
    (x,y) => x>636.2 || y>=285 ? -2 : 6.2, (...p) => bases.push(p))
  assert.equal(bases.length, 3)
  for (const [x,y,base,width,depth,height] of bases) {
    assert.ok(base < -2 && base+height > 6.05)
    if (y===276) assert.ok(width>=8.94 && depth>=8.94)
    else assert.ok(depth>=2.77 && width>=5.5)
  }
})

test('潮位柱旁的斜坡在原河帶外，高潮時水面水平伸進乾岸', () => {
  // 艾柏河西岸 Y=222，實測地面 X=626 約 1.37 m，X=628 約 -0.32 m。
  const ground = x => 1.37 - .85*(x-626)
  const river = build(T, new T.Scene(), new T.MeshBasicMaterial(),
    (a,b,t)=>a+(b-a)*t, T.MathUtils.clamp, ground)
  river.tide(TIDE.high)
  const {position} = river.waters[0].m.geometry.attributes
  let count = 0
  for(let i=0;i<position.count;i+=4){
    if(Math.abs(550-position.getZ(i)-222)>6)continue
    const k=position.getX(i)<position.getX(i+3)?i:i+3
    assert.ok(ground(position.getX(k)+600)>TIDE.high)
    assert.ok(Math.abs(position.getY(k)-TIDE.high)<1e-5)
    count++
  }
  assert.ok(count>=2)
})

test('各畫質疊完浪峰後仍受同一道斷續岸線限制，淺水的深度淡出保留', () => {
  const shader = section('float fm=texture2D(tF', 'gl_FragColor=vec4(col,a);')
  // look / surfaces 會在最後混色之前提高 foam，按浪峰已達 1 的最壞情況驗收。
  const mask = section('float edge=1.-smoothstep(', 'float foam=')
  const smoothstep = (lo,hi,x) => {
    const t=T.MathUtils.clamp((x-lo)/(hi-lo),0,1)
    return t*t*(3-2*t)
  }
  const sample = new Function('smoothstep','max','dist','fm','fm2','l1','l2',
    mask.replaceAll('float ','const ')+'return shoreMask')
  const strength=(d,f)=>sample(smoothstep,Math.max,d,f,f,.5,.5)
  assert.equal(strength(.4,1),0)
  assert.equal(strength(.1,0),0)
  assert.ok(strength(.1,1)>.9)
  const color = shader.match(/col=mix\(col,vec3\(.+?\),foam\*shoreMask\*([\d.]+)\)/)
  const alpha = shader.match(/F\*1\.1,foam\*shoreMask\*([\d.]+)/)
  assert.ok(color && alpha && Math.abs(Number(color[1])*Number(alpha[1])/.95-.5)<.02)
  assert.ok(shader.includes('a*=smoothstep(0.,.18,dep)*smoothstep(.15,1.85,rim)'))
})

test('地形著色器的斜率在判斷外面算，範圍交界不會畫出黑虛線',()=>{
  const s=readFileSync(new URL('../../../index.html',import.meta.url),'utf8'),a=s.indexOf('#ifdef RC_SLOPE'),b=s.indexOf('#endif',a)
  assert.ok(a>0&&b>a)
  const code=s.slice(a,b).replace(/\/\/.*$/gm,'')
  assert.equal((code.match(/dFd[xy]\(vWp\)/g)||[]).length,2)
  assert.doesNotMatch(code,/\bif\s*\(/,'dFdx 不能放在依位置而定的判斷裡')
  for(const e of['170.0,190.0,vWp.x','460.0,480.0,vWp.x','-550.0,-540.0,vWp.z','-400.0,-380.0,vWp.z'])assert.ok(code.includes(`smoothstep(${e})`),e)
})
