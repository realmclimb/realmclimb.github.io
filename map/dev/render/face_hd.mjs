/* 39 臉部細節（極致、超高；高＝簡化眼睛）
   五官不再畫進身體貼圖（那裡一公釐不到一點，近看必糊），改成三張獨立的高解析圖，用向量現畫，不用下載：
   tEye ：睫毛、眼線、眼皮摺（顏色＋透明度）      tMsk：眼睛張開的範圍 R、上眼皮落影 G、下緣濕潤線 B、眼尾暗 A
   tFace：眉毛（一根根）和嘴唇                    tLid：每一直排的上、下眼皮高度，眨眼用
   虹膜在著色器裡算：纖維、深色外圈、瞳孔、下半部亮、視差深度。眨眼是把上眼皮那一條往下移，虹膜不變形。 */
const CR = (x, p, move = true) => { /* 平滑曲線穿過所有點 */ move ? x.moveTo(p[0][0], p[0][1]) : x.lineTo(p[0][0], p[0][1]); for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(i - 1, 0)], b = p[i], c = p[i + 1], d = p[Math.min(i + 2, p.length - 1)]; x.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]); } };
/* 眼睛的形狀。座標 400x300，外眼角在左、內眼角在右。top/bot＝張開範圍的上下緣；lid＝上眼線外緣；iris＝x,y,rx,ry；lash＝睫毛（根1、根2、尖、彎度） */
export const EYES = {
  /* 照原本的「劍眼」描 */
  m1: { top: [[110, 111], [150, 113], [195, 118], [265, 128], [341, 147]], bot: [[110, 111], [128, 158], [158, 198], [205, 217], [258, 220], [308, 209], [333, 181], [341, 147]], lid: [[52, 80], [120, 90], [200, 106], [280, 123], [347, 141]], wedge: [[110, 111], [128, 158], [160, 201], [118, 160], [52, 80]], iris: [258, 158, 65, 65], low: .5, crease: [[96, 74], [180, 86], [270, 104], [330, 122]], lash: [] },
  /* 重畫：眼裂高一點、眼尾收得乾淨，虹膜露得多，才有神 */
m2: { top: [[84, 134], [122, 113], [178, 103], [240, 106], [298, 121], [338, 148]], bot: [[84, 134], [110, 176], [152, 206], [208, 219], [264, 216], [310, 196], [338, 148]], lid: [[40, 104], [98, 88], [170, 78], [246, 82], [306, 101], [349, 141]], wedge: [[84, 134], [98, 160], [114, 180], [76, 152], [40, 104]], iris: [224, 154, 74, 74], low: .5, crease: [[86, 66], [166, 54], [248, 59], [314, 82]], lash: [] },
  /* 照原本的「杏眼」描 */
  f1: { top: [[126, 152], [140, 119], [172, 91], [222, 76], [280, 80], [324, 112], [349, 164]], bot: [[126, 152], [148, 196], [186, 230], [226, 241], [268, 242], [308, 229], [336, 202], [349, 164]], lid: [[106, 158], [124, 104], [172, 66], [232, 54], [292, 62], [334, 98], [352, 160]], wedge: [[126, 152], [148, 196], [186, 234], [138, 206], [106, 158]], iris: [257, 161, 80, 82], low: .4, crease: [[118, 78], [176, 38], [240, 28], [306, 40]], lash: [[[182, 72], [152, 66], [136, 38], 15], [[148, 92], [108, 90], [70, 62], 18], [[122, 122], [82, 128], [48, 108], 17], [[114, 156], [90, 164], [70, 154], 12], [[156, 212], [146, 224], [128, 230], 6], [[172, 224], [164, 238], [150, 246], 6], [[190, 234], [186, 246], [175, 254], 6]] },
  /* 重畫：虹膜大、上眼線由內往外漸粗，睫毛成束往外翹，下緣乾淨 */
  f2: { top: [[78, 158], [106, 112], [158, 76], [222, 64], [284, 78], [326, 116], [346, 164]], bot: [[78, 158], [104, 202], [148, 232], [202, 246], [258, 244], [306, 225], [334, 195], [346, 164]], lid: [[54, 146], [92, 92], [152, 49], [224, 38], [292, 57], [334, 102], [350, 160]], wedge: [[78, 158], [94, 188], [112, 206], [76, 186], [54, 146]], iris: [220, 156, 93, 97], low: .35, crease: [[82, 58], [150, 16], [232, 6], [304, 28]], lash: [[[152, 56], [118, 52], [98, 22], 15], [[112, 82], [70, 78], [34, 44], 19], [[82, 112], [44, 116], [6, 86], 19], [[62, 146], [34, 152], [8, 134], 13]] },
};
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

