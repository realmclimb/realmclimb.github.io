// 12-21 支線與委託板接進正式地圖（規格 dev/docs/side/spec.md）。
// index.html 只在主線初始化完成後呼叫一次 mountSideGame(ctx)，其餘掛鉤：rc:talk 問 talk()、小地圖呼叫 minimap()。
// 這裡處理：互動點登記（調查、採集、送貨、委託板）、NPC 頭上「！／？」、地圖上的目標標記、擊倒與走進範圍、發獎勵。
// 一切都只在自己的畫面上（個人進度），不同步給其他玩家、不改碰撞、不動共享野獸。
import { createSideQuests } from './side_quests.mjs'
import { createBountyBoard } from './bounty_board.mjs'
import { mountSideUI, rewardText } from './side_ui.mjs'
import { createPractice, KIND_NAME } from './practice.mjs'
import { mountHidden } from './hidden_game.mjs'
import { mountChoiceProps } from './side_map.mjs'
import { mountHerd, HERD } from './side_herd.mjs'

const SIDE_COLOR = '#7cc4f0',
  BTY_COLOR = '#7fd28a'

export async function mountSideGame(ctx) {
  const { THREE, scene, E, ground, qui, quest } = ctx
  const [sideData, boardData, act2Cards, hiddenData] = await Promise.all([
    ctx.load('side'),
    ctx.load('bounty'),
    ctx.load('bounty2').catch(() => null),
    ctx.load('hidden').catch(() => null),
  ])
  // 第二幕委託卡（隱藏任務的委託路）另放一個檔，載得到才併進來
  if (act2Cards?.cards) Object.assign(boardData.cards, act2Cards.cards)
  const level = () => ctx.level() || 1
  // 主線進度：第一、二幕連起來的任務引擎（completed 含 05～09）；舊版只有第一幕時，另讀第二幕存檔鍵 rc_quest_act2_<角色>
  const mainDone = (id) => {
    const v = quest.view()
    if (v.completed.includes(id)) return true
    try {
      const a2 = JSON.parse(ctx.store.getItem('rc_quest_act2_' + ctx.cid) || 'null')
      return Array.isArray(a2?.completed) && a2.completed.includes(id)
    } catch (e) {
      return false
    }
  }
  const writable = () => globalThis.RCMP?.writable !== false
  const room = (id) => ctx.inv()?.room(id) ?? 0
  // 支線完成：金幣與道具一次寫入背包（收據 side:<支線>，重開補領不會重複發）
  const side = createSideQuests(sideData, {
    key: 'rc_side_' + ctx.cid,
    storage: ctx.store,
    level,
    mainDone,
    writable,
    room,
    pay: (p) => ctx.inv()?.trade?.({ gold: p.gold, items: p.items, receipt: p.id }) ?? { ok: false, why: 'save' },
    payXp: (p) => ctx.expOnce(p.xp, p.id),
  })
  const board = createBountyBoard(boardData, {
    key: 'rc_bounty_' + ctx.cid,
    storage: ctx.store,
    level,
    mainDone,
    writable,
    room,
    count: (id) => ctx.inv()?.count(id) ?? 0,
    // 交件入帳：扣交貨＋發金幣與保底素材，一次寫入背包（Astra 複審 #318）
    pay: (p) => ctx.inv()?.trade?.({ remove: p.remove, gold: p.gold, items: p.items, receipt: p.id }) ?? { ok: false },
    payXp: (p) => ctx.expOnce(p.xp, p.id),
  })
  // 12-22 防身練習：不擋任何任務、不上追蹤卡，只在任務日誌「支線」分頁最下面
  const practice = createPractice({
    key: 'rc_practice_' + ctx.cid,
    storage: ctx.store,
    writable,
    ready: () => mainDone('03'),
    pay: (p) => ctx.inv()?.trade?.({ items: p.items, receipt: p.id }) ?? { ok: false, why: 'save' },
    payXp: (p) => ctx.expOnce(p.xp, p.id),
    onEvent(e) {
      if (e.type === 'progress') {
        const [x, y] = ctx.where()
        ctx.floatText(x, y, KIND_NAME[e.kind] + ' ' + e.n + '／' + e.need)
        cloud('kill')
      } else if (e.type === 'completed') {
        ctx.toast('防身練習完成')
        ctx.audio('quest/done', 0.8)
        qui.notify((e.again ? '補領練習獎勵' : '練習獎勵') + '　＋' + rewardText(e.xp, 0, e.items))
        cloud('quest')
      } else if (e.type === 'hint') qui.notify(e.text, '', 9000)
      else if (e.type === 'change') qui.refresh?.()
    },
  })
  const cloud = (why) => {
    try {
      globalThis.__save?.now?.(why)
    } catch (e) {}
  }
  side.subscribe((e) => {
    if (e.type === 'accepted') {
      ctx.toast('接受支線：' + e.title)
      ctx.audio('quest/accept', 0.9)
    } else if (e.type === 'completed') {
      // 金幣、道具、經驗都已在入帳時寫進去（各有收據）；這裡只提示
      ctx.toast('支線完成：' + e.title)
      ctx.audio('quest/done', 1)
      qui.notify((e.again ? '補領支線獎勵' : '支線獎勵') + '　＋' + rewardText(e.xp, e.gold, e.items))
    } else if (e.type === 'playEvent') play(e)
    // 雲端存檔：任務推進立即排入（mp/save.js 的 quest 等級）
    if (e.type === 'accepted' || e.type === 'step' || e.type === 'completed') cloud('quest')
    if (e.type !== 'change') {
      refresh()
      propsSync() // 做完抉擇馬上換地圖，不等每 0.25 秒的檢查（對話框開著時那邊會暫停）
    }
  })
  board.subscribe((e) => {
    if (e.type === 'accepted') ctx.audio('quest/accept', 0.7)
    else if (e.type === 'ready') {
      ctx.toast('委託完成：' + e.title + '（回委託板交件）')
      ctx.audio('quest/done', 0.7)
    } else if (e.type === 'reward') {
      // 金幣、素材、經驗都已在入帳時寫進去（各有收據）；這裡只提示
      ctx.audio('loot', 0.9)
      qui.notify((e.again ? '補領委託獎勵' : '委託獎勵') + '　＋' + rewardText(e.xp, e.gold, e.items))
    }
    if (e.type === 'accepted' || e.type === 'abandoned' || e.type === 'reward') cloud('quest')
    else if (e.type === 'progress') cloud('kill')
    if (e.type !== 'change' && e.type !== 'hint') refresh()
  })
  const ui = mountSideUI({
    side,
    board,
    practice,
    qui,
    onModal: ctx.onModal,
    where: ctx.where,
    targetPos: (m) => (m.npc ? ctx.npcPos(m.target) || [m.x, m.y] : [m.x, m.y]),
  })

  // ---------- 世界標記 ----------
  const pinGeo = new THREE.OctahedronGeometry(0.34)
  const pinMat = {
    side: new THREE.MeshBasicMaterial({ color: SIDE_COLOR }),
    bty: new THREE.MeshBasicMaterial({ color: BTY_COLOR }),
  }
  const marks = new Map() // key → { pin, lab, x, y, npc, kind }
  function label(text, color) {
    const d = document.createElement('div')
    d.className = 'lb qmk rcs-lb'
    d.textContent = text
    d.style.borderLeftColor = color
    d.style.color = color
    return d
  }
  function upsert(key, m) {
    let o = marks.get(key)
    if (!o) {
      o = { ...m }
      if (!m.npc) {
        o.pin = new THREE.Mesh(pinGeo, pinMat[m.kind])
        o.pin.scale.setScalar(m.small ? 0.6 : 1)
        scene.add(o.pin)
      }
      o.lab = { X: m.x, Y: m.y, y: -999, d: label(m.text, m.kind === 'side' ? SIDE_COLOR : BTY_COLOR), cat: 'quest', maxD: m.maxD ?? 300 }
      ctx.addLabel(o.lab)
      marks.set(key, o)
    } else Object.assign(o, m)
    if (o.lab.d.textContent !== m.text) o.lab.d.textContent = m.text
    return o
  }
  function drop(key) {
    const o = marks.get(key)
    if (!o) return
    if (o.pin) scene.remove(o.pin)
    ctx.removeLabel(o.lab)
    marks.delete(key)
  }
  // 互動點（調查、採集、送貨、委託板）
  const inter = new Map() // id → 文字
  function setInteract(want) {
    for (const id of inter.keys()) if (!want.has(id)) {
      ctx.removeInteract(id)
      inter.delete(id)
    }
    for (const [id, [x, y, text, r]] of want) {
      if (inter.get(id) === text + r + x + y) continue
      ctx.addInteract(id, x, y, text, r)
      inter.set(id, text + r + x + y)
    }
  }
  let survey = [] // 走進範圍就算的點
  // 主線優先：主線目前的調查點 6 m 內不登記委託的互動點（標記照畫），免得按互動鍵時被委託搶走
  function nearMain(x, y) {
    const m = quest.view().marker
    return !!m && m.on !== 'talk' && Number.isFinite(m.x) && Math.hypot(m.x - x, m.y - y) < 6
  }
  function refresh() {
    const want = new Map(),
      keep = new Set()
    const B = boardData.board
    want.set('bty:board', [B.x, B.y, '查看（委託板）', B.radius])
    for (const m of side.markers()) {
      const key = 'side:' + m.quest
      keep.add(key)
      upsert(key, { kind: 'side', x: m.x, y: m.y, npc: m.npc, target: m.target, text: (m.npc ? m.icon + ' ' : '◆ ') + m.name, maxD: m.npc ? 120 : 400 })
      if (m.on === 'interact') want.set('side:' + m.target, [m.x, m.y, '調查（' + m.name + '）', Math.max(2.6, Math.min(m.radius, 5))])
    }
    survey = []
    for (const p of board.points()) {
      const key = 'bty:' + p.card + ':' + p.id
      keep.add(key)
      const text = p.kind === 'gather' ? p.verb + '（' + p.item + '）' : p.kind === 'deliver' ? p.verb + '（' + p.name + '）' : '測繪（' + p.name + '）'
      upsert(key, { kind: 'bty', x: p.x, y: p.y, small: p.kind === 'gather', text: (p.kind === 'gather' ? '✿ ' : '◇ ') + (p.kind === 'gather' ? p.item : p.name), maxD: p.kind === 'gather' ? 90 : 250 })
      if (nearMain(p.x, p.y) || boardData.cards[p.card].goal.hook) continue   // hook：由別的模組處理互動（空魚簍由隱藏任務接）
      if (p.kind === 'survey') survey.push(p)
      else want.set(key, [p.x, p.y, text, p.r])
    }
    for (const key of [...marks.keys()]) if (!keep.has(key)) drop(key)
    setInteract(want)
    ui.renderTrack()
  }

  // ---------- 泉眼的黑背野豬（只在自己畫面、不可攻擊、不進碰撞） ----------
  // 支線 01 走到泥溝（第 2 步）到抉擇（第 4 步）之間，在泉眼旁放一隻現有野豬模型的複本（背部壓暗＝黑背），播待機動作。
  // 不是戰鬥怪、不在多人同步名單，其他玩家看不到；找不到野豬模型（還沒載入）就略過，純靠對白。
  const SPRING_BOAR = { x: 327.4, y: 100.6, face: 1.45 }
  let boar = null
  function boarWanted() {
    const q = side.quest('s01')
    return q.status === 'active' && q.step >= 2 && q.step <= 4
  }
  function boarMake() {
    const src = ctx.mobs?.().find((m) => m.sp === 'boar' && m.g && m.acts?.boar_idle)
    if (!src || !THREE.SkeletonUtils) return null
    const g = THREE.SkeletonUtils.clone(src.g)
    g.traverse((o) => {
      if (!o.isMesh) return
      o.material = [].concat(o.material).map((m) => {
        const c = m.clone()
        if (c.color) c.color.multiplyScalar(0.55)
        return c
      })
      if (o.material.length === 1) o.material = o.material[0]
    })
    const mixer = new THREE.AnimationMixer(g.children[0])
    mixer.clipAction(src.acts.boar_idle.getClip()).play()
    g.rotation.set(0, Math.PI - SPRING_BOAR.face, 0)
    g.position.copy(E(SPRING_BOAR.x, SPRING_BOAR.y, ground(SPRING_BOAR.x, SPRING_BOAR.y)))
    scene.add(g)
    return { g, mixer, last: performance.now() }
  }
  function boarSync() {
    const want = boarWanted()
    if (want && !boar) {
      try {
        boar = boarMake()
      } catch (e) {
        boar = null
      }
    }
    if (boar) boar.g.visible = want
  }

  // ---------- 抉擇留在地圖上（只在自己畫面、只擋自己；規則見 side_map.mjs） ----------
  const props = mountChoiceProps({ THREE, scene, E, ground, rocks: ctx.rocks, where: ctx.where, flags: () => side.flags() })
  const propsBlock = (nx, ny, foot) => props.blocks(nx, ny, foot)
  globalThis.__sideCol = propsBlock
  function propsSync() {
    try {
      props.sync()
    } catch (e) {}
  }
  propsSync()

  // ---------- 演出 ----------
  const herd = mountHerd({ THREE, scene, E, ground, mobs: ctx.mobs })
  function play(e) {
    if (e.id === 'springFound') {
      ctx.audio('mailKnock', 0.3)
    } else if (e.id === 'herdSeen') {
      // 12-21 羊群演出（side_herd.mjs，只在自己畫面）：鏡頭從風口東南側看旗子原位，帶頭的岩羊停下張望後再放開
      const [fx, fy] = HERD.flag,
        g = ground(fx, fy)
      const on = herd.play()
      const [cx, cy] = HERD.cam
      ctx.cine(fx, fy, g + 0.8, on ? HERD.camFor : 3.2, on ? [cx, cy, ground(cx, cy) + HERD.camUp] : null)
    }
  }

  // ---------- 事件 ----------
  function onInteract(e) {
    const id = String(e.detail?.id || '')
    if (id === 'bty:board') {
      if (!board.unlocked()) return qui.notify('板上貼的都是舊告示……先去郵管站找伊蓮吧（主線 01 完成後開放委託）。')
      return ui.openBoard()
    }
    if (id.startsWith('side:')) return side.interact(id.slice(5))
    const m = /^bty:(b\d+):(\w+)$/.exec(id)
    if (m && board.reach(m[1], m[2])) {
      const c = board.card(m[1])
      const p = board.point(m[1], m[2])
      ctx.floatText(p.x, p.y, '＋' + c.goal.item + '　' + c.n + ' / ' + c.need)
      ctx.audio('loot', 0.8)
    }
  }
  function onKill(e) {
    const d = e.detail || {}
    const area = ctx.region(d.x, d.y)
    if (board.kill(d.sp, area)) {
      for (const c of board.view().active) if (c.goal.kind === 'kill' && c.goal.sp === d.sp) ctx.floatText(d.x, d.y, '委託：' + c.goal.item + '　' + c.n + ' / ' + c.need, 1)
    }
    side.kill(d.sp, area)
  }
  function onLevel() {
    side.refresh()
    board.tidy()
    refresh()
  }
  const onPerfect = (e) => practice.hit(e.detail?.kind, e.detail?.mob, e.detail?.atk)
  addEventListener('rc:perfect', onPerfect)
  addEventListener('rc:interact', onInteract)
  addEventListener('rc:kill', onKill)
  addEventListener('rc:level', onLevel)
  const offQuest = quest.subscribe((e) => {
    if (e.type === 'completed') setTimeout(onLevel, 0)
    else if (e.type === 'setMarker') setTimeout(refresh, 0)
  })

  // 每 0.25 秒：走進範圍（支線 enter、測繪點）、NPC 記號跟著 NPC 走
  let lastLv = level(),
    practiceWait = 0,
    calm = 0
  // 防身練習：打起第一場就默默放進日誌（老存檔已過 01 或 Lv.2 以上直接放）；完成主線 03 後、沒在打、沒有別的提示時才說一句
  function practiceTick() {
    const v = practice.view(),
      fighting = !!ctx.fighting?.()
    if (v.state === 'hidden') {
      if (fighting || level() > 1 || mainDone('01')) practice.unlock()
      return
    }
    if (v.pending && ctx.inv() && ++practiceWait >= 20) {
      practiceWait = 0 // 每 5 秒試一次補發
      practice.resume()
    }
    // 新手教學卡開著先讓它講完，最多等 15 秒
    calm = fighting ? 0 : calm + 1
    if (calm > 4 && !document.querySelector('.rcq-toast:not([hidden]), #toast.show' + (calm < 60 ? ', .rc-tut:not([hidden])' : '')) && practice.announce()) ctx.toast('想練身手的話，任務日誌「支線」裡有防身練習')
  }
  const tick = setInterval(() => {
    if (globalThis.RC_MODAL || document.hidden) return
    const [x, y] = ctx.where()
    if (!Number.isFinite(x)) return
    if (board.pendingPayout() && ctx.inv()) board.resume()   // 上次交件沒入帳完：背包載好就補
    if (side.pendingPayout() && ctx.inv()) side.resume()
    if (level() !== lastLv) {
      lastLv = level()
      onLevel()
    }
    practiceTick()
    side.enter(x, y)
    boarSync()
    propsSync()
    for (const p of survey) {
      if (Math.hypot(x - p.x, y - p.y) > p.r) continue
      if (board.reach(p.card, p.id)) {
        const c = board.card(p.card)
        ctx.floatText(p.x, p.y, '已記下：' + p.name + '　' + c.n + ' / ' + c.need)
        ctx.audio('loot', 0.7)
      }
      break
    }
  }, 250)
  // 每幀：標記位置（NPC 會走動）、上下浮動
  let raf = 0,
    lastT = 0
  function frame(t) {
    raf = requestAnimationFrame(frame)
    herd.update(Math.min(0.1, lastT ? (t - lastT) / 1000 : 0))
    lastT = t
    if (boar?.g.visible) {
      const dt = Math.min(0.1, (t - boar.last) / 1000)
      boar.last = t
      const [px, py] = ctx.where()
      if (Math.hypot(px - SPRING_BOAR.x, py - SPRING_BOAR.y) < 120) boar.mixer.update(dt)
    } else if (boar) boar.last = t
    for (const o of marks.values()) {
      let x = o.x,
        y = o.y
      if (o.npc) {
        const p = ctx.npcPos(o.target)
        if (p) [x, y] = p
      }
      const g = ground(x, y)
      o.lab.X = x
      o.lab.Y = y
      o.lab.y = g + (o.npc ? 3.25 : o.small ? 1.6 : 3.4)
      if (o.pin) {
        o.pin.position.copy(E(x, y, g + (o.small ? 0.9 : 2.6) + Math.sin(t / 400 + x) * 0.15))
        o.pin.rotation.y = t / 700
      }
    }
  }
  raf = requestAnimationFrame(frame)
  refresh()

  // 小地圖：map(X,Y) → 畫布座標（圓形小地圖圈外回 null），s＝圖示縮放
  function minimap(mx, map, s) {
    for (const o of marks.values()) {
      let x = o.x,
        y = o.y
      if (o.npc) {
        const p = ctx.npcPos(o.target)
        if (p) [x, y] = p
      }
      const q = map(x, y)
      if (!q) continue
      mx.save()
      mx.translate(q[0], q[1])
      mx.scale(s, s)
      if (o.kind === 'side') {
        mx.fillStyle = SIDE_COLOR
        mx.strokeStyle = '#0d2a3a'
        mx.lineWidth = 1.4
        mx.beginPath()
        mx.moveTo(0, -7)
        mx.lineTo(6.5, 0)
        mx.lineTo(0, 7)
        mx.lineTo(-6.5, 0)
        mx.closePath()
        mx.fill()
        mx.stroke()
        mx.fillStyle = '#0d2a3a'
        mx.font = 'bold 8px sans-serif'
        mx.textAlign = 'center'
        mx.textBaseline = 'middle'
        mx.fillText('支', 0, 0.5)
      } else {
        mx.fillStyle = BTY_COLOR
        mx.strokeStyle = '#123a1a'
        mx.lineWidth = 1.2
        mx.beginPath()
        mx.arc(0, 0, 3.6, 0, 7)
        mx.fill()
        mx.stroke()
      }
      mx.restore()
    }
  }
  // 隱藏任務（共用委託板事件與主線進度）
  let hidden = null
  if (hiddenData)
    try {
      hidden = await mountHidden(ctx, { board, data: hiddenData, mainDone })
      globalThis.__hidden = hidden.tools
    } catch (e) {
      console.log('hidden fail', e && e.message)
    }
  const api = {
    side,
    board,
    ui,
    practice,
    // 12-21 Astra 複驗 P2：正式模式（沒有示範工具）不對外公開隱藏任務引擎，避免從主控台寫入隱藏任務進度；本機、預覽站示範模式照舊
    hidden: hidden?.tools ? hidden : null,
    talk: (id) => side.talk(id) || !!hidden?.talk(id),
    minimap,
    refresh,
    flags: () => side.flags(),
    done: (id) => side.done(id),
    props: () => props.state(),
    herd,
    destroy() {
      clearInterval(tick)
      cancelAnimationFrame(raf)
      removeEventListener('rc:perfect', onPerfect)
      removeEventListener('rc:interact', onInteract)
      removeEventListener('rc:kill', onKill)
      removeEventListener('rc:level', onLevel)
      offQuest()
      for (const key of [...marks.keys()]) drop(key)
      if (boar) scene.remove(boar.g)
      herd.destroy()
      props.destroy()
      if (globalThis.__sideCol === propsBlock) delete globalThis.__sideCol
      setInteract(new Map())
      ui.destroy()
      hidden?.destroy()
    },
  }
  return api
}
