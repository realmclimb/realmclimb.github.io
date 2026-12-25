import test from 'node:test'
import assert from 'node:assert/strict'
import T from '../../vendor/three-0.128.0/three.min.js'
import { createBowFX, bowIds, remoteBow } from './fx_bow.mjs'
import * as R from '../game/skill_rules.mjs'
const pose = {
  tip: [0.1, 1, 0.55],
  string: [0, 1, 0],
  ends: [
    [0, 1.5, 0.5],
    [0, 0.5, 0.5],
  ],
  base: [0, 0, 0],
}
for (const id of bowIds)
  for (let tier = 0; tier <= 4; tier++)
    test(id + ' ' + tier, () => {
      const scene = new T.Scene(),
        pair = [0, 1].map(() => createBowFX(T, scene, { tier }))
      const me = { X: 0, Y: 0, head: 0 },
        c = R.startCast(id, { me, d: {}, cast: 7, target: { X: 0, Y: 4, cb: { hp: 1 } } }),
        S = c.S
      for (const f of pair) {
        assert.ok(f.start(id, 7))
        assert.ok(!f.start(id, 7))
      }
      const enemy = { X: 0, Y: 4, cb: { hp: 10, body: 0.4 } }
      let hits = 0,
        visible = 0
      const remote = new Map()
      const W = {
        me,
        enemies: () => [enemy],
        shots: [],
        zones: [],
        move: () => {},
        hit() {
          hits++
          for (const f of pair) f.hit(7, [0, 1, 4])
        },
        cue(name, cast, q) {
          if (name === 'mark') for (const f of pair) f.mark(7, q, pose)
          if (name === 'shot') {
            const copy = { ...q }
            remote.set(q, copy)
            pair[0].shot(7, q, pose)
            pair[1].shot(7, copy, pose)
          }
        },
      }
      const dt = 1 / 60
      for (let i = 0; i < 360; i++) {
        if (i === 75) R.release(c)
        R.stepCast(c, dt, W)
        for (const q of W.shots) {
          R.stepShot(q, dt, W)
          Object.assign(remote.get(q), q)
        }
        for (const z of W.zones) R.stepZone(z, dt, W)
        for (const f of pair) f.update(dt, pose)
        const [a, b] = pair.map((f) => f.mesh.geometry)
        assert.equal(a.drawRange.count, b.drawRange.count)
        if (a.drawRange.count) {
          visible++
          const data = (g) => g.attributes.position.data.array.subarray(0, g.drawRange.count * 8)
          assert.deepEqual(data(a), data(b))
          assert.ok(data(a).every(Number.isFinite))
        }
      }
      assert.ok(visible > 0)
      assert.equal(hits, S.n)
      for (const f of pair) {
        assert.equal(f.mesh.visible, false)
        for (let key = 8; key < 12; key++) {
          f.start(id, key)
          const q = { id, hit: { i: 0 }, d: 2, x: 0, y: 2, dir: 0 }
          f.shot(key, q, pose)
          f.hit(key, [0, 1, 2])
          f.update(dt, pose)
          assert.ok(f.mesh.visible)
          f.interrupt(key)
          f.shot(key, q, pose)
          f.hit(key, [0, 1, 2])
          f.update(dt, pose)
          assert.equal(f.mesh.visible, false)
        }
        f.dispose()
        assert.ok(!f.start(id, 12))
      }
      assert.equal(scene.children.length, 0)
    })
test('箭尖取自 stepShot，撞牆停止，空射不出命中', () => {
  const fx = createBowFX(T, new T.Scene()),
    id = 'bowQuick',
    q = { id, hit: { i: 0 }, dir: 0, d: 0, x: 0, y: 0, seen: new Set() }
  fx.start(id, 1)
  fx.shot(1, q, pose)
  R.stepShot(q, 0.1, { enemies: () => [], wall: (x, y) => y >= 2 })
  fx.update(0.1, pose)
  const g = fx.mesh.geometry,
    a = g.attributes.position
  let z = 0
  for (let i = 0; i < (g.drawRange.count / 6) * 4; i++) z = Math.max(z, a.getZ(i))
  assert.equal(z, q.y)
  assert.equal(z, 2)
  fx.update(0.12, pose)
  assert.ok(!fx.mesh.visible)
  fx.dispose()
})
for (const id of bowIds)
  test('遠端插值與中斷 ' + id, () => {
    const f = createBowFX(T, new T.Scene()),
      opts = { id, serial: 1, k: 1, origin: [0, 0, 0], pose: () => pose, held: 1.2 }
    const r = remoteBow(f, opts)
    assert.ok(!remoteBow(f, opts))
    let seen = false
    for (let i = 0; i < 110; i++) {
      r.update(i / 60)
      seen ||= f.mesh.visible
    }
    assert.ok(seen)
    r.receipt(0, [0, 1, 4])
    r.update(1.85)
    assert.ok(f.mesh.visible)
    r.interrupt()
    r.receipt(1, [0, 1, 4])
    r.update(2)
    assert.ok(!f.mesh.visible)
    f.dispose()
  })
