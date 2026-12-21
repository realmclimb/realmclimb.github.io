// 鱷魚招式、被打、倒地（時間軸版產生器的情境定義）。時間單位秒、距離為模型單位（遊戲公尺 × CROC_M）、角度為度。
// 遊戲規格（gtest/js/beastai08a.js）：croc_lunge 水中衝咬 0.8／0.35（衝 4 公尺）／0.9；croc_grab 咬住 0.7／0.3（衝 1.5）／0.9，咬到後拖行；
//   croc_roll 翻滾（巨鱷死亡翻滾）0.4／1.0／1.2（收招＝翻肚 1.2 秒，受傷 +30%）；croc_snap 岸上咬 0.5／0.2／0.7（前方扇形 3 公尺）。
// 依據（真鱷魚）：伏擊衝咬＝後腳＋尾巴爆發推進、前腳往後貼身、頭抬起，落地肚子著地滑一下；咬東西常是頭往側邊甩著咬；
//   死亡翻滾＝咬住後四肢收在身側、尾巴彎向一側，繞身體長軸整隻翻轉；拖獵物＝咬住往後退、甩頭。
// 注意：模型沒有下顎骨（嘴巴網格在 head／snout 骨上），嘴張不開，咬的動作用頭頸甩動表現。
import * as THREE from 'three';
import { pickGait } from './timeline.js';
import { ACTIONS, K } from './actions.js';
import { CROC_M } from './croc.js';
import { applyBody, solveLegTg, GAITS, D2R, smooth } from './gait.js';
import { rollBody } from './timeline.js';

const TW = [0.5, 0.75, 0.9, 1.0, 1.1, 1.15, 1.2];
const tailArr = (deg) => TW.map(w => deg * w * 0.35);      // 尾巴整條往一側彎（正＝尾巴往右甩）
const velOf = (p) => (t) => (p(t + 0.004) - p(t - 0.004)) / 0.008;
const shake = (t, a, d, amp, n = 2) => t > a && t < a + d ? amp * Math.sin((t - a) / d * Math.PI * 2 * n) * Math.sin((t - a) / d * Math.PI) : 0;
const SIDE = (k) => k[0] === 'L' ? 1 : -1;
// 撲出時的腳：前腳往後收、貼在胸側；後腳往後蹬直 → 收回（相對站姿錨點；u＝0~1 跳步進度）
function lungeAir(t, k, a, b, s = 1) {
  const u = (t - a) / (b - a); if (u <= 0 || u >= 1) return null;
  const w = Math.min(1, u / 0.15, (1 - u) / 0.25);
  if (k[1] === 'F') return { w, dz: K(u, [[0, -0.02], [0.3, -0.10 * s], [0.75, -0.08 * s], [1, 0.02]]), dy: K(u, [[0, 0.02], [0.3, 0.05], [0.75, 0.04], [1, 0.01]]), dx: -SIDE(k) * 0.025 * w };
  return { w, dz: K(u, [[0, -0.06], [0.3, -0.14 * s], [0.7, -0.08 * s], [1, 0.0]]), dy: K(u, [[0, 0.01], [0.3, 0.03], [0.7, 0.04], [1, 0.01]]), dx: -SIDE(k) * 0.015 * w };
}
const lungeHops = (a, b, h) => [{ k: ['LF', 'RF'], a, b, h, local: true }, { k: ['LH', 'RH'], a: a + 0.04, b: b + 0.06, h: h * 0.8, local: true }];

// ---- 水中衝咬（預備 0.8／出招 0.35 衝 4 公尺／收招 0.9）
const LG = { p0: 0.1, p1: 0.9, s1: 1.25, r1: 2.15 }, LG_D = 4.0 * CROC_M;
// ---- 咬住（預備 0.7／出招 0.3 衝 1.5 公尺／收招 0.9）
const GB = { p0: 0.1, p1: 0.8, s1: 1.1, r1: 2.0 }, GB_D = 1.5 * CROC_M;
// ---- 岸上咬（預備 0.5／出招 0.2／收招 0.7，前方扇形 3 公尺）
const SN = { p0: 0.1, p1: 0.6, s1: 0.8, r1: 1.5 };
// ---- 死亡翻滾（預備 0.4／出招 1.0 翻 1.5 圈／收招 1.2：先翻肚躺著，最後半圈翻回來落地）
const RL = { p0: 0.1, p1: 0.5, s1: 1.5, r1: 2.7 };
const dash = (P, D, lead = 0.02) => (t) => (t > P.p1 + lead && t < P.s1 + lead) ? D / (P.s1 - P.p1) * Math.sin(Math.PI * (t - P.p1 - lead) / (P.s1 - P.p1)) * Math.PI / 2 : 0;

