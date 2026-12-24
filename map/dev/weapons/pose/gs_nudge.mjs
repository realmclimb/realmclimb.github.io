// 雙手劍基本段的局部讓位：某幾格劍柄或劍身沉進身體時，兩手一起平移一小段（方向、握法不變，手肘留在原側），前後用平滑的鐘形收放。
// 比寫進避讓表好：每一種切入、每一種出招速度都一起修到，而且不會在兩三格內突然挪開。
// 平移也可以給 @檔案.json（每列一組毫米，gs_puff.py 產生）。
// ONLY=R：只動右臂和劍，左臂留給 arm_fix.py 的 L/hold 重新扣上（左手離柄遠時，兩掌硬扣會把劍拉走）。
// 最後可加 tilt（度）：以右肩為支點、整條手臂帶著劍把劍尖往世界的上方抬，左手跟著柄走（跑步拖劍時劍尖插進地面用）。中心 1、半寬 1＝整段由 0 漸增到全量，半寬 1e9＝整段全量。
// 用法：node gs_nudge.mjs 錄影目錄 gsf up:MH_A1 中心相位 半寬相位 x,y,z（胸口座標，毫米）。改完要更新 tracks 的 v（這裡一併做）
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
import { gripClosure, wristLimit } from '../../animation/weapon_play.mjs'
const T = createRequire(import.meta.url)('three'), [src, name, key, mid, half, by, tilt = 0] = process.argv.slice(2), file = new URL(`../${name}.bin`, import.meta.url), book = new URL('../../animation/weapon_tracks.mjs', import.meta.url), WIDTH = 41
const { tracks } = await import(book), D = JSON.parse(gunzipSync(readFileSync(`${src}/clips${name[2]}.json.gz`))), names = D.bones.map((b) => b.replace('mixamorig', '')), W = (b) => new T.Matrix4().fromArray(D.clips.Idle.frames[0][names.indexOf(b)])
const link = (a, b) => new T.Vector3().setFromMatrixPosition(W(a).invert().multiply(W(b))), V = () => new T.Vector3(), Q = () => new T.Quaternion()
const raw = new Int16Array(new Uint8Array(readFileSync(file)).buffer), [at, n] = tracks[name].ranges[key], list = by[0] === '@' ? JSON.parse(readFileSync(by.slice(1))) : null, fixed = list ? V() : V().fromArray(by.split(',').map((v) => v / 1000))
for (let i = 0; i <= n; i++) {
  const d = Math.abs(i / n - mid) / half; if (d >= 1) continue
  const w = Math.cos((d * Math.PI) / 2) ** 2, off = list ? V().fromArray(list[i]).multiplyScalar(0.001) : fixed
  // 劍在胸口座標的方向
  const wield = [0, 4, 8, 12].reduce((q, k) => q.multiply(Q().fromArray(raw, (at + i) * WIDTH + 16 + k).normalize()), Q())
  const pin = link('Spine2', 'RightShoulder').add(link('RightShoulder', 'RightArm').applyQuaternion(Q().fromArray(raw, (at + i) * WIDTH + 16).normalize()))
  const blade = V().set(0, 0, 1).applyQuaternion(wield.multiply(Q().fromArray(raw, (at + i) * WIDTH + 37).normalize())), lift = Q().setFromAxisAngle(blade.cross(V().set(0, 0.85, -0.5)).normalize(), (tilt * w * Math.PI) / 180)
  for (const [s, o] of process.env.ONLY === 'R' ? [['Right', 16]] : [['Left', 0], ['Right', 16]]) {
    const a = (at + i) * WIDTH + o, q = [0, 1, 2, 3].map((k) => Q().fromArray(raw, a + 4 * k).normalize()), P = ['Spine2', 'Shoulder', 'Arm', 'ForeArm', 'Hand'].map((b, k) => (k ? s + b : b)), l = P.slice(1).map((b, k) => link(P[k], b))
    const G = [q[0].clone()]; for (let k = 1; k < 4; k++) G.push(G[k - 1].clone().multiply(q[k]))
    const S = l[0].clone().add(l[1].clone().applyQuaternion(G[0])), E = S.clone().add(l[2].clone().applyQuaternion(G[1])), H = E.clone().add(l[3].clone().applyQuaternion(G[2])), A = l[2].length(), B = l[3].length()
    const t = H.clone().sub(pin).applyQuaternion(lift).add(pin).addScaledVector(off, w).sub(S), r = Math.min(t.length(), (A + B) * 0.9995), e = E.clone().sub(S); t.normalize(); e.addScaledVector(t, -e.dot(t)).normalize()
    const c = (A * A + r * r - B * B) / (2 * A * r), F = S.clone().addScaledVector(t, A * c).addScaledVector(e, A * Math.sqrt(1 - c * c)), K = S.clone().addScaledVector(t, r), turn = (u, v) => Q().setFromUnitVectors(u.clone().normalize(), v.clone().normalize())
    const g1 = turn(E.clone().sub(S), F.clone().sub(S)).multiply(G[1]), mid2 = g1.clone().multiply(q[2]), g2 = turn(l[3].clone().applyQuaternion(mid2), K.clone().sub(F)).multiply(mid2)
    const out = [q[0], G[0].clone().invert().multiply(g1), g1.clone().invert().multiply(g2), g2.clone().invert().multiply(lift.clone().multiply(G[3]))]
    out.forEach((v, k) => { const p = Q().fromArray(raw, a + 4 * k); if (v.dot(p) < 0) v.set(-v.x, -v.y, -v.z, -v.w); v.normalize().toArray().forEach((x, j) => (raw[a + 4 * k + j] = Math.round(x * 16000))) })
  }
}
// 平移之後手腕可能超過 20 度：收回範圍內，再把兩掌扣回同一根柄
const B = ['Left', 'Right'].flatMap((s) => ['Spine2', s + 'Shoulder', s + 'Arm', s + 'ForeArm', s + 'Hand'].slice(1).map((b, k, a) => { const o = new T.Bone(); o.position.copy(link(k ? a[k - 1] : 'Spine2', b)); return o })), close = gripClosure(T, B), bend = wristLimit(T, 19.8)
for (let i = 0; i <= n; i++) if (Math.abs(i / n - mid) < half) { const a = (at + i) * WIDTH; B.forEach((o, j) => o.quaternion.fromArray(raw, a + 4 * j).normalize()); for (let k = 0; k < 6; k++) { bend(B[3].quaternion, 1); bend(B[7].quaternion, -1); if (process.env.ONLY !== 'R') close() } B.forEach((o, j) => o.quaternion.toArray().forEach((x, k) => (raw[a + 4 * j + k] = Math.round(x * 16000)))) }
const bin = Buffer.from(raw.buffer), old = tracks[name].v, v = createHash('sha256').update(bin).digest('hex').slice(0, 10); writeFileSync(file, bin); writeFileSync(book, readFileSync(book, 'utf8').replace(`"v":"${old}"`, `"v":"${v}"`)); console.log(name, key, old, '→', v)
