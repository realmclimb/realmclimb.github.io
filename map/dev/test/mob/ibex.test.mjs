// 12-21 岩羊野外怪：數值、模型規格、動作對照表、逐格貼地、群居行為（被打的反擊、其他受驚逃開）、多人同步編號、掉落
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { capyMoves } from '../../game/capy_motion.mjs'
import { BAKE, SEG, gameModel, measure, boneName } from '../../animation/ibex.mjs'

const url = (p) => new URL(p, import.meta.url)
const read = (p) => readFileSync(url(p), 'utf8')
const src = read('../../combat/combat.js')
const section = (a, b) => {
  const i = src.indexOf(a),
    j = src.indexOf(b, i)
  assert.ok(i >= 0 && j > i, a)
  return src.slice(i, j)
}
const MOBCB = runInNewContext(section('const MOBCB=', 'const ang=a=>') + ';MOBCB')
const C = MOBCB.ibex
const clips = JSON.parse(read('../../../c/ibex.json')),
  combat = JSON.parse(read('../../../c/ibex_combat.json'))

test('岩羊數值照數值分支：Lv2、生命 180、攻擊 15、防禦 ÷1.25，經驗借野豬、不指到本體 Lv16 的岩羊', () => {
  assert.equal(C.lv, 2)
  assert.equal(C.hp, 180)
  assert.equal(C.dmg, 15)
  assert.equal(C.def, 1.25)
  assert.ok(C.herd && !C.timid && !C.hostile)
  assert.equal(C.moves.ibex_ram.name, '下坡衝撞')
  assert.equal(C.moves.ibex_ram.dmg, 1.1)
  assert.equal(C.moves.ibex_butt.name, '連頂')
  assert.equal(C.moves.ibex_butt.dmg, 0.7)
  const GMON = runInNewContext(section('const GMON=', ';') + ';GMON')
  assert.deepEqual([...GMON.ibex], ['boar', 0])
})

test('動作對照表的每一段都在片段檔裡；招式片段已伸縮成遊戲的預備／出招／收招', () => {
  const all = { ...clips, ...combat }
  for (const k of ['idle', 'walk', 'trot', 'run', 'alert', 'hitL', 'hitH']) assert.ok(all[C[k]], k + ' ' + C[k])
  for (const d of C.death) assert.ok(all[d], d)
  for (const M of Object.values(C.moves)) assert.ok(combat[M.clip], M.clip)
  // 衝撞：實驗室 0.2～1.0～2.3～3.9 秒 → 遊戲 預備 0.8、出招 0.5、收招 1.1
  const M = C.moves.ibex_ram,
    S = SEG.ibex_ram
  assert.deepEqual(S.to, [M.wind, M.strike, M.recover])
  assert.equal(M.off, S.off)
  assert.ok(Math.abs(combat.ibex_ram.duration - (S.off + M.wind + M.strike + M.recover)) < 1e-3)
  // 頂角原本就和遊戲一樣長（0.5／0.25／0.5，片段 1.3 秒）
  const B = C.moves.ibex_butt
  assert.ok(combat.ibex_butt1.duration >= B.wind + B.strike + B.recover)
  // 去掉縮放軌（同野鹿）
  for (const c of Object.values(all)) assert.ok(c.tracks.every((t) => !t.name.endsWith('.scale')), c.name)
  // 地圖設定：片段檔全部載入、招式檔另外載
  const html = read('../../../index.html')
  assert.match(html, /ibex:\{len:1\.5,v:\.906,clips:\['I_fawn_idle','I_fawn_walk02'\],cbx:'ibex_combat',all:1\}/)
  assert.match(html, /for\(const c of spec\.all\?Object\.keys\(clipJ\):spec\.clips\)/)
  assert.match(html, /const demoSpecies=\[[^\]]*'ibex'/)
})