Object.assign(ACTIONS, {
  // 伏低、尾巴往一側蓄力彎 → 後腳＋尾巴一甩爆發撲出（四腳離地，前腳收在胸側、頭抬起）→ 肚子落地滑一下、頭往下咬合 → 撐起、站回
  croc_lunge: { dur: 2.3, start: 'idle', gaitAt: () => 'walk', plant: (t) => t < LG.p1 || t > LG.s1 + 0.12, hold: (t) => t > LG.p1 - 0.02 && t < LG.s1 + 0.14,
    hops: lungeHops(LG.p1, LG.s1 + 0.04, 0.03), v: dash(LG, LG_D),
    legAir: (t, k) => lungeAir(t, k, k[1] === 'F' ? LG.p1 : LG.p1 + 0.04, k[1] === 'F' ? LG.s1 + 0.04 : LG.s1 + 0.1),
    body: (t) => { const u = Math.min(1, Math.max(0, (t - LG.p1) / (LG.s1 - LG.p1))), arc = 0.045 * Math.sin(Math.PI * Math.min(1, u * 1.15));      // 前身先起、前低後高落地
      return {
        hA: 0,      // 撲出時身體高度照趴著（不因速度快升到高走高度）
        dhF: arc + K(t, [[LG.p0, 0], [LG.p1 - 0.2, -0.006], [LG.p1, -0.004], [LG.p1 + 0.1, 0.01], [LG.s1, 0], [LG.s1 + 0.1, -0.008], [LG.r1 - 0.3, 0]]),
        dhH: 0.5 * 0.045 * Math.sin(Math.PI * u) + K(t, [[LG.p0, 0], [LG.p1 - 0.2, -0.004], [LG.p1 + 0.12, 0.006], [LG.s1 + 0.1, -0.004], [LG.r1 - 0.3, 0]]),
        neck: K(t, [[LG.p0, 0], [LG.p1 - 0.3, 3], [LG.p1, 2], [LG.p1 + 0.12, -24], [LG.s1 - 0.1, -26], [LG.s1 + 0.02, 0], [LG.s1 + 0.2, -2], [LG.r1, 0]]),
        head: K(t, [[LG.p0, 0], [LG.p1, -2], [LG.p1 + 0.12, -10], [LG.s1 - 0.1, -12], [LG.s1 + 0.02, 2], [LG.r1, 0]]),
        headYaw: shake(t, LG.s1 + 0.15, 0.5, 10),
        spine: K(t, [[LG.p0, 0], [LG.p1 - 0.2, 3], [LG.p1, 3], [LG.p1 + 0.12, -5], [LG.s1, -2], [LG.s1 + 0.15, 2], [LG.r1, 0]]),
        tailYawArr: tailArr(K(t, [[LG.p0, 0], [LG.p1 - 0.15, 24], [LG.p1, 26], [LG.p1 + 0.15, -18], [LG.s1, -6], [LG.s1 + 0.3, 3], [LG.r1, 0]])),
        tail: K(t, [[LG.p0, 0], [LG.p1, -2], [LG.p1 + 0.15, 4], [LG.r1, 0]]),
      }; } },
  // 頭往右後方偏、身體壓低 → 短撲（低、快）頭由右往左側甩咬 → 咬住扯一下、往後退半步 → 站回
  croc_grab: { dur: 2.1, start: 'idle', gaitAt: () => 'walk', plant: (t) => t < GB.p1 || t > GB.s1 + 0.1, hold: (t) => t > GB.p1 - 0.02 && t < GB.s1 + 0.12,
    hops: lungeHops(GB.p1, GB.s1 + 0.03, 0.025), v: (t) => dash(GB, GB_D)(t) + velOf((x) => K(x, [[GB.s1 + 0.15, 0], [GB.s1 + 0.45, -0.05], [GB.r1, -0.05]]))(t),
    legAir: (t, k) => lungeAir(t, k, k[1] === 'F' ? GB.p1 : GB.p1 + 0.04, k[1] === 'F' ? GB.s1 + 0.03 : GB.s1 + 0.09, 0.7),
    body: (t) => { const u = Math.min(1, Math.max(0, (t - GB.p1) / (GB.s1 - GB.p1))), arc = 0.018 * Math.sin(Math.PI * u);
      return {
        hA: 0,
        dhF: arc + K(t, [[GB.p0, 0], [GB.p1, -0.006], [GB.p1 + 0.1, 0.004], [GB.s1 + 0.1, -0.006], [GB.r1 - 0.3, 0]]), dhH: arc * 0.8 + K(t, [[GB.p0, 0], [GB.p1, -0.004], [GB.s1 + 0.1, -0.004], [GB.r1 - 0.3, 0]]),
        neckYaw: K(t, [[GB.p0, 0], [GB.p1 - 0.1, -22], [GB.p1 + 0.05, -20], [GB.s1 - 0.04, 18], [GB.s1 + 0.1, 14], [GB.r1 - 0.4, 6], [GB.r1, 0]]) + shake(t, GB.s1 + 0.12, 0.5, 9, 2),
        headYaw: K(t, [[GB.p0, 0], [GB.p1 - 0.1, -10], [GB.s1 - 0.04, 10], [GB.r1 - 0.4, 2], [GB.r1, 0]]),
        neck: K(t, [[GB.p0, 0], [GB.p1 - 0.1, -4], [GB.p1 + 0.1, -10], [GB.s1 - 0.04, -1], [GB.s1 + 0.15, -2], [GB.r1, 0]]),
        neckRoll: K(t, [[GB.p0, 0], [GB.p1 - 0.1, 6], [GB.s1, -14], [GB.s1 + 0.3, -8], [GB.r1, 0]]),
        spineYaw: K(t, [[GB.p0, 0], [GB.p1 - 0.1, -7], [GB.s1, 8], [GB.s1 + 0.3, 5], [GB.r1, 0]]),
        spine: K(t, [[GB.p0, 0], [GB.p1, 2], [GB.p1 + 0.1, -3], [GB.s1 + 0.1, 1], [GB.r1, 0]]),
        tailYawArr: tailArr(K(t, [[GB.p0, 0], [GB.p1 - 0.1, -12], [GB.p1 + 0.1, 8], [GB.s1, 14], [GB.s1 + 0.4, 4], [GB.r1, 0]])),
      }; } },
  // 腳不離地：頭往右上方拉開、重心往後 → 頭由右往左橫甩過前方扇形、身體往前送一點 → 回原位
  croc_snap: { dur: 1.6, start: 'idle', plant: () => true, rootMotion: true,
    v: velOf((t) => K(t, [[SN.p0, 0], [SN.p1, -0.012], [SN.s1, 0.035], [SN.s1 + 0.1, 0.038], [SN.r1, 0]])),
    body: (t) => ({
      neckYaw: K(t, [[SN.p0, 0], [SN.p1 - 0.05, -30], [SN.p1, -30], [SN.s1 - 0.04, 24], [SN.s1 + 0.08, 26], [SN.r1, 0]]),
      headYaw: K(t, [[SN.p0, 0], [SN.p1, -12], [SN.s1 - 0.04, 12], [SN.s1 + 0.08, 12], [SN.r1, 0]]),
      neck: K(t, [[SN.p0, 0], [SN.p1, -12], [SN.s1 - 0.06, -2], [SN.s1, -1], [SN.r1, 0]]),
      head: K(t, [[SN.p0, 0], [SN.p1, -6], [SN.s1, 0], [SN.r1, 0]]),
      neckRoll: K(t, [[SN.p0, 0], [SN.p1, 8], [SN.s1, -10], [SN.r1, 0]]),
      spineYaw: K(t, [[SN.p0, 0], [SN.p1, -9], [SN.s1, 10], [SN.s1 + 0.1, 10], [SN.r1, 0]]),
      dhF: K(t, [[SN.p0, 0], [SN.p1, 0.008], [SN.s1, -0.004], [SN.r1, 0]]),
      tailYawArr: tailArr(K(t, [[SN.p0, 0], [SN.p1, 10], [SN.s1, -10], [SN.s1 + 0.15, -8], [SN.r1, 0]])),
    }) },
  // 死亡翻滾（巨鱷）：咬緊、四肢收到身側、尾巴彎向一側 → 繞身體長軸翻 1.5 圈 → 翻肚躺著（收招）→ 最後半圈翻回來、四腳落地
  croc_roll: { dur: 2.8, start: 'idle', plant: () => true, rollFix: { a: RL.p1 - 0.06, b: RL.r1 - 0.12 }, v: () => 0,
    hold: (t) => t > RL.p1 - 0.08 && t < RL.r1 - 0.12, hops: [{ k: ['LF', 'RF', 'LH', 'RH'], a: RL.p1 - 0.06, b: RL.r1 - 0.14, h: 0.02, local: true }],
    legAir: (t, k) => { const a = RL.p1 - 0.06, b = RL.r1 - 0.14, u = (t - a) / (b - a); if (u <= 0 || u >= 1) return null;
      const w = Math.min(1, u / 0.12, (1 - u) / 0.1);
      return k[1] === 'F' ? { w, dz: -0.10, dy: 0.10, dx: -SIDE(k) * 0.04 } : { w, dz: -0.10, dy: 0.08, dx: -SIDE(k) * 0.03 }; },
    body: (t) => ({
      roll: K(t, [[RL.p1 - 0.06, 0], [RL.p1 + 0.12, 40], [RL.s1 - 0.12, 500], [RL.s1, 540], [RL.r1 - 0.62, 540], [RL.r1 - 0.2, 720]]), rollY: 0.19,
      neck: K(t, [[RL.p0, 0], [RL.p1 - 0.1, 2], [RL.r1 - 0.3, 2], [RL.r1, 0]]), head: K(t, [[RL.p0, 0], [RL.p1 - 0.1, 1], [RL.r1, 0]]),
      neckYaw: K(t, [[RL.p0, 0], [RL.p1 - 0.1, -6], [RL.r1 - 0.3, -6], [RL.r1, 0]]),
      spineYaw: K(t, [[RL.p0, 0], [RL.p1 - 0.1, 6], [RL.r1 - 0.3, 6], [RL.r1, 0]]),
      tailYawArr: tailArr(K(t, [[RL.p0, 0], [RL.p1 - 0.05, 12], [RL.r1 - 0.3, 12], [RL.r1, 0]])),
      dhF: K(t, [[RL.p0, 0], [RL.p1 - 0.1, -0.006], [RL.p1, -0.006], [RL.p1 + 0.1, 0]]), dhH: K(t, [[RL.p0, 0], [RL.p1 - 0.1, -0.004], [RL.p1 + 0.1, 0]]),
    }) },
  // 被打（輕，0 秒命中、回原位 0.75 秒）：頭往上往旁邊一甩、身體一縮、尾巴掃一下
  croc_hit1: { dur: 0.75, start: 'idle', plant: () => true, rootMotion: true,
    v: velOf((t) => K(t, [[0, 0], [0.1, -0.02], [0.25, -0.022], [0.7, 0]])),
    body: (t) => ({ neck: K(t, [[0, 0], [0.08, -10], [0.25, -6], [0.65, 0]]), neckYaw: K(t, [[0, 0], [0.1, 14], [0.65, 0]]), headYaw: K(t, [[0, 0], [0.1, 8], [0.6, 0]]),
      spineYaw: K(t, [[0, 0], [0.1, 5], [0.6, 0]]), spineRoll: K(t, [[0, 0], [0.1, -4], [0.6, 0]]), dhF: K(t, [[0, 0], [0.1, 0.006], [0.25, -0.004], [0.6, 0]]),
      tailYawArr: tailArr(K(t, [[0, 0], [0.12, -12], [0.35, 6], [0.7, 0]])) }) },
  // 被打（重）：被打退、身體歪向一側、頭甩開 → 補步站穩
  croc_hitHeavy: { dur: 1.8, start: 'idle', plant: () => true,
    v: velOf((t) => K(t, [[0.2, 0], [0.4, -0.05], [0.8, -0.06], [1.8, -0.06]])),
    body: (t) => ({ neck: K(t, [[0.2, 0], [0.3, -16], [0.6, -8], [1.3, 0]]), neckYaw: K(t, [[0.2, 0], [0.32, 22], [0.7, 10], [1.4, 0]]), headYaw: K(t, [[0.2, 0], [0.32, 12], [1.3, 0]]),
      spineYaw: K(t, [[0.2, 0], [0.34, 8], [1.2, 0]]), spineRoll: K(t, [[0.2, 0], [0.34, -8], [0.7, -4], [1.3, 0]]),
      dhF: K(t, [[0.2, 0], [0.32, 0.008], [0.55, -0.006], [1.2, 0]]), dhH: K(t, [[0.2, 0], [0.4, -0.006], [1.2, 0]]),
      tailYawArr: tailArr(K(t, [[0.2, 0], [0.34, -18], [0.65, 10], [1.0, -4], [1.4, 0]])) }) },
});
// 死亡（12-03 製作人：鱷魚本來就貼地，不要往左右倒下；死掉就是「更貼地」）：
// 頭一甩 → 四肢往外攤開、肚子整個壓到地上 → 頭垂到地上、尾巴放鬆微彎、身體微微側一點，停住
ACTIONS.croc_death = { dur: 2.4, start: 'idle', plant: () => true,
  v: () => 0,
  body: (t) => { const u = K(t, [[0.25, 0], [1.1, 1]]);
    return { neck: K(t, [[0, 0], [0.12, -12], [0.35, -6], [1.2, -1], [2.4, -1]]), head: K(t, [[0, 0], [0.15, -5], [1.3, 0]]),
      neckYaw: K(t, [[0.5, 0], [1.4, 10]]), spineYaw: K(t, [[0.5, 0], [1.4, 4]]), spineRoll: K(t, [[0.6, 0], [1.4, 6]]),
      dhF: -0.032 * u, dhH: -0.024 * u,      // 肚子剛好貼地（再低 spine_02 會穿地）
      tailYawArr: tailArr(K(t, [[0, 0], [0.15, -8], [0.5, 4], [1.4, 12], [2.4, 12]])) }; },
  legOv: (t, k) => { const u = K(t, [[0.3, 0], [1.1, 1]]); if (u <= 0) return null; const side = SIDE(k), front = k[1] === 'F';
    return { dx: side * (front ? 0.09 : 0.08) * u, dz: (front ? 0.04 : -0.05) * u, dy: 0, c: 0, latMax: 0.15 }; } };
