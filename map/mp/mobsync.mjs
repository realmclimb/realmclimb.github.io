import { packPoise, restorePoise, sharedPoise, queueStrike, acknowledge, directRow, settleStrikes } from './stagger_sync.mjs'
import { createMobView } from './mobview.mjs'
import { createSenbaSync, PEER_TTL } from './senba_sync.mjs'

// T44。房間只搬運 presence。主控送世界快照，其他人只送自己每一世的累計傷害。
// 切主控時連同各 peer 已入帳的高水位接手，漏包、重送與傷害先於快照都不會重扣。
// 野獸協定獨立於玩家外觀。舊端不檢查版本，只看 b44，所以連心跳也換欄位。
// v3 才有野鹿 150～154，避免選到不會傳鹿的舊主控。
// v4 有 48 隻，不能讓只傳 32 隻的 v3 主控接手。
// v7 才有岩羊 160～167（12-21 改成野外怪），不能讓不傳岩羊的舊主控接手。
const HEARTBEAT_TIMEOUT = 3500
// v10、v12 加入普通鱷魚 168～169，避開舊主控的 v7～9。
// v13、v15 增加潮背水豚 170～173，整群沿用同一個房間主控。
const MOB_VERSION = 13 // 12-18 生物生命 ×2（v5）；野豬退回 12-16 數值（v6）；12-21 加岩羊（v7）：新舊版本的野獸不同，不同版本不共用野獸快照
// 新數值 v8 有千羽收據，v9 增加逐擊序號及僵直快照。兩者不可互選主控；舊數值維持 v7。
const round = (x) => Math.round((x || 0) * 100) / 100
const states = ['roam', 'chase', 'wind', 'strike', 'recover', 'stag', 'dead']
const valid = (v, max) => Number.isSafeInteger(v) && v >= 0 && v <= max
// 快照沒有高度欄：腳離地面多高（0～40 公尺，低處較細）放在旗標欄的小數，舊版只讀整數部分，不受影響
export const packFoot = (flags, up) => flags + (1 + Math.round(98 * Math.sqrt(Math.max(0, Math.min(40, up)) / 40))) / 100
export const footOf = (v) => { const k = Math.round((v % 1) * 100); return k ? ((k - 1) / 98) ** 2 * 40 : undefined }
const coord = (v) => Number.isFinite(v) && Math.abs(v) < 2000
// 12-22 m.solo＝第一幕教學戰的任務野獸，只在自己畫面，不編號、不同步
const shared = (m) => !m.solo && (m.sp === 'wolf' || m.sp === 'boar' || m.sp === 'deer' || m.sp === 'ibex' || m.sp === 'croc' || m.sp === 'capy')