test('模型照野鹿規格：8,000 面、42 根骨、三張 1024 webp 外部貼圖（含金屬粗糙）、meshopt、約 550～650 KB', () => {
  const g = JSON.parse(read('../../../g/ibex.json'))
  assert.deepEqual(g.extensionsRequired.sort(), ['EXT_meshopt_compression', 'EXT_texture_webp'])
  assert.equal(g.accessors[g.meshes[0].primitives[0].indices].count, 24000)
  assert.equal(g.skins[0].joints.length, 42)
  assert.deepEqual(
    g.images.map((i) => [i.uri, i.mimeType]),
    [0, 1, 2].map((i) => ['ibex_' + i + '.bin', 'image/webp']),
  )
  assert.ok(g.materials[0].pbrMetallicRoughness.metallicRoughnessTexture)
  let total = readFileSync(url('../../../g/ibex.json')).length
  for (const f of ['ibex.bin', 'ibex_0.bin', 'ibex_1.bin', 'ibex_2.bin']) total += readFileSync(url('../../../g/' + f)).length
  assert.ok(total > 450e3 && total < 650e3, total)
  for (const i of [0, 1, 2]) {
    const b = readFileSync(url('../../../g/ibex_' + i + '.bin'))
    assert.equal(b.subarray(8, 12).toString(), 'WEBP')
    assert.equal(b.readUInt16LE(26) & 0x3fff, 1024)
  }
  // 片段的骨頭都在模型裡（名字照 GLTFLoader 去掉點，對得上才會動）
  const names = new Set(g.nodes.map((n) => boneName(n.name)))
  for (const c of [...Object.values(clips), ...Object.values(combat)]) for (const t of c.tracks) assert.ok(names.has(t.name.slice(0, t.name.lastIndexOf('.'))), c.name + ' ' + t.name)
})

test('逐格貼地：站、走、警戒、受擊、頂角、倒地每一格最低點都在地面；跑步不陷地、至少一格著地；衝刺水平根位移已去掉', () => {
  const req = createRequire(import.meta.url)
  const THREE = req(process.env.THREE || 'three')
  const decoder = req(url('../../../cc/meshopt_decoder.js').pathname)
  return decoder.ready.then(() => {
    const gj = JSON.parse(read('../../../g/ibex.json'))
    const model = gameModel(THREE, { json: gj, buffers: gj.buffers.map((b) => (b.uri ? readFileSync(url('../../../g/' + b.uri)) : Buffer.alloc(0))) }, decoder)
    assert.ok(Math.abs(model.k - 0.79) < 0.01)
    for (const [name, B] of Object.entries(BAKE)) {
      const clip = (B.out === 'ibex' ? clips : combat)[name]
      const rows = measure(THREE, model, clip)
      const low = rows.map((r) => r.low)
      if (B.ground === 'gait') {
        assert.ok(Math.min(...low) > -4, name + ' 陷地 ' + Math.min(...low))
        assert.ok(Math.min(...low) < 4, name + ' 整段懸空 ' + Math.min(...low))
      // 站、走照舊 4 公釐；受擊、倒地這些快動作平滑後差幾公釐，遊戲裡由支撐層補（support_v2）
      } else for (const [j, v] of low.entries()) assert.ok(Math.abs(v) < (/cower|hit|death|ram|butt/.test(name) ? 10 : 4), name + ' 第 ' + j + ' 格離地 ' + v.toFixed(1) + ' mm')
    }
    const root = clips.I_horse_Sprint.tracks.find((t) => t.name === 'root.position').values
    assert.ok(Math.abs(root.at(-3) - root[0]) < 1e-4 && Math.abs(root.at(-1) - root[2]) < 1e-4)
  })
})

// cbMob 的群居行為：被打的反擊、同群受驚的逃開；拿掉 c.flee／alertDeer 的接線就會失敗
function herdWorld() {
  const calls = []
  const world = {
    window: {},
    P: { X: 0, Y: 0 },
    CB: {},
    CAPS: {},
    MOBS: [],
    PACK: null,
    PACK_NEXT: null,
    motion: null, // main 的新版動作（startRealm 參數）；這裡測群居行為，不載新版動作
    mobFlash() {}, hopCheck() {}, closeTick() {},
    mobCry() {},
    mobVoice() {},
    hideTel() {},
    freePack() {},
    mobAnim() {},
    deerFlee: (m) => (calls.push(['flee', m.id]), true),
    packReady: (m) => {
      calls.push(['fight', m.id])
      throw 'fight'
    },
  }
  const code = section('const gait3=', '\n') + section('const LEASH=', '// ---------- 小工具') + section('function alertDeer(m){', 'function mobStagger(') + section('function cbMob(m,dt)', 'function mobHits(') + ';cbMob'
  const step = runInNewContext(code, world)
  const mk = (id, x) => ({ id, sp: 'ibex', X: x, Y: 8, hx: 0, hy: 8, cb: { ...C, st: 'roam', hp: 180, max: 180, hpSeen: 180, flee: false, agg: false, capW: 0, capT: 10, immune: 0, mcd: {}, cd: 1, t: 0 } })
  const herd = [mk('a', 0), mk('b', 3), mk('c', -3)]
  world.MOBS.push(...herd)
  const run = (m) => {
    try {
      return step(m, 1 / 30)
    } catch (e) {
      if (e !== 'fight') throw e
      return true
    }
  }
  return { herd, run, calls }
}