// 給影片用：被打輕放在 0.2 秒命中（前面站一下比較看得出來）
ACTIONS.croc_hit = { ...ACTIONS.croc_hit1, dur: 1.0, rootMotion: false };
{ const H = ACTIONS.croc_hit1; ACTIONS.croc_hit.v = (t) => H.v(t - 0.2); ACTIONS.croc_hit.body = (t) => H.body(Math.max(0, t - 0.2)); }

// 翻滾貼地修正（lab.html 在 tlRun 之後呼叫）：每格量整個網格最低點，往上／往下移到剛好貼地；翻滾開始和結束（腳還在地上）漸變成 0，再沿時間平滑（不穿地）
export function rollGround(rig, frames, applyFrame, low, R) {
  const need = frames.map(fr => { if (!fr.X || !fr.X.roll) return 0; fr.X.rollDy = 0; applyFrame(rig, fr); const m = low(); return -Math.min(m.body, m.foot); });
  const w = frames.map(fr => K(fr.t, [[R.a, 0], [R.a + 0.15, 1], [R.b - 0.15, 1], [R.b, 0]]));
  const raw = need.map((x, i) => x * w[i]), n = raw.length;
  let dy = raw.map((_, i) => { let s = 0, ws = 0; for (let j = -4; j <= 4; j++) { const q = Math.min(n - 1, Math.max(0, i + j)), g = Math.exp(-j * j / 4.5); s += g * raw[q]; ws += g; } return s / ws; });
  dy = dy.map((x, i) => Math.max(x, need[i] > 0 ? need[i] * w[i] : x));      // 平滑後仍不准穿地
  frames.forEach((fr, i) => { if (fr.X) fr.X.rollDy = dy[i]; });
  return need;
}

