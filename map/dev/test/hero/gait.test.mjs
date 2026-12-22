// 12-22 製作人：「走路就是走路，按下 Shift 才是變成跑步」。守住三件事：片段只看 Shift、平時走路步頻、衝刺左右腳踩地速度一致。
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';

const map = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path, map), 'utf8');
const html = read('index.html');
const { nodes } = JSON.parse(read('cc/base_m.json'));
const clips = JSON.parse(read('c/hero_meshy.json'));
const num = name => +html.match(new RegExp('\\b' + name + '=([\\d.]+)'))[1];

function toes(clip) {
  const parent = new Map(), root = new THREE.Group(), bones = new Map();
  nodes.forEach((n, i) => n.children?.forEach(c => parent.set(c, i)));
  const build = i => {
    if (i === undefined) return root;
    const n = nodes[i], name = n.name.replaceAll(':', '');
    if (bones.has(name)) return bones.get(name);
    const b = new THREE.Bone();
    if (n.translation) b.position.fromArray(n.translation);
    if (n.rotation) b.quaternion.fromArray(n.rotation);
    if (n.scale) b.scale.fromArray(n.scale);
    build(parent.get(i)).add(b); bones.set(name, b); return b;
  };
  const feet = ['Left', 'Right'].map(s => build(nodes.findIndex(n => n.name === 'mixamorig:' + s + 'ToeBase')));
  const set = clip.tracks.flatMap(t => {
    const [name, prop] = t.name.split('.'), b = bones.get(name), c = t.createInterpolant();
    if (!b) return [];
    if (prop === 'quaternion') return [x => b.quaternion.fromArray(c.evaluate(x)).normalize()];
    return t.name === 'mixamorigHips.position' ? [x => b.position.fromArray(c.evaluate(x)).multiplyScalar(1.7)] : [];
  });
  return x => { set.forEach(f => f(x)); root.updateMatrixWorld(true); return feet.map(f => new THREE.Vector3().setFromMatrixPosition(f.matrixWorld)); };
}
// 腳尖離最低點 2 cm 內視為踩地，回傳兩腳後移速度的中位數。
function push(clip) {
  const at = toes(clip), d = clip.duration, N = 200, s = Array.from({ length: N + 1 }, (_, i) => at(i / N * d));
  return [0, 1].map(f => {
    const low = Math.min(...s.map(p => p[f].y)) + .02, v = [];
    for (let i = 1; i <= N; i++) if (s[i][f].y < low && s[i - 1][f].y < low) v.push((s[i - 1][f].z - s[i][f].z) / (d / N));
    return v.sort((a, b) => a - b)[v.length >> 1];
  });
}
const run = () => THREE.AnimationClip.parse(structuredClone(clips.MH_RUN));