// 組隊共享經驗的距離（公尺）：隊友擊倒野獸時，在這個距離內、自己沒出傷的隊員也分到全額經驗（掉落仍要自己出傷）
export const SHARE_R = 40
export function createMobSync(room, world) {
  const slow = () => globalThis.RC_SK020 && globalThis.__cast20?.slow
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
    const blades = {}, chill = {}
    const rows = []
    for (const m of mobs) {
      if (!m) continue
      m.net.follow = host !== me
      // mine 和 book 含全部傷害。d72 只重送本人直接結算的部分，主控確認的千羽不可再送一次。
      const ordinary = m.net.mine - (m.net.senba.get(me) || 0)
      const n = m.net
      if (n.outgoing && !n.follow && performance.now() - n.outgoing.at > HEARTBEAT_TIMEOUT) acknowledge(n, me)
      if(n.outgoing && slow()){
        const q=n.outgoing
        for(let i=0;i<Math.min(64,q.hits.length);i++)if(q.hits[i].chill)
          (chill[n.id]??=[]).push([n.gen,q.seq+i+1,q.hits[i].chill])
      }
      if (ordinary || n.outgoing) rows.push(directRow(n, me, ordinary, blades))
    }
    return { ...(slow()?{chill20:Object.keys(chill).length?chill:null}:{}), d72: rows, dBlade72: Object.keys(blades).length ? blades : null }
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
    connected = false
    sounds.length=0
    for(const a of peers.values())a.soundReady=false
    globalThis.__cast20?.mix?.clear()
    pendingK.length = 0
    if (timer !== null) window.clearInterval(timer)
    timer = null
    rejoining = true
    if (players.length > 1 && !pending.size) waitUntil = performance.now() + HEARTBEAT_TIMEOUT
    room.presence({ b72: null, w72: null, sc72: null, sound20:null, soundClock20:null })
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
      let id = m.extraId ?? (m.sp === 'wolf' ? 100 : m.sp === 'deer' ? 150 : m.sp === 'ibex' ? 160 : m.sp === 'croc' ? 168 : m.sp === 'capy' ? 170 : 0)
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
        tested: -1,
        seen: false,
        goalX: m.X,
        goalY: m.Y,
        goalF: m.head,
        left: 0,
        hit,
        respawn,
        target,
        herdPlayers: m.sp === 'capy' ? players : null,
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
      }
    }
  }
  function respawn(gen = this.gen + 1) {
    settle(this)
    delete mobs[this.id].cb.skillFx
    this.gen = gen
    this.book.clear()
    this.accepted?.clear()
    this.outgoing = null
    mobs[this.id].cb.pz = null
    this.senba.clear()
    this.mine = 0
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
      this.paid = true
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
    if (!pt?.id || (pt.pending && !pt.provisional) || !pt.members || pt.members.length < 2 || !P) return 0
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
      // 躲在城牆內的排最後：城外還有人在打時，不會盯著城裡的人而放著身邊的不管
      const d = Math.hypot(m.X - a.X, m.Y - a.Y) + (world.inTown?.(a.X, a.Y) ? 1000 : 0)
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
  function hit(d, grade, stag, push, dx, dy, crit, blade = 0, force, P, T, forced, spell) {
    const vx = round(push * dx), vy = round(push * dy)
    if (!valid(blade, 4)) blade = 0
    if (this.accepted && force !== undefined) {
      const row = [d, forced, force, P, T, stag, vx, vy, grade, +crit]
      const strike = queueStrike(this, me, row, this.mine - (this.senba.get(me) || 0), blade)
      if(slow() && slow().known(spell)){
        strike.chill=spell
        if(!this.follow)slow().hit(mobs[this.id],spell,me,this.accepted.get(me))
      }
      if (this.follow) return true
      pendingK.push({ id: this.id, gen: this.gen, strike })
      if (pendingK.length > 16) pendingK.shift()
    } else emitHit(this.id, this.gen, d, grade, stag, vx, vy, crit, blade)
    this.mine += d
    if (!this.follow) this.book.set(me, this.mine)
    return this.follow
  }
  function flushHostHits() {
    if (host === me) for (const { id, gen, strike } of pendingK) {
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
  // 只用既有事件環。第三欄是字串，舊端的野獸編號檢查會略過整筆。
  function visual(id, serial, phase, value) {
    if (!globalThis.RC_SK020 || !room.connected() ||
        !players.some(a => a.remote && Math.hypot(P.X-a.X, P.Y-a.Y) < 80)) return false
    event('v20', id, serial, phase, value)
    return true
  }
  // 音效另用可忽略欄位，絕不擠掉 e72 的命中與取消。只傳最近的短事件。
  const sounds=[],beats={},sentFrame=new Set()
  let soundSeq=0
  function sound(cast,key,vol=0,rate=1,beat){
    if(!connected||!room.connected()||!players.some(a=>a.remote&&Math.hypot(P.X-a.X,P.Y-a.Y)<80))return
    if(key&&sentFrame.has(key))return
    if(key)sentFrame.add(key)
    const now=Date.now()
    while(sounds.length&&(sounds.length>=16||now-sounds[0][2]>350))delete beats[sounds.shift()[0]]
    sounds.push([++soundSeq,cast,now,key,vol,rate])
    if(beat)beats[soundSeq]=beat
    room.presence({sound20:sounds.slice(),soundBeat20:{...beats}})
  }
  function readSounds(mix,a,pr){
    const now=Date.now()
    if(mix&&Number.isSafeInteger(pr.soundClock20))mix.clock(a,pr.soundClock20,now)
    if(a.id!==me&&pr.sound20!==a.soundRows){
      a.soundRows=pr.sound20
      if(mix)mix.read(a,pr.sound20,!a.soundReady,Math.hypot(pr.s[0]-P.X,pr.s[1]-P.Y),now,pr.soundBeat20)
    }
    a.soundReady=true
  }
  // 三重箭的段距可短於一次野獸同步。封包到達就先入列，避免再多等一個 100 ms。
  // 只認已完成首包同步的同房玩家，首次入房與重連的歷史交給 tick 略過。
  room.onPeers?.(list=>{
    const mix=globalThis.RC_SK020&&globalThis.__cast20?.mix
    if(!mix||!connected||doc?.hidden)return
    for(const p of list){
      const a=peers.get(p.peer),pr=p.presence
      if(!a?.soundReady||p.sameTab||pr?.g!=='m1'||pr.mv!==version||!Array.isArray(pr.b72)||
         !Array.isArray(pr.s)||!coord(pr.s[0])||!coord(pr.s[1]))continue
      readSounds(mix,a,pr)
    }
  })
  function readEvents(a, list) {
    if (!Array.isArray(list)) return
    const first = a.last === null
    const mask = valid(a.pr.crit72, 65535) ? a.pr.crit72 : 0
    const blades = valid(a.pr.blade72, 2 ** 48 - 1) ? a.pr.blade72 : 0
    if (first) a.last = 0
    for (let i = Math.max(0, list.length - 16); i < list.length; i++) {
      const e = list[i]
      if (!Array.isArray(e) || !valid(e[0], 1e12) || e[0] <= a.last) continue
      a.last = e[0]
      if (first) continue // 新加入時不要把整段歷史再播一遍
      if (e[1] === 'v20') {
        if (globalThis.RC_SK020 && Math.hypot(a.X-P.X, a.Y-P.Y) < 80) {
          if (e[2]==='thousand_cranes' && e.length===6) globalThis.__peerLetter?.(a.id,e[3],e[4],e[5],mobs)
          else globalThis.__cast20?.receive?.(globalThis.RCMP?.remotes?.get(a.id), e, mobs)
        }
        continue
      }
      if (e[1] === 's') {
        if (typeof e[2] !== 'string' || !e.slice(3, 8).every(coord) || e.length !== 8) continue
        if (Math.hypot(e[3] - P.X, e[4] - P.Y) < 100) {
          fx.skill(e)
          skills++
        }
        if (host === me && e[2] === 'wall') world.taunt(e[3], e[4])
        continue
      }
      if (!valid(e[2], 199)) continue
      const m = mobs[e[2]]
      if (!m || m.net.gen !== e[3]) continue
      const offset = list.length - 1 - i
      if (e[1] === 'j' && senba && a.id === host && typeof e[4] === 'string' &&
          valid(e[5], 1e6) && valid(e[6], 3) && valid(e[7], 1)) strikeFx(m, e[4], e[5], e[6], !!e[7], Math.floor(blades / 8 ** offset) % 8)
      if (e[1] === 'p' && host === me && m.net.attack === e[4] && (m.cb.st === 'strike' || m.cb.st === 'recover'))
        world.stagger(m, 1.3)
      if (e[1] === 'f') {
        if (host === me && valid(e[4], 20) && e[4] > 0 && e.length === 5 && m.cb.st !== 'dead') world.stagger(m, e[4] / 10)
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
      if (!senba && host === me && m.cb.st !== 'dead') {
        m.cb.vx += e[7]
        m.cb.vy += e[8]
        if (e[6] < 0 || (e[6] > 0 && !(m.cb.timid && m.cb.st === 'chase' && e[6] < 0.4) && m.cb.immune <= 0 && m.cb.st !== 'wind' && m.cb.st !== 'strike'))
          world.stagger(m, Math.abs(e[6]))
      }
    }
  }
  // 先記貢獻再判死亡，主控本人與跟隨端都只走既有 credit / paid 一次。
  function damage(m, who, amount, crane = false, fraction = 0) {
    // 千羽由主控結算，出手的人在城牆內時不算（其他攻擊由出手端自己擋）
    const from = crane && (who === me ? P : peers.get(who))
    if (from && world.shield?.(m, from.X, from.Y)) return
    const n = m.net
    n.book.set(who, (n.book.get(who) || 0) + amount)
    if (crane) {
      n.senba.set(who, (n.senba.get(who) || 0) + amount)
    }
    if (who === me) n.mine = n.book.get(me)
    m.cb.homeHeal = null
    m.cb.agg = true
    m.cb.hp = Math.max(0, m.cb.hp - amount)
    if (!m.cb.hp) {
      m.cb.pz = null
      world.mobDie(m)
    } else if (crane) sharedPoise(world, m, 0, 0, 0, fraction)
  }
  function ledger(who, { d72: rows, dBlade72, chill20 }) {
    if (!Array.isArray(rows)) return
    for (const r of rows.slice(0, 64)) {
      if (!Array.isArray(r) || !valid(r[0], 199) || !valid(r[2], 1e6)) continue
      const m = mobs[r[0]]
      if (!m || m.net.gen !== r[1] || m.cb.st === 'dead') continue
      if (senba && r.length === 5) {
        const cold=slow() && chill20?.[r[0]]
        // 沿用已確認的傷害序號。光效、舊代、重送、無傷害的附加資料均不能掛狀態。
        const attach=Array.isArray(cold)&&cold.length<=64
        settleStrikes(m, who, r, world, damage, confirmed, dBlade72?.[r[0]],attach?seq=>{
          const q=cold.find(a=>Array.isArray(a)&&a[0]===m.net.gen&&a[1]===seq)
          if(q)slow().hit(m,q[2],who,seq)
        }:null)
        continue
      }
      const old = (m.net.book.get(who) || 0) - (m.net.senba.get(who) || 0)
      if (r[2] > old) damage(m, who, r[2] - old)
    }
  }
  // 每列依序為編號、重生代、姿勢、血量、狀態與計時、招式與出招序號、前搖、
  // 飛撲落點與高度、冷卻與硬直、仇恨、起點與已行距離、擊退、傷害帳本、各招冷卻。
  const footed = (m, flags) => world.foot ? packFoot(flags, world.foot(m)) : flags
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
      // 8＝狼群帶頭那隻正在嚎叫、16＝同伴壓低警戒、32＝超過追擊距離正跑回家、64＝在城門口折返的、
      // 128 以上＝還要停下來瞪多久（十分之一秒）。換主控時接著瞪完、跑完。舊版只讀低位，不受影響
      footed(m, +!!c.agg | (c.timid && c.rammed ? 2 : 0) | (c.flee ? 4 : 0) | (c.show === 'howl' ? 8 : c.show === 'low' ? 16 : 0) | (c.leash ? 32 + (c.gated ? 64 : 0) + 128 * Math.max(0, Math.min(14, Math.ceil((c.warnT || 0) * 10 - 1e-6))) : 0)),
      // 死亡後不再使用衝刺起點，兩欄改放掉落基準點。
      n.deathX ?? round(c.sx),
      n.deathY ?? round(c.sy),
      round(c.dsum),
      round(c.vx),
      round(c.vy),
      Array.from(n.book, ([peer, total]) => n.accepted?.has(peer)
        ? [peer, total, n.senba.get(peer) || 0, n.accepted.get(peer)]
        : n.senba.has(peer) ? [peer, total, n.senba.get(peer)] : [peer, total]),
      Object.keys(c.moves).map((k) => Math.max(0, round(c.mcd[k]))),
    ]
    // 遊走時不使用衝刺起點和距離。負距離標記回巢回血，保留原快照長度及所有傷害收據。
    const h = c.homeHeal
    // 失去目標或逃跑後的普通回巢沒有 leash 旗標，換手也要走完回程。
    if (c.st === 'roam' && c.returning && !c.leash) row[21] = -.5
    else if (h && c.st === 'roam' && !c.agg && c.hp === h.last) {
      row[19] = h.start
      row[21] = -1 - Math.floor(h.age * 1000) / 1000
    }
    if (senba) row.push(packPoise(c))
    return row
  }
  function apply(r, chilled) {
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
      r[1] < n.gen ||
      !valid(r[5], c.max) ||
      typeof mv !== 'string' ||
      (mv && !Object.hasOwn(c.moves, mv)) ||
      (r[6] >= 2 && r[6] <= 4 && !mv) ||
      !r[5] !== (st === 'dead')
    )
      return
    for (let i = 2; i < 24; i++) if (i !== 8 && i !== 9 && !coord(r[i])) return
    // 斷線期間本機仍可命中。接手者回傳第一份快照時，累計傷害可能還在路上。
    // 同一代若會回補生命且尚未含本機已入帳的傷害，等 d72 補帳，不能倒退或復活。
    // 已死亡快照和新一代始終接受，避免錯過結算或正常重生。
    if (r[1] === n.gen && r[5] > c.hp && n.mine) {
      const local = n.book.get(me)
      if (local) {
        let ack = 0
        for (const pair of r[24])
          if (Array.isArray(pair) && pair[0] === me && valid(pair[1], 1e6)) ack = pair[1]
        if (ack < local) return
      }
    }
    if (r[1] !== n.gen) n.respawn(r[1])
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
    const snap = !n.seen || st === 'dead' || Math.hypot(m.X - r[2], m.Y - r[3]) > 6
    n.goalX = r[2]
    n.goalY = r[3]
    n.goalF = r[4]
    n.left = snap ? 0 : 0.1
    const up = footOf(r[18])
    if (snap) {
      m.X = r[2]
      m.Y = r[3]
      m.head = r[4]
      world.land?.(m, up) // 可能正站在橋上，重新找站立高度
    } else if (up !== undefined && world.foot && Math.abs(world.foot(m) - up) > 1) world.land?.(m, up) // 中途走錯層（橋上走到橋下）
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
    // 水豚不飛撲。沿用兩個落點欄傳實際衝刺長與警戒姿勢。
    if (m.sp === 'capy') {
      c.phase = c.ly & 1 ? 'alert' : ''
      c.herdInside = !!(c.ly & 2)
    }
    c.lift = r[13]
    c.cd = r[14]
    c.rec = r[15]
    c.stagD = r[16]
    c.immune = r[17]
    c.agg = !!(r[18] & 1)
    // 旗標剛出現才從頭演，結束時間由各自的計時決定，快照晚到不會重播
    const show = r[18] & 8 ? 'howl' : r[18] & 16 ? 'low' : ''
    if (show && show !== n.show) {
      c.show = show
      c.showT = 0
      c.showHp = r[5] // 演到一半換手成主控時，照樣挨打就停
    } else if (!show && n.show && c.show === n.show) {
      // 主控那邊演完或被打斷：這裡立刻停，還沒響的嚎叫也不再響。姿勢由播放器的接續層混回追擊
      c.show = null
    }
    n.show = show
    // 放棄追擊的回程也要交接：換成主控時接著跑回去，不會停在半路又撲上來
    const leash = !!(r[18] & 32), warn = !!(r[18] & 64) && r[18] >= 128
    if (leash) {
      c.returning = c.leash = c.heal = true
      c.gated = !!(r[18] & 64)
      c.warnT = (r[18] >> 7) / 10
    } else if (c.leash) {
      c.returning = c.leash = c.heal = c.gated = false
      c.warnT = 0
    }
    if (warn && !n.warn) world.cry?.(m)
    n.warn = warn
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
    const returning = st === 'roam' && r[21] === -.5
    if (!leash) c.returning = returning
    const healing = st === 'roam' && !c.agg && !leash && !c.noRespawn &&
      r[21] <= -1 && r[21] > -24 && r[19] > 0 && r[19] <= c.hp && c.hp < c.max
    c.homeHeal = healing ? { start: r[19], last: c.hp, age: -1 - r[21] } : null
    c.dsum = healing || returning ? 0 : r[21]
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
    if(slow())slow().adopt(m,chilled?.[n.id])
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
      if (now - a.at > HEARTBEAT_TIMEOUT) continue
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
    if (!ready && low === me && now - joined >= 3000) rejoining = false
    return ready || low
  }
  function tick(dt) {
    sentFrame.clear()
    if (doc?.hidden) return
    const now = performance.now()
    const mix=globalThis.RC_SK020&&globalThis.__cast20?.mix
    if ((elapsed += dt) < 0.1 && now - lastTick < 200) {
      if(mix&&connected&&room.connected())mix.pump(players,P,Date.now())
      return
    }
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
      beat = 0
      timer = globalThis.window?.setInterval?.(pulse, 500) ?? null
    } else if (host === me && now - beat > HEARTBEAT_TIMEOUT) {
      // 整個分頁凍結時連計時器也會停。恢復後先接受仍在運作的主控。
      rejoining = true
    }
    lastTick = now
    const next = elect(now)
    if (next !== host) {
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
      readSounds(mix,a,pr)
      if (pr.e72 !== a.events) {
        a.events = pr.e72
        readEvents(a, pr.e72)
      }
      if (a.id === host && Array.isArray(pr.w72) && lastFrame !== pr.w72) {
        // 同一主控送來的舊快照不能把已解除的必暴或已使用的命中序號倒回去。
        if (senba && (!valid(pr.mobFrame, 1e12) || pr.mobFrame <= (a.frame || 0))) continue
        if (senba) a.frame = pr.mobFrame
        lastFrame = pr.w72
        for (const r of lastFrame) {
          if (r?.[0] === 'senba') senba?.adopt(r)
          else apply(r,pr.status20??pr.chilled20)
        }
      }
    }
    // 先處理本批取消及離線，再放已到時間的聲音。
    if(mix)mix.pump(players,P,Date.now())
    const requests = senba?.requests(now) ?? null
    flushHostHits()
    const dmg = syncDamage(),
      rows = [], chilled = {}, statuses = {}
    if (host === me) {
      for (const p of yielded) ledger(p.peer, p.presence)
      ledger(me, dmg)
      for (let i = 1; i < players.length; i++) ledger(players[i].id, players[i].pr)
      if (senba) {
        for (const p of yielded) senba.settle(p.peer, p.presence.sc72)
        senba.settle(me, requests)
        for (let i = 1; i < players.length; i++) senba.settle(players[i].id, players[i].pr.sc72)
      }
      if (players.length > 1) {
        for (const m of mobs) if (m) {
          rows.push(pack(m))
          const status=slow() && slow().pack(m)
          if(status){
            statuses[m.net.id]=status
            const ice=slow().legacy(status)
            if(ice)chilled[m.net.id]=ice
          }
        }
        senba?.pack(rows)
      }
    }
    // b72＝心跳、進場滿三秒、戰鬥模式、安全狀態。舊版房間不讀這四個欄位。
    room.presence({
      mv: version,
      mobFrame: senba && rows.length ? ++frameNo : null,
      b72: heartbeat(now),
      w72: host === me ? rows : null,
      ...(slow()?{status20:Object.keys(statuses).length?statuses:null,chilled20:Object.keys(chilled).length?chilled:null}:{}),
      ...dmg,
      sc72: requests,
      ...(mix&&players.length>1?{soundClock20:Date.now()}:{}),
      e72: events,
      crit72: critMask,
      blade72: bladeMask,
    })
  }
  return {
      version, tick,
      skill, visual, sound,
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
