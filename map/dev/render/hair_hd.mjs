/* 39 頭髮細節（極致、超高、高）
   h{id}_n.jpg ：從製作人的原始高模烘下來的法線（R、G）和縫隙陰影（B）
   h{id}_n.json：m＝貼圖區塊重排表（每塊：角度、縮放、平移）、a＝每點髮流方向（雙倍角，線沒有正負）、t＝厚度（薄＝髮尾）
   細髮絲不下載：載入時由顯示卡沿髮流方向把雜點「拉」成絲（線積分卷積），畫一次存成貼圖。
   在三維空間裡走，所以貼圖接縫兩邊的髮絲接得起來；辮子會跟著辮股轉。 */
const cache = new Map();
const u8 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/* 依面的連接找出貼圖區塊，順序＝最小頂點編號（和烘圖工具 pack.py 一致） */
function islands(index, n) {
  const p = new Int32Array(n).map((_, i) => i), find = x => { while (p[x] !== x) x = p[x] = p[p[x]]; return x; };
  for (let i = 0; i < index.length; i += 3) for (let k = 1; k < 3; k++) { const a = find(index[i]), b = find(index[i + k]); if (a !== b) a < b ? p[b] = a : p[a] = b; }
  const id = new Int32Array(n); let c = 0; for (let i = 0; i < n; i++) { const r = find(i); id[i] = r === i ? c++ : id[r]; } return id;
}

function prep(T, geo, j) {
  if (geo.attributes.hU) return;
  const n = geo.attributes.position.count, uv = geo.attributes.uv, m = new Float32Array(u8(j.m).buffer), a = u8(j.a), t = u8(j.t), id = islands(geo.index.array, n), k = uv.normalized ? 1 / ({ Uint16Array: 65535, Uint8Array: 255, Int16Array: 32767, Int8Array: 127 }[(uv.array || uv.data.array).constructor.name] || 1) : 1/* 貼圖座標是壓縮整數，要自己還原 */, U = new Float32Array(n * 2), D = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const q = id[i] * 4, c = Math.cos(m[q]) * m[q + 1], s = Math.sin(m[q]) * m[q + 1], x = uv.getX(i) * k, y = uv.getY(i) * k, w = a[i] / 128 * Math.PI;
    U[i * 2] = x * c - y * s + m[q + 2]; U[i * 2 + 1] = x * s + y * c + m[q + 3]; D[i * 3] = Math.cos(w); D[i * 3 + 1] = Math.sin(w); D[i * 3 + 2] = t[i] / 255;
  }
  geo.setAttribute('hU', new T.BufferAttribute(U, 2)); geo.setAttribute('hD', new T.BufferAttribute(D, 3));
}

