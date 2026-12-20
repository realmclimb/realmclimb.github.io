// 12-21 第一幕支線引擎（支線 01〈泥溝裡的黑背影〉、02〈風口上的巡守旗〉；規格見 dev/docs/side/spec.md）。
// 跟主線（quest.mjs）分開：自己的資料（side_quests.json）、自己的存檔鍵（rc_side_<角色編號>），多條支線可以同時進行。
// 不碰 DOM，可在 node 測試。時間、移動、戰鬥、發獎勵都由遊戲負責；引擎只送事件。
//
// 步驟類型（on）：talk（對 NPC 說話）、interact（調查地圖上的點）、enter（走進範圍）、kill（擊倒指定野獸）、choice（強制抉擇，前一步完成後自動開對話）。
// 事件（onEvent / subscribe）：
//   change：狀態有變（介面重畫）
//   accepted {quest,title}：接下支線
//   step {quest,step}：推進一步（給遊戲換標記）
//   note {quest,text}：走進範圍時的一行提示（enter 步驟沒有對白時）
//   reply {quest,speaker,text}：抉擇後的結果敘述
//   playEvent {quest,id,flags}：演出（springFound、herdSeen）
//   completed {quest,title,xp,gold,items}：完成（遊戲發經驗、金幣、道具；讀檔不會重送）
//   hint {text}：提示（例如目前無法存檔）
//   saveError {error}
export const VERSION = 1