test('蓄力最低與拉滿的箭光強度', () => {
  const f = createBowFX(T, new T.Scene()),
    id = 'bowCharge'
  function light(serial, x) {
    f.start(id, serial)
    f.shot(serial, { id, hit: { i: 0, x }, dir: 0, d: 2, x: 0, y: 2 }, pose)
    f.update(0.05, pose)
    return f.mesh.geometry.attributes.ink.getW(0)
  }
  assert.ok(light(1, R.NEW[id].min) < light(2, R.NEW[id].x))
  f.dispose()
})
test('縛影隨定身解除、一般與菁英截止', () => {
  const f = createBowFX(T, new T.Scene())
  for (const [key, life] of [
    [1, 2],
    [2, 1],
    [3, 0.4],
  ]) {
    let t = 0
    f.start('bowBind', key)
    f.hit(key, [0, 0.1, 1], { elite: key === 2, ended: () => key === 3 && t >= life })
    t = life - 0.01
    f.update(t, pose)
    assert.ok(f.mesh.visible)
    t += 0.02
    f.update(0.02, pose)
    assert.ok(!f.mesh.visible)
  }
  f.dispose()
})
test('箭雨 4m、六波與最後一波消退', () => {
  let h = 0
  const f = createBowFX(T, new T.Scene(), {
    height: () => {
      h++
      return 0
    },
    tier: 4,
  })
  f.start('bowRain', 1)
  f.mark(1, { x: 0, y: 0 }, pose)
  for (let i = 0; i < 270; i++) {
    f.update(1 / 60, pose)
    assert.ok(h <= 40)
    h = 0
    if (i === 18) {
      const p = f.mesh.geometry.attributes.position
      assert.ok(Math.abs(Math.hypot(p.getX(0), p.getZ(0)) - 4) < 1e-5)
    }
    if (i === 232) assert.ok(f.mesh.visible)
  }
  assert.ok(!f.mesh.visible)
  f.dispose()
})
test('鷹翼在飛箭兩側有弧度，沿 30 m 飛行，不越 1.1 m 判定半徑', () => {
  const f = createBowFX(T, new T.Scene(), { tier: 4 }),
    id = 'bowEagle',
    q = { id, hit: { i: 0 }, d: 0, x: 0, y: 0, dir: 0 }
  f.start(id, 1)
  f.shot(1, q, pose)
  for (let j = 1; j <= 45; j++) {
    q.d = q.y = (j * 2) / 3
    f.update(1 / 60, pose)
    const g = f.mesh.geometry,
      v = g.attributes.position
    let left = 0,
      right = 0,
      depth = new Set()
    for (let i = 0; i < (g.drawRange.count / 6) * 4; i++) {
      const x = v.getX(i)
      if (Math.abs(x) > 0.5) {
        depth.add(v.getZ(i))
        assert.ok(Math.hypot(x, v.getY(i) - 1) <= 1.1)
      }
      left = Math.min(left, x)
      right = Math.max(right, x)
      assert.ok(Math.abs(x) <= 1.1)
    }
    if (j > 3) assert.ok(left < -0.8 && right > 0.8 && depth.size > 8)
  }
  f.dispose()
})
test('後躍蹬地風旋留在起點，落地後不再生', () => {
  const f = createBowFX(T, new T.Scene())
  f.start('bowHop', 1, [0, 0, 0])
  f.update(0.2, { base: [0, 0, -4] })
  const g = f.mesh.geometry,
    v = g.attributes.position
  for (let i = 0; i < (g.drawRange.count / 6) * 4; i++) assert.ok(Math.abs(v.getZ(i)) < 1.6)
  f.update(0.4, pose)
  assert.ok(!f.mesh.visible)
  f.dispose()
})
test('縛影相鄰實體鏈環互扣，解除和中斷都收掉', () => {
  const scene = new T.Scene(),
    f = createBowFX(T, scene)
  f.start('bowBind', 1)
  f.hit(1, [0, 0.1, 2])
  f.update(0.52, pose)
  const links = scene.getObjectByName('BO_BIND_LINKS')
  assert.ok(links.count > 30)
  const a = new T.Matrix4(),
    b = new T.Matrix4()
  links.getMatrixAt(0, a)
  links.getMatrixAt(1, b)
  const axis = (m) => new T.Vector3().setFromMatrixColumn(m, 2).normalize()
  assert.ok(Math.abs(axis(a).dot(axis(b))) < 0.3)
  assert.ok(new T.Vector3().setFromMatrixPosition(a).distanceTo(new T.Vector3().setFromMatrixPosition(b)) < 0.2)
  f.interrupt()
  assert.equal(links.count, 0)
  f.dispose()
})
test('八招命中都要有地面光斑、空中閃光、衝擊環，打斷當格清掉', () => {
  const scene = new T.Scene(),
    fx = createBowFX(T, scene, { tier: 4 })
  for (const [index, id] of bowIds.entries()) {
    const serial = index + 1
    fx.start(id, serial)
    fx.hit(serial, [2, 1, 3])
    fx.update(1 / 20, pose)
    const g = fx.mesh.geometry
    let ground = 0,
      flash = 0,
      ring = 0
    for (let i = 0; i < (g.drawRange.count / 6) * 4; i += 4) {
      const a = g.attributes
      const kind = Math.abs(a.edge.getY(i))
      if (kind === 3 && a.ink.getX(i) > 0 && a.position.getY(i) < 0.1) ground++
      if (kind === 2 && a.position.getY(i) > 0.5) flash++
      if (kind === 1 && a.ink.getW(i) > 0) ring++
    }
    assert.ok(ground && flash && ring >= 24, id)
    fx.interrupt()
    assert.equal(g.drawRange.count, 0)
  }
  fx.dispose()
})
test('展翼羽面不共平面，羽根到翼梢透光量不同', () => {
  for (let tier = 0; tier < 5; tier++) {
    const f = createBowFX(T, new T.Scene(), { tier })
    f.start('bowEagle', 1)
    f.shot(1, { id: 'bowEagle', hit: { i: 0 }, d: 3, x: 0, y: 3, dir: 0 }, pose)
    f.update(0.075, pose)
    const g = f.mesh.geometry,
      { edge, position, ink } = g.attributes
    const shade = new Set(),
      depth = new Set(),
      height = new Set()
    for (let i = 0; i < (g.drawRange.count / 6) * 4; i++)
      if (edge.getY(i) >= 5) {
        shade.add(ink.getW(i))
        depth.add(position.getZ(i))
        height.add(position.getY(i))
      }
    assert.ok(shade.size >= 4 && depth.size > 30 && height.size > 30)
    f.dispose()
  }
})
test('直射尖端沿箭軸收成一點，無方形截面', () => {
  for (const id of bowIds.filter((id) => id !== 'bowRain')) {
    const f = createBowFX(T, new T.Scene())
    f.start(id, 1)
    f.shot(1, { id, hit: { i: 0 }, d: 6, x: 0, y: 6, dir: 0 }, pose)
    f.update(0.13, pose)
    const g = f.mesh.geometry,
      { edge, position } = g.attributes
    let tips = 0
    for (let i = 0; i < (g.drawRange.count / 6) * 4; i++)
      if (Math.abs(edge.getY(i)) === 1 && position.getZ(i) === 6) {
        assert.ok(Math.abs(edge.getX(i)) < 0.005, id)
        tips++
      }
    assert.ok(tips >= 2, id)
    f.dispose()
  }
})

