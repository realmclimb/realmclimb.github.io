// npm install --prefix /tmp/twcross three@0.128.0
// NODE_PATH=/tmp/twcross/node_modules node map/dev/test/hero/twcross_audit.mjs [skill020.json]
// 在 4012e825 重播。此版沒有技能片段，缺 git 歷史時請傳入 93ec5e30 的 map/c/skill020.json。
// 60 Hz，原速，切入後第一格為 1/60 秒。只測正面過線，不推算敵人碰撞。
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { femaleMeshyParser } from '../../animation/hero_retarget.mjs'
import { SLANT, playback } from '../../animation/weapon_play.mjs'
import { tracks } from '../../animation/weapon_tracks.mjs'
const T = createRequire(import.meta.url)('three'),
  at = (p) => new URL('../../../' + p, import.meta.url),
  json = (p) => JSON.parse(readFileSync(at(p))),
  base = { m: json('cc/base_m.json'), f: json('cc/base_f.json') },
  sk = JSON.parse(
    process.argv[2]
      ? readFileSync(process.argv[2])
      : execFileSync('git', ['show', '93ec5e30:map/c/skill020.json'], { cwd: at(''), maxBuffer: 16 << 20 }),
  ),
  female = femaleMeshyParser(T, base.m, base.f)
const [rtc, rtp] = readFileSync(at('index.html'), 'utf8')
  .match(/^const RTC=(.*),RTP=(.*);$/m)
  .slice(1)
const RTC = JSON.parse(rtc),
  RTP = JSON.parse(rtp)