export function createSideQuests(
  data,
  { key = 'rc_side', storage, onEvent, level = () => 1, mainDone = () => false, writable = () => true, room = () => Infinity, now = Date.now, pay = () => ({ ok: true }), payXp = () => ({ ok: true }) } = {},
) {
  const listeners = new Set(onEvent ? [onEvent] : [])
  const emit = (type, fields = {}) => {
    for (const fn of [...listeners]) fn({ type, ...fields })
  }
  const Q = data.quests
  const fresh = () => ({ version: VERSION, quests: {}, flags: {} })
  let s = fresh(),
    dialog = null,
    error = null
  const steps = (id) => Q[id].steps
  // 可以接受的旗標值：每個 choice 步驟的選項
  const flagValues = {}
  for (const id in Q) for (const st of Q[id].steps) if (st.on === 'choice') flagValues[st.flag] = st.choices.map((c) => c.value)

  try {
    if (storage === undefined) storage = globalThis.localStorage
    const raw = storage?.getItem(key)
    if (raw) {
      const saved = JSON.parse(raw)
      if (!saved || saved.version !== VERSION || typeof saved.quests !== 'object' || !saved.quests || Array.isArray(saved.quests)) throw Error('支線紀錄格式不符')
      if (!saved.flags || typeof saved.flags !== 'object' || Array.isArray(saved.flags)) throw Error('支線紀錄格式不符')
      const out = fresh()
      for (const [id, q] of Object.entries(saved.quests)) {
        if (!Q[id]) continue // 之後拿掉的支線：略過，不讓整份存檔失效
        if (!q || !['active', 'done'].includes(q.state)) throw Error('支線紀錄格式不符')
        if (q.state === 'active' && !(Number.isInteger(q.step) && q.step >= 1 && q.step < steps(id).length)) throw Error('支線步驟不符')
        if (q.state === 'active' && !(Number.isInteger(q.count) && q.count >= 0 && q.count < (steps(id)[q.step].count ?? 1))) throw Error('支線步驟不符')
        out.quests[id] = q.state === 'done' ? { state: 'done', step: 0, count: 0, ...(Number.isFinite(q.at) ? { at: q.at } : {}) } : { state: 'active', step: q.step, count: q.count }
      }
      // 交件到一半（已完成、背包還沒確認入帳）：留著，等背包載好再補
      const p = saved.payout
      if (p && typeof p.id === 'string' && Q[p.quest] && out.quests[p.quest]?.state === 'done' && Array.isArray(p.items)) out.payout = { id: p.id, quest: p.quest, xp: +p.xp || 0, gold: +p.gold || 0, items: p.items }
      for (const [k, v] of Object.entries(saved.flags)) {
        if (flagValues[k] && !flagValues[k].includes(v)) throw Error('支線抉擇不符')
        out.flags[k] = v
      }
      // 已完成或已走過抉擇的支線一定要有旗標
      for (const [id, q] of Object.entries(out.quests)) {
        const c = steps(id).findIndex((st) => st.on === 'choice')
        if (c >= 0 && (q.state === 'done' || q.step > c) && out.flags[steps(id)[c].flag] === undefined) throw Error('支線抉擇遺失')
      }
      s = out
    }
  } catch (e) {
    // 壞檔：原資料另存一份 <鍵>_bad（只存第一次），用空白進度繼續跑
    error = String(e)
    try {
      const raw = storage?.getItem(key)
      if (raw && !storage.getItem(key + '_bad')) storage.setItem(key + '_bad', raw)
    } catch (e2) {}
  }
  // 讀檔失敗：唯讀（不接、不推進、不寫回），避免蓋掉原紀錄或重領獎勵
  const readOnly = !!error
  function save() {
    if (readOnly) return false
    try {
      storage?.setItem(key, JSON.stringify(s))
      return true
    } catch (e) {
      emit('saveError', { error: String(e) })
      tell('支線進度存檔失敗（儲存空間不足？），這一步已還原，請再試一次。')
      return false
    }
  }
  // 提示同一句 10 秒最多一次（走進範圍的步驟每 0.25 秒會重試）
  let told = '',
    toldAt = 0
  function tell(text) {
    if (text === told && now() - toldAt < 10000) return
    told = text
    toldAt = now()
    emit('hint', { text })
  }

  function status(id) {
    const q = Q[id]
    if (!q) return null
    const st = s.quests[id]
    if (st) return st.state
    const r = q.req || {}
    if (r.main && !mainDone(r.main)) return 'locked'
    if (r.lv && level() < r.lv) return 'locked'
    return 'available'
  }
  // 目前步驟（可接時是第 0 步接取對話）
  function stepOf(id) {
    const st = status(id)
    if (st === 'available') return { i: 0, step: steps(id)[0] }
    if (st === 'active') {
      const i = s.quests[id].step
      return { i, step: steps(id)[i] }
    }
    return null
  }
  const targetOf = (step) => data.targets[step.target] || {}
  function lockReason(id) {
    const r = Q[id].req || {}
    const out = []
    if (r.main && !mainDone(r.main)) out.push('完成主線 ' + r.main)
    if (r.lv && level() < r.lv) out.push('Lv.' + r.lv)
    return out.join('、')
  }

  function lines(id, step) {
    const out = []
    const v = step.variant
    if (v?.flag) out.push(...(v.lines[s.flags[v.flag]] ?? []))
    else if (v?.main) out.push(...(mainDone(v.main) ? v.done : v.otherwise))
    out.push(...(step.lines ?? []))
    return out
  }
  function show(id, i) {
    const step = steps(id)[i]
    dialog = {
      quest: id,
      step: i,
      title: Q[id].title,
      speaker: step.speaker ?? targetOf(step).name ?? Q[id].title,
      lines: lines(id, step),
      choices: step.choices?.map((c) => c.label) ?? [],
      required: step.on === 'choice' || step.on === 'enter',
      accept: i === 0,
      last: i === steps(id).length - 1,
    }
  }
  function canWrite() {
    if (readOnly) {
      tell('支線紀錄讀取失敗，為了保護存檔暫停支線。請重新整理，或回報問題。')
      return false
    }
    if (writable()) return true
    tell('目前無法存檔，請回到使用中的分頁再繼續支線。')
    return false
  }

  function advance(id, choice) {
    const q = Q[id],
      i = stepOf(id).i,
      step = steps(id)[i]
    // 12-21 Astra 第四輪 P1：待入帳只有一格——這一步會完成支線、而上一條支線的獎勵還沒補完時，先補發；
    // 補不了就不動任何狀態（交件對話留著），提示玩家，不讓第二條的待入帳蓋掉第一條（比照委託板 claim）
    const finishing = i + 1 >= steps(id).length && (i === 0 ? 0 : s.quests[id].count) + 1 >= (step.count ?? 1)
    if (finishing && s.payout && !resume()) {
      tell('上一條支線〈' + (Q[s.payout.quest]?.title || '') + '〉的獎勵還沒補發完成（存檔失敗），等存檔恢復後再來交件。')
      emit('change')
      return false
    }
    const before = JSON.stringify(s)
    const accepted = i === 0
    let st = s.quests[id]
    if (accepted) st = s.quests[id] = { state: 'active', step: 0, count: 0 }
    const count = ++st.count,
      done = count >= (step.count ?? 1)
    let completed = false
    if (done) {
      if (choice) s.flags[step.flag] = choice.value
      st.count = 0
      st.step = i + 1
      if (st.step >= steps(id).length) {
        completed = true
        s.quests[id] = { state: 'done', step: 0, count: 0, at: now() }
        // 12-21 Astra 複審：金幣、道具與完成一起算——先記「待入帳」，背包一次寫入成功才算完成
        s.payout = { id: 'side:' + id, quest: id, xp: q.xp || 0, gold: q.gold || 0, items: (q.items || []).map((x) => [...x]) }
      }
    }
    dialog = null
    if (!save()) {
      // 寫不進去：回到原狀，不發獎勵
      s = JSON.parse(before)
      emit('change')
      return false
    }
    let paid = null
    if (completed) {
      paid = pay(s.payout)
      if (!paid?.ok) {
        // 背包寫入失敗：不算完成、不發經驗；連還原都存不進去時待入帳留著，重開補領
        s = JSON.parse(before)
        save()
        tell(paid?.why === 'room' ? '背包放不下支線獎勵，先騰出空間再回來。' : '交件失敗：背包存檔失敗，支線還沒完成，請再試一次。')
        emit('change')
        return false
      }
      // 經驗也有同一張收據；沒入帳就把待入帳留著，重開補發
      const x = payXp(s.payout)
      if (x?.ok) {
        s.payout = null
        save()
        paid.xpAlready = !!x.already
      } else {
        paid.xpPending = true
        tell('經驗還沒存進去，稍後會自動補上。')
      }
    }
    if (accepted) emit('accepted', { quest: id, title: q.title })
    if (done) {
      for (const ev of step.events ?? []) emit('playEvent', { quest: id, id: ev, flags: { ...s.flags } })
      if (choice?.reply) emit('reply', { quest: id, speaker: step.speaker ?? q.title, text: choice.reply })
      if (completed) emit('completed', { quest: id, title: q.title, xp: paid.xpPending || paid.xpAlready ? 0 : q.xp || 0, gold: paid.already ? 0 : q.gold || 0, items: paid.already ? [] : (q.items || []).map((x) => [...x]), paid: true, xpPending: !!paid.xpPending })
      else emit('step', { quest: id, step: st.step })
    }
    // 下一步是抉擇：直接開對話（強制選完）
    const next = !completed && steps(id)[s.quests[id].step]
    if (next?.on === 'choice') show(id, s.quests[id].step)
    emit('change')
    return true
  }

  function send(on, target, test) {
    if (dialog) return false
    for (const id in Q) {
      const cur = stepOf(id)
      if (!cur) continue
      const { i, step } = cur
      if (step.on !== on || step.target !== target) continue
      if (test && !test(step)) continue
      if (!canWrite()) return false
      const ls = lines(id, step)
      if (!ls.length) {
        if (step.note) emit('note', { quest: id, text: step.note })
        return advance(id)
      }
      show(id, i)
      emit('change')
      return true
    }
    return false
  }
  function confirm(index) {
    if (!dialog) return false
    const id = dialog.quest,
      cur = stepOf(id)
    if (!cur || cur.i !== dialog.step) {
      dialog = null
      emit('change')
      return false
    }
    const step = cur.step
    if (step.choices && (!Number.isInteger(index) || !step.choices[index])) return false
    if (!canWrite()) return false
    // 最後一步（交件）前先確認背包放得下道具獎勵
    if (cur.i === steps(id).length - 1)
      for (const [item, k] of Q[id].items || [])
        if (room(item) < k) {
          tell('背包放不下支線獎勵，先騰出空間再回來。')
          return false
        }
    return advance(id, step.choices?.[index])
  }
  function cancel() {
    if (!dialog || dialog.required) return false
    dialog = null
    emit('change')
    return true
  }
  function enter(x, y) {
    if (dialog) return false
    for (const id in Q) {
      const cur = stepOf(id)
      if (!cur || cur.step.on !== 'enter') continue
      const t = targetOf(cur.step)
      if (Math.hypot(x - t.x, y - t.y) <= (t.radius ?? 3)) return send('enter', cur.step.target)
    }
    return false
  }
  // 擊倒：sp＝物種，area＝死在哪一區（遊戲用 regionAt 算好傳進來）
  const kill = (sp, area) => send('kill', sp, (step) => !step.area || step.area === area)

  // 給遊戲畫標記：可接（委託人頭上「！」）、進行中要回報（「？」）、地圖上的目標點
  function markers() {
    const out = []
    for (const id in Q) {
      const st = status(id)
      if (st !== 'available' && st !== 'active') continue
      const { i, step } = stepOf(id)
      const t = targetOf(step)
      if (step.on === 'choice') continue
      out.push({
        quest: id,
        title: Q[id].title,
        step: i,
        on: step.on,
        target: step.target,
        name: t.name,
        npc: !!t.npc,
        x: t.x,
        y: t.y,
        radius: t.radius ?? 3,
        icon: st === 'available' ? '！' : t.npc ? '？' : '◆',
        offer: st === 'available',
      })
    }
    return out
  }
  function quest(id) {
    const q = Q[id],
      st = status(id),
      cur = stepOf(id)
    const choiceStep = q.steps.find((x) => x.on === 'choice')
    const picked = choiceStep && choiceStep.choices.find((c) => c.value === s.flags[choiceStep.flag])
    return {
      id,
      title: q.title,
      area: q.area,
      lv: q.lv,
      giver: data.targets[q.giver]?.name,
      summary: q.summary,
      status: st,
      lock: st === 'locked' ? lockReason(id) : '',
      step: cur ? cur.i : st === 'done' ? q.steps.length : 0,
      total: q.steps.length,
      objective: cur ? cur.step.text : '',
      target: cur ? { ...targetOf(cur.step), id: cur.step.target } : null,
      xp: q.xp || 0,
      gold: q.gold || 0,
      items: (q.items || []).map((x) => [...x]),
      choice: picked ? { label: picked.label, reply: picked.reply } : null,
      ending: st === 'done' ? lines(id, q.steps[q.steps.length - 1]) : null,
    }
  }
  function view() {
    return {
      quests: Object.keys(Q).map(quest),
      flags: { ...s.flags },
      dialog: dialog && { ...dialog, lines: [...dialog.lines], choices: [...dialog.choices] },
      error,
      readOnly,
    }
  }
  // 重開補領：上次交件已算完成、背包還沒確認入帳（收據重複的不會再發）
  // 重開補領：背包收據、經驗收據缺哪個補哪個，各只補一次；唯讀分頁不補
  function resume() {
    const p = s.payout
    if (!p) return true
    if (!writable()) return false
    const r = pay(p)
    if (!r?.ok) return false
    const x = payXp(p)
    if (!x?.ok) return false
    s.payout = null
    save()
    emit('completed', { quest: p.quest, title: Q[p.quest].title, xp: x.already ? 0 : p.xp, gold: r.already ? 0 : p.gold, items: r.already ? [] : p.items.map((y) => [...y]), paid: true, again: true })
    emit('change')
    return true
  }
  // 讀檔：停在抉擇的支線重新開抉擇對話
  for (const id in Q) {
    const cur = stepOf(id)
    if (cur && s.quests[id] && cur.step.on === 'choice') {
      show(id, cur.i)
      break
    }
  }
  return {
    data,
    view,
    quest,
    status,
    markers,
    confirm,
    cancel,
    enter,
    kill,
    talk: (id) => send('talk', id),
    interact: (id) => send('interact', id),
    flags: () => ({ ...s.flags }),
    resume,
    pendingPayout: () => (s.payout ? { ...s.payout } : null),
    done: (id) => s.quests[id]?.state === 'done',
    get dialog() {
      return dialog
    },
    // 等級或主線進度變了：重新判斷可接的支線（只發 change，介面自己重畫）
    refresh: () => emit('change'),
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