for (const id of ['bowQuick','bowTriple','bowPierce','bowBind','bowHop','bowCharge']) {
  test(id+' 遠端收據封住該箭，延遲起手扣除蓄力',()=>{
    for(const early of [false,true]){
      const fx=createBowFX(T,new T.Scene()), shots=[], shot=fx.shot
      fx.shot=(k,q,p)=>{shots.push(q);shot(k,q,p)}
      const held=id==='bowCharge'?1.2:0
      const r=remoteBow(fx,{id,serial:1,k:1,origin:[0,0,0],pose:()=>pose,held})
      const t=held+R.NEW[id].at
      if(early&&!held)r.receipt(0,[0,1,2])
      r.update(t+.03)
      const q=shots[0]
      assert.ok(Math.abs(q.d-.03*R.NEW[id].shape.speed)<1e-5)
      if(held){
        r.receipt(0,[0,1,1]);assert.equal(q.over,false)
        r.receipt(1,[0,1,2])
      }else if(!early)r.receipt(0,[0,1,2])
      r.update(t+.2)
      assert.equal(q.y,2);assert.equal(q.over,true)
      if(id==='bowTriple')assert.ok(shots[1].d>2)
      fx.dispose()
    }
  })
}
test('快射首箭落空，次箭遲到收據只裁次箭',()=>{
  const shots=[],fx={start:()=>true,shot:(_,q)=>shots.push(q),hit(){},update(){}}
  const r=remoteBow(fx,{id:'bowQuick',serial:1,k:1,origin:[0,0,0],pose:()=>pose})
  r.update(.78);assert.ok(shots[1].d>9)
  r.receipt(0,[0,1,2],{shot:1})
  assert.equal(shots[1].d,2);assert.ok(shots[0].d>20)
})
for(const id of ['bowRain','bowBind'])test(id+' 接快射仍播完，舊序號仍能命中',()=>{
  const scene=new T.Scene(),fx=createBowFX(T,scene)
  fx.start(id,1)
  if(id==='bowRain')fx.mark(1,{x:0,y:3},pose)
  else fx.hit(1,[0,0,3])
  fx.update(.52,pose)
  fx.start('bowQuick',2)
  fx.update(.1,pose)
  assert.ok(fx.mesh.visible)
  if(id==='bowBind')assert.ok(scene.getObjectByName('BO_BIND_LINKS').count>30)
  fx.hit(1,[0,1,2])
  fx.update(.1,pose)
  assert.ok(fx.mesh.visible)
  for(let i=0;i<90;i++)fx.update(.1,pose)
  assert.ok(!fx.mesh.visible)
  fx.dispose();assert.equal(scene.children.length,0)
})
test('區域放出後中斷新招只停新招，換武器全清',()=>{
  const scene=new T.Scene(),f=createBowFX(T,scene)
  f.start('bowBind',1);f.hit(1,[0,0,3]);f.update(.51,pose)
  f.start('bowQuick',2);f.interrupt(2);f.update(.05,pose)
  assert.ok(scene.getObjectByName('BO_BIND_LINKS').count>0)
  f.interrupt();f.update(.05,pose)
  assert.equal(scene.getObjectByName('BO_BIND_LINKS').count,0)
  assert.ok(!f.mesh.visible);f.dispose()
})

