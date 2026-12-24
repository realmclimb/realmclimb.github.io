// 第七盞坡腳色差檢查：在完整客戶端裡用當下的光照算圖，比土肩、散石和旁邊坡面的亮度與色相。
// 主控台：await (await import('./dev/test/smoke/shoulder_tone.mjs')).tone(__dbg)　鏡頭先擺到看得到坡腳的位置（__dbg.shot）
// 門檻：土肩平均亮度是坡面的 0.80～1.25 倍、色相差 12 度內、比坡面三成五還暗的像素不到 5%（破洞、面朝裡會整片發黑）；
//       散石受光面多、允許寬一點：0.65～1.40 倍、色相差 15 度內。
export const LIMIT = { a2Shoulder: { lo: 0.8, hi: 1.25, hue: 12, dark: 0.05 }, a2Scree: { lo: 0.65, hi: 1.4, hue: 15, dark: 0.15 } }
const hue = ([r, g, b]) => { const m = Math.max(r, g, b), n = m - Math.min(r, g, b); if (n < 1e-6) return 0; const h = m === r ? ((g - b) / n) % 6 : m === g ? (b - r) / n + 2 : (r - g) / n + 4; return (h * 60 + 360) % 360 }
const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b
export function tone(d) {
  const { scene, renderer, camera } = d, T = d.gfx.THREE, el = renderer.domElement, W = 640, H = Math.round((W * el.height) / el.width)
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d'), grab = () => { cx.drawImage(el, 0, 0, W, H); return cx.getImageData(0, 0, W, H).data }
  d.frame(1, 1e-4); const pic = grab().slice()
  // 遮罩：同一個鏡頭再畫一次，土肩紅、散石藍、地形綠，其他照原樣擋在前面
  const land = scene.getObjectByName('a2Shoulder'); if (!land) return { ok: false, why: '土肩還沒出現' }
  const paint = (c) => new T.MeshBasicMaterial({ color: c, fog: false }), M = { land: paint(0xff0000), rock: paint(0x0000ff), ground: paint(0x00ff00) }, ground = land.material, back = []
  scene.traverse((o) => { if (!o.isMesh) return; let p = o; while (p && p.name !== 'a2Scree') p = p.parent; const m = o === land ? M.land : p ? M.rock : o.material === ground ? M.ground : null; if (m) { back.push([o, o.material]); o.material = m } })
  renderer.setRenderTarget(null); renderer.render(scene, camera); const mask = grab().slice(); for (const [o, m] of back) o.material = m
  d.frame(1, 1e-4)
  const kind = new Uint8Array(W * H); let x0 = W, x1 = 0, y0 = H, y1 = 0
  for (let i = 0; i < kind.length; i++) { const [r, g, b] = [mask[i * 4], mask[i * 4 + 1], mask[i * 4 + 2]]; kind[i] = r > 235 && g < 25 && b < 25 ? 1 : b > 235 && r < 25 && g < 25 ? 2 : g > 235 && r < 25 && b < 25 ? 3 : 0; if (kind[i] === 1 || kind[i] === 2) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) } }
  const P = { 1: [], 2: [], 3: [] }, near = 60   // 坡面只取坡腳外框往外 60 像素內，太遠的地方光線和霧不同
  for (let y = Math.max(0, y0 - near); y < Math.min(H, y1 + near); y++) for (let x = Math.max(0, x0 - near); x < Math.min(W, x1 + near); x++) { const i = y * W + x; if (kind[i]) P[kind[i]].push([pic[i * 4], pic[i * 4 + 1], pic[i * 4 + 2]]) }
  const mean = (l) => l.reduce((s, p) => (s[0] += p[0], s[1] += p[1], s[2] += p[2], s), [0, 0, 0]).map((v) => v / l.length), ref = mean(P[3]), L = luma(...ref), out = { ok: P[3].length > 500, slope: { n: P[3].length, rgb: ref.map(Math.round), hue: Math.round(hue(ref)) } }
  for (const [k, n] of [[1, 'a2Shoulder'], [2, 'a2Scree']]) {
    const l = P[k]; if (l.length < 60) { out[n] = { n: l.length, skip: '畫面上太小' }; if (k === 1) out.ok = false; continue }
    const m = mean(l), q = LIMIT[n], ratio = luma(...m) / L, dh = Math.abs(((hue(m) - hue(ref) + 540) % 360) - 180), dark = l.filter((p) => luma(...p) < 0.35 * L).length / l.length, ok = ratio >= q.lo && ratio <= q.hi && dh <= q.hue && dark <= q.dark
    out[n] = { n: l.length, rgb: m.map(Math.round), 亮度比: +ratio.toFixed(2), 色相差: +dh.toFixed(1), 過暗: +dark.toFixed(3), ok }; out.ok &&= ok
  }
  return out
}