/* 細髮束：每束 9 個軌跡點 → 三稜、兩頭收尖的細條，併進同一個模型（跟著一起擺動、上色、投影） */
const KN = { Uint16Array: 65535, Uint8Array: 255, Int16Array: 32767, Int8Array: 127 };
function addLocks(T, geo, j) {
  if (geo.userData.locks || !j.k) return; geo.userData.locks = 1;
  const q = new Int16Array(u8(j.k).buffer), K = q.length / 27, n0 = geo.attributes.position.count, R = 9, n1 = K * R * 3, I0 = geo.index.array, I = new Uint32Array(I0.length + K * (R - 1) * 18); I.set(I0);
  const P = new Float32Array(n1 * 3), N = new Float32Array(n1 * 3), D = new Float32Array(n1 * 3), a = new T.Vector3(), b = new T.Vector3(), t = new T.Vector3(), o = new T.Vector3(), s = new T.Vector3(), v = new T.Vector3(); let w = I0.length;
  /* 底下那片頭髮的法線：細髮束跟著它受光，才不會像一道刀痕 */
  const A0 = geo.attributes.position, N0 = geo.attributes.normal, kf = A => A.normalized ? 1 / (KN[(A.array || A.data.array).constructor.name] || 1) : 1, kp = kf(A0), kn = kf(N0), X0 = new Float32Array(n0 * 3); for (let i = 0; i < n0; i++) { X0[i * 3] = A0.getX(i) * kp; X0[i * 3 + 1] = A0.getY(i) * kp; X0[i * 3 + 2] = A0.getZ(i) * kp; }
  const under = p => { let m = 1e9, g = 0; for (let i = 0; i < n0; i++) { const x = X0[i * 3] - p.x, y = X0[i * 3 + 1] - p.y, z = X0[i * 3 + 2] - p.z, e = x * x + y * y + z * z; if (e < m) { m = e; g = i; } } return c.set(N0.getX(g) * kn, N0.getY(g) * kn, N0.getZ(g) * kn); }, c = new T.Vector3();
  let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < K; k++) {
    const pt = (i, x) => x.set(q[(k * 9 + i) * 3] / 20000, q[(k * 9 + i) * 3 + 1] / 20000 + 1.4, q[(k * 9 + i) * 3 + 2] / 20000), wid = .0017 + .0021 * rnd(), th = .34 + .22 * rnd();
    for (let i = 0; i < R; i++) {
      pt(Math.max(i - 1, 0), a); pt(Math.min(i + 1, R - 1), b); t.subVectors(b, a).normalize(); pt(i, v); o.set(v.x, v.y - 1.45, v.z + .02).normalize(); s.crossVectors(t, o).normalize(); o.crossVectors(s, t).normalize(); under(v);
      const u = i / (R - 1), r = wid * Math.max(.03, Math.min(1, u * 3.2) * Math.pow(1 - u, .75) * 1.25);
      for (let e = 0; e < 3; e++) { const g = n0 + 0, z = (k * R + i) * 3 + e, sg = e === 1 ? 0 : e === 0 ? -1 : 1, h = e === 1 ? .62 : -.25; a.copy(v).addScaledVector(s, sg * r).addScaledVector(o, h * r); a.toArray(P, z * 3); b.copy(s).multiplyScalar(sg * .32).addScaledVector(c, 1).normalize().toArray(N, z * 3); D[z * 3] = 1; D[z * 3 + 2] = th * (1 - .25 * u); }
      if (i < R - 1) for (let e = 0; e < 3; e++) { const z = n0 + (k * R + i) * 3, x = z + e, y = z + (e + 1) % 3; I[w++] = x; I[w++] = y; I[w++] = x + 3; I[w++] = y; I[w++] = y + 3; I[w++] = x + 3; }
    }
  }
  for (const name of Object.keys(geo.attributes)) {
    const A = geo.attributes[name], z = A.itemSize, f = A.normalized ? 1 / (KN[(A.array || A.data.array).constructor.name] || 1) : 1, V = new Float32Array((n0 + n1) * z), G = [A.getX, A.getY, A.getZ, A.getW];
    for (let i = 0; i < n0; i++) for (let k = 0; k < z; k++) V[i * z + k] = G[k].call(A, i) * f;
    if (name === 'position') V.set(P, n0 * 3); else if (name === 'normal') V.set(N, n0 * 3); else if (name === 'hU') V.fill(.997, n0 * 2); else if (name === 'hD') V.set(D, n0 * 3);
    geo.setAttribute(name, new T.BufferAttribute(V, z));
  }
  geo.setIndex(new T.BufferAttribute(I, 1)); geo.computeBoundingSphere();
}