// ================= 倒地（鱷魚自己的版本：本來就趴著，通用倒地的「腿軟跪下」會把身體壓進地裡）=================
// 被打中 → 頭一仰、全身一抽 → 四肢撐不住、肚子貼地 → 往一側翻成側躺略過（露出肚子）→ 上側的腳軟軟地抬著、尾巴往同側彎、頭貼地
const DROLL = [[0.55, 0], [0.68, -4], [0.82, 2], [0.98, 14], [1.12, 42], [1.26, 80], [1.38, 108], [1.48, 116], [1.6, 110], [1.75, 113], [1.9, 112]];
export function crocDeathPose(rig, t, dir) {
  const I = GAITS.idle, sink = K(t, [[0.25, 0], [0.6, 1]]);
  const hS = rig.groundY + I.front.h - 0.02 * sink, hH = rig.groundY + I.rear.h - 0.018 * sink;
  const roll = -dir * K(t, DROLL);
  const X = { neck: K(t, [[0, 0], [0.1, -14], [0.35, -6], [0.8, 4], [1.5, 8]]), head: K(t, [[0, 0], [0.12, -6], [0.6, 0], [1.5, 3]]),
    neckYaw: dir * K(t, [[0.6, 0], [1.3, 18], [1.8, 14]]), spineYaw: dir * K(t, [[0.6, 0], [1.4, 8]]),
    spineRoll: dir * (K(t - 0.1, DROLL) - K(t, DROLL)) * 0.5, neckRoll: dir * (K(t - 0.18, DROLL) - K(t - 0.1, DROLL)) * 0.5,
    tailYawArr: tailArr(K(t, [[0, 0], [0.15, -8 * dir], [0.5, 4 * dir], [1.0, 0], [1.6, 16 * dir], [2.2, 14 * dir]])) };
  const d = applyBody(rig, hS, hH, 0, 0, 0, X);
  const legs = {};
  for (const k of ['LF', 'RF', 'LH', 'RH']) {
    const L = rig.legs[k], front = L.kind === 'front', side = SIDE(k), down = side === dir;      // 著地側（翻過去會壓在下面）
    const z0 = L.bindJ[0].z + I[L.kind].zStrike, y0 = rig.groundY + L.clear, x0 = L.bindJ[L.last].x;
    // 撐地 → 放鬆：上側的腳翻起時軟軟往外上方張開；著地側的腳往身體下方、往後收（不被壓進地裡）
    const lp = down ? K(t, [[0.72, 0], [1.1, 1]]) : K(t, [[0.85, 0], [1.25, 1]]);
    // 著地側：四肢往後收、貼在身側（像游泳時），翻過去才不會墊在軀幹下面把身體撐高；上側：軟軟往外上方張
    // 上側：翻過去後重力朝身體的另一側 → 腳軟軟地往肚子那側倒（往內、往背的方向收），不是直直朝天
    const P = down ? { dz: front ? -0.2 : -0.2, dy: front ? 0.13 : 0.1, dx: -side * (front ? 0.06 : 0.05) } : { dz: front ? 0.02 : -0.08, dy: front ? 0.12 : 0.1, dx: -side * (front ? 0.09 : 0.08) };
    const slide = K(t, [[0.3, 0], [0.7, 1]]) * (front ? 0.01 : 0.012) * side;      // 肚子貼地時腳往外滑一點
    const tg = { key: k, stance: lp < 0.01, s: 0.5, P: [z0 + P.dz * lp, y0 + P.dy * lp], x: x0 + slide + P.dx * lp, hoofPitch: 0, hoofW: 0, kneeDrop: down ? -40 * lp : -35 * lp };
    legs[k] = solveLegTg(rig, k, tg);
  }
  d.legs = legs;
  return { d, roll };
}
export function crocDeathSim(rig, low, dir, dur = 2.8, fps = 30) {
  const n = Math.round(dur * fps), raw = [];
  for (let i = 0; i <= n; i++) { const t = i / fps, { roll } = crocDeathPose(rig, t, dir); rollBody(rig, roll, 0, rig.groundY + 0.19); const m = low();
    raw.push({ t, roll, need: -Math.min(m.body, m.foot), rd: Math.abs(roll) }); }
  // 翻倒前（<6°）腳撐著不動；之後貼地：往上立刻（不穿地），往下照重力落；側躺穩定後貼地
  let y = 0, vy = 0; const out = [];
  for (let i = 0; i <= n; i++) { const r = raw[i], dt = 1 / fps, w = smooth((r.rd - 3) / 12);
    if (w <= 0) { y = 0; vy = 0; } else { vy -= 6.0 * dt; y += vy * dt; const want = r.need * w; if (y < want) { y = want; vy = 0; } }
    out.push({ ...r, dy: y }); }
  return out;
}
export function crocDeathApply(rig, fr, dir) { const r = crocDeathPose(rig, fr.t, dir); rollBody(rig, r.roll, fr.dy, rig.groundY + 0.19); return r.d; }
export function crocDeathBake(rig, frames, dir, name, fps = 30) {
  const names = Object.keys(rig.B), times = [], tracks = {};
  for (const nm of names) tracks[nm] = { q: [], p: [] };
  frames.forEach((fr, i) => { crocDeathApply(rig, fr, dir); times.push(i / fps);
    for (const nm of names) { const b = rig.B[nm]; tracks[nm].q.push(...b.quaternion.toArray()); tracks[nm].p.push(...b.position.toArray()); } });
  const kt = [];
  for (const nm of names) { kt.push(new THREE.QuaternionKeyframeTrack(nm + '.quaternion', times, tracks[nm].q));
    if (nm === 'root') kt.push(new THREE.VectorKeyframeTrack(nm + '.position', times, tracks[nm].p)); }
  return new THREE.AnimationClip(name, (frames.length - 1) / fps, kt);
}
// ---- 沼背獸（12-22 Claude）：在鱷魚骨架上新增 甩尾、預警、出水；衝撞沿用 croc_lunge ----
// 甩尾（1.6 秒）：身體先往反方向蓄力、頭轉開 → 0.45～0.75 秒尾巴大幅橫掃 → 收回
ACTIONS.croc_tailswipe = { dur: 1.6, start: 'idle', plant: () => true, rootMotion: true, v: () => 0,
  body: (t) => ({ spineYaw: K(t, [[0, 0], [0.4, -7], [0.62, 12], [1.0, 4], [1.6, 0]]), spineRoll: K(t, [[0, 0], [0.4, 3], [0.62, -5], [1.2, 0]]),
    neckYaw: K(t, [[0, 0], [0.4, 10], [0.62, -14], [1.1, -4], [1.6, 0]]), neck: K(t, [[0, 0], [0.4, -4], [0.7, -6], [1.4, 0]]),
    dhF: K(t, [[0, 0], [0.4, -0.006], [0.7, -0.004], [1.4, 0]]), dhH: K(t, [[0, 0], [0.4, -0.01], [0.65, -0.004], [1.4, 0]]),
    tailYawArr: tailArr(K(t, [[0, 0], [0.42, -28], [0.6, 62], [0.75, 70], [1.0, 30], [1.6, 0]])) }) };
