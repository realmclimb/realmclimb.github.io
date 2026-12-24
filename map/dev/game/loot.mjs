// 12-15 試玩版：擊殺掉落與地上的掉落物。
// 掉什麼照遊戲本體 js/game.js 的擊殺結算（updateMonViews 的「擊殺結算」）：
//   金幣＝round((MON.gold[0]＋隨機×(gold[1]−gold[0]))×(1＋(等級−1)×0.15)×(菁英 6 倍)×幸運)
//   素材＝MON.drops 每一項各自擲（機率×幸運）；幸運＝core.js derive 的 luck
// 12-15 22:10 製作人：「打死怪物後不要掉金光讓玩家去觸碰才能撿，直接給玩家就好」
//   → 擊殺當下直接放進擊殺者背包（同本體），在怪物位置飄出「＋3 金幣」「＋野豬肉」並在拾取提示列寫一行。
//   只有擊殺者（rc:kill 只在本機有參戰資格時發出，見 combat.js mobDie 的 m.net.credit()）會拿到，旁觀者不會。
//   背包放不下的素材才掉在地上（發光圖示），走到 1.8 公尺內自動撿（舊撿拾邏輯保留當退路，距離照本體撿回錢袋）。
// 地上的掉落物 15 分鐘後消失（照本體錢袋的時間），存在 localStorage rc_loot。
import { MON, ITEMS } from '../../../js/core.js'

// 地圖物種 → 本體 MON 種類（同 combat.js 的 GMON）
export const SPECIES = { capy: 'porc', deer: 'deer', wolf: 'wolf', boar: 'boar', lynx: 'tiger', ibex: 'ibex', croc: 'croc', marsh: 'croc' }
// 12-21 岩羊：本體 MON.ibex 是北境 Lv16 的金幣與掉落，試玩版另用這張（數值分支 claude-stats-req monster_table.md 建議值；岩羊角照 data08.js DROPS08.ibex）
// 12-22 沼背獸：鱷魚變體，金幣照 MON.croc、掉落照 MON.croc＋data08.js DROPS08.croc（鱷魚皮），金幣再走菁英 6 倍
const crocLoot = { gold: [5, 12], drops: [['meat', 0.3], ['pelt_croc', 0.5]] }
export const LOOT = {
  ibex: { gold: [2, 4], drops: [['meat', 0.7], ['horn_ibex', 0.3]] },
  croc: crocLoot,
  marsh: crocLoot,
}
const ELITE = { lynx: true, marsh: true } // 夜鉤猞、沼背獸一定是菁英（combat.js GMON）
export const PICK_R = 1.8
export const LIFE = 15 * 60000
const MAX = 30
// 12-18 製作人：擊殺掉落金幣 ×1.5（素材機率不變）
export const GOLD_K = 1.5

export function rollKill(sp, lv, elite, luck = 1, rand = Math.random) {
  const t = SPECIES[sp],
    Dm = LOOT[sp] || (t && MON[t])
  if (!Dm) return null
  lv = Math.max(1, lv | 0)
  elite = !!elite || !!ELITE[sp]
  const gold = Math.round((Dm.gold[0] + rand() * (Dm.gold[1] - Dm.gold[0])) * (1 + (lv - 1) * 0.15) * (elite ? 6 : 1) * luck * GOLD_K)
  const items = []
  for (const [id, ch] of Dm.drops) if (ITEMS[id] && rand() < ch * luck) items.push([id, 1])
  return { gold, items }
}

// 把一次擊殺的戰利品直接放進背包：回傳 { got＝實際放進去的 [[id,n]], left＝放不下的 [[id,n]] }。金幣沒有上限，一定進得去
export function grant(inv, gold, items) {
  const got = inv.gain(gold, items)
  const left = []
  for (const [id, n] of items) {
    const k = got.filter((g) => g[0] === id).reduce((a, g) => a + g[1], 0)
    if (k < n) left.push([id, n - k])
  }
  return { got, left }
}

export function describe(gold, items) {
  const a = []
  if (gold > 0) a.push(gold + ' 金幣')
  for (const [id, n] of items) a.push(ITEMS[id].name + (n > 1 ? '×' + n : ''))
  return a.join('、')
}

