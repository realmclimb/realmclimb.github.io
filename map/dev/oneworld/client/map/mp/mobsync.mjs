import { packPoise, restorePoise, sharedPoise, queueStrike, acknowledge, directRow, settleStrikes } from './stagger_sync.mjs'
import { createMobView } from './mobview.mjs'
import { groupOf } from './mob_groups.mjs'
import { createSenbaSync, PEER_TTL } from './senba_sync.mjs'

// T44。房間只搬運 presence。主控送世界快照，其他人只送自己每一世的累計傷害。
// 切主控時連同各 peer 已入帳的高水位接手，漏包、重送與傷害先於快照都不會重扣。
// 野獸協定獨立於玩家外觀。舊端不檢查版本，只看 b44，所以連心跳也換欄位。
// v3 才有野鹿 150～154，避免選到不會傳鹿的舊主控。
// v4 有 48 隻，不能讓只傳 32 隻的 v3 主控接手。
// v7 才有岩羊 160～167（12-21 改成野外怪），不能讓不傳岩羊的舊主控接手。
// 12-22 單一世界：room.world 存在時，每群野獸由伺服器指派一位主控（epoch＝任期），不再全房選一人。
// 沒有 room.world（舊中繼、單機、既有測試）時走原本的選主，行為不變。
const HEARTBEAT_TIMEOUT = 3500
const MOB_VERSION = 7 // 12-18 生物生命 ×2（v5）；野豬退回 12-16 數值（v6）；12-21 加岩羊（v7）：新舊版本的野獸不同，不同版本不共用野獸快照
// 新數值 v8 有千羽收據，v9 增加逐擊序號及僵直快照。兩者不可互選主控；舊數值維持 v7。
const round = (x) => Math.round((x || 0) * 100) / 100
const states = ['roam', 'chase', 'wind', 'strike', 'recover', 'stag', 'dead']
const valid = (v, max) => Number.isSafeInteger(v) && v >= 0 && v <= max
const coord = (v) => Number.isFinite(v) && Math.abs(v) < 2000
const shared = (m) => m.sp === 'wolf' || m.sp === 'boar' || m.sp === 'deer' || m.sp === 'ibex'

