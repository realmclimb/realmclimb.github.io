// 人工注入例外狀態驗證記錄器。走測本身仍在正式地圖執行。
const fs = require('fs'),
  vm = require('vm'),
  assert = require('assert')
const src = fs.readFileSync(__dirname + '/walk.js', 'utf8')
for (const kind of ['outside', 'below', 'fall', 'water', 'stuck', 'inside', 'capsule', 'death']) {
  const P = { X: 470, Y: 243, y: 5, vy: 0 }
  const d = {
    P,
    CB: {},
    MOBS: kind === 'capsule' ? [{ o:true, sp:'boar', X:472, Y:243, y:5, r:.5, cb:{lift:0} }] : [],
    cam: {},
    keys: {},
    setTide() {},
    ROUTES: {
      ring: {
        P: [
          [420, 255],
          [488, 245],
        ],
      },
      water: { P: [[624, 228]] },
    },
    gridH: () => 5,
    walkTop: () => 5,
    waterAt: () => (kind === 'water' ? 6 : -1),
    blocked: (x, y, z, noMob) => (kind === 'capsule' && !noMob && x === P.X && y === P.Y) || kind === 'inside' && x === P.X && y === P.Y,
    whoBlocks: () => ({ c: [] }),
    checkRoute: () => [],
    renderer: {
      info: { reset() {} },
      getContext: () => ({ isContextLost: () => false }),
      render() {},
      domElement: { toDataURL: () => 'image,jpg' },
    },
    frame() {
      if (kind === 'outside') P.X = 2
      if (kind === 'below') P.y = 3
      if (kind === 'fall') {
        P.y = 8
        P.vy = -8
      }
      if (kind === 'death') d.CB.dead = true
    },
  }
  const ctx = {
    __dbg: d,
    window: {},
    routeData: {
      bodyCap: () => true,
      heroGapAt: () => -.002,
      SIG: [[585, 352]],
      LAMPS: [[702, 352]],
      MAIN: [[], [290, 120], [620, 372]],
      DKSEG: [[], [632, 236, 650, 236, 8, 2]],
    },
    __v6: { TOWN: [{ id: 'A-07', x: 495, w: 10, y: 240 }], WALKERS: [] },
  }
  vm.runInNewContext(src, ctx)('low')
  const e = ctx.window.walkAudit.run().events[0]
  assert.equal(e.kind, kind === 'capsule' ? 'inside' : kind)
  if (kind === 'capsule') assert.match(e.detail, /生物 boar，重疊 2\.00 mm/)
  if (['stuck', 'water'].includes(kind)) assert.equal(e.frame, 60)
  console.log(e.kind, e.frame)
}
