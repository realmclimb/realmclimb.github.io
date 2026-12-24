// map/ 執行。正式頁面閉包裡離線建圖，略過登入、遠景建物和其他生物。
const { chromium } = require('playwright'),
  fs = require('fs'),
  cp = require('child_process')
const html = fs.readFileSync('index.html', 'utf8')
async function openMap(b, server) {
  const page = await b.newPage({ viewport: { width: 840, height: 480 } })
  page.on('console', (m) => {
    if (/fail|error|問題|觸發/i.test(m.text()) && !/Failed to load resource/.test(m.text()))
      console.log(m.text().slice(0, 230))
  })
  page.on('pageerror', (e) => console.log(e.stack?.slice(0, 400)))
  await page.addInitScript(() => {
    let seed = 42
    Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  })
  const app =
    html
      .slice(0, html.indexOf('const overlay=', html.indexOf('function a2BossLoad')))
      .replace(
        'for(const sp of window.RC_DEV?Object.keys(SPEC):demoSpecies)',
        "for(const sp of demoSpecies.filter(s=>s==='capy'))",
      ) +
    `
buildTextures();await loadGroundTex();buildTerrain();buildWater();buildObjects();placeTrees();buildRocks();placeCover();buildReeds();buildGrass();await loadCreatures();
let art;
${html.slice(html.indexOf('let LOOK=null'), html.indexOf("{const k=new URLSearchParams(location.search).get('look')"))}
await lookSet("C");
window.test=fn=>eval(fn);window.ready=true
})().catch(e=>window.failure=e.stack)
}</script></body></html>`
  const origin = server ? 'http://127.0.0.1:' + server.address().port : 'http://localhost'
  if (server) server.app = app
  await page.route('**/*', async (r) => {
    const url = new URL(r.request().url()),
      p = url.pathname.slice(1)
    if (url.origin !== origin || p.includes('..')) return r.abort()
    if (p === 'map/index.html')
      return server ? r.continue() : r.fulfill({ contentType: 'text/html', body: app })
    if (p.startsWith('map/') && fs.existsSync('../' + p) && fs.statSync('../' + p).isFile())
      return r.fulfill({ path: '../' + p })
    if (p === 'js/sb/transport-ws.js' || /^js\/[\w-]+\.js$/.test(p))
      try {
        return r.fulfill({
          contentType: 'application/javascript',
          body: cp.execFileSync('git', ['show', 'HEAD:' + p]),
        })
      } catch {}
    if (/\.m?js$/.test(p) && p.startsWith('map/cc/'))
      return r.fulfill({ contentType: 'application/javascript', body: ' ' })
    return r.fulfill({ status: 404, body: '' })
  })
  await page.goto(origin + '/map/index.html?q=extreme')
  await page.waitForFunction(() => window.ready || window.failure, null, { timeout: 90000 })
  const run = (fn) =>
    page.evaluate((s) => {
      if (window.failure) throw Error(window.failure)
      return window.test('(' + s + ')()')
    }, String(fn))
  return { page, run }
}
module.exports = { openMap }
async function test() {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  try {
    const { page, run } = await openMap(b)
    console.log(
      await run(() => {
        if (!WOLFMOD || !CVG.size || !rockGrid.size || MOBS.length !== 4 || window.RC_DEV)
          throw Error('正式地圖未就緒')
        for (const [i, m] of MOBS.entries()) {
          if (
            !m.capy ||
            !inPoly(REG.find((r) => r.n === '克雷渡').poly, m.X, m.Y) ||
            nearRoute(m.X, m.Y, 12) ||
            m.extraId !== 170 + i ||
            m.cb.lv !== 5 + (i % 2) ||
            m.cb.hostile ||
            onWalkway(m.X, m.Y, 0.9) ||
            mobClipN(m.X, m.Y, m, m.head) ||
            slopeAt(m.X, m.Y) >= 0.42 ||
            nearRouteNPC(m.X, m.Y, 12) ||
            Math.hypot(m.X - 700, m.Y - 510) <= 25
          )
            throw Error('出生檢查失敗 ' + i)
        }
        return [QN, MOBS.length, CVG.size, rockGrid.size]
      }),
    )
    console.log(
      await run(() => {
        return MOBS.map((m) => [
          onWalkway(m.X, m.Y, 0.8),
          m.y,
          gridH(m.X, m.Y),
          m.X,
          m.Y,
          m.cb?.lv,
          m.cb?.hp,
          m.cb?.dmg,
          mobClipN(m.X, m.Y, m, m.head),
          slopeAt(m.X, m.Y),
          waterAt(m.X, m.Y) - gridH(m.X, m.Y),
        ])
      }),
    )
    console.log(
      await run(() => {
        const out = []
        for (const [x, y] of [
          [726.5, 524.05],
          [731, 524.25],
          [698, 444],
          [738, 525],
        ]) {
          Object.assign(P, { X: x, Y: y })
          lastGrass = null
          grassTier = ''
          updGrass()
          const mat = grass.instanceMatrix.array,
            d = (u, v) => Math.hypot(x - u, y - v)
          let grassD = Infinity
          for (let i = 0; i < grass.count; i++)
            grassD = Math.min(grassD, d(mat[i * 16 + 12] + 600, 550 - mat[i * 16 + 14]))
          const pts =
            x === 726.5
              ? MOBS.map((m) => [m.X, m.Y])
              : x === 698
                ? [-2, -0.5, 0.75, 2].map((i) => [x, y + i])
                : [-3.45, -1.2, 1.1, 3.35].map((i, j) => [x + i, y + [0, 0.86, 0.2, 0.68][j]])
          out.push(
            [
              x,
              y,
              Math.max(...pts.map(([u, v]) => slopeAt(u, v))),
              grassD,
              Math.min(...Object.values(ROUTES).map((r) => near(r.P, x, y).d)),
              Math.min(...NPCS.map((n) => d(n[1], n[2]))),
              d(700, 510),
              d(700, 465),
              pts.filter(
                ([u, v]) =>
                  wildCover(u, v, 0, 0, 0, 0.85) || blocked(u, v, gridH(u, v), true) || onWalkway(u, v, 0.9),
              ).length,
              Math.max(...pts.map(([u, v]) => waterAt(u, v) - gridH(u, v))),
            ].map((n) => +n.toFixed(3)),
          )
        }
        return out
      }),
    )
    await run(() => {
      Object.assign(P, { X: 726.5, Y: 511 })
      updGrass()
      setTide('mid', true)
      for (let i = 0; i < 40; i++) stepMobs(1 / 30)
    })
    console.log(await run(balance))
    if (process.env.PROBE) return
    const seedReplay = () => {
      let n = 42
      Math.random = () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296
    }
    if (process.env.SHOTS) {
      await run(async () => {
        const R = await import('./dev/render/daynight.mjs'),
          hemi = scene.children.find((o) => o.isHemisphereLight)
        DAYN = R.createDayNight(THREE, {
          renderer,
          scene,
          camera,
          sun,
          hemi,
          fog: FOG,
          horizon: HORIZ,
          sky: sky.material,
          sunDir: SUNDIR,
          waterSun: WU.uSun.value,
          water: WU.uWc,
          lamps: DNLAMP,
          lights: DNLIGHTS,
          emitters,
          ground: (x, z) => gridH(x + 600, 550 - z),
        })
        renderer.setSize(840, 480)
        camera.aspect = 840 / 480
        camera.fov = 40
        camera.updateProjectionMatrix()
        window.snap = (h, d) => {
          const m = MOBS[2],
            o = d === 3 ? m.X : 727.3
          camera.position.copy(E(o - 0.36 * d, 524.45 + 0.75 * d, 0.56 + (d === 3 ? 0.25 : 0.56) * d))
          camera.lookAt(E(o, 524.45, 0.56))
          camera.updateMatrixWorld()
          updateGround()
          art?.update()
          updateWater(0.01)
          DAYN.restore()
          DAYN.tick(h, 10, false, false)
          DAYN.apply(0.1, 0.9)
          renderer.render(scene, camera)
          return renderer.domElement.toDataURL('image/jpeg', 0.9).split(',')[1]
        }
      })
      for (const h of [13, 23])
        for (const d of [3, 10, 24]) {
          const data = await page.evaluate(([h, d]) => window.snap(h, d), [h, d])
          fs.writeFileSync('dev/docs/capy/creek-' + h + '-' + d + '.jpg', Buffer.from(data, 'base64'))
        }
    }
    await run(seedReplay)
    console.log(
      await run(() => {
        const swam = new Set(),
          back = new Set()
        let grazed = 0,
          seen = new Set(),
          wet = 0,
          returning = 0,
          revived = null,
          min = 100,
          clips = 0
        for (let f = 40; f < 1800; f++) {
          if (f === 60) P.Y = 520
          if (f === 140) P.Y = 510
          if (f === 360) setTide('high', true)
          if (f === 690) setTide('low', true)
          if (f === 880) {
            P.Y = 491
            mobDie(MOBS[0], 0)
          }
          stepMobs(1 / 30)
          mobSep()
          if (f >= 880 && !revived && MOBS[0].cb.hp === MOBS[0].cb.max) revived = f
          for (const m of MOBS) {
            const d = waterAt(m.X, m.Y) - gridH(m.X, m.Y)
            min = Math.min(min, Math.hypot(m.X - 700, m.Y - 510))
            seen.add(m.capy.state.phase)
            if (m.st === 'idle' && d < 0 && grassTip(m.X, m.Y) > 0 && m.cb.st === 'roam') grazed++
            if (d > 0.76 && m.cb.st !== 'dead') {
              wet++
              swam.add(m.extraId)
            }
            if (
              swam.has(m.extraId) &&
              d < 0 &&
              m.capy.state.phase === 'rest' &&
              m.cb.st === 'roam' &&
              f < 880
            )
              back.add(m.extraId)
            if (m.capy.state.phase === 'rest' && d < 0 && f > 690) returning++
            if (mobClipN(m.X, m.Y, m, m.head) || onWalkway(m.X, m.Y, 0.8)) clips++
          }
        }
        if (
          !back.size ||
          !grazed ||
          !wet ||
          !returning ||
          !revived ||
          min < 25 ||
          clips ||
          !seen.has('alert') ||
          !seen.has('return')
        )
          throw Error(JSON.stringify({ grazed, wet, returning, revived, min, clips, seen: [...seen] }))
        return {
          swam: [...swam],
          back: [...back],
          grazed,
          seen: [...seen],
          wet,
          returning,
          revived,
          min,
          clips,
        }
      }),
    )
  } finally {
    await b.close()
  }
}
if (require.main === module)
  test().catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