test('群居：被打的那隻留下來反擊，同群還在吃草的受驚逃開；逃跑中被打到的也回頭打', () => {
  const { herd, run, calls } = herdWorld()
  const [a, b, c] = herd
  // 玩家只是走近（8 m 內）不會驚動羊群（不是膽小的野鹿）
  for (const m of herd) assert.equal(run(m), false)
  assert.ok(herd.every((m) => m.cb.st === 'roam' && !m.cb.startled))
  // 打 a 一下（同 hitMob：扣血、agg）
  a.cb.hp -= 12
  a.cb.agg = true
  assert.equal(run(a), true)
  assert.equal(a.cb.st, 'chase')
  assert.equal(a.cb.flee, false)
  assert.ok(b.cb.startled && c.cb.startled)
  run(b)
  run(c)
  assert.ok(b.cb.flee && c.cb.flee && b.cb.st === 'chase')
  calls.length = 0
  for (const m of herd) run(m)
  assert.deepEqual(calls, [['fight', 'a'], ['flee', 'b'], ['flee', 'c']])
  // b 逃跑中被打：不逃了，回頭打
  b.cb.hp -= 12
  calls.length = 0
  run(b)
  assert.equal(b.cb.flee, false)
  assert.deepEqual(calls, [['fight', 'b']])
  // 逃夠久（9 秒）就回巢、恢復吃草
  c.cb.t = 9.5
  run(c)
  assert.equal(c.cb.st, 'roam')
  assert.equal(c.cb.flee, false)
})

test('受驚逃開的岩羊不後蹬、不角頂（野鹿的反擊只給野鹿）', () => {
  const body = section('function deerFlee(', '// 回傳 true＝這隻在戰鬥中')
  assert.match(body, /const kick=c\.timid&&/)
  assert.match(body, /const charge=c\.timid&&/)
})

test('多人同步：岩羊編號 160 起、受驚旗標跟著快照走、受驚那一格找得到目標', async () => {
  const { createMobSync } = await import('../../../mp/mobsync.mjs')
  globalThis.window = { RC_PARTY: { state: () => null } }
  const mk = () => ({ sp: 'ibex', X: 0, Y: 0, head: 0, cb: { ...C, max: 180, hp: 180, st: 'roam', mcd: {} } })
  const MOBS = [mk(), mk(), mk()]
  const room = { peerId: 'me', connected: () => true, peers: () => [], presence(p) { this.mv = p.mv } }
  createMobSync(room, { MOBS, P: { X: 3, Y: 0 }, CB: {} }).tick(1)
  assert.deepEqual(MOBS.map((m) => m.net.id), [160, 161, 162])
  assert.equal(MOBS[0].net.target(MOBS[0]), null)
  MOBS[0].cb.startled = true
  assert.ok(MOBS[0].net.target(MOBS[0]))
  const sync = read('../../../mp/mobsync.mjs')
  assert.match(sync, /\| \(c\.flee \? 4 : 0\)/)
  assert.match(sync, /c\.flee = !!\(r\[18\] & 4\)/)
  assert.match(sync, /const MOB_VERSION = 13\b/)
})

