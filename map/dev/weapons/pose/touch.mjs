// touch.c 的 node 版：武器與身體的真實網格穿插，算法、門檻、順序都照 touch.c。沒有 C 編譯器的電腦用這份。
const near2 = (p, V, ia, ib, ic) => {      // 點到三角面的距離平方
  const ax = V[ia], ay = V[ia + 1], az = V[ia + 2], abx = V[ib] - ax, aby = V[ib + 1] - ay, abz = V[ib + 2] - az, acx = V[ic] - ax, acy = V[ic + 1] - ay, acz = V[ic + 2] - az, px = p[0] - ax, py = p[1] - ay, pz = p[2] - az
  const d1 = abx * px + aby * py + abz * pz, d2 = acx * px + acy * py + acz * pz; let v, w
  for (;;) {
    if (d1 <= 0 && d2 <= 0) { v = w = 0; break }
    const bx = px - abx, by = py - aby, bz = pz - abz, d3 = abx * bx + aby * by + abz * bz, d4 = acx * bx + acy * by + acz * bz; if (d3 >= 0 && d4 <= d3) { v = 1; w = 0; break }
    const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3); w = 0; break }
    const cx = px - acx, cy = py - acy, cz = pz - acz, d5 = abx * cx + aby * cy + abz * cz, d6 = acx * cx + acy * cy + acz * cz; if (d6 >= 0 && d5 <= d6) { v = 0; w = 1; break }
    const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { v = 0; w = d2 / (d2 - d6); break }
    const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + (d5 - d6)); v = 1 - w; break }
    const q = 1 / (va + vb + vc); v = vb * q; w = vc * q; break
  }
  const x = px - v * abx - w * acx, y = py - v * aby - w * acy, z = pz - v * abz - w * acz; return x * x + y * y + z * z
}
const seg = (P, p, q, V, a, b, c) => {      // 線段穿過三角面
  const px = P[p], py = P[p + 1], pz = P[p + 2], dx = P[q] - px, dy = P[q + 1] - py, dz = P[q + 2] - pz, ax = V[a], ay = V[a + 1], az = V[a + 2], ex = V[b] - ax, ey = V[b + 1] - ay, ez = V[b + 2] - az, fx = V[c] - ax, fy = V[c + 1] - ay, fz = V[c + 2] - az
  const hx = dy * fz - dz * fy, hy = dz * fx - dx * fz, hz = dx * fy - dy * fx; let det = ex * hx + ey * hy + ez * hz; if (Math.abs(det) < 1e-12) return false; det = 1 / det
  const sx = px - ax, sy = py - ay, sz = pz - az, u = det * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) return false
  const kx = sy * ez - sz * ey, ky = sz * ex - sx * ez, kz = sx * ey - sy * ex, v = det * (dx * kx + dy * ky + dz * kz); if (v < 0 || u + v > 1) return false
  const t = det * (fx * kx + fy * ky + fz * kz); return t >= 0 && t <= 1
}
const NB = 128, NR = 512
/** V 身體頂點（武器座標）、T 三角面、G 每面部位、ng 部位數；P 武器頂點、Q 三角面、S 取樣點、skip 每部位是否略過。回傳 {c, d, tip} */
export function touch(V, T, G, ng, P, Q, S, skip) {
  const cnt = new Int32Array(ng), deep = new Float64Array(ng), tip = new Float64Array(ng * 3), R = { c: cnt, d: deep, tip }, nt = T.length / 3, lo = [9, 9, 9], hi = [-9, -9, -9]
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const x = P[i + k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x }
  const pad = 0.1, C = []
  for (let t = 0; t < nt; t++) { const a = 3 * T[3 * t], b = 3 * T[3 * t + 1], c = 3 * T[3 * t + 2]; let ok = true; for (let k = 0; k < 3 && ok; k++) { const x = V[a + k], y = V[b + k], z = V[c + k]; if (Math.max(x, y, z) < lo[k] - pad || Math.min(x, y, z) > hi[k] + pad) ok = false } if (ok) C.push(t) }
  const nc = C.length; if (!nc) return R
  const B = new Float64Array(nc * 6); for (let i = 0; i < nc; i++) { const t = 3 * C[i], a = 3 * T[t], b = 3 * T[t + 1], c = 3 * T[t + 2]; for (let k = 0; k < 3; k++) { const x = V[a + k], y = V[b + k], z = V[c + k]; B[6 * i + k] = Math.min(x, y, z); B[6 * i + 3 + k] = Math.max(x, y, z) } }
  let L = 0; for (let k = 1; k < 3; k++) if (hi[k] - lo[k] > hi[L] - lo[L]) L = k
  const cell = (hi[L] - lo[L]) / NB + 1e-6, SLOT = (x) => (x < lo[L] ? 0 : x >= hi[L] ? NB - 1 : Math.min(NB - 1, Math.floor((x - lo[L]) / cell))), list = Array.from({ length: NB }, () => [])
  for (let i = 0; i < nc; i++) { const o = 6 * i; let ok = !skip?.[G[C[i]]]; for (let k = 0; k < 3; k++) if (B[o + 3 + k] < lo[k] || B[o + k] > hi[k]) ok = false; if (ok) for (let b = SLOT(B[o + L]), e = SLOT(B[o + 3 + L]); b <= e; b++) list[b].push(i) }
  const seen = new Int32Array(nc).fill(-1), h0 = [9, 9, 9], h1 = [-9, -9, -9], mn = [0, 0, 0], mx = [0, 0, 0]; let any = false
  for (let q = 0; q < Q.length / 3; q++) {
    const a = 3 * Q[3 * q], b = 3 * Q[3 * q + 1], c = 3 * Q[3 * q + 2]; for (let k = 0; k < 3; k++) { mn[k] = Math.min(P[a + k], P[b + k], P[c + k]); mx[k] = Math.max(P[a + k], P[b + k], P[c + k]) }
    for (let w = SLOT(mn[L]), we = SLOT(mx[L]); w <= we; w++) for (const i of list[w]) {
      if (seen[i] === q) continue; seen[i] = q; const o = 6 * i; if (B[o + 3] < mn[0] || B[o] > mx[0] || B[o + 4] < mn[1] || B[o + 1] > mx[1] || B[o + 5] < mn[2] || B[o + 2] > mx[2]) continue
      const t = 3 * C[i], x = 3 * T[t], y = 3 * T[t + 1], z = 3 * T[t + 2]
      if (seg(P, a, b, V, x, y, z) || seg(P, b, c, V, x, y, z) || seg(P, c, a, V, x, y, z) || seg(V, x, y, P, a, b, c) || seg(V, y, z, P, a, b, c) || seg(V, z, x, P, a, b, c)) { cnt[G[C[i]]]++; any = true; for (let k = 0; k < 3; k++) { if (mn[k] < h0[k]) h0[k] = mn[k]; if (mx[k] > h1[k]) h1[k] = mx[k] } }
    }
  }
  if (!any) return R
  const E = []; for (let i = 0; i < nc; i++) { const o = 6 * i; let ok = true; for (let k = 0; k < 3; k++) if (B[o + 3 + k] < h0[k] - 0.17 || B[o + k] > h1[k] + 0.17) ok = false; if (ok) E.push(i) }
  const band = [null, null, null], r0 = [0, 0, 0], rc = [0, 0, 0], p = [0, 0, 0]
  for (let s = 0; s < S.length; s += 3) {
    p[0] = S[s]; p[1] = S[s + 1]; p[2] = S[s + 2]; let far = false; for (let k = 0; k < 3; k++) if (p[k] < h0[k] - 0.05 || p[k] > h1[k] + 0.05) far = true; if (far) continue
    let vote = 0
    for (let ax = 0; ax < 3; ax++) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, px = p[u] + 1.3e-5, py = p[v] + 2.1e-5; let n = 0
      if (!band[ax]) { let m0 = 1e9, m1 = -1e9; for (let t = 0; t < 3 * nt; t++) { const x = V[3 * T[t] + u]; if (x < m0) m0 = x; if (x > m1) m1 = x } r0[ax] = m0; rc[ax] = (m1 - m0) / NR + 1e-6; const H = (band[ax] = Array.from({ length: NR }, () => [])), K = (x) => Math.max(0, Math.min(NR - 1, Math.floor((x - m0) / rc[ax]))); for (let t = 0; t < nt; t++) { const a = V[3 * T[3 * t] + u], b = V[3 * T[3 * t + 1] + u], c = V[3 * T[3 * t + 2] + u]; for (let k = K(Math.min(a, b, c)), e = K(Math.max(a, b, c)); k <= e; k++) H[k].push(t) } }
      if (px < r0[ax] || px > r0[ax] + rc[ax] * NR) continue
      for (const t of band[ax][Math.max(0, Math.min(NR - 1, Math.floor((px - r0[ax]) / rc[ax])))]) {
        const a = 3 * T[3 * t], b = 3 * T[3 * t + 1], c = 3 * T[3 * t + 2], z = p[ax]; if (V[a + ax] < z && V[b + ax] < z && V[c + ax] < z) continue
        const au = V[a + u], av = V[a + v], bu = V[b + u], bv = V[b + v], cu = V[c + u], cv = V[c + v], d1 = (bu - au) * (py - av) - (bv - av) * (px - au), d2 = (cu - bu) * (py - bv) - (cv - bv) * (px - bu), d3 = (au - cu) * (py - cv) - (av - cv) * (px - cu)
        if ((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)) continue; const w = d1 + d2 + d3; if (w === 0) continue; if ((d2 * V[a + ax] + d3 * V[b + ax] + d1 * V[c + ax]) / w > z) n++
      }
      vote += n & 1
    }
    if (vote < 2) continue; let best = 0.0144, who = -1
    for (const i of E) { const o = 6 * i; let g = 0; for (let k = 0; k < 3; k++) { const e = p[k] < B[o + k] ? B[o + k] - p[k] : p[k] > B[o + 3 + k] ? p[k] - B[o + 3 + k] : 0; g += e * e } if (g >= best) continue; const t = 3 * C[i], r = near2(p, V, 3 * T[t], 3 * T[t + 1], 3 * T[t + 2]); if (r < best) { best = r; who = G[C[i]] } }
    if (who < 0 || best < 9e-6 || best <= deep[who] * deep[who]) continue; deep[who] = Math.sqrt(best); tip[3 * who] = p[0]; tip[3 * who + 1] = p[1]; tip[3 * who + 2] = p[2]
  }
  return R
}
