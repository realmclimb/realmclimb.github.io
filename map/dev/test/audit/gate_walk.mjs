// 艾柏水門實走：用遊戲裡主角真的移動函式（tryMove、walkSlide）在三種潮位來回走，不看碰撞盒有沒有、看人走不走得過去。
// 邊道照 GATE_RAIL 算：人的中心最多到「護欄內面減身體半徑」，超過就是該被擋住的地方。
// 單獨跑：node map/dev/test/audit/gate_walk.mjs map目錄 模型目錄（會多印護欄石面離身體外緣多遠）
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const Y = 592, WEST = 600, EAST = 704, STEP = 0.1   // 60 格跑步一格約 0.1 公尺
export function walkGate(w) {
  const { P, PR, GATE_RAIL } = w, limit = GATE_RAIL[0] - PR, out = { limit, stop: [], cross: [], step: 0, width: [] }
  const put = (x, y) => { Object.assign(P, { X: x, Y: y, vy: 0, onG: true, swim: false, climb: null }); P.y = w.heroFloor(x, y, 99) }
  // 每格走一步再貼地，和遊戲同一個順序；回傳走到哪、最大高低差、最偏離中線多少
  function go(y, dir, side = 0) {
    put(dir > 0 ? WEST : EAST, y)
    let far = 0, step = 0
    const end = dir > 0 ? EAST : WEST, n = Math.ceil(((EAST - WEST) / STEP) * (side ? 3 : 1.2))
    for (let i = 0; i < n && (end - P.X) * dir > 0; i++) {
      const k = side ? Math.SQRT1_2 : 1
      w.walkSlide(dir * STEP * k, side * STEP * k, 1 / 60)
      const h = w.heroFloor(P.X, P.Y, P.y + 0.05)
      // 引道以外沒有護欄，斜著推本來就會走出去；只看橋面與引道
      if (Math.abs(P.X - 652) < 47.5) { far = Math.max(far, Math.abs(P.Y - Y)); step = Math.max(step, Math.abs(h - P.y)) }
      else if (side && Math.abs(P.X - 652) >= 47.5 && (P.X - 652) * dir > 0) return { ok: true, at: P.X, far, step }
      P.y = h
    }
    return { ok: (end - P.X) * dir <= 0, at: P.X, far, step }
  }
  for (const tide of ['low', 'mid', 'high']) {
    w.tideTo(tide)
    for (const dir of [1, -1]) {
      for (const o of [0, -limit + 0.02, limit - 0.02]) {
        const r = go(Y + o, dir)
        if (!r.ok) out.stop.push([tide, dir, +o.toFixed(2), +r.at.toFixed(1)])
        out.step = Math.max(out.step, r.step)
      }
      // 從橋頭中線起步、一路斜推護欄：要能貼著牆往前滑到對面，中心不能越過極限
      for (const side of [-1, 1]) {
        put(652 - dir * 47, Y)
        let i = 0, far = 0
        for (; i < 2600 && (P.X - 652) * dir < 47; i++) {
          w.walkSlide(dir * STEP * Math.SQRT1_2, side * STEP * Math.SQRT1_2, 1 / 60)
          P.y = w.heroFloor(P.X, P.Y, P.y + 0.05)
          far = Math.max(far, Math.abs(P.Y - Y))
        }
        if ((P.X - 652) * dir < 47) out.stop.push([tide, dir, '貼牆' + side, +P.X.toFixed(1)])
        if (far > limit + 0.011) out.cross.push([tide, dir, side, +far.toFixed(3)])
        out.far = Math.max(out.far || 0, far)
      }
    }
    // 直直走向護欄，實際停在哪
    let lo = 9, hi = 0
    for (let x = 606; x <= 698; x += 0.5) for (const side of [-1, 1]) {
      put(x, Y)
      for (let i = 0; i < 400 && w.tryMove(x, P.Y + side * 0.01); i++);
      lo = Math.min(lo, Math.abs(P.Y - Y)); hi = Math.max(hi, Math.abs(P.Y - Y))
    }
    out.width.push([tide, +lo.toFixed(2), +hi.toFixed(2)])
  }
  w.tideTo('mid')
  return out
}

// 護欄模型的內面：每 0.5 公尺一格，腳踝到護欄頂之間最靠近中線的表面離中線多遠
export function railFace(w, low = 0.12, high = 0.9) {
  const T = w.THREE, M = new T.Matrix4(), a = [0, 1, 2].map(() => new T.Vector3()), v = new T.Vector3(), face = new Map()
  w.scene.traverse((o) => {
    if (o.name !== 'WG_ARCH' || !o.isInstancedMesh) return
    const g = o.geometry, p = g.attributes.position, ix = g.index.array
    for (let k = 0; k < o.count; k++) {
      o.getMatrixAt(k, M); M.premultiply(o.matrixWorld)
      for (let i = 0; i < ix.length; i += 3) {
        for (let j = 0; j < 3; j++) a[j].fromBufferAttribute(p, ix[i + j]).applyMatrix4(M)
        const n = Math.max(1, Math.ceil(Math.max(a[0].distanceTo(a[1]), a[1].distanceTo(a[2]), a[2].distanceTo(a[0])) / 0.04))
        for (let b = 0; b <= n; b++) for (let c = 0; c <= n - b; c++) {
          v.set(0, 0, 0).addScaledVector(a[0], b / n).addScaledVector(a[1], c / n).addScaledVector(a[2], (n - b - c) / n)
          const X = v.x + 600, off = 550 - v.z - Y, d = Math.abs(off)
          if (d > 2.2 || d < 0.8) continue
          const h = v.y - w.walkTop(X, Y, 99)
          if (h < low || h > high) continue
          const key = Math.floor(X * 2) / 2 + (off < 0 ? 's' : 'n')
          face.set(key, Math.min(face.get(key) ?? 9, d))
        }
      }
    }
  })
  return [...face].map(([k, d]) => [parseFloat(k), k.at(-1), d])
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { loadWorld } = await import('./world.mjs')
  const w = await loadWorld({ map: path.resolve(process.argv[2]), models: path.resolve(process.argv[3]) })
  const r = walkGate(w), f = railFace(w).sort((x, y) => x[2] - y[2]), d = f.map((x) => x[2])
  console.log(JSON.stringify(r))
  console.log('護欄內面', f.length, '格，最近', d[0]?.toFixed(3), '中位', d[d.length >> 1]?.toFixed(3), '最遠', d.at(-1)?.toFixed(3), '；身體外緣', w.GATE_RAIL[0], '，陷進石頭的格', d.filter((x) => x < w.GATE_RAIL[0]).length, '最深', ((w.GATE_RAIL[0] - d[0]) * 100).toFixed(1), '公分', f.slice(0, 6).map((x) => [x[0], x[1], +x[2].toFixed(3)]).join(' | '))
  process.exit(0)
}