// opts：THREE、scene、ground(X,Y)＝地面高度、world(v,X,Y,y)＝把地圖座標放進 three 座標、inv＝createInventory 的結果、
//       luck()＝目前幸運、onPick(text, gold, items, kind, at)、store、now
//       at＝擊殺直接入袋時才有：{ x, y, gold, items:[[名稱, 數量]] }（怪物倒下的地圖座標，給畫面在那裡飄字）
export function mountLoot({ THREE, scene, ground, world, inv, luck = () => 1, onPick = () => {}, store = globalThis.localStorage, key = 'rc_loot', now = () => Date.now() }) {
  const tex = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const x = c.getContext('2d'),
      g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,248,215,1)')
    g.addColorStop(0.18, 'rgba(255,220,120,.95)')
    g.addColorStop(0.45, 'rgba(255,180,60,.35)')
    g.addColorStop(1, 'rgba(255,160,40,0)')
    x.fillStyle = g
    x.fillRect(0, 0, 64, 64)
    return new THREE.CanvasTexture(c)
  })()
  const mat = new THREE.SpriteMaterial({ map: tex, color: 0xffe2a0, fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending })
  const matElite = mat.clone()
  matElite.color.setHex(0xd8b0ff)
  const matBag = mat.clone()
  matBag.color.setHex(0xffb060)
  const piles = [] // { X, Y, y, gold, items, until, elite, s:Sprite, ph }
  let bagS = null,
    bagY = 0,
    t0 = 0

  function sprite(m, size) {
    const s = new THREE.Sprite(m)
    s.scale.set(size, size, size)
    s.renderOrder = 5
    scene.add(s)
    return s
  }
  function add(X, Y, gold, items, elite, until) {
    if (!(gold > 0) && !items.length) return null
    if (piles.length >= MAX) drop(0)
    const p = { X, Y, y: ground(X, Y), gold, items, until: until || now() + LIFE, elite: !!elite, s: sprite(elite ? matElite : mat, elite ? 1.5 : 1.05), ph: Math.random() * 6 }
    world(p.s.position, X, Y, p.y + 0.45)
    piles.push(p)
    persist()
    return p
  }
  function drop(i) {
    const p = piles[i]
    scene.remove(p.s)
    piles.splice(i, 1)
  }
  function persist() {
    try {
      store && store.setItem(key, JSON.stringify(piles.map((p) => [Math.round(p.X * 10) / 10, Math.round(p.Y * 10) / 10, p.gold, p.items, p.until, p.elite ? 1 : 0])))
    } catch (e) {}
  }
  function restore() {
    let a = null
    try {
      a = JSON.parse((store && store.getItem(key)) || 'null')
    } catch (e) {}
    if (!Array.isArray(a)) return
    for (const r of a) {
      if (!Array.isArray(r) || !(r[4] > now())) continue
      const items = Array.isArray(r[3]) ? r[3].filter((q) => Array.isArray(q) && ITEMS[q[0]] && q[1] > 0).map((q) => [q[0], q[1] | 0]) : []
      add(+r[0] || 0, +r[1] || 0, Math.max(0, r[2] | 0), items, !!r[5], r[4])
    }
  }
  function onKill(e) {
    const d = e.detail || {}
    if (!(typeof d.x === 'number' && typeof d.y === 'number')) return
    if (d.claim) return claim(d)
    const r = rollKill(d.sp, d.lv, d.elite, luck())
    if (!r || (!(r.gold > 0) && !r.items.length)) return
    // 直接入袋（不再生成地上的金光）
    const { got, left } = grant(inv, r.gold, r.items)
    if (r.gold > 0 || got.length) onPick('獲得：' + describe(r.gold, got), r.gold, got, '', { x: d.x, y: d.y, gold: r.gold, items: got.map(([id, n]) => [ITEMS[id].name, n]) })
    if (left.length) {
      // 背包滿了：放不下的掉在屍體旁邊一點（不疊在野獸身體中心），走過去撿（舊撿拾邏輯）
      const p = add(d.x + (Math.random() - 0.5) * 0.8, d.y + (Math.random() - 0.5) * 0.8, 0, left, d.elite || d.sp === 'lynx')
      if (p) p.wait = true // 玩家通常就站在屍體旁：先等他走開再回來才撿，不會同一格又跳「帶不下」
      onPick('背包已滿：' + describe(0, left) + '留在地上（整理背包後回來撿）', 0, null, 'warn')
    }
  }
  // 12-22 Astra B18-1、第七串：任務首領的戰利品每場遭遇只給一次。
  // 擊倒當下擲一次，先把內容寫進帳本「待領」，再放進背包；收據、金幣、素材同一筆存檔，確認後才清掉待領。
  // 寫不進去每 5 秒再試（不重擲）；重新整理、換角色回來時，開頁自動補。背包已經不是目前角色的就停，留給原角色。
  // d.paid＝舊存檔已經領過、只是沒有收據（combat.js claimDue）。放不下的素材照舊掉在旁邊。
  const mem = {} // 帳本和備援都寫不進去時，至少這次開頁還會補
  let timer = 0
  const dues = () => ({ ...mem, ...inv.dues() })
  function claim(d) {
    if (d.paid || inv.hasReceipt(d.claim)) return
    if (!dues()[d.claim]) {
      const r = rollKill(d.sp, d.lv, d.elite, luck())
      if (!r) return
      const q = { gold: r.gold, items: r.items, x: Math.round(d.x * 10) / 10, y: Math.round(d.y * 10) / 10 }
      if (!inv.dueAdd(d.claim, q)) mem[d.claim] = q
    }
    settle()
  }
  function settle() {
    clearTimeout(timer)
    let wait = false
    for (const [rc, q] of Object.entries(dues())) {
      if (!inv.mine()) return
      const items = (Array.isArray(q.items) ? q.items : []).filter((a) => Array.isArray(a) && ITEMS[a[0]] && a[1] > 0)
      const fit = [], left = []
      for (const [id, k] of items) {
        const a = Math.min(k, inv.room(id))
        if (a > 0) fit.push([id, a])
        if (a < k) left.push([id, k - a])
      }
      const t = inv.trade({ gold: q.gold, items: fit, receipt: rc })
      if (!t.ok) {
        wait = true
        continue
      }
      delete mem[rc]
      inv.dueDone(rc)
      if (t.already) continue
      onPick('獲得：' + describe(q.gold, fit), q.gold, fit, '', { x: q.x, y: q.y, gold: q.gold, items: fit.map(([id, k]) => [ITEMS[id].name, k]) })
      if (!left.length) continue
      const p = add(q.x + 0.4, q.y + 0.4, 0, left, true)
      if (p) p.wait = true
      onPick('背包已滿：' + describe(0, left) + '留在地上（整理背包後回來撿）', 0, null, 'warn')
    }
    if (wait) timer = setTimeout(settle, 5000)
  }
  function onDeath(e) {
    const d = e.detail || {}
    const g = inv.died(+d.x || 0, +d.y || 0)
    if (g > 0) onPick('掉落錢袋（' + g + ' 金幣），請在 15 分鐘內撿回', 0, null, 'warn')
    syncBag()
  }
  function syncBag() {
    const b = inv.P.bag
    if (b && !bagS) bagS = sprite(matBag, 1.3)
    if (bagS) {
      bagS.visible = !!b
      if (b) {
        bagY = ground(b.x, b.y)
        world(bagS.position, b.x, b.y, bagY + 0.5)
      }
    }
  }
  addEventListener('rc:kill', onKill)
  addEventListener('rc:death', onDeath)
  restore()
  syncBag()
  if (Object.keys(dues()).length) timer = setTimeout(settle, 3000) // 上次沒入帳完的任務首領戰利品：等畫面好了再補

  // 每幀：上下浮動、走近自動撿（不建立新物件）
  // dead＝主角倒地中：不自動撿（不然倒下當格就把自己的錢袋撿回去）
  function tick(dt, X, Y, dead) {
    t0 += dt
    for (let i = piles.length - 1; i >= 0; i--) {
      const p = piles[i]
      p.s.position.y = p.y + 0.45 + Math.sin(t0 * 2.4 + p.ph) * 0.12
      const dx = p.X - X,
        dy = p.Y - Y
      if (!dead && dx * dx + dy * dy < PICK_R * PICK_R) {
        if (p.wait) continue // 上次帶不下：等玩家走開再回來才重試（不每幀重試）
        let can = p.gold > 0
        for (let k = 0; !can && k < p.items.length; k++) if (inv.room(p.items[k][0]) > 0) can = true
        if (!can) {
          p.wait = true
          onPick('帶不下了：' + describe(0, p.items) + '留在地上', 0, null, 'warn')
          continue
        }
        const got = inv.gain(p.gold, p.items),
          full = p.items.length > got.length
        onPick('拾取：' + describe(p.gold, got) + (full ? '（背包已滿，剩餘物品留在原地）' : ''), p.gold, got)
        if (full) {
          // 帶不下的留著，等走開再回來
          p.gold = 0
          p.items = p.items.filter(([id]) => !got.some((g) => g[0] === id))
          p.wait = true
        } else drop(i)
        persist()
      } else if (p.wait) p.wait = false
      else if (now() > p.until) {
        drop(i)
        persist()
      }
    }
    if (bagS && bagS.visible) {
      bagS.position.y = bagY + 0.5 + Math.sin(t0 * 2) * 0.1
      const g = dead ? 0 : inv.bagCheck(X, Y)
      if (g > 0) onPick('撿回錢袋（' + g + ' 金幣）', g, null, 'bagReturn')
      if (!inv.P.bag) bagS.visible = false
    }
  }
  return {
    tick,
    piles,
    add,
    count: () => piles.length,
    clear() {
      while (piles.length) drop(0)
      persist()
    },
    dispose() {
      clearTimeout(timer)
      removeEventListener('rc:kill', onKill)
      removeEventListener('rc:death', onDeath)
      while (piles.length) drop(0)
      if (bagS) scene.remove(bagS)
    },
  }
}