/* 眼皮的中間格：b 0 張開～1 閉上；smile 時閉成往上彎的笑眼。只動輪廓點，睫毛跟著根部走 */
const dense = p => { const o = []; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(i - 1, 0)], b = p[i], c = p[i + 1], d = p[Math.min(i + 2, p.length - 1)]; for (let k = 0; k < 16; k++) { const t = k / 16, h = q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t); o.push([h(0), h(1)]); } } o.push(p[p.length - 1]); return o; };
const at = (d, x) => { if (x <= d[0][0]) return d[0][1]; for (let i = 1; i < d.length; i++) if (d[i][0] >= x) { const a = d[i - 1], b = d[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / Math.max(b[0] - a[0], 1e-6); } return d[d.length - 1][1]; };
export function pose(E, b, smile) {
  if (!b) return E; const T = dense(E.top), B = dense(E.bot), a = E.top[0], z = E.top[E.top.length - 1], c = x => { const u = Math.min(1, Math.max(0, (x - a[0]) / (z[0] - a[0]))), ch = a[1] + (z[1] - a[1]) * u; return smile ? ch + 14 - (ch - at(T, x)) * .55 : ch + (at(B, x) - ch) * .66; };
  const up = (p, k = 1) => [p[0], p[1] + b * k * (c(p[0]) - at(T, p[0]))], dn = p => [p[0], p[1] + b * (c(p[0]) - at(B, p[0]))], N = 9, xs = Array.from({ length: N }, (_, i) => a[0] + (z[0] - a[0]) * i / (N - 1));
  const top = xs.map(x => up([x, at(T, x)])), bot = xs.map(x => dn([x, at(B, x)])), Ld = dense(E.lid), x0 = E.lid[0][0], x1 = E.lid[E.lid.length - 1][0], th = 1 - .42 * b;
  const lid = [E.lid[0], ...xs.map(x => [x, up([x, at(T, x)])[1] - (at(T, x) - at(Ld, x)) * th]).slice(1, -1), [E.lid[E.lid.length - 1][0], E.lid[E.lid.length - 1][1] + b * (z[1] + 2 - E.lid[E.lid.length - 1][1])]];
  const w = E.wedge, wedge = [w[0], ...w.slice(1, -1).map(p => [p[0], p[1] + b * (c(p[0]) - at(B, p[0])) + (p[1] > at(B, p[0]) ? -b * 3 : 0)]), w[w.length - 1]];
  const lash = E.lash.map(([r, k, t, q]) => { const low = r[1] > at(B, r[0]) - 25 && r[1] > z[1] + 30, d = low ? dn(r)[1] - r[1] : up([Math.max(r[0], a[0] + 4), 0])[1]; return low ? [r, k, t, q].map((e, i) => i < 3 ? [e[0], e[1] + d] : e) : [[r[0], r[1] + d], [k[0] - 2 * b, k[1] + d + 16 * b], [t[0] - 2 * b, t[1] + d + (smile ? 22 : 46) * b], q * (1 - .15 * b)]; });
  return { ...E, top, bot, lid, wedge, lash, crease: E.crease.map(p => up(p, .45)), low: E.low * (1 - .6 * b) };
}

function eyeMaps(T, mk, E, W = 1024) {
  const k = W / 400, H = W * .75, cv = () => { const c = mk('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.scale(k, k); return [c, x]; };
  const open = x => { x.beginPath(); CR(x, E.top); CR(x, E.bot.slice().reverse(), false); x.closePath(); };
  const [a, x] = cv();
  /* 眼皮摺：淡淡一條，兩頭收掉 */
  x.lineCap = x.lineJoin = 'round'; { const g = x.createLinearGradient(E.crease[0][0], 0, E.crease[E.crease.length - 1][0], 0); g.addColorStop(0, 'rgba(120,58,40,0)'); g.addColorStop(.3, 'rgba(120,58,40,.42)'); g.addColorStop(.7, 'rgba(120,58,40,.36)'); g.addColorStop(1, 'rgba(120,58,40,0)'); x.strokeStyle = g; x.lineWidth = 4.2; x.beginPath(); CR(x, E.crease); x.stroke(); }
  /* 眼周淡淡的暖影，讓眼睛坐進臉裡 */
  x.save(); x.filter = 'blur(' + 9 * k + 'px)'; x.strokeStyle = 'rgba(150,72,50,.30)'; x.lineWidth = 13; x.beginPath(); CR(x, E.lid); x.stroke(); x.strokeStyle = 'rgba(170,86,66,.20)'; x.lineWidth = 9; x.beginPath(); CR(x, E.bot); x.stroke(); x.restore();
  /* 下眼線：很細，內側更淡 */
  { const g = x.createLinearGradient(E.bot[0][0], 0, E.bot[E.bot.length - 1][0], 0); g.addColorStop(0, 'rgba(58,28,20,.95)'); g.addColorStop(.45, `rgba(96,48,34,${E.low})`); g.addColorStop(1, `rgba(120,62,46,${E.low * .75})`); x.strokeStyle = g; x.lineWidth = 3.4; x.beginPath(); CR(x, E.bot.map(p => [p[0], p[1] + 1])); x.stroke(); }
  /* 上眼線、眼尾、睫毛：深褐，尖端偏暖 */
  const dk = x.createLinearGradient(20, 0, 350, 0); dk.addColorStop(0, '#4a2418'); dk.addColorStop(.22, '#2b1410'); dk.addColorStop(.7, '#24110e'); dk.addColorStop(1, '#3d1f17'); x.fillStyle = dk;
  x.beginPath(); CR(x, E.lid); CR(x, E.top.map(p => [p[0], p[1] + 3]).reverse(), false); x.closePath(); x.fill(); x.beginPath(); CR(x, E.wedge); x.closePath(); x.fill(); x.lineWidth = 3; x.strokeStyle = dk; x.beginPath(); CR(x, E.wedge.slice(0, 3)); x.stroke();
  /* 睫毛：根、彎、尖、根部寬。沿曲線由粗到尖，像毛筆一撇 */
  for (const [p, c, t, w] of E.lash) { const l = [], r = []; for (let i = 0; i <= 24; i++) { const u = i / 24, v = 1 - u, X = v * v * p[0] + 2 * u * v * c[0] + u * u * t[0], Y = v * v * p[1] + 2 * u * v * c[1] + u * u * t[1], dx = 2 * v * (c[0] - p[0]) + 2 * u * (t[0] - c[0]), dy = 2 * v * (c[1] - p[1]) + 2 * u * (t[1] - c[1]), L = Math.hypot(dx, dy) || 1, h = w / 2 * Math.pow(v, .85) + .25; l.push([X - dy / L * h, Y + dx / L * h]); r.push([X + dy / L * h, Y - dx / L * h]); } x.beginPath(); l.concat(r.reverse()).forEach((e, i) => i ? x.lineTo(...e) : x.moveTo(...e)); x.closePath(); x.fill(); }
  /* 遮罩 */
  const [m, y] = cv(); y.fillStyle = '#000'; y.fillRect(0, 0, 400, 300); y.fillStyle = '#f00'; open(y); y.fill();
  const [m2, z] = cv(); z.fillStyle = '#000'; z.fillRect(0, 0, 400, 300); z.save(); open(z); z.clip(); z.filter = 'blur(' + 7 * k + 'px)'; z.strokeStyle = '#0f0'; z.lineWidth = 34; z.beginPath(); CR(z, E.top.map(p => [p[0], p[1] - 2])); z.stroke(); z.filter = 'none'; z.globalCompositeOperation = 'lighter'; z.filter = 'blur(' + .8 * k + 'px)'; const wg = z.createLinearGradient(E.bot[0][0] + 20, 0, E.bot[E.bot.length - 1][0], 0); wg.addColorStop(0, '#000'); wg.addColorStop(.35, '#00b'); wg.addColorStop(.6, '#00f'); wg.addColorStop(1, '#003'); z.strokeStyle = wg; z.lineWidth = 3; z.beginPath(); CR(z, E.bot.map(p => [p[0], p[1] - 4.5])); z.stroke(); z.restore();
  y.globalCompositeOperation = 'lighter'; y.drawImage(m2, 0, 0, 400, 300);
  const tex = c => { const t = new T.CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 8; return t; }; const ta = tex(a); ta.premultiplyAlpha = true; return { a: ta, m: tex(m) };
}

/* 眉毛和嘴。視窗 x -1..1、y -.5..1.1（頭殼半寬為單位） */
const FW = 1536, FH = 1228, UX = x => (x + 1) / 2 * FW, UY = y => (1.1 - y) / 1.6 * FH, US = FW / 2;
function faceMap(T, mk, S, L, imgs, hex, v) {
  const c = mk('canvas'); c.width = FW; c.height = FH; const x = c.getContext('2d'); x.lineCap = x.lineJoin = 'round';
  const col = parseInt(hex.slice(1), 16), R = col >> 16, G = col >> 8 & 255, B = col & 255, rgba = (k, a) => `rgba(${Math.min(255, R * k) | 0},${Math.min(255, G * k) | 0},${Math.min(255, B * k) | 0},${a})`;
  /* 眉：從原圖量每一直排的上下緣，再一根根畫。頭端稀、中段密、尾端收尖 */
  const im = imgs.brow; if (im) { const w = 256, h = 96, t = mk('canvas'); t.width = w; t.height = h; const q = t.getContext('2d', { willReadFrequently: true }); q.drawImage(im, 0, 0, w, h); const d = q.getImageData(0, 0, w, h).data, col2 = []; for (let i = 0; i < w; i++) { let a = -1, b = -1; for (let j = 0; j < h; j++) if (d[(j * w + i) * 4 + 3] > 128) { if (a < 0) a = j; b = j; } col2.push(a < 0 ? null : [a, b]); }
    const xs = col2.map((e, i) => e ? i : -1).filter(i => i >= 0), x0 = xs[0], x1 = xs[xs.length - 1], bw = L.browW * S.browSize * US, bh = bw * .375, by = UY(L.by), thin = 1;
    for (const sg of [-1, 1]) { x.save(); x.translate(UX(sg * L.bx), by); x.scale(sg < 0 ? 1 : -1, 1); const r = rng(77), P = (u, s) => { const i = Math.max(x0, Math.min(x1, x0 + u * (x1 - x0))), e = col2[Math.round(i)] || col2[xs.reduce((a, b) => Math.abs(b - i) < Math.abs(a - i) ? b : a)], m = (e[0] + e[1]) / 2, hh = (e[1] - e[0]) / 2 * thin; return [(i / w - .5) * bw, ((m - s * hh) / h - .5) * bh]; };
      /* 底：柔的一層 */ x.save(); x.filter = 'blur(3px)'; x.beginPath(); for (let i = 0; i <= 40; i++) { const p = P(i / 40, .9); i ? x.lineTo(...p) : x.moveTo(...p); } for (let i = 40; i >= 0; i--) x.lineTo(...P(i / 40, -.9)); x.closePath(); const g = x.createLinearGradient(P(0, 0)[0], 0, P(1, 0)[0], 0); g.addColorStop(0, rgba(1, .55)); g.addColorStop(.22, rgba(1, .88)); g.addColorStop(.72, rgba(1, .90)); g.addColorStop(1, rgba(1.1, .45)); x.fillStyle = g; x.fill(); x.restore();
      for (let n = 0; n < 760; n++) { const u = Math.pow(r(), .9), s = r() * 2 - 1, inner = u, a = P(u, s * .86), len = (.055 + .05 * r()) * (1 - .35 * inner), u2 = Math.max(-.02, u - len), b = P(u2, Math.min(1.12, s * .7 + .42 + .5 * inner * r())), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 - 1.5; if (u2 < 0) b[0] -= 2; x.strokeStyle = rgba(.62 + .75 * r(), (.55 + .4 * r()) * (1 - .45 * Math.max(0, inner - .75) * 4)); x.lineWidth = 1.7 + 1.8 * r(); x.beginPath(); x.moveTo(...a); x.quadraticCurveTo(mx, my, ...b); x.stroke(); }
      x.restore(); } }
  /* 嘴：微笑唇。上唇淡、唇線兩頭收尖、下唇有柔光 */
  { const w = L.mouthW * S.mouthSize * US, mx = UX(0), my = UY(L.my), hw = w * (v > 1 ? .325 : .36), dip = w * (v > 1 ? .075 : .10), up = -w * .035; const Y = u => my + dip * (1 - u * u) + up * Math.pow(Math.abs(u), 3) - w * .05, pt = (u, o = 0) => [mx + u * hw, Y(u) + o];
    const lip = (o0, o1, f) => { x.beginPath(); for (let i = 0; i <= 40; i++) { const u = i / 20 - 1, p = pt(u, o0(u)); i ? x.lineTo(...p) : x.moveTo(...p); } for (let i = 40; i >= 0; i--) { const u = i / 20 - 1; x.lineTo(...pt(u, o1(u))); } x.closePath(); x.fillStyle = f; x.fill(); };
    const e = u => Math.pow(Math.max(0, 1 - u * u), .8), lh = w * (v > 1 ? .115 : .085), uh = w * (v > 1 ? .05 : .03);
    x.save(); if (S.sex === 'm') x.globalAlpha = .55; x.filter = 'blur(2px)'; let g = x.createLinearGradient(0, my, 0, my + dip + lh); g.addColorStop(0, 'rgba(196,84,78,.78)'); g.addColorStop(1, 'rgba(222,118,106,.55)'); lip(() => 0, u => lh * Math.pow(Math.max(0, 1 - u * u), .8) * .92, g); lip(u => -uh * e(u) * (1 - .35 * Math.exp(-u * u * 40)), () => 0, 'rgba(176,72,68,.62)'); x.restore();
    x.save(); x.filter = 'blur(5px)'; x.fillStyle = 'rgba(255,214,200,.50)'; x.beginPath(); x.ellipse(mx - hw * .06, Y(0) + lh * .52, hw * .26, lh * .17, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(150,74,52,.26)'; x.beginPath(); x.ellipse(mx, Y(0) + lh * 1.45, hw * .38, lh * .24, 0, 0, 7); x.fill(); x.restore();
    lip(u => -w * .004 - w * .006 * e(u), u => w * .004 + w * .011 * e(u), 'rgba(104,34,34,.92)');
    for (const sg of [-1, 1]) { const p = pt(sg); x.save(); x.filter = 'blur(3px)'; x.fillStyle = 'rgba(140,60,46,.42)'; x.beginPath(); x.ellipse(p[0], p[1], w * .018, w * .013, 0, 0, 7); x.fill(); x.restore(); } }
  const t = new T.CanvasTexture(c); t.flipY = false; t.premultiplyAlpha = true; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 8; return t;
}

export function faceHD(T, mk) {
  const u = { fEye: { value: null }, fMsk: { value: null }, fMap: { value: null }, fBox: { value: new T.Vector4(.5, .38, .78, 0) }, fIris: { value: new T.Vector4() }, fCol: { value: new T.Color('#c0762c') }, fGaze: { value: new T.Vector2() }, fOn: { value: 0 }, fV: { value: 1 } };
  const cache = new Map(); let cur = null, state = 0;
  return {
    /* 眼睛狀態：0 張開、1 半閉、2 快閉、3 閉上、4 笑眼。中間格第一次用到才畫 */
    state(n) { if (!cur || n === state) return; state = n; const f = cur.f[n] || (cur.f[n] = eyeMaps(T, mk, pose(cur.E, [0, .45, .78, 1, 1][n], n === 4), 768)); u.fEye.value = f.a; u.fMsk.value = f.m; },
    warm() { if (cur) for (let n = 1; n < 5; n++) if (!cur.f[n]) { cur.f[n] = eyeMaps(T, mk, pose(cur.E, [0, .45, .78, 1, 1][n], n === 4), 768); return true; } return false; },
    gaze(x, y) { u.fGaze.value.set(x, y); },
    uniforms: u, EYES,
    /* 樣張階段只重畫了這兩款眼睛；其他眼型先照舊畫法 */
    has: S => S.eye === (S.sex === 'm' ? 13 : 9),
    /* 只要皮膚和耳朵的層次，五官照舊畫在身體貼圖上 */
    skin() { cur = null; u.fOn.value = 1; u.fV.value = 0; },
    attribute(geo, W, H, ao, hw) { const n = W.length / 3, a = new Float32Array(n * 4), b = new Float32Array(n); for (let i = 0; i < n; i++) { a[i * 4] = (W[i * 3] - H.cx) / H.r; a[i * 4 + 1] = (W[i * 3 + 1] - H.noseY) / H.r; a[i * 4 + 2] = (H.noseZ - W[i * 3 + 2]) / H.r; a[i * 4 + 3] = hw[i]; b[i] = ao ? ao[i] / 255 : 1; } geo.setAttribute('aFace', new T.BufferAttribute(a, 4)); geo.setAttribute('aAO', new T.BufferAttribute(b, 1)); },
    set(S, L, imgs, hex, eyeHex, v) {
      const key = S.sex + v, E = EYES[key]; let e = cache.get(key); if (!e) cache.set(key, e = { E, f: [eyeMaps(T, mk, E)] }); cur = e; const n = state; state = -1; this.state(n);
      u.fIris.value.set(E.iris[0] / 400, E.iris[1] / 300, E.iris[2] / 400, E.iris[3] / 300); u.fBox.value.set(L.ex, L.ey, L.ew, L.tilt || 0); u.fCol.value.set(eyeHex).convertSRGBToLinear();
      const old = u.fMap.value; u.fMap.value = faceMap(T, mk, S, L, imgs, hex, v); old && old.dispose(); u.fOn.value = 1; u.fV.value = v;
    },
    /* level 1＝高：只有層次，省掉虹膜纖維、視差、膚質；2＝超高、極限 */
    patch(s, level = 2) {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFace;attribute float aAO;varying vec4 vFc;varying float vAO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFc=aFace;vAO=aAO;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
${level < 2 ? '#define FLITE' : ''}
varying vec4 vFc;varying float vAO;uniform sampler2D fEye,fMsk,fMap;uniform vec4 fBox,fIris;uniform vec3 fCol;uniform vec2 fGaze;uniform float fOn,fV;
float fSkin=0.,fEyeA=0.;
float fh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
#ifdef FLITE
float fn(vec3 x){return .5;}
#else
float fn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(fh(i),fh(i+vec3(1,0,0)),f.x),mix(fh(i+vec3(0,1,0)),fh(i+vec3(1,1,0)),f.x),f.y),mix(mix(fh(i+vec3(0,0,1)),fh(i+vec3(1,0,1)),f.x),mix(fh(i+vec3(0,1,1)),fh(i+vec3(1,1,1)),f.x),f.y),f.z);}
#endif
float fg(vec2 p,vec2 s){p/=s;return exp(-dot(p,p));}
vec4 lin(vec4 c){return vec4(c.a>0.?pow(max(c.rgb/c.a,0.),vec3(2.2)):vec3(0.),c.a);}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
if(fOn>.5&&vFc.w>.3){vec2 f=vFc.xy;float front=1.-smoothstep(.86,1.03,vFc.z),head=smoothstep(.3,.6,vFc.w);
 fSkin=head;if(fV>.5){vec3 sk=diffuseColor.rgb;
 /* 淡淡血色：臉頰、鼻尖、耳朵、下巴 */
 float ear=smoothstep(.98,1.12,abs(f.x))*step(f.y,.9)*step(-.6,f.y);
 float bl=front*(.62*fg(vec2(abs(f.x)-.55,f.y-.03),vec2(.22,.15))+.40*fg(f-vec2(0.,.0),vec2(.085,.07))+.15*fg(f-vec2(0.,-.40),vec2(.18,.09)))+ear*.16;
 bl*=.92+.16*fn(vec3(f*26.,1.));diffuseColor.rgb*=mix(vec3(1.),vec3(1.03,.74,.70),clamp(bl,0.,1.)*.40);
 /* 極細膚質：深淺百分之一二 */
 diffuseColor.rgb*=1.+head*(.022*(fn(vec3(f*34.,vFc.z*34.))-.5)+.022*(fn(vec3(f*105.,vFc.z*105.))-.5));
 /* 鼻：明暗做立體 */
 diffuseColor.rgb*=mix(vec3(1.),vec3(.80,.62,.55),front*(.50*fg(f-vec2(0.,-.050),vec2(.075,.022))+.62*(fg(f-vec2(.034,-.043),vec2(.013,.009))+fg(f-vec2(-.034,-.043),vec2(.013,.009)))));
 /* 眉、嘴 */
 vec2 q=vec2(f.x*.5+.5,(1.1-f.y)/1.6);if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){vec4 m=lin(texture2D(fMap,q));m.a*=front;diffuseColor.rgb=mix(diffuseColor.rgb,m.rgb,m.a);}
 /* 眼睛 */
 float sg=f.x<0.?-1.:1.;vec2 e=vec2(f.x-sg*fBox.x,f.y-fBox.y);float ca=cos(fBox.w),sa=sin(fBox.w);e=vec2(e.x*ca+sg*e.y*sa,-sg*e.x*sa+e.y*ca);e=vec2(.5+(sg<0.?1.:-1.)*e.x/fBox.z,.5-e.y/(fBox.z*.75));
 if(e.x>0.&&e.x<1.&&e.y>-.1&&e.y<1.&&front>0.){
  vec4 M=texture2D(fMsk,e);float op=smoothstep(.35,.65,M.r);
  if(op>0.){vec3 V=normalize(vViewPosition);vec2 pv=fGaze*vec2(sg<0.?1.:-1.,-1.);
   /* 視差：虹膜在角膜後面一點，側看會移位 */
   vec2 par=vec2(0.);
#ifndef FLITE
   vec3 ux=dFdx(-vViewPosition),uy=dFdy(-vViewPosition);vec2 ex=dFdx(e),ey=dFdy(e);float dt=ex.x*ey.y-ex.y*ey.x;if(abs(dt)>1e-12){vec3 Tx=normalize((ux*ey.y-uy*ex.y)*sign(dt)),Ty=normalize((uy*ex.x-ux*ey.x)*sign(dt));par=vec2(dot(V,Tx),dot(V,Ty));par=clamp(par,-.7,.7)*vec2(.028,.037);}
#endif
   vec2 c=(e-fIris.xy-pv)/fIris.zw,ci=(e+par-fIris.xy-pv)/fIris.zw;float d=length(c),di=length(ci),an=atan(ci.y,ci.x),aa=fwidth(d)+.012;
   /* 眼白：不是死白，邊緣和眼角偏暖偏暗 */
   vec3 W=mix(vec3(.80,.79,.80),vec3(.60,.47,.44),smoothstep(.55,1.15,abs(e.x-fIris.x)/.30)*.55);W*=1.-.16*exp(-max(d-1.,0.)*9.);
   /* 虹膜 */
   float fib=fn(vec3(cos(an)*7.,sin(an)*7.,di*1.4))*.65+fn(vec3(cos(an)*19.,sin(an)*19.,di*2.2))*.35,dn=ci.y+.10*(fib-.5);
   vec3 deep=fCol*vec3(.13,.095,.11)+vec3(.007,.004,.006),mid=fCol*vec3(.50,.44,.46),lit=min(fCol*vec3(1.55,1.45,1.35)+vec3(.05,.03,.015),vec3(1.));
   vec3 I=mix(deep,mid,smoothstep(-.52,.10,dn));I=mix(I,fCol*1.05,smoothstep(.02,.50,dn));
   /* 下半部像盛著光的碗：一彎亮光，邊緣柔 */
   float bowl=smoothstep(.42,.62,di)*(1.-smoothstep(.70,.90,di))*smoothstep(.05,.72,ci.y);I=mix(I,lit,bowl*(.62+.38*fib));I*=.90+.20*fib;
   float pu=1.-smoothstep(.44,.54,length((ci-vec2(0.,-.04))*vec2(1.06,.94)));I=mix(I,deep*.42,pu*.97);
   I+=fCol*.10*pu*smoothstep(-.1,.45,ci.y);/* 瞳孔底部微微透光，才有深度 */
   I=mix(I,deep*.55,smoothstep(.78,.94,d)*.95);
   vec3 C=mix(I,W,smoothstep(1.-aa,1.+aa,d));
   /* 上眼皮落影 */
   float sd=M.g;C*=mix(vec3(1.),vec3(.30,.24,.27),clamp(sd*1.05,0.,.92));
   /* 下緣濕潤線、高光：兩眼同一邊，跟著光走才自然 */
   C+=vec3(.52,.48,.46)*M.b*.75;vec2 hs=vec2(sg<0.?1.:-1.,1.);
   vec2 h1=(e-fIris.xy-pv*.35-hs*fIris.zw*vec2(-.33,-.36))/(fIris.zw*vec2(.27,.29));float r1=length(h1),hw1=fwidth(r1)+.02;vec2 hc=h1-vec2(hs.x*.62,.86);/* 柔邊、下緣被挖出一道弧，像窗光貼著眼球彎 */float g1=(1.-smoothstep(.70-hw1,1.10+hw1,r1))*smoothstep(.46,.86,length(hc));C=mix(C,vec3(1.,.995,.985),g1*mix(1.,.80,smoothstep(-.6,.6,h1.y)));
   vec2 h2=(e-fIris.xy-pv*.35-hs*fIris.zw*vec2(.36,.42))/(fIris.zw*vec2(.105,.115));float hw2=fwidth(length(h2))+.03;C=mix(C,vec3(.96),(1.-smoothstep(.45-hw2,1.15+hw2,length(h2)))*.72);
   diffuseColor.rgb=mix(diffuseColor.rgb,C,op*front);fEyeA=op*front;}
  vec4 A=texture2D(fEye,e);
  A=lin(A);diffuseColor.rgb=mix(diffuseColor.rgb,A.rgb,A.a*front);fEyeA=max(fEyeA,A.a*front);}
 fSkin*=1.-fEyeA;}}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if(fV>.5&&fV<2.5&&vFc.w>.3&&vFc.z<.5){/* 小鼻頭：用高度算出來的明暗 */vec2 f=vFc.xy;float a=${'(.030)'},g=fg(f-vec2(0.,.004),vec2(.070,.058));vec2 gr=-2.*(f-vec2(0.,.004))/(vec2(.070,.058)*vec2(.070,.058))*g*a;float b2=fg(f-vec2(0.,.17),vec2(.050,.16));gr+=-2.*(f-vec2(0.,.17))/(vec2(.050,.16)*vec2(.050,.16))*b2*.010;
 vec3 ux=dFdx(-vViewPosition),uy=dFdy(-vViewPosition);vec2 ex=dFdx(f),ey=dFdy(f);float dt=ex.x*ey.y-ex.y*ey.x;if(abs(dt)>1e-12&&dot(gr,gr)>1e-6){vec3 Tx=normalize((ux*ey.y-uy*ex.y)*sign(dt)),Ty=normalize((uy*ex.x-ux*ey.x)*sign(dt));normal=normalize(normal-Tx*gr.x-Ty*gr.y);}}`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
if(fOn>.5){float ao=mix(1.,vAO,smoothstep(.3,.6,vFc.w));/* 耳廓、鼻下、下巴的層次；縫裡偏紅不偏黑 */
 vec3 aoc=pow(vec3(clamp(ao*1.08,0.,1.)),vec3(1.02,1.32,1.42));reflectedLight.indirectDiffuse*=aoc;reflectedLight.directDiffuse*=mix(vec3(1.),aoc,.62);
 #if NUM_DIR_LIGHTS>0
 {vec3 Ld=directionalLights[0].direction,Lc=directionalLights[0].color,gn=normalize(vNormal);float nl=dot(gn,Ld),w=smoothstep(-.42,.08,nl)*(1.-smoothstep(.08,.62,nl));
  reflectedLight.directDiffuse+=fSkin*w*Lc*diffuseColor.rgb*vec3(.070,.020,.010);/* 明暗交界透一點暖 */
  float er=smoothstep(.98,1.12,abs(vFc.x))*step(vFc.y,.9)*fSkin;reflectedLight.directDiffuse+=er*pow(max(-nl,0.),1.4)*Lc*diffuseColor.rgb*vec3(.09,.022,.011);/* 耳朵逆光透紅 */}
 #endif
}`);
    },
  };
}