function rtClip(c, RT) {
  const q = new T.Quaternion(),
    a = new T.Quaternion(),
    b = new T.Quaternion()
  for (const t of c.tracks) {
    const pn = T.PropertyBinding.parseTrackName(t.name)
    if (pn.propertyName !== 'quaternion') continue
    const cb = RT[pn.nodeName],
      pp = RTP[pn.nodeName],
      cp = pp && RT[pp]
    if (!cb || !cp) continue
    a.fromArray(cp).invert()
    b.fromArray(cb)
    const v = t.values
    for (let i = 0; i < v.length; i += 4) {
      q.fromArray(v, i).premultiply(a).multiply(b)
      q.toArray(v, i)
    }
  }
}
// 依正式頁面還原男女骨架，將片段轉為 cross.mjs 使用的世界矩陣。
function record(sex) {
  const J = base[sex]
  const nodes = J.nodes.map((n) => {
    const o = new T.Bone()
    o.name = (n.name || '').replace(/^mixamorig:?/, '')
    if (n.translation) o.position.fromArray(n.translation)
    if (n.rotation) o.quaternion.fromArray(n.rotation)
    if (n.scale) o.scale.fromArray(n.scale)
    return o
  })
  J.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])))
  nodes.filter((o) => !o.parent).forEach((o) => o.updateMatrixWorld(true))
  const skin = J.skins[0],
    names = skin.joints.map((j) => nodes[j].name),
    bone = Object.fromEntries(nodes.filter((o) => o.name).map((o) => [o.name, o]))
  const bones = skin.joints.map((i) => nodes[i]),
    parents = bones.map((b) => b.parent?.name || ''),
    rest = bones.map((b) => [b.position.clone(), b.quaternion.clone()])
  const clips = {},
    all = { ...json('c/hero.json'), ...json('c/hero_combat.json'), ...json('c/hero_meshy.json') }
  for (const n of [
    'Idle',
    'Sword_Idle',
    'Sword_Block',
    'MH_WALK',
    'MH_RUN',
    'MH_A1',
    'MH_A2',
    'MH_A3',
    'MH_HV',
    'TW_CROSS',
  ]) {
    const mh = n.startsWith('MH_'),
      tw = n === 'TW_CROSS',
      c = tw ? sk.clips[n][sex] : mh && sex === 'f' ? female(all[n]) : T.AnimationClip.parse(all[n])
    if (!mh && !tw) rtClip(c, RTC[sex])
    const duration = tw ? c.dur : c.duration,
      N = tw ? c.hips.length / 3 - 1 : Math.round(duration * 60),
      frames = []
    const channels = tw
      ? []
      : c.tracks.map((t) => [
          bone[t.name.split('.')[0].replace('mixamorig', '')],
          t.name.split('.')[1],
          t.createInterpolant(),
        ])
    for (let i = 0; i <= N; i++) {
      bones.forEach((b, j) => {
        b.position.copy(rest[j][0])
        b.quaternion.copy(rest[j][1])
      })
      if (tw) {
        bone.Hips.position.fromArray(c.hips, 3 * i).multiplyScalar(0.0001)
        sk.parts.forEach((b, j) => bone[b]?.quaternion.fromArray(c.rot[j], 4 * i).normalize())
      } else
        for (const [b, k, t] of channels)
          if (b) {
            b[k].fromArray(t.evaluate((i * duration) / N))
            if (k === 'quaternion') b.quaternion.normalize()
            if (k === 'position' && b === bone.Hips && (!mh || sex === 'm'))
              b.position.multiplyScalar(rest[names.indexOf('Hips')][0].y / (mh ? 0.4316 : 0.71327))
          }
      bone.Hips.updateMatrixWorld(true)
      frames.push(bones.map((b) => b.matrixWorld.toArray().map((v) => +v.toFixed(7))))
    }
    clips[n] = { frames, dur: duration }
  }
  return { bones: names, parents, clips }
}
// 起手與混合取自 dev/weapons/pose/cross.mjs，交叉斬依技能秒數直接取樣。
function audit(sex) {
  const name = 'tw' + sex,
    info = tracks[name],
    D = record(sex),
    names = D.bones,
    parent = D.parents
  const memo = {},
    M = (m) => new T.Matrix4().fromArray(m)
  const local = (n) =>
    (memo[n] ??= D.clips[n].frames.map((f) => {
      const w = f.map(M)
      return names.map((b, i) => {
        const p = names.indexOf(parent[i]),
          m = p < 0 ? w[i].clone() : w[p].clone().invert().multiply(w[i]),
          o = { p: new T.Vector3(), q: new T.Quaternion(), s: new T.Vector3() }
        m.decompose(o.p, o.q, o.s)
        return o
      })
    }))
  const raw = new Int16Array(
      new Uint8Array(readFileSync(new URL(`../../weapons/${name}.bin`, import.meta.url))).buffer,
    ),
    width = 34 + 7 * info.gear.length,
    size = Math.max(...Object.values(info.ranges).map(([a, n]) => a + n + 1)),
    data = Float32Array.from(raw, (v) => v / 16000)
  const GO = { MH_WALK: 2.6, MH_RUN: 4.6 },
    RATE = { MH_WALK: 1.68, MH_RUN: 1.91, Dodge_Forward: 1.7 },
    LOOP = /Idle|WALK|RUN|Walking|Strafe|Block$/
  // 出招照遊戲的時間走（index.html 的 atkClipT 與技能的 pose）：命中時刻、片段裡的命中點、整招多久；遊戲每格直接指定片段時間，timeScale 是 0
  const PACE = {
      TW_CROSS: true,
      MH_A1: [0.22, 0.188, 0.44],
      MH_A2: [0.2, 0.26, 0.42],
      MH_A3: [0.3, 0.336, 0.64],
      MH_HV: [0.24, 0.657, 0.66],
    },
    HASTE = 1
  // 蓄力重擊：先舉劍等 0.9 秒才放開（HOLD 秒之前是蓄力段）
  const HOLD = 0.9,
    atkTime = (n, t, dur) => {
      let [hit, imp, end] = PACE[n],
        c = 0
      if (n === 'MH_HV') {
        const k = Math.min(1, t / HOLD)
        c = 0.6 * (0.12 + 0.38 * (1 - (1 - k) ** 2))
        if (t < HOLD) return c
        t -= HOLD
      }
      t *= HASTE
      return t <= hit ? c + (t / hit) * (imp - c) : imp + Math.min(1, (t - hit) / (end - hit)) * (dur - imp) * 0.8
    }
  function actor() {
    const hero = new T.Group(),
      root = new T.Group(),
      B = {}
    hero.add(root)
    names.forEach((n) => (B[n] = new T.Bone()))
    names.forEach((n, i) => (B[parent[i]] || root).add(B[n]))
    const objs = info.gear.map(() => new T.Group())
    objs.forEach((o) => B.Spine2.add(o))
    const play = playback(
      T,
      { ...info, data, width, body: info.body && { at: size * width, ranges: info.body } },
      B,
      objs,
      [() => {}, () => {}],
      SLANT.tw,
    )
    let layers = []
    return (n, from, up = 1) => {
      if (layers.at(-1)?.n !== n) {
        layers.forEach((l) => (l.out = true))
        layers.push({
          n,
          t: from * D.clips[n].dur,
          w: layers.length ? 0 : 1,
          fd: n === 'TW_CROSS' ? 0.05 : LOOP.test(n) && !/Block/.test(n) ? 0.13 : 0.08,
        })
      }
      for (const l of layers) {
        l.w = Math.max(0, Math.min(1, l.w + (l.out ? -1 : 1) / 60 / l.fd))
        l.t += (RATE[l.n] || 1) / 60
      }
      layers = layers.filter((l) => l.w > 0 || !l.out)
      let sum = 0,
        L
      for (const l of layers) {
        const X = local(l.n),
          dur = D.clips[l.n].dur,
          u = LOOP.test(l.n)
            ? (l.t / dur) % 1
            : Math.min(0.999, (l.n === 'TW_CROSS' ? l.t : PACE[l.n] ? atkTime(l.n, l.t, dur) : l.t) / dur),
          x = l.n === 'TW_CROSS' ? l.t * 60 : u * (X.length - 1),
          i = Math.floor(x),
          f = x - i
        l.time = u * dur
        sum += l.w
        L = l
        names.forEach((b, j) => {
          const a = X[i][j],
            e = X[i + 1][j],
            o = B[b],
            q = a.q.clone().slerp(e.q, f),
            p = a.p.clone().lerp(e.p, f)
          if (l === layers[0]) {
            o.quaternion.copy(q)
            o.position.copy(p)
            o.scale.copy(a.s)
          } else {
            o.quaternion.slerp(q, l.w / sum)
            o.position.lerp(p, l.w / sum)
          }
        })
      }
      const act = { time: L.time, timeScale: PACE[n] ? 0 : RATE[n] || 1, getClip: () => ({ duration: D.clips[n].dur }) }
      hero.position.z += (GO[n] || 0) / 60
      hero.updateMatrixWorld(true)
      play.body(up, n, act, 1 / 60, hero)
      play(up, n, act, 1 / 60)
      hero.updateMatrixWorld(true)
      // 刀光末端，扣掉起手位移。
      return objs.map((o, i) => {
        const p = new T.Vector3(i ? -0.085 : 0.085, 0, 0.63).applyMatrix4(o.matrixWorld)
        p.z -= hero.position.z
        return p
      })
    }
  }
  const S = [
    ['站', [['Idle', 0.6]]],
    ['架勢', [['Sword_Idle', 0.6]]],
    [
      '走',
      [
        ['Idle', 0.2],
        ['MH_WALK', 0.9],
      ],
    ],
    ...[0, 2, 4, 6]
      .map((k) => (k / 8) * (D.clips['MH_RUN'].dur / RATE.MH_RUN))
      .map((d, i) => [
        '跑' + (i + 1),
        [
          ['Idle', 0.2],
          ['MH_RUN', 1.2 + d],
        ],
      ]),
    [
      '起跑',
      [
        ['Idle', 0.2],
        ['MH_RUN', 0.2],
      ],
    ],
    [
      '架勢起跑',
      [
        ['Sword_Idle', 0.3],
        ['MH_RUN', 0.2],
      ],
    ],
    [
      '急停',
      [
        ['Idle', 0.2],
        ['MH_RUN', 1.2],
        ['Idle', 0.1],
      ],
    ],
    [
      '一刀收招',
      [
        ['Sword_Idle', 0.3],
        ['MH_A1', 0.39],
      ],
    ],
    [
      '二刀收招',
      [
        ['Sword_Idle', 0.3],
        ['MH_A1', 0.39],
        ['MH_A2', 0.38],
      ],
    ],
    [
      '三刀收招',
      [
        ['Sword_Idle', 0.3],
        ['MH_A3', 0.63],
      ],
    ],
    [
      '重擊收招',
      [
        ['Sword_Idle', 0.3],
        ['MH_HV', 1.55],
      ],
    ],
    [
      '剛拔出',
      [
        ['Idle', 0.1, 0, 0],
        ['Idle', 0.45, 0, 1],
      ],
    ],
    [
      '格擋中',
      [
        ['Sword_Idle', 0.3],
        ['Sword_Block', 0.5],
      ],
    ],
  ]
  const bad = [0, 0]
  for (const [from, steps] of S) {
    const go = actor(),
      F = []
    let last
    for (const [n, sec, a = 1, b = 1] of steps) {
      const count = Math.round(sec * 60)
      for (let j = 1; j <= count; j++) last = go(n, 0, a + ((b - a) * j) / count)
    }
    F.push(last)
    for (let j = 1; j <= 24; j++) F.push(go('TW_CROSS', 0))
    // 命中前後四格內，右刀向 +X、左刀向 -X 穿過 x=0 且 z>0，線性內插。
    const result = [0.18, 0.32].map((hit, k) => {
      const sign = k ? -1 : 1,
        p = F.map((f) => f[k]),
        n = hit * 60
      const h = p.findIndex(
        (a, i) => i > 0 && Math.abs(i - n) <= 4 && a.x * sign >= 0 && p[i - 1].x * sign < 0 && a.z > 0,
      )
      const t = h < 0 ? NaN : h - p[h].x / (p[h].x - p[h - 1].x),
        delta = t - n,
        ok = Math.abs(delta) < 0.5
      if (!ok) {
        bad[k]++
        process.exitCode = 1
      }
      return h < 0
        ? '未過線'
        : t.toFixed(4) + ' (' + (delta >= 0 ? '+' : '') + delta.toFixed(4) + ')' + (ok ? '' : ' FAIL')
    })
    console.log([sex, from, ...result].join('\t'))
  }
  console.log(sex, '未過兩刀各', bad.join('/'), '每刀共', S.length, '組')
}
console.log('性別 起手 第一刀格數（相對 10.8） 第二刀格數（相對 19.2）')
audit('m')
audit('f')