test('沒按 Shift 不會播跑步片段', () => {
  const uses = html.match(/heroPlay\([^();]*'MH_RUN'[^;]*/g);
  assert.equal(uses.length, 1);
  // 按著方向鍵時只看 Shift；放開 Shift 後由跑減速到走的 0.15 秒內沿用跑步片段，速度門檻高於走路。
  assert.match(uses[0], /heroPlay\(run\?'MH_RUN':'MH_WALK'/);
  assert.match(html, /const run=sprint&&l>0\|\|heroCur==='MH_RUN'&&v>4\.6;heroPlay\(run/);
});
test('平時走路每秒約 3 步，格擋、蓄力移動的底速不變', () => {
  const v = 7.2 * num('FOOT_K') * 1.06;
  assert.ok(v > 2.7 && v < 3.3, '平時走路 ' + v);
  assert.ok(2 * v / 1.84 < 3.6, '步頻 ' + 2 * v / 1.84);
  assert.equal(num('WALK_K'), .7);
});
test('衝刺兩腳踩地速度一致，並等於播放倍率用的基準', () => {
  const src = html.match(/function prepareRun\(clip\)\{[\s\S]*?\n\}/)[0], clip = run();
  runInNewContext(src + ';prepareRun(clip)', { THREE, clip, Math, Float32Array });
  const [l, r] = push(clip), rate = num('RUN_RATE');
  assert.ok(Math.abs(l - r) < .5, `左 ${l} 右 ${r}`);
  assert.ok(Math.abs((l + r) / 2 - rate) < .3, `平均 ${(l + r) / 2} 基準 ${rate}`);
  // 60 Hz、衝刺全速時，每格踝、膝、趾的轉角；原片右踝 43 度、右趾 49 度。
  const peak = (c, name) => {
    const at = c.tracks.find(t => t.name === 'mixamorig' + name + '.quaternion').createInterpolant(), d = c.duration, step = 10.53 / rate / 60 / d;
    let m = 0;
    for (let i = 0; i < 300; i++) {
      const p = new THREE.Quaternion().fromArray(at.evaluate(i / 300 * d)).normalize(), q = new THREE.Quaternion().fromArray(at.evaluate((i / 300 + step) % 1 * d)).normalize();
      m = Math.max(m, p.angleTo(q) * 57.3);
    }
    return m;
  };
  for (const name of ['LeftFoot', 'RightFoot', 'LeftLeg', 'RightLeg', 'LeftToeBase', 'RightToeBase']) assert.ok(peak(clip, name) < 34, name + ' ' + peak(clip, name));
  assert.equal(clip.duration, run().duration);
  for (const t of clip.tracks) if (/LeftLeg\.quaternion/.test(t.name))
    for (let k = 0; k < 4; k++) assert.ok(Math.abs(t.values[k] - t.values[t.values.length - 4 + k]) < 1e-4, '循環接縫');
});
test('重擊放開的起點就是蓄力停住的那一格', () => {
  const chargeT = html.match(/const chargeT=k=>[^;]+;/)[0];
  const at = runInNewContext(chargeT + 'chargeT', { HCLIP: { hv: .6 }, M1H: { heavy: { clip: 'hv' } } });
  assert.ok(at(0) < at(.3) && at(.3) < at(1), '蓄力時持續往後拉');
  assert.ok(Math.abs(at(1) - .3) < 1e-9);
  assert.match(html, /CB\.atk\.c0=chargeT\(c\.k\);hHold\(M1H\.heavy\.clip,CB\.atk\.c0\)/);
  assert.match(html, /splitPose\('U_Chop',chargeT\(c\.k\)/);
});
test('走跑速度漸變：按下與放開 Shift 都不在一格內跳過去', () => {
  const src = html.match(/const MOVE_ACC=[\s\S]*?\n}\n/)[0];
  const run = CB => runInNewContext(src + ';({rampSpeed})', { CB, Math }).rampSpeed;
  const ramp = run({ fightT: 0, lock: null }), dt = 1 / 60;
  let v = 0, prev = 0, top = 0, n = 0;
  const go = (want, frames) => { for (let i = 0; i < frames; i++) { v = ramp(want, dt); top = Math.max(top, Math.abs(v - prev)); prev = v; n++; } };
  go(3.05, 12); assert.ok(Math.abs(v - 3.05) < 1e-9);
  go(10.53, 18); assert.ok(Math.abs(v - 10.53) < 1e-9, '0.3 秒內到衝刺全速');
  go(3.05, 15); assert.ok(Math.abs(v - 3.05) < 1e-9);
  assert.ok(top < .7, '單格最大變化 ' + top);
  const guard = run({ fightT: 0, lock: null });
  for (let i = 0; i < 40; i++) v = guard(10.53, dt);
  for (n = 0; v > 2.15 && n < 20; n++) v = guard(2.14, dt, true);
  assert.ok(n <= 4, '衝刺中舉盾 ' + n + ' 格才煞住');
});
test('停步滑行距離不受幀率影響，前方有落差就立刻停', () => {
  const src = html.match(/const COAST=[\s\S]*?\nfunction coastStep[\s\S]*?\n}\n/)[0];
  const glide = (hz, v0, floor = () => 0) => {
    const P = { X: 0, Y: 0, y: 0 };
    const o = runInNewContext(src + ';({COAST,coastStep})', { P, Math, heroFloor: floor, walkSlide: (x, y) => { P.X += x; P.Y += y; } });
    Object.assign(o.COAST, { v: v0, x: 0, y: 1 });
    for (let i = 0; i < hz; i++) o.coastStep(1 / hz, true);
    return P.Y;
  };
  for (const v of [3.05, 10.53]) {
    const d = [30, 60, 120].map(hz => glide(hz, v));
    assert.ok(Math.max(...d) - Math.min(...d) < .035, v + '：' + d);
  }
  assert.ok(glide(60, 10.53) > .38 && glide(60, 10.53) < .46, String(glide(60, 10.53)));
  assert.equal(glide(60, 10.53, (x, y) => y > .3 ? -2 : 0), 0);
});
test('平時按左右轉身走；交戰、鎖定、舉盾、第一人稱維持側移；衝刺一律朝移動方向跑', () => {
  const src = html.match(/function turnWalk\(f,r,l,sprint\)\{[\s\S]*?\n}/)[0];
  const at = (o = {}) => runInNewContext('(' + src + ')', { first: !!o.first, pursuedNear: () => !!o.near, CB: { lock: null, guard: false, charge: null, fightT: 0, ...o } });
  assert.equal(at()(0, 1, 1, false), true);
  assert.equal(at()(-1, 0, 1, false), false, '單按後退仍倒退走');
  assert.equal(at()(1, 1, 1.4, false), false, '斜走用偏身');
  for (const o of [{ lock: {} }, { guard: true }, { charge: {} }, { fightT: 1 }, { near: true }, { first: true }]) assert.equal(at(o)(0, 1, 1, false), false, JSON.stringify(o));
  assert.equal(at({ fightT: 1 })(0, 1, 1, true), true, '交戰中衝刺');
  assert.equal(at()(-1, 0, 1, true), true, '往後衝刺會轉身');
  assert.equal(at({ lock: {} })(0, 1, 1, true), false, '鎖定時照鎖定規則');
});