test('掉落：金幣 2～4（乘等級與 ×1.5）、獸肉 70%、岩羊角 30%', async () => {
  const { rollKill, LOOT } = await import('../../game/loot.mjs')
  assert.deepEqual(LOOT.ibex, { gold: [2, 4], drops: [['meat', 0.7], ['horn_ibex', 0.3]] })
  const all = rollKill('ibex', 2, false, 1, () => 0)
  assert.deepEqual(all.items, [['meat', 1], ['horn_ibex', 1]])
  assert.equal(all.gold, Math.round(2 * 1.15 * 1.5))
  const none = rollKill('ibex', 2, false, 1, () => 0.99)
  assert.deepEqual(none.items, [])
  assert.equal(none.gold, Math.round((2 + 0.99 * 2) * 1.15 * 1.5))
})

test('岩羊叫聲暫代用野鹿的：經驗借野豬算，但受傷、受驚不會發出野豬聲', () => {
  const keys = []
  const voice = runInNewContext(section('const VOICE_SP=', '// 12-18 河邊流水') + ';mobVoice', {
    P: { X: 0, Y: 0 },
    GMON: { ibex: ['boar', 0], boar: ['boar', 0] },
    performance: { now: () => 1e6 },
    rca: (k) => keys.push(k),
    VOICE_T: new WeakMap(),
    FLEE_T: {},
  })
  voice({ sp: 'ibex', X: 1, Y: 0 }, 'hurt')
  voice({ sp: 'ibex', X: 1, Y: 0 }, 'flee')
  voice({ sp: 'boar', X: 1, Y: 0 }, 'hurt')
  assert.deepEqual(keys, ['voice/hurt/deer', 'voice/flee/deer', 'voice/hurt/boar'])
})

test('每種戰鬥野獸都要有近身招與遠招（追擊繞路 navFlank 讀這兩招的距離；漏掉岩羊會整格出錯）', () => {
  const short = runInNewContext(section('function shortMove(', '\n') + ';shortMove')
  const far = runInNewContext('(M)=>(' + src.match(/d<=\((M\.wolf_bite\|\|[^)]*)\)\.max/)[1] + ')')
  // 水豚在 loadCreatures 載入動作模組後才掛上招式，照正式頁執行這一段。
  const init = read('../../../index.html').split('\n').find((s) => s.includes('MOBCB.capy.moves='))
  assert.ok(init)
  runInNewContext(init, { MOBCB, capyMod: { capyMoves } })
  for (const [sp, C] of Object.entries(MOBCB)) {
    assert.ok(short(C.moves)?.max > 0, sp + ' 近身招')
    assert.ok(far(C.moves)?.max > 0, sp + ' 遠招')
  }
})

test('岩羊三群：共 8 隻、群的順序與隻數不變（同步編號 160～167），都在薩洛坡、離風口旗子 130 m 內，正式站也載入', () => {
  const html = read('../../../index.html')
  const groups = [...html.matchAll(/\['ibex',(\d+),(\d+),(\d+),(\d+)\]/g)].map((m) => m.slice(1).map(Number))
  assert.deepEqual(groups.map((g) => g[2]), [3, 3, 2])
  const REG = runInNewContext(html.slice(html.indexOf('const CLIFF='), html.indexOf('const EDGE=')) + ';REG', { L: (a, b, t) => a + (b - a) * t })
  const inPoly = (P, x, y) => {
    let c = false
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c
    return c
  }
  const salo = REG.find((r) => r.n === '薩洛坡')
  for (const [x, y] of groups) {
    assert.ok(inPoly(salo.poly, x, y), x + ',' + y + ' 不在薩洛坡')
    assert.ok(Math.hypot(x - 505, y - 470) < 130, x + ',' + y + ' 離風口太遠')
  }
})

test('每段片段都有自己的 uuid：three 的混合器用 uuid 分辨片段，少了會全部播成同一段（走路、待機、警戒都變第一段）', () => {
  const THREE = createRequire(import.meta.url)(process.env.THREE || 'three')
  const all = [...Object.values(clips), ...Object.values(combat)]
  const ids = all.map((c) => c.uuid)
  assert.ok(ids.every((u) => typeof u === 'string' && u.length >= 32), '缺 uuid')
  assert.equal(new Set(ids).size, ids.length)
  const mixer = new THREE.AnimationMixer(new THREE.Object3D())
  const acts = all.map((c) => mixer.clipAction(THREE.AnimationClip.parse(c)))
  assert.equal(new Set(acts).size, acts.length)
  assert.deepEqual(acts.map((a) => a.getClip().name), all.map((c) => c.name))
})