test('後躍以放箭當格實際位置發射，牆邊少退，收據從同一點量',()=>{
  for(const stop of [-5,-1.75,0]){
    let q,y=0
    const r=remoteBow({start:()=>true,shot:(_,s)=>{q=s},update(){},hit(){}},{
      id:'bowHop',serial:1,k:1,origin:[0,0,0],pose:()=>({...pose,base:[0,0,y]})
    })
    r.update(.1)
    y=stop
    r.update(.3)
    assert.equal(q.y,stop)
    r.receipt(0,[0,1,stop+2])
    r.update(.36)
    assert.equal(q.d,2)
    assert.equal(q.y,stop+2)
    assert.ok(q.over)
  }
})

for (const id of ['bowQuick','bowPierce']) test(id + ' 飛白與地面遮暗跟著飛箭，晝夜可即時換色', () => {
  let night = false
  const f = createBowFX(T, new T.Scene(), { night: () => night })
  f.start(id, 1)
  f.shot(1, {id, hit:{i:0}, d:3, x:0, y:3, dir:0}, pose)
  for (night of [false,true]) {
    f.update(1/60, pose)
    assert.equal(+f.mesh.material.uniforms.dusk.value, Number(night))
    const {attributes:a,drawRange} = f.mesh.geometry
    let shadow=false, stroke=false
    for(let i=0;i<drawRange.count*2/3;i+=4) {
      const kind=Math.abs(a.edge.getY(i))
      if(kind===3 && !a.ink.getX(i) && a.position.getZ(i)===3) shadow=true
      if(kind===1.25 && a.ink.getW(i)>0) stroke=true
    }
    assert.ok(shadow && stroke)
  }
  f.dispose()
})