// 組隊共享經驗的距離（公尺）：隊友擊倒野獸時，在這個距離內、自己沒出傷的隊員也分到全額經驗（掉落仍要自己出傷）
export const SHARE_R = 40
export function createMobSync(room, world) {
  const version = world.statsV2 ? MOB_VERSION + 2 : MOB_VERSION
  const fx = createMobView(world)
  const { MOBS, P, CB } = world,
    me = room.peerId
  const mobs = [],
    players = [],
    yielded = [],
    peers = new Map(),
    events = []
  const senba = world.statsV2 ? createSenbaSync(me, mobs, world, damage) : null
  const self = {
    id: me,
    get X() {
      return P.X
    },
    get Y() {
      return P.Y
    },
    get mode() {
      return CB.mode
    },
    get safe() {
      return !!(CB.dead || window.RC_SAFE)
    },
  }
  // 每群的主控。單一世界還沒指派、或全服只剩自己時由本機計算；舊中繼一律回傳全房主控。
  const claims = new Map() // 群 → 上一次處理過的「主控＋任期」
  const world2 = () => room.world || null
  function hostOf(n) {
    const w = world2()
    if (!w) return host
    if (!connected) return ''
    return w.online <= 1 ? me : w.peerOf(groupOf(n.id))
  }
  const mine = (n) => hostOf(n) === me
  let notified = false
  let host = '',
    connected = false,
    size = 0,
    joined = 0,
    seq = 0,
    beat = 0,
    lastTick = 0,
    timer = null,
    elapsed = 0
  let frameNo = 0, lastFrame = null,
    eventNo = 0,
    hits = 0,
    skills = 0
  // 重連的第一份全量 presence 可能比下一個遊戲 tick 更早送出。
  // 立即撤回舊主控資格與快照，保留本世累計傷害，讓接手者去重補帳。
  let rejoining = false, waitUntil = 0
  // 單一世界：領過獎的「野獸:重生代」。世界的領獎憑據會一直重送到我回報為止，靠這份名單保證只發一次。
  const granted = new Set()
  // 短斷期間補刀，資格立即鎖定。只等接手者的死亡座標，避免把滿袋物品放在另一個位置。
  // 不超過既有心跳逾時。長斷、換代或離頁時依本機死亡點發放，單機不等待。
  const pending = new Set()
  function settle(n) {
    if (pending.delete(n)) world.reward(mobs[n.id])
  }
  function flushRewards() {
    for (const n of pending) settle(n)
  }
  if (typeof window !== 'undefined') window.addEventListener?.('pagehide', flushRewards, true)
  // 畫面時間每幀最多累計 50 ms。主執行緒還活著但繪製延遲時，只補心跳，
  // 不推動 AI 或重播快照。若遊戲迴圈真的停了，不能靠計時器永遠佔住主控。
  const doc = globalThis.window?.document
  function heartbeat(now) {
    if (now - beat > 900 || !beat) {
      beat = now
      seq++
    }
    return [seq, +(!rejoining && now - joined >= 3000), +self.mode, +self.safe]
  }
  function pulse() {
    const now = performance.now()
    if (!connected || doc?.hidden || !room.connected() || now - lastTick >= HEARTBEAT_TIMEOUT) return
    if (now - lastTick >= 900 && now - beat > 900) room.presence({ b72: heartbeat(now) })
  }
  function syncDamage() {
    const blades = {}
    const rows = []
    for (const m of mobs) {
      if (!m) continue
      m.net.follow = !mine(m.net)
      // mine 和 book 含全部傷害。d72 只重送本人直接結算的部分，主控確認的千羽不可再送一次。
      const ordinary = m.net.mine - (m.net.senba.get(me) || 0)
      const n = m.net
      if (n.outgoing && !n.follow && performance.now() - n.outgoing.at > HEARTBEAT_TIMEOUT) acknowledge(n, me)
      if (ordinary || n.outgoing) rows.push(directRow(n, me, ordinary, blades))
    }
    return { d72: rows, dBlade72: Object.keys(blades).length ? blades : null }
  }
  // 背景分頁的動畫會暫停。立即讓出資格，回前景後沿用接手者的帳本。
  doc?.addEventListener('visibilitychange', () => {
    if (!connected) return
    if (doc.hidden) {
      rejoining = true
      // 最後一擊可能還沒等到下一次同步，交棒時一併交出累計傷害。
      pendingK.length = 0
      room.presence({ b72: null, w72: null, ...syncDamage(), sc72: senba?.requests(performance.now()) ?? null })
    } else tick(0.1)
  })
  function disconnect() {
    if (!connected) return
    claims.clear()
    connected = false
    pendingK.length = 0
    if (timer !== null) window.clearInterval(timer)
    timer = null
    rejoining = true
    if (players.length > 1 && !pending.size) waitUntil = performance.now() + HEARTBEAT_TIMEOUT
    room.presence({ b72: null, w72: null, sc72: null })
    host = ''
    lastFrame = null
    for (const m of mobs)
      if (m) {
        const n = m.net
        if (n.follow) resetBody(m)
        n.follow = false
        // 斷線後先補自己已出手、還沒收到確認的刀，再接受單機補刀。重連沿用同代序號去重。
        if (n.outgoing && m.cb.st !== 'dead')
          settleStrikes(m, me, directRow(n, me, n.mine - (n.senba.get(me) || 0)), world, damage, confirmed)
        m.net.focus = null
      }
    players.length = 0
    players.push(self)
  }
  room.onConnection?.((online) => { if (!online) disconnect() })
  function register() {
    for (; size < MOBS.length; size++) {
      const m = MOBS[size]
      if (!shared(m) || !m.cb) continue
      // 物種內出生順序固定，載入其他物種失敗也不會錯位。
      let id = m.extraId ?? (m.sp === 'wolf' ? 100 : m.sp === 'deer' ? 150 : m.sp === 'ibex' ? 160 : 0)
      while (mobs[id]) id++
      mobs[id] = m
      lastFrame = null
      m.net = {
        id,
        gen: 1,
        book: new Map(),
        senba: new Map(),
        accepted: senba ? new Map() : null,
        outgoing: null,
        mine: 0,
        paid: false,
        shareChecked: false,
        follow: false,
        focus: null,
        attack: 0,
        acked: 0,
        known: new Map(),
        nextLed: null,
        tested: -1,
        seen: false,
        goalX: m.X,
        goalY: m.Y,
        goalF: m.head,
        left: 0,
        hit,
        respawn,
        target,
        near,
        view,
        parry,
        freeze,
        credit,
        solo,
      }
      if (m.cb.hp < m.cb.max) {
        m.net.mine = m.cb.max - m.cb.hp
        m.net.book.set(me, m.net.mine)
        m.net.paid = m.cb.st === 'dead'
        if (m.net.paid) granted.add(id + ':1')
      }
    }
  }
  function respawn(gen = this.gen + 1) {
    settle(this)
    this.gen = gen
    this.book.clear()
    this.accepted?.clear()
    this.outgoing = null
    mobs[this.id].cb.pz = null
    this.senba.clear()
    this.mine = 0
    this.acked = 0
    this.known.clear()
    this.deathX = this.deathY = undefined
    this.paid = false
    this.shareChecked = false
    this.tested = -1
    this.attack = 0
    this.seen = false
    this.focus = null
  }
  function credit() {
    // 擊退可能讓屍體繼續滑動，先鎖定死亡格座標，未出傷的主控也要記下來。
    if (!this.follow) {
      this.deathX = round(mobs[this.id].X)
      this.deathY = round(mobs[this.id].Y)
    }
    // 回傳 1＝自己有出傷：經驗與掉落；2＝12-17 製作人選 C3-B：自己沒出傷，但同隊隊友有出傷、且自己在 SHARE_R 公尺內：只分經驗；0＝都沒有
    if (this.paid) return 0
    if (this.mine && this.book.has(me)) {
      // 單一世界的跟隨者等世界的憑據才領，見 pay()
      if (this.follow && connected && world2()) return 0
      this.paid = true
      granted.add(this.id + ':' + this.gen)
      if (!this.follow && rejoining && performance.now() < waitUntil) {
        pending.add(this)
        return 0
      }
      return 1
    }
    // 死亡後還會連續收到屍體快照。只在第一次判定距離和隊伍，保留本人傷害補帳的路徑。
    if (this.shareChecked) return 0
    this.shareChecked = true
    const pt = typeof window !== 'undefined' && window.RC_PARTY?.state?.()
    if (!pt?.id || pt.pending || !pt.members || pt.members.length < 2 || !P) return 0
    const mates = new Set(pt.members.map(x => x.peer))
    if (!mates.has(me)) return 0
    let mate = false
    for (const [peer, v] of this.book) if (v > 0 && peer !== me && mates.has(peer)) { mate = true; break }
    const x = this.deathX ?? mobs[this.id]?.X, y = this.deathY ?? mobs[this.id]?.Y
    if (!mate || !(Math.hypot(P.X - x, P.Y - y) <= SHARE_R)) return 0
    this.paid = true
    return 2
  }
  function solo() {
    return players.length === 1
  }
  function near(x, y, r) {
    for (let i = 0; i < players.length; i++) {
      const a = players[i]
      if (Math.hypot(a.X - x, a.Y - y) < r) return true
    }
    return false
  }
  // 接手時不能退回跟隨前的舊姿勢，首格撲擊也從接管點起算。
  function resetBody(m) {
    // 跟隨畫面會在快照之間預播 c.t，交棒時用同一份主控剩餘秒數接回戰鬥時鐘。
    const c = m.cb
    if (c.st === 'stag' && c.pz?.stun > 0) c.t = c.stagD - c.pz.stun
    m.bfOk = false
    m.bfX = m.lpX = m.X
    m.bfY = m.lpY = m.Y
    m.bfH = m.head
  }
  function target(m) {
    const c = m.cb
    let best = null,
      dist = Infinity
    for (let i = 0; i < players.length; i++) {
      const a = players[i]
      // 岩羊群受驚（startled）的那一格也要有目標，才會逃開
      if (a.safe || (c.st === 'roam' && !c.agg && !c.hostile && !c.timid && !c.startled && !a.mode)) continue
      const d = Math.hypot(m.X - a.X, m.Y - a.Y)
      if (a === this.focus && (c.st === 'wind' || c.st === 'strike') && d < 45) return a
      if (d < dist) {
        best = a
        dist = d
      }
    }
    this.focus = best
    return best
  }
  // 最新事件對應最低位，另送 16 筆暴擊旗標，不改舊端依賴的 k 事件長度與判定。
  let critMask = 0
  // 每筆事件三位元，最多 16 筆，沿用 e72 的序號與收件高水位。
  // 0 無、1/2 火輕重、3/4 冰輕重。保持 k 的九欄格式，舊客戶端仍可判讀傷害。
  let bladeMask = 0
  function event(kind, ...args) {
    critMask = (critMask << 1) & 65535
    bladeMask = (bladeMask % 2 ** 45) * 8
    events.push([++eventNo, kind, ...args])
    if (events.length > 16) events.shift()
  }
  // 原主控的 k 等到送出快照時才排入事件環。若先退到背景或改由別人接手，
  // 留下逐擊帳本，只有接手者確認後的 j 可以播放，不讓舊 k 跟著回前景。
  const pendingK = []
  function emitHit(id, gen, d, grade, stag, vx, vy, crit, blade) {
    event('k', id, gen, d, grade, stag, vx, vy)
    if (crit) critMask |= 1
    bladeMask += blade
  }
  function hit(d, grade, stag, push, dx, dy, crit, blade = 0, force, P, T, forced) {
    const vx = round(push * dx), vy = round(push * dy)
    if (!valid(blade, 4)) blade = 0
    if (this.accepted && force !== undefined) {
      const row = [d, forced, force, P, T, stag, vx, vy, grade, +crit]
      const strike = queueStrike(this, me, row, this.mine - (this.senba.get(me) || 0), blade)
      if (this.follow) return true
      pendingK.push({ id: this.id, gen: this.gen, strike })
      if (pendingK.length > 16) pendingK.shift()
    } else emitHit(this.id, this.gen, d, grade, stag, vx, vy, crit, blade)
    this.mine += d
    if (!this.follow) this.book.set(me, this.mine)
    return this.follow
  }
  function flushHostHits() {
    for (const { id, gen, strike } of pendingK) {
      if (!mine(mobs[id].net)) continue
      const [d, , , , , stag, vx, vy, grade, crit] = strike.row
      emitHit(id, gen, d, grade, stag, vx, vy, crit, strike.blade)
      strike.blade = 0 // 之後若要補送傷害，不再補播已送出的附魔
    }
    pendingK.length = 0
  }
  // j 僅回放已入帳的跟隨端命中，無論遺失或重送均不影響判定。出手者已播特效，只補跳字。
  function strikeFx(m, who, d, grade, crit, blade) {
    if (who === me) world.strikeNumber?.(m, d, grade, crit)
    else if (Math.hypot(P.X - m.X, P.Y - m.Y) < 100) {
      const actor = peers.get(who)
      fx.hit(m, d, grade, actor || self, crit, actor ? blade : 0)
      hits++
    }
  }
  function confirmed(m, who, d, grade, crit, blade) {
    event('j', m.net.id, m.net.gen, who, d, grade, +crit)
    // 主控沿用 j 的事件序號與 blade72，不另發 k，避免再次跳字或播放。
    bladeMask += blade
    strikeFx(m, who, d, grade, crit, blade)
  }
  function parry() {
    event('p', this.id, this.gen, this.attack)
  }
  // 0.17 冰霜附魔凍結：交給主控照秒數強制僵直（0.1 秒為單位，最多 2 秒）。舊版客戶端不認得 'f'，會直接略過。
  function freeze(sec) {
    event('f', this.id, this.gen, Math.max(1, Math.min(20, Math.round(sec * 10))))
  }
  function skill(id, x, y, f, x0, y0) {
    event('s', id, round(x), round(y), round(f), round(x0), round(y0))
  }
  function readEvents(a, list) {
    if (!Array.isArray(list)) return
    const first = a.last === null && !world2() // 單一世界由伺服器只送新事件，不會有歷史
    const mask = valid(a.pr.crit72, 65535) ? a.pr.crit72 : 0
    const blades = valid(a.pr.blade72, 2 ** 48 - 1) ? a.pr.blade72 : 0
    if (first) a.last = 0
    for (let i = Math.max(0, list.length - 16); i < list.length; i++) {
      const e = list[i]
      if (!Array.isArray(e) || !valid(e[0], 1e12) || e[0] <= a.last) continue
      a.last = e[0]
      if (first) continue // 新加入時不要把整段歷史再播一遍
      if (e[1] === 's') {
        if (typeof e[2] !== 'string' || !e.slice(3, 8).every(coord) || e.length !== 8) continue
        if (Math.hypot(e[3] - P.X, e[4] - P.Y) < 100) {
          fx.skill(e)
          skills++
        }
        if ((host === me || world2()) && e[2] === 'wall') world.taunt(e[3], e[4])
        continue
      }
      if (!valid(e[2], 199)) continue
      const m = mobs[e[2]]
      if (!m || m.net.gen !== e[3]) continue
      const offset = list.length - 1 - i
      if (e[1] === 'j' && senba && a.id === hostOf(m.net) && typeof e[4] === 'string' &&
          valid(e[5], 1e6) && valid(e[6], 3) && valid(e[7], 1)) strikeFx(m, e[4], e[5], e[6], !!e[7], Math.floor(blades / 8 ** offset) % 8)
      if (e[1] === 'p' && mine(m.net) && m.net.attack === e[4] && (m.cb.st === 'strike' || m.cb.st === 'recover'))
        world.stagger(m, 1.3)
      if (e[1] === 'f') {
        if (mine(m.net) && valid(e[4], 20) && e[4] > 0 && e.length === 5 && m.cb.st !== 'dead') world.stagger(m, e[4] / 10)
        continue
      }
      if (
        e[1] !== 'k' ||
        e.length !== 9 ||
        !valid(e[4], 1e6) ||
        !valid(e[5], 3) ||
        !e.slice(6).every(coord) ||
        Math.abs(e[6]) > 2 ||
        Math.hypot(e[7], e[8]) > 20
      )
        continue
      if (Math.hypot(P.X - m.X, P.Y - m.Y) < 100) {
        fx.hit(m, e[4], e[5], a, (mask >>> offset) & 1, Math.floor(blades / 8 ** offset) % 8)
        hits++
      }
      // v9 的 k 是主控本人已結算的命中，換手後不得重做打斷。
      if (!senba && mine(m.net) && m.cb.st !== 'dead') {
        m.cb.vx += e[7]
        m.cb.vy += e[8]
        if (e[6] < 0 || (e[6] > 0 && !(m.cb.timid && m.cb.st === 'chase' && e[6] < 0.4) && m.cb.immune <= 0 && m.cb.st !== 'wind' && m.cb.st !== 'strike'))
          world.stagger(m, Math.abs(e[6]))
      }
    }
  }
  // 先記貢獻再判死亡，主控本人與跟隨端都只走既有 credit / paid 一次。
  function damage(m, who, amount, crane = false, fraction = 0) {
    const n = m.net
    n.book.set(who, (n.book.get(who) || 0) + amount)
    if (crane) {
      n.senba.set(who, (n.senba.get(who) || 0) + amount)
    }
    if (who === me) n.mine = n.book.get(me)
    m.cb.agg = true
    m.cb.hp = Math.max(0, m.cb.hp - amount)
    if (!m.cb.hp) {
      m.cb.pz = null
      world.mobDie(m)
    } else if (crane) sharedPoise(world, m, 0, 0, 0, fraction)
  }
  function ledger(who, { d72: rows, dBlade72 }) {
    if (!Array.isArray(rows)) return
    for (const r of rows.slice(0, 64)) {
      if (!Array.isArray(r) || !valid(r[0], 199) || !valid(r[2], 1e6)) continue
      const m = mobs[r[0]]
      if (!m || !mine(m.net) || m.net.gen !== r[1] || m.cb.st === 'dead') continue
      if (senba && r.length === 5) {
        settleStrikes(m, who, r, world, damage, confirmed, dBlade72?.[r[0]])
        continue
      }
      const old = (m.net.book.get(who) || 0) - (m.net.senba.get(who) || 0)
      if (r[2] > old) damage(m, who, r[2] - old)
    }
  }
  // 每列依序為編號、重生代、姿勢、血量、狀態與計時、招式與出招序號、前搖、
  // 飛撲落點與高度、冷卻與硬直、仇恨、起點與已行距離、擊退、傷害帳本、各招冷卻。
  function pack(m) {
    const n = m.net,
      c = m.cb
    const row = [
      n.id,
      n.gen,
      round(m.X),
      round(m.Y),
      round(m.head),
      c.hp,
      states.indexOf(c.st),
      round(c.t),
      c.mv || '',
      n.attack,
      round(c.wind),
      round(c.lx),
      round(c.ly),
      round(c.lift),
      round(c.cd),
      round(c.rec),
      round(c.stagD),
      round(c.immune),
      // 原本的仇恨旗標高位只給鹿用，主控換手也不能重複角頂。4＝受驚逃開的岩羊（換主控後照樣逃，不會變成反擊）
      +!!c.agg | (c.timid && c.rammed ? 2 : 0) | (c.flee ? 4 : 0),
      // 死亡後不再使用衝刺起點，兩欄改放掉落基準點。
      n.deathX ?? round(c.sx),
      n.deathY ?? round(c.sy),
      round(c.dsum),
      round(c.vx),
      round(c.vy),
      // 單一世界的傷害帳另外送（sendLedger）；死亡時附上人數與總傷害，讓世界對帳
      world2() ? (c.st === 'dead' ? [n.book.size, [...n.book.values()].reduce((a, b) => a + b, 0)] : []) : Array.from(n.book, ([peer, total]) => n.accepted?.has(peer)
        ? [peer, total, n.senba.get(peer) || 0, n.accepted.get(peer)]
        : n.senba.has(peer) ? [peer, total, n.senba.get(peer)] : [peer, total]),
      Object.keys(c.moves).map((k) => Math.max(0, round(c.mcd[k]))),
    ]
    if (senba) row.push(packPoise(c))
    return row
  }
  // 單一世界的傷害帳。平常只收到自己與隊友的增量；接手主控時會先收到每隻的完整帳本（grants），再套用快照。
  const grants = new Map()
  function led(l) {
    for (const [id, gen, entries, full] of l) {
      if (full) {
        const g = grants.get(id)
        if (full === 2 && g?.[0] === gen) g[1].push(...entries)
        else grants.set(id, [gen, entries.slice()])
        continue
      }
      const n = mobs[id]?.net
      if (!n || (mine(n) && world2().online > 1)) continue // 自己主持的群以本機為準
      if (gen > n.gen) n.nextLed = [gen, (n.nextLed?.[0] === gen ? n.nextLed[1] : []).concat(entries)]
      else if (gen === n.gen) books(n, entries)
    }
  }
  function books(n, entries) {
    for (const [peer, total, sen, acc] of entries) {
      if (peer === me) {
        n.acked = Math.max(n.acked, total)
        // 斷線期間自己補的刀還沒入帳：保留本機較大的數字，等 d72 補上
        if ((n.book.get(me) || 0) > total) continue
        n.mine -= n.senba.get(me) || 0
      }
      n.book.set(peer, total)
      if (senba) {
        if (acc) n.accepted.set(peer, acc)
        if (sen) n.senba.set(peer, sen)
      }
      if (peer !== me) continue
      n.mine += n.senba.get(me) || 0
      if (n.accepted?.has(me)) {
        n.mine = total
        acknowledge(n, me)
      }
    }
  }
  // 接手：整份換成世界保存的帳本。keep＝快照沒被採用（本機有還沒入帳的刀），那就保留自己的數字
  function takeBooks(n, entries, keep) {
    const own = keep && [n.book.get(me), n.senba.get(me), n.accepted?.get(me)]
    n.mine -= n.senba.get(me) || 0
    n.book.clear()
    n.accepted?.clear()
    n.senba.clear()
    n.acked = 0
    books(n, entries)
    n.known = new Map(entries.map(([p, t, s, a]) => [p, t + '|' + s + '|' + a]))
    if (own && own[0] > (n.book.get(me) || 0)) {
      n.book.set(me, own[0])
      if (own[1]) n.senba.set(me, own[1])
      if (own[2]) n.accepted.set(me, own[2])
      n.mine = Math.max(n.mine, own[0])
    }
  }
  // 主控把帳本有變的部分送給世界：平常每 0.2 秒一批，有野獸剛死就立刻送。回傳 false＝沒送出，死亡那一列先扣著。
  let ledAt = 0
  function sendLedger(w, solo, now) {
    const list = [], done = []
    let urgent = solo
    for (const m of mobs) {
      if (!m || !(solo || mine(m.net)) || !m.net.book.size) continue
      const n = m.net, diff = []
      for (const [p, t] of n.book) {
        const s = n.senba.get(p) || 0, a = n.accepted?.get(p) || 0, sig = t + '|' + s + '|' + a
        if (t > 0 && n.known.get(p) !== sig) {
          diff.push([p, t, Math.min(s, t), a])
          done.push([n, p, sig])
        }
      }
      if (!diff.length) continue
      if (m.cb.st === 'dead') urgent = true
      list.push([groupOf(n.id), solo ? -1 : w.epochOf(groupOf(n.id)), n.id, n.gen, diff])
    }
    if (!list.length) return true
    if (!urgent && now - ledAt < 200) return true
    if (!w.ledger(list)) return false
    ledAt = now
    for (const [n, p, sig] of done) n.known.set(p, sig)
    return true
  }
  // 世界的領獎憑據：[野獸, 重生代, 總傷害]。每張只發一次獎，並回報已領。
  function pay(l) {
    const got = []
    for (const [id, gen] of l) {
      const m = mobs[id]
      if (!m) continue // 這隻還沒載入：先不回報，世界會再送
      got.push([id, gen])
      const key = id + ':' + gen
      if (granted.has(key)) continue
      granted.add(key)
      if (m.net.gen === gen) m.net.paid = true
      world.reward(m)
    }
    if (got.length) world2().got(got)
  }
  function apply(r) {
    if (
      !Array.isArray(r) ||
      r.length !== (senba ? 27 : 26) ||
      !valid(r[0], 199) ||
      !valid(r[1], 1e9) ||
      !valid(r[6], 6) ||
      !valid(r[9], 1e9) ||
      !Array.isArray(r[24]) ||
      !Array.isArray(r[25])
    )
      return
    const m = mobs[r[0]]
    if (!m) return
    const n = m.net,
      c = m.cb,
      st = states[r[6]],
      mv = r[8]
    if (
      (st === 'wind' && !(r[10] > 0)) ||
      (r[1] < n.gen && !n.reset) ||
      !valid(r[5], c.max) ||
      typeof mv !== 'string' ||
      (mv && !Object.hasOwn(c.moves, mv)) ||
      (r[6] >= 2 && r[6] <= 4 && !mv) ||
      !r[5] !== (st === 'dead')
    )
      return
    for (let i = 2; i < 24; i++) if (i !== 5 && i !== 8 && i !== 9 && !coord(r[i])) return // 血量上面查過了，可以超過 2000
    // 斷線期間本機仍可命中。接手者回傳第一份快照時，累計傷害可能還在路上。
    // 同一代若會回補生命且尚未含本機已入帳的傷害，等 d72 補帳，不能倒退或復活。
    // 已死亡快照和新一代始終接受，避免錯過結算或正常重生。
    const w2 = !!world2(), take = w2 && grants.get(n.id)
    if (r[1] === n.gen && r[5] > c.hp && n.mine) {
      const local = n.book.get(me)
      if (local) {
        let ack = w2 ? n.acked : 0
        for (const pair of take ? (take[0] === r[1] ? take[1] : []) : r[24])
          if (Array.isArray(pair) && pair[0] === me && valid(pair[1], 1e6)) ack = pair[1]
        if (ack < local) {
          if (take && take[0] === n.gen) takeBooks(n, take[1], true)
          grants.delete(n.id)
          return
        }
      }
    }
    if (r[1] !== n.gen) {
      // 斷線期間自己算到更後面的重生代：回到世界的進度，那幾代不算領過
      if (r[1] < n.gen) for (const k of granted) if (k.startsWith(n.id + ':') && +k.slice(k.indexOf(':') + 1) > r[1]) granted.delete(k)
      n.respawn(r[1])
    }
    n.reset = false
    if (w2) {
      if (take) {
        takeBooks(n, take[0] === n.gen ? take[1] : [], false)
        grants.delete(n.id)
      }
      if (n.nextLed?.[0] === n.gen) books(n, n.nextLed[1])
      if (n.nextLed?.[0] <= n.gen) n.nextLed = null
    } else {
    n.mine -= n.senba.get(me) || 0
    n.book.clear()
    n.accepted?.clear()
    n.senba.clear()
    for (const pair of r[24]) {
      if (!Array.isArray(pair) || typeof pair[0] !== 'string' || !valid(pair[1], 1e6) || !pair[1]) continue
      n.book.set(pair[0], pair[1])
      if (senba && valid(pair[3], 1e6)) n.accepted.set(pair[0], pair[3])
      if (senba && pair[2] && valid(pair[2], pair[1])) n.senba.set(pair[0], pair[2])
    }
    n.mine += n.senba.get(me) || 0
    if (n.accepted?.has(me)) {
      n.mine = n.book.get(me)
      acknowledge(n, me)
    }
    }
    const snap = !n.seen || st === 'dead' || Math.hypot(m.X - r[2], m.Y - r[3]) > 6
    n.goalX = r[2]
    n.goalY = r[3]
    n.goalF = r[4]
    n.left = snap ? 0 : 0.1
    if (snap) {
      m.X = r[2]
      m.Y = r[3]
      m.head = r[4]
    }
    const prev = c.st,
      fresh = n.attack !== r[9]
    if (fresh) {
      c.hitDone = false
      c.miss = false
      c.dodged = false
      c.lstop = 0
    }
    n.attack = r[9]
    // 剛加入房間就看到的屍體不補發隊伍經驗。
    if (!n.seen && st === 'dead') n.shareChecked = true
    if (!n.seen && st === 'recover') n.tested = n.attack
    n.seen = true
    c.hp = r[5]
    c.mv = mv
    c.wind = r[10]
    c.lx = r[11]
    c.ly = r[12]
    c.lift = r[13]
    c.cd = r[14]
    c.rec = r[15]
    c.stagD = r[16]
    c.immune = r[17]
    c.agg = !!(r[18] & 1)
    if (c.timid) c.rammed = !!(r[18] & 2)
    if (c.herd) {
      c.flee = !!(r[18] & 4)
      c.hpSeen = r[5]
    }
    if (st === 'dead') {
      n.deathX = r[19]
      n.deathY = r[20]
      settle(n)
    } else {
      c.sx = r[19]
      c.sy = r[20]
    }
    c.dsum = r[21]
    c.vx = r[22]
    c.vy = r[23]
    let i = 0
    for (const k in c.moves) {
      const t = r[25][i++]
      c.mcd[k] = coord(t) ? t : 0
    }
    if (prev !== st || fresh) fx.transition(m, st, prev)
    c.st = st
    c.t = r[7]
    if (senba) restorePoise(m, r[26])
    c.sink = st === 'dead' ? Math.min(1.2, Math.max(0, (c.t - 3.5) * 0.5)) : 0
    if (st === 'dead') { const k = n.credit(); if (k === 1) world.reward(m); else if (k === 2) world.share?.(m) }
  }
  function view(m, dt) {
    const c = m.cb,
      x = m.X,
      y = m.Y
    if (this.left > 0) {
      const f = Math.min(1, dt / this.left),
        a = this.goalF - m.head
      m.X += (this.goalX - x) * f
      m.Y += (this.goalY - y) * f
      m.head += Math.atan2(Math.sin(a), Math.cos(a)) * f
      this.left -= dt
    }
    c.t += dt
    fx.view(m, x, y)
  }
  // 收到房間心跳不代表遊戲還在更新。只讓有送遊戲心跳的人接手。
  // 三秒內若還沒有合格主控，先由最早的 peer 暫代，避免同時開房各跑一套。
  function elect(now) {
    yielded.length = 0
    players.length = 0
    players.push(self)
    let low = me,
      ready = !rejoining && now - joined >= 3000 ? me : ''
    for (const p of room.peers()) {
      const pr = p.presence,
        b = pr?.b72,
        s = pr?.s
      if (p.sameTab || pr?.g !== 'm1') continue
      // 先篩出同版玩家，選主、狀態、命中事件、累計傷害與仇恨都只讀這份名單。
      if (pr.mv !== version) {
        if (!notified && Number.isInteger(pr.mv) && pr.mv > version) {
          notified = true
          world.toast?.('遊戲已更新，請重新整理')
        }
        continue
      }
      if (!Array.isArray(s) || !coord(s[0]) || !coord(s[1])) continue
      // 撤回心跳後只讀同房同版的傷害，不參與選主、仇恨或舊快照回放。
      let a = peers.get(p.peer)
      if (!Array.isArray(b)) {
        // 剛進房不能把陌生背景分頁的舊傷害套到新世界。
        if (a && now - a.present <= HEARTBEAT_TIMEOUT && b === null && pr.w72 === null && Array.isArray(pr.d72))
          yielded.push(p)
        continue
      }
      if (!a) {
        a = { id: p.peer, remote: true, last: null, at: now }
        peers.set(p.peer, a)
      }
      a.present = now
      if (a.beat !== b[0]) {
        a.beat = b[0]
        a.at = now
      }
      if (!world2() && now - a.at > HEARTBEAT_TIMEOUT) continue // 單一世界由伺服器判斷誰還在
      a.X = s[0]
      a.Y = s[1]
      a.mode = !!b[2]
      a.safe = !!b[3]
      a.pr = pr
      players.push(a)
      if (a.id < low) low = a.id
      if (b[1] && (!ready || a.id < ready)) ready = a.id
    }
    for (const [id, a] of peers) if (now - a.present > PEER_TTL) {
      peers.delete(id)
      senba?.forget(id)
    }
    // 原主控的識別碼通常較小。重連後若還有人能主持，繼續跟隨，
    // 避免滿三秒就用落後一個網路往返的帳本反搶。全員都在等時由最早者接手。
    if (!world2()) {
      if (!ready && low === me && now - joined >= 3000) rejoining = false
    } else if (rejoining && world2().synced && now - joined >= 3000) rejoining = false
    // ↑ 單一世界：主控只由世界選，不必等別人先就緒（12-22：全員同時斷線時大家互等，永遠沒有主控）。
    // 收到完整快照、本機野獸都建好（register 之後才會走到這裡）、連上滿三秒，就回報就緒。
    // 單一世界：對外仍給一個代表值（除錯顯示用），真正歸屬看 hostOf
    if (world2()) return world2().online <= 1 || world2().owners.some((o) => o?.[0] === me) ? me : ''
    return ready || low
  }
  // 單一世界的交接：依伺服器給的順序處理「換主控」與「快照」，兩者走同一條連線所以不會倒序。
  // 接手者先套用伺服器保存的最後快照（血量、傷害帳本、重生代），再開始計算，避免血量回跳與重複掉落。
  function handover() {
    const w = world2()
    keepAlone(w)
    for (const f of w.take()) {
      if (f.led) { led(f.led); continue }
      if (f.pay) { pay(f.pay); continue }
      if (f.ask) { for (const [, id] of f.ask) mobs[id]?.net.known.clear(); continue }
      if (f.epoch !== w.epochOf(f.g) && !f.set) continue // 上一任期的殘留
      // 自己接手時只有「指派」附的快照可信；之後同任期若再收到自己的列就略過
      for (const r of f.rows)
        if (r?.[0] === 'senba') senba?.adopt(r)
        else if ((f.set || f.peer !== me) && groupOf(r?.[0]) === f.g) apply(r)
      // 有帳本但沒有快照的（剛開打就換手）
      if (f.set && f.peer === me) for (const [id, [gen, l]] of grants) if (groupOf(id) === f.g) { grants.delete(id); if (mobs[id]?.net.gen === gen) takeBooks(mobs[id].net, l, true) }
    }
    for (const m of mobs) {
      if (!m) continue
      const n = m.net, who = hostOf(n), g = groupOf(n.id), tag = who + ':' + (w.online <= 1 ? 'solo' : w.epochOf(g))
      if (claims.get(n.id) === tag) continue
      claims.set(n.id, tag)
      if (who === me) {
        if (n.follow) {
          if (n.seen) {
            m.X = n.goalX
            m.Y = n.goalY
            m.head = n.goalF
            world.adopt(m)
          }
          resetBody(m)
        }
      } else if (!n.follow) {
        world.freePack(m)
        if (senba) m.cb.pz = null
        // 沒有人主持時停在原地，保留看過的樣子；有新主控才等他的快照
        if (who) n.seen = false
      }
      n.follow = who !== me
      n.focus = null
    }
  }
  // 全服只剩自己時由本機計算。血量、生死、重生代有變才交給世界保存：每秒最多一次，死亡與重生立刻送；
  // 有第二個人進來（hz > 0）就每拍送，並在交出主控的那一刻把改過的每一隻再送一次最新狀態，接手者才接得上。
  const kept = new Map() // 編號 → 上次交出去的「重生代｜血量｜生死」
  const touched = new Set()
  let keepAt = 0,
    alone = false
  function keepAlone(w) {
    if (!w.online) return // 斷線期間照樣自己算，連回來再把差異補上
    const now = performance.now(), was = alone
    alone = w.online === 1
    if (!alone && !was) return kept.clear()
    const rows = []
    let urgent = !alone || w.hz > 0
    for (const m of mobs) {
      if (!m) continue
      const n = m.net, dead = m.cb.st === 'dead', old = kept.get(n.id)
      if (!old) kept.set(n.id, [n.gen, m.cb.hp, dead])
      else if (old[0] !== n.gen || old[1] !== m.cb.hp || old[2] !== dead) {
        if (old[0] !== n.gen || old[2] !== dead) urgent = true
        touched.add(n.id)
        rows.push(m)
      } else if (!alone && touched.has(n.id)) rows.push(m)
    }
    if (rows.length && (urgent || now - keepAt >= 1000) && sendLedger(w, true, now) && w.keep(rows.map(pack))) {
      keepAt = now
      for (const m of rows) kept.set(m.net.id, [m.net.gen, m.cb.hp, m.cb.st === 'dead'])
    }
    if (!alone) touched.clear()
  }
  function tick(dt) {
    if (doc?.hidden) return
    const now = performance.now()
    if ((elapsed += dt) < 0.1 && now - lastTick < 200) return
    elapsed = 0
    if (pending.size && now >= waitUntil) flushRewards()
    if (!room.connected()) {
      disconnect()
      return
    }
    register()
    if (!mobs.length) return
    if (!connected) {
      joined = now
      connected = true
      if (world2()) for (const m of mobs) if (m) m.net.reset = world2().online > 1
      beat = 0
      timer = globalThis.window?.setInterval?.(pulse, 500) ?? null
    } else if (host === me && now - beat > HEARTBEAT_TIMEOUT && !world2()) {
      // 整個分頁凍結時連計時器也會停。恢復後先接受仍在運作的主控。
      rejoining = true
    }
    lastTick = now
    const next = elect(now)
    if (world2()) {
      host = next
      handover()
    } else if (next !== host) {
      host = next
      lastFrame = null
      for (const m of mobs)
        if (m) {
          const n = m.net
          if (n.follow && n.seen && host === me) {
            m.X = n.goalX
            m.Y = n.goalY
            m.head = n.goalF
            world.adopt(m)
          }
          if (n.follow && host === me) resetBody(m)
          if (!n.follow && host !== me) {
            world.freePack(m)
            if (senba) m.cb.pz = null
            n.seen = false
          }
          n.follow = host !== me
          n.focus = null
        }
    }
    for (let i = 1; i < players.length; i++) {
      const a = players[i],
        pr = a.pr
      if (pr.e72 !== a.events) {
        a.events = pr.e72
        readEvents(a, pr.e72)
      }
      if (!world2() && a.id === host && Array.isArray(pr.w72) && lastFrame !== pr.w72) {
        // 同一主控送來的舊快照不能把已解除的必暴或已使用的命中序號倒回去。
        if (senba && (!valid(pr.mobFrame, 1e12) || pr.mobFrame <= (a.frame || 0))) continue
        if (senba) a.frame = pr.mobFrame
        lastFrame = pr.w72
        for (const r of lastFrame) {
          if (r?.[0] === 'senba') senba?.adopt(r)
          else apply(r)
        }
      }
    }
    const requests = senba?.requests(now) ?? null
    flushHostHits()
    const dmg = syncDamage(),
      rows = []
    if (host === me) {
      for (const p of yielded) ledger(p.peer, p.presence)
      ledger(me, dmg)
      for (let i = 1; i < players.length; i++) ledger(players[i].id, players[i].pr)
      if (senba) {
        const scopes = world2() ? [...new Set(mobs.filter((m) => m && mine(m.net)).map((m) => groupOf(m.net.id)))] : [undefined]
        for (const g of scopes) {
          const only = g === undefined ? undefined : (m) => groupOf(m.net.id) === g
          for (const p of yielded) senba.settle(p.peer, p.presence.sc72, g, only)
          senba.settle(me, requests, g, only)
          for (let i = 1; i < players.length; i++) senba.settle(players[i].id, players[i].pr.sc72, g, only)
        }
      }
      if (world2() ? world2().online > 1 : players.length > 1) {
        const sent = !world2() || sendLedger(world2(), false, now)
        for (const m of mobs) if (m && mine(m.net) && (sent || m.cb.st !== 'dead')) rows.push(pack(m))
        senba?.pack(rows)
      }
    }
    // b72＝心跳、進場滿三秒、戰鬥模式、安全狀態。舊版房間不讀這四個欄位。
    room.presence({
      mv: version,
      mobFrame: senba && rows.length ? ++frameNo : null,
      b72: heartbeat(now),
      w72: host === me ? rows : null,
      ...dmg,
      sc72: requests,
      e72: events,
      crit72: critMask,
      blade72: bladeMask,
    })
  }
  return {
    tick,
    skill,
    hostOf: (id) => (mobs[id] ? hostOf(mobs[id].net) : ''),
    shots: fx.shots,
    crane: senba?.submit,
    get host() {
      return host
    },
    get me() {
      return me
    },
    get hits() {
      return hits
    },
    get skills() {
      return skills
    },
  }
}