// 平地單手輕三連，直接借用頁面的命中形狀、等差及正式群體控制。
async function balance() {
  const C = await import('./dev/game/stats_v2.mjs'),
    { capyHerd } = await import('./dev/game/capy_herd.mjs'),
    { rollKill } = await import('./dev/game/loot.mjs')
  const rows = []
  for (const lv of [5, 6]) {
    const st = C.baseStats()
    for (const k of ['str', 'end', 'agi', 'acc', 'luk']) st[k] += 2 * (lv - 1)
    const hero = C.derive(st, lv),
      v = hero.v2,
      ref = MOBS.find((m) => m.cb.lv === lv).cb
    const exp = C.monStats(GMON.capy[0], lv, false).exp
    rows.push({
      lv,
      hp: ref.max,
      dmg: ref.dmg,
      exp,
      first: Math.round(C.killExp(exp, lv, lv, 0, false) * DEMO_KILL_K),
      gold: [0, 0.99999].map((u) => rollKill('capy', lv, false, 1, () => u).gold),
      hero: hero.maxHp,
    })
    for (const count of [1, 4]) {
      let wins = 0,
        loss = 0,
        damage = 0,
        secs = 0
      for (let seed = 1; seed <= 100; seed++) {
        let n = seed,
          rand = () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296
        const start = rand() * Math.PI * 2,
          p = { X: 726 + Math.sin(start) * 5, Y: 523 + Math.cos(start) * 5 }
        let hp = hero.maxHp,
          ready = 0,
          combo = 0
        const group = capyHerd(
          {
            depth: () => 0,
            free: () => true,
            warn() {},
            hide() {},
            strike(a, target, x, y) {
              const m = a.m,
                c = m.cb,
                M = c.moves[a.mv]
              if (!(M.dash ? capySweepHit(m, M, p, x, y) : crocBiteHit(m, M, p.X - m.X, p.Y - m.Y)))
                return false
              const raw = Math.round(c.dmg * M.dmg * (0.9 + rand() * 0.2))
              hp -= Math.max(1, Math.round(raw * C.hurtRatio(c, v) * C.lvHurt(c.lv - lv)))
              ready = Math.max(ready, M.heavy ? 0.62 : 0.3)
              return true
            },
          },
          rand,
        )
        const herd = (count === 1 ? [MOBS.find((m) => m.cb.lv === lv)] : MOBS).map((m) => {
          const o = {
            X: m.X,
            Y: m.Y,
            hx: m.hx,
            hy: m.hy,
            v: m.v,
            rad: m.rad,
            head: rand() * 6.28,
            cb: { ...m.cb, st: 'roam' },
            capy: {},
          }
          group.add(o)
          return o
        })
        const dist = (m) => Math.hypot(m.X - p.X, m.Y - p.Y)
        for (let f = 0; f < 3600 && hp > 0; f++) {
          const m = herd.filter((o) => o.cb.hp > 0).sort((a, b) => dist(a) - dist(b))[0]
          if (!m) {
            wins++
            secs += f / 30
            break
          }
          const c = m.cb,
            d = dist(m),
            stride = Math.min(2.9 / 30, Math.max(0, d - 1.03))
          p.X += ((m.X - p.X) * stride) / d
          p.Y += ((m.Y - p.Y) * stride) / d
          group.step(1 / 30, p)
          ready -= 1 / 30
          const a = M1H.light[combo]
          if (hp > 0 && ready <= 0 && dist(m) < a.range) {
            ready = a.dur
            combo = (combo + 1) % 3
            if (rand() < hero.miss) continue
            c.hp -= Math.max(
              1,
              Math.round(
                a.dmg *
                  hero.dmgMul *
                  C.lvDeal(c.lv - lv) *
                  C.dealRatio(c, v) *
                  (rand() < hero.crit ? v.critDmg : 1),
              ),
            )
            if (c.hp <= 0) c.st = 'dead'
          }
        }
        if (hp <= 0) loss++
        damage += hero.maxHp - Math.max(0, hp)
      }
      rows.push({
        lv,
        count,
        wins,
        loss,
        timeout: 100 - wins - loss,
        damage: damage / 100,
        seconds: wins ? secs / wins : 0,
      })
    }
  }
  return rows
}