// 預警（1.4 秒，可循環）：整個身體壓低、頭貼近地面、尾巴慢慢左右擺（給玩家看懂「要衝了」）
ACTIONS.croc_warn = { dur: 1.4, start: 'idle', plant: () => true, rootMotion: true, v: () => 0,
  body: (t) => { const u = K(t, [[0, 0], [0.35, 1], [1.4, 1]]), w = Math.sin(2 * Math.PI * t / 1.4);
    return { dhF: -0.018 * u, dhH: -0.014 * u, neck: -9 * u + 1.2 * w, head: 4 * u, neckYaw: 3 * w * u, spineYaw: -1.5 * w * u,
      tailYawArr: tailArr(10 * w * u) }; } };
// 出水（2.0 秒）：從貼著水面（遊戲另外把身體從水下升上來）→ 頭先抬起甩水 → 前腳踏上岸、身體推高 → 回到待機高度
ACTIONS.croc_emerge = { dur: 2.0, start: 'idle', plant: (t) => t < 0.7 || t > 1.45, rootMotion: true,
  gaitAt: () => 'walk', v: velOf((t) => K(t, [[0, 0], [0.7, 0], [0.95, 0.12], [1.35, 0.1], [1.6, 0]])),
  body: (t) => ({ dhF: K(t, [[0, -0.03], [0.55, -0.026], [1.0, 0.004], [1.5, 0]]), dhH: K(t, [[0, -0.03], [0.8, -0.028], [1.4, -0.004], [1.8, 0]]),
    neck: K(t, [[0, -4], [0.35, 12], [0.6, 8], [1.0, 2], [1.6, 0]]), head: K(t, [[0, 0], [0.35, 6], [0.9, 0]]),
    neckYaw: K(t, [[0.3, 0], [0.45, 14], [0.6, -14], [0.75, 10], [0.9, -6], [1.1, 0]]), neckRoll: K(t, [[0.3, 0], [0.45, 8], [0.6, -8], [0.75, 5], [0.95, 0]]),
    spineYaw: K(t, [[0.3, 0], [0.5, 3], [0.65, -3], [0.9, 0]]),
    tailYawArr: tailArr(K(t, [[0, 0], [0.5, 10], [0.8, -14], [1.2, 8], [2.0, 0]])) }) };
ACTIONS.croc_charge = ACTIONS.croc_lunge;