/* 畫一次髮絲圖。size：貼圖邊長 */
function strands(T, R, geo, size) {
  const rt = (type, s) => new T.WebGLRenderTarget(s, s, { type, format: T.RGBAFormat, minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: false, stencilBuffer: false });
  const cam = new T.Camera(), scene = new T.Scene(), A = rt(T.HalfFloatType, size), B = rt(T.HalfFloatType, size), E = rt(T.HalfFloatType, size);
  geo.computeBoundingBox(); const C = geo.boundingBox.getCenter(new T.Vector3());
  const old = { t: R.getRenderTarget(), c: R.getClearColor(new T.Color()).clone(), a: R.getClearAlpha(), s: R.shadowMap.autoUpdate, ac: R.autoClear, xr: R.xr.enabled };
  R.shadowMap.autoUpdate = false; R.autoClear = true; R.setClearColor(0, 0);
  const vs = 'attribute vec2 hU;attribute vec3 hD;uniform vec3 C;varying vec3 vP;varying vec2 vD;varying vec2 vQ;void main(){vP=position-C;vD=hD.xy;vQ=hU;gl_Position=vec4(hU*2.-1.,0.,1.);}';
  const pass = fs => new T.ShaderMaterial({ uniforms: { C: { value: C } }, vertexShader: vs, fragmentShader: fs, side: T.DoubleSide, depthTest: false, depthWrite: false, blending: T.NoBlending });
  const mp = pass('varying vec3 vP;void main(){gl_FragColor=vec4(vP,1.);}');
  const md = pass('varying vec3 vP;varying vec2 vD,vQ;void main(){vec3 x=dFdx(vP),y=dFdy(vP);vec2 a=dFdx(vQ),b=dFdy(vQ);float k=sqrt(abs(a.x*b.y-a.y*b.x)/max(length(cross(x,y)),1e-12));gl_FragColor=vec4(normalize(vD+1e-6),k,1.);}');
  const me = pass('varying vec3 vP;varying vec2 vD,vQ;void main(){vec3 x=dFdx(vP),y=dFdy(vP);vec2 a=dFdx(vQ),b=dFdy(vQ);float k=a.x*b.y-a.y*b.x,w=.5*atan(vD.y,vD.x);vec3 u=(x*b.y-y*a.y)*sign(k),v=(y*a.x-x*b.x)*sign(k);gl_FragColor=vec4(normalize(u*cos(w)+v*sin(w)+1e-12),1.);}');
  md.extensions.derivatives = me.extensions.derivatives = true;
  const mesh = new T.Mesh(geo, mp); mesh.frustumCulled = false; scene.add(mesh);
  R.setRenderTarget(A); R.clear(); R.render(scene, cam); mesh.material = md; R.setRenderTarget(B); R.clear(); R.render(scene, cam); mesh.material = me; R.setRenderTarget(E); R.clear(); R.render(scene, cam); scene.remove(mesh);
  const L = new T.WebGLRenderTarget(size, size, { format: T.RGBAFormat, minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: false });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const lic = new T.ShaderMaterial({
    uniforms: { tP: { value: A.texture }, tD: { value: B.texture }, tE: { value: E.texture } }, depthTest: false, depthWrite: false, blending: T.NoBlending, vertexShader: 'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `precision highp float;varying vec2 q;uniform sampler2D tP,tD,tE;
#if __VERSION__ >= 300
#undef texture2D
#define texture2D(t,u) texture2DLodEXT(t,u,0.)
#endif
float h(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float ns(vec3 p){vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 nn(vec3 p){p+=40.;return vec3(ns(p/.0009),ns(p/.0021+7.),ns(p/.0072+31.));}
void main(){vec4 p0=texture2D(tP,q);if(p0.a<.5){gl_FragColor=vec4(0.);return;}
 vec3 sum=nn(p0.xyz),w=vec3(1.);const float ds=.0016;
 for(int s=0;s<2;s++){vec2 u=q,dir;vec3 p=p0.xyz,d3=texture2D(tE,q).xyz*(s==0?ds:-ds);bool in_=true;vec2 last=vec2(0.);
  for(int i=1;i<=22;i++){
   if(in_){vec4 D=texture2D(tD,u);float a=.5*atan(D.y,D.x);dir=vec2(cos(a),sin(a));if(i==1)dir*=s==0?1.:-1.;else if(dot(dir,last)<0.)dir=-dir;last=dir;vec2 u2=u+dir*D.z*ds;vec4 P2=texture2D(tP,u2);
    if(P2.a>.5&&distance(P2.xyz,p)<ds*3.){d3=(P2.xyz-p);p=P2.xyz;u=u2;}else{in_=false;d3=normalize(d3)*ds;p+=d3;}}
   else p+=d3;
   float g=1.-float(i)/23.;vec3 k=vec3(g*g*(3.-2.*g),g,1.-.5*float(i)/23.);sum+=nn(p)*k;w+=k;}}
 vec3 v=sum/w;v=clamp((v-.5)*vec3(3.4,2.6,2.)+.5,0.,1.);gl_FragColor=vec4(v,1.);}` });
  quad.material = lic; R.setRenderTarget(L); R.clear(); R.render(scene, cam);
  /* 邊緣往外補幾格，縮小取樣時接縫才不會有黑線 */
  const O = new T.WebGLRenderTarget(size, size, { format: T.RGBAFormat, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, depthBuffer: false, anisotropy: 8 }); O.texture.anisotropy = 8;
  const dil = new T.ShaderMaterial({ uniforms: { t: { value: L.texture }, e: { value: 1 / size } }, depthTest: false, depthWrite: false, blending: T.NoBlending, vertexShader: lic.vertexShader, fragmentShader: 'varying vec2 q;uniform sampler2D t;uniform float e;void main(){vec4 c=texture2D(t,q);if(c.a>.5){gl_FragColor=c;return;}vec4 s=vec4(0.);for(int r=1;r<=6;r++){for(int i=0;i<8;i++){float a=float(i)*.7853982;vec4 x=texture2D(t,q+vec2(cos(a),sin(a))*e*float(r)*1.3);if(x.a>.5)s+=x;}if(s.a>.5)break;}gl_FragColor=s.a>.5?vec4(s.rgb/s.a,1.):vec4(.5,.5,.5,1.);}' });
  quad.material = dil; R.setRenderTarget(O); R.render(scene, cam);
  R.setRenderTarget(old.t); R.setClearColor(old.c, old.a); R.shadowMap.autoUpdate = old.s; R.autoClear = old.ac;
  for (const x of [A, B, E, L, mp, md, me, lic, dil, quad.geometry]) x.dispose(); return O;
}

/* 已經有細節檔的髮型 → 檔名尾碼。沒列的照舊畫，也不會去下載。圖沒有版本章，內容一改就換尾碼 */
export const HAVE = new Map([1, 2, 12].map(i => [i, 'a']));
/* 39f：直接用從原始高模減下來的模型（髮束分開、髮尾收尖），不再是低模貼紋。
   h{id}_{尾碼}2＝超高、極致（8 萬面＋細散髮）；1＝高（3 萬面）。中、低和其他玩家照舊用低模。
   .bin＝4 位元組長度＋JSON 表頭＋五段 meshopt 壓縮資料（位置、法線、貼圖座標、髮流與厚薄、面）；.jpg＝法線 R、G＋縫隙陰影 B */
export const HI = new Map([[1, 'b'], [12, 'b']]);
export function hairHi(T, R, id, level, base = 'cc/hd/') {
  if (!R || !level || !HI.has(id) || !window.MeshoptDecoder) return Promise.resolve(null);
  const key = 'hi' + id + level; let c = cache.get(key); if (!c) cache.set(key, c = (async () => {
    const M = window.MeshoptDecoder, f = `${base}h${id}_${HI.get(id)}${level}`, img = new Promise((ok, no) => new T.TextureLoader().load(f + '.jpg', ok, undefined, no)), r = await fetch(f + '.bin'); if (!r.ok) throw new Error(f + ' ' + r.status); await M.ready;
    const B = new Uint8Array(await r.arrayBuffer()), n0 = new DataView(B.buffer).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(B.subarray(4, 4 + n0))), n = H.n, D = {}; let o = 4 + n0;
    for (const [k, len] of H.b) { const st = k === 'p' ? 8 : 4, cnt = k === 'i' ? H.t : n, d = new Uint8Array(cnt * st); M.decodeGltfBuffer(d, cnt, st, B.subarray(o, o + len), k === 'i' ? 'TRIANGLES' : 'ATTRIBUTES'); o += len; D[k] = d; }
    const p = new Uint16Array(D.p.buffer), q = new Int8Array(D.q.buffer), u = new Uint16Array(D.u.buffer), P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), W = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { P[i * 3 + k] = p[i * 4 + k] * H.s + H.lo[k]; N[i * 3 + k] = q[i * 4 + k] / 127; } U[i * 2] = u[i * 2] / 65535; U[i * 2 + 1] = u[i * 2 + 1] / 65535; const w = D.h[i * 4] / 128 * Math.PI; W[i * 3] = Math.cos(w); W[i * 3 + 1] = Math.sin(w); W[i * 3 + 2] = D.h[i * 4 + 1] / 255; }
    const geo = new T.BufferGeometry(), A = (k, a, z) => geo.setAttribute(k, new T.BufferAttribute(a, z)); A('position', P, 3); A('normal', N, 3); A('uv', U, 2); A('hU', U, 2); A('hD', W, 3); geo.setIndex(new T.BufferAttribute(new Uint32Array(D.i.buffer), 1)); geo.computeBoundingSphere();
    const tex = await img; tex.flipY = false; tex.anisotropy = 8; return { geo, tex };
  })().catch(e => { cache.delete(key); console.warn('高模頭髮未載入', e); return null; }));
  return c.then(d => { if (!d) return null; let st = null; if (level > 1) { if (!d.st || d.R !== R) { const t = performance.now(); d.st = strands(T, R, d.geo, 2048); d.R = R; d.ms = performance.now() - t; } st = d.st; } return { geo: d.geo, tex: d.tex, st: st && st.texture, ms: d.ms }; });
}
/* 準備一款頭髮。level 1＝只有烘出來的細節；2＝再加細髮絲。沒有細節檔的款式回 null，照舊畫 */
export function hairHD(T, R, id, geo, level, base = 'cc/hd/') {
  if (!R || !level) return Promise.resolve(null);
  let c = cache.get(id); if (!c) cache.set(id, c = (async () => {
    const r = await fetch(`${base}h${id}_${HAVE.get(id)}.json`); if (!r.ok) return null; const j = await r.json();
    const tex = await new Promise((ok, no) => new T.TextureLoader().load(`${base}h${id}_${HAVE.get(id)}.jpg`, ok, undefined, no)); tex.flipY = false; tex.anisotropy = 8; return { j, tex };
  })().catch(() => null));
  return c.then(d => { if (!d) return null; prep(T, geo, d.j); addLocks(T, geo, d.j); let st = null; if (level > 1) { if (d.st && d.R === R) st = d.st; else { const t = performance.now(); st = d.st = strands(T, R, geo, 2048); R.getContext().finish(); d.R = R; d.ms = performance.now() - t; console.log('髮絲圖 ' + d.ms.toFixed(0) + ' 毫秒'); } } return { tex: d.tex, st: st && st.texture, ms: d.ms }; });
}
