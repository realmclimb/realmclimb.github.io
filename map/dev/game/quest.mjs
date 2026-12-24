// 12-21 第二幕：各幕任務表分檔，全部載入成功才把上一幕終點的 next 接到下一幕起點（Astra T187 README「04 → 05 舊檔銜接」第 1 點）。
// 任一幕缺任務、缺目標或 next 斷鏈就丟錯，呼叫端改用原第一幕資料，不拿半套任務表讀檔。
export function linkActs(base, ...acts) {
  const data = { ...base, targets: { ...base.targets }, quests: { ...base.quests } }
  for (const act of acts) {
    if (!act?.quests?.[act.start] || !act.targets) throw Error('任務資料不完整')
    let tail = null
    for (let id = data.start, n = 0; id !== null; id = data.quests[id].next) {
      if (!data.quests[id] || ++n > 99) throw Error('任務順序不符')
      tail = id
    }
    const targets = { ...data.targets, ...act.targets }
    for (let id = act.start, n = 0; id !== null; id = act.quests[id].next) {
      const q = act.quests[id]
      if (!q || data.quests[id] || ++n > 99) throw Error('任務順序不符')
      for (const step of q.steps) if (!targets[step.target]) throw Error('任務目標缺少 ' + step.target)
    }
    data.targets = targets
    Object.assign(data.quests, act.quests)
    data.quests[tail] = { ...data.quests[tail], next: act.start }
    data.links = [...(data.links ?? []), [tail, act.start]]
  }
  return data
}

// 時間、移動、戰鬥和實體背包由遊戲負責。接取補給沿用角色背包的入袋與存檔流程。
// nextKey（12-21 第二幕）：完成上一幕（completed 含 05 的前一任務）之後的紀錄改存這個鍵，原鍵保留第一幕終態給舊版客戶端讀，
// 不把舊客戶端不認識的 05 回寫到原鍵（Astra T187：預覽測試用隔離存檔，不可回寫同一份正式檔）。原鍵即備份，遷移失敗不寫任何東西。
export function createQuestEngine(data, { key = 'realmclimb.act1.v1', nextKey = null, storage, onEvent, inventory, earlyPotions = false, nextLowAt, now = Date.now } = {}) {
  // 只有正式角色的第一幕使用地圖背包。任務與背包平行載入，接取時才讀取實例。
  if (!inventory && key.startsWith('rc_quest_act1_')) inventory = () => globalThis.__inv?.INV
  const inscription = data.quests['03']?.steps.find(step => step.rubbing)?.rubbing
  const listeners = new Set(onEvent ? [onEvent] : [])
  const emit = (type, fields = {}) => {
    for (const fn of listeners) fn({ type, ...fields })
  }
  const fresh = () => ({ version: 1, quest: data.start, step: 0, count: 0, flags: {}, completed: [] })
  let s = fresh(),
    dialog = null,
    water = null,
    error = null,
    // locked：第二幕紀錄損壞或遷移失敗時不寫任何鍵（禁止自動重置），重新整理即可重試；原鍵與損壞的紀錄都原樣保留。
    locked = false,
    // sealed：原鍵已經是第一幕終態（或本來就從第二幕鍵讀入），不必再補寫。
    sealed = true,
    migrated = false
  const current = () => data.quests[s.quest]?.steps[s.step]
  const total = (step) => step.count ?? 1
  // 第一幕 01、02 重排（rev 2）：
  //   data.moved[任務].from   舊步數 → 新步數。只往前接，已接取的不重領補給，已選過的不重問。
  //   data.moved[任務].legacy 新步數 → 舊版看得懂的步數。存檔的 step 照寫舊步數，真正的位置另存 pos，
  //                           退回舊版時照樣讀得到（完成清單、旗標都在），再升回來也接得上。
  // 舊版推進後會原樣帶著過期的 pos，所以要和 step 對得上才採用，對不上就當舊存檔換算。
  function place(saved) {
    const { rev, pos, ...rest } = saved
    const mv = data.moved?.[rest.quest]
    if (!mv) return rest
    const [q, n] = rev === data.rev && typeof pos === 'string' ? pos.split('.') : []
    if (q === rest.quest && mv.legacy[n] === rest.step) return { ...rest, step: Number(n) }
    // 舊版已經見過的人不再自我介紹（data.met：舊步數到幾就見過誰）
    const met = {}
    for (const [id, n] of Object.entries(data.met?.[rest.quest] ?? {})) if (rest.step >= n) met['met' + id[0].toUpperCase() + id.slice(1)] = true
    return { ...rest, step: mv.from[rest.step], count: 0, flags: { ...rest.flags, ...met } }
  }
  function pack(r) {
    const mv = data.moved?.[r.quest]
    return JSON.stringify(mv ? { ...r, step: mv.legacy[r.step], rev: data.rev, pos: r.quest + '.' + r.step } : r)
  }
  // 選過的抉擇（舊存檔在前面的步驟就選了）不再問一次，改說 decided 那幾句
  const decided = (step) => !!step.decided && s.flags[step.flag] !== undefined
  // 下一幕起點（05）與它的前一個任務（04）。沒有接上下一幕時兩者皆為 null，行為與原本相同。
  const [split, from] = (nextKey && data.links?.[0]) || [null, null]
  const later = (r) => !!from && r.completed.includes(split)
  function check(saved) {
    // 已完成清單必須從第一個任務一路接到當前任務，避免殘缺存檔跳關。
    let expected = data.start
    for (const id of saved.completed) {
      if (expected === null || id !== expected) throw Error('任務順序不符')
      expected = data.quests[id].next
    }
    const step = data.quests[saved.quest]?.steps?.[saved.step]
    if (
      saved.version !== 1 ||
      !Array.isArray(saved.completed) ||
      expected !== saved.quest ||
      Array.isArray(saved.flags) ||
      !saved.flags ||
      typeof saved.flags !== 'object' ||
      !Number.isInteger(saved.step) ||
      !Number.isInteger(saved.count) ||
      saved.count < 0 ||
      !(saved.quest === null ? saved.step === 0 && saved.count === 0 : step && saved.count < total(step))
    )
      throw Error('任務紀錄格式不符')
    return saved
  }
  // 舊版第一幕終態：quest 為 null、completed 最後一項是 04、flags 為一般物件，且新任務表確實把 04 接到 05。
  function terminal(saved) {
    return (
      !!from &&
      saved?.version === 1 &&
      saved.quest === null &&
      Array.isArray(saved.completed) &&
      saved.completed.at(-1) === split &&
      !!saved.flags &&
      typeof saved.flags === 'object' &&
      !Array.isArray(saved.flags) &&
      data.quests[split].next === from &&
      !!data.quests[from]
    )
  }
  try {
    if (storage === undefined) storage = globalThis.localStorage
    const raw2 = from ? storage?.getItem(nextKey) : null
    if (raw2) {
      try {
        s = check(JSON.parse(raw2))
        if (!later(s)) throw Error('第二幕紀錄缺少第一幕結局')
      } catch (e) {
        locked = true
        throw e
      }
    } else {
      const raw = storage?.getItem(key)
      if (raw) {
        const saved = JSON.parse(raw)
        if (terminal(saved)) {
          // 在完整驗證之前轉換：複製整份紀錄只改 quest，其餘欄位（未知旗標、拓印、時間）逐字保留。
          // 不呼叫 advance，不發接取、完成、經驗、補給或結尾曲；05 第一步等玩家主動接取。
          try {
            s = check({ ...saved, completed: [...saved.completed], flags: { ...saved.flags }, quest: from, step: 0, count: 0 })
            migrated = true
          } catch (e) {
            locked = true
            throw e
          }
        } else s = check(place(saved))
        if (!later(s)) sealed = false
      } else sealed = false
    }
  } catch (e) {
    s = fresh()
    error = String(e)
  }
  function save() {
    if (locked) {
      emit('saveError', { error })
      return false
    }
    try {
      if (later(s)) {
        storage?.setItem(nextKey, JSON.stringify(s))
        if (!sealed) {
          // 在新版完成 04：原鍵補寫成舊版認得的第一幕終態（舊客戶端看到第一幕完成，不重領 04 經驗）。
          try {
            storage?.setItem(key, JSON.stringify({ ...s, flags: { ...s.flags }, completed: [...s.completed], quest: null, step: 0, count: 0 }))
          } catch {}
          sealed = true
        }
      } else storage?.setItem(key, pack(s))
      return true
    } catch (e) {
      error = String(e)
      emit('saveError', { error })
    }
  }
  function marker() {
    const step = current()
    if (!step) return null
    return {
      ...data.targets[step.target],
      target: step.target,
      on: step.on,
      id: step.id ?? step.target,
      icon: s.step === 0 ? '！' : '？',
      radius: data.targets[step.target].radius ?? 3,
      // 12-15 QA：有說話者的調查點（巡守哨的蓋文）互動提示要寫「對話」不是「調查」
      ...(step.speaker ? { speaker: step.speaker } : {}),
      // 直線被房子擋住的路，先經過這幾個路口（地圖的 qGuide 用）
      ...(step.via ? { via: step.via } : {}),
    }
  }
  function view() {
    const step = current()
    return {
      ...s,
      flags: { ...s.flags },
      completed: [...s.completed],
      title: data.quests[s.quest]?.title,
      objective: step?.rubbing && water !== 'low' ? step.rubbing.objective : step?.text,
      canRub: !!step?.rubbing && water !== 'low',
      total: step ? total(step) : 0,
      marker: marker(),
      dialog,
      tide: water,
      hint: step?.tide && step.tide !== water ? step.hint : null,
      waitTide: step?.tide && step.tide !== water ? step.tide : null,
      error,
      migrated,
    }
  }
  function show(step) {
    const known = step.known && s.flags[step.known.flag]
    // early：任務要打的野獸在前一步就先被打倒了 → 改說事後的話，下一步也跳過（advance 的 skipIf）
    const lines = [...(decided(step) ? step.decided : step.early && s.flags[step.early.flag] ? step.early.lines : known ? step.known.lines : step.lines)],
      v = known ? null : step.variant
    // 開始讀碑後不抽換玩家正在看的句子，選項與博特的分支仍在原步驟結算。
    const rubbing = step.rubbing && water !== 'low'
    if (step.rubbing) lines.unshift(...(rubbing ? [step.rubbing.prompt] : step.rubbing.lines))
    if (v) {
      const line = s.flags[v.flag] === v.equals ? v.line : v.otherwise
      // end：補述放在最後一句（第二幕卡斯帕補話、露米燈號、伊蓮收尾），預設照舊放第一句。
      if (line) v.end ? lines.push(line) : lines.unshift(line)
    }
    dialog = {
      speaker: step.speaker ?? data.targets[step.target].name,
      lines,
      choices: decided(step) ? [] : step.choices?.map((c) => c.label) ?? [],
      ...(rubbing ? { rubbing: true, due: nextLowAt?.() } : {}),
      required: step.on === 'choice',
      accept: s.step === 0,
    }
  }
  function publish() {
    if (current()?.on === 'choice' && !dialog) show(current())
    emit('setMarker', { marker: marker() })
    emit('change')
  }
  // 只解讀已確認的拓印。不移動任務、不打斷對話，也不重發完成獎勵。
  function decode() {
    if (!inscription || s.flags.rubbing !== 'pending') return false
    const due = s.flags.rubbingDue
    if (water !== 'low' && !(Number.isFinite(due) && now() >= due)) return false
    s.flags.rubbing = 'read'
    delete s.flags.rubbingDue
    save()
    emit('rubbingRead', { lines: [...inscription.lines] })
    return true
  }
  function advance(choice) {
    const quest = s.quest,
      q = data.quests[quest],
      step = current()
    // 正式補給仍是 04 的兩瓶。試玩額外在 01、02 各給一瓶，讀檔、同步或取消皆不補發。
    const bottles = quest === '04' ? 2 : earlyPotions && (quest === '01' || quest === '02') ? 1 : 0
    const supply = bottles && s.step === 0 && inventory
    const bag = supply && inventory()
    if (supply && (!bag || globalThis.RCMP?.writable === false)) {
      cancel()
      emit('hint', { text: !bag ? (quest === '04' ? '背包載入中，請稍後再向博特接取。' : '背包載入中，請稍後再接取。') : '目前無法存檔，請回到使用中的分頁再接取。' })
      return false
    }
    // 12-21 Astra 複審 #321：唯讀分頁（另一個分頁正在玩）不能交件，跟抉擇一樣擋下；對話留著，回到使用中的分頁再交。
    if (s.count + 1 === total(step) && s.step + 1 === q.steps.length && globalThis.RCMP?.writable === false) {
      emit('hint', { text: '目前無法存檔，請回到使用中的分頁再交件。' })
      return false
    }
    // atomic 的步驟不一定有對話（09 東岸打燈）：唯讀分頁一樣先擋下，不演倒柱
    if (step.atomic && globalThis.RCMP?.writable === false) {
      emit('hint', { text: '目前無法存檔，請回到使用中的分頁再試。' })
      return false
    }
    const payload = { quest, step: s.step, target: step.target }
    // 12-21 先保留整份前態。標了 atomic 的步驟（抉擇、會接大段演出的 09 東岸打燈）與每一次交件（完成任務）都要確認寫入成功：
    // 寫入失敗就整步復原、提示存檔失敗，經驗、補給、結尾曲與後續演出都不發；重試或重讀後再交只發一次（Astra 審 #321 P1）。
    const before = JSON.stringify(s)
    const count = ++s.count,
      done = count === total(step)
    const accepted = done && s.step === 0
    let completed = false
    if (done) {
      if (dialog?.rubbing) {
        s.flags.rubbing = 'pending'
        if (Number.isFinite(dialog.due)) s.flags.rubbingDue = dialog.due
      }
      if (choice) s.flags[step.flag] = choice.value
      Object.assign(s.flags, step.set, choice?.set)
      // setIf：依先前抉擇決定是否寫入（09 回光時，先穩燈的路線才點亮第七盞）。
      for (const c of step.setIf ?? []) if (s.flags[c.flag] === c.equals) Object.assign(s.flags, c.set)
      s.count = 0
      s.step++
      while (q.steps[s.step]?.skipIf && s.flags[q.steps[s.step].skipIf]) s.step++
      if (s.step === q.steps.length) {
        completed = true
        s.completed.push(quest)
        s.quest = q.next
        s.step = 0
      }
    }
    dialog = null
    const saved = save()
    if (!saved && bag) {
      // 01、02、04 第一步沒有旗標或選項。進度無法寫入時保留待接取狀態，避免重開反覆領藥。
      s.step = 0
      publish()
      return false
    }
    if (!saved && (step.atomic || completed)) {
      s = JSON.parse(before)
      // 必選的抉擇重開原選項；一般交件回到交件前，玩家再對話或調查一次即可
      // 沒有台詞的步驟（打燈）沒有對話可重開，回到還沒做的樣子，原地再做一次
      if (step.on === 'choice' || (step.atomic && step.lines)) show(step)
      emit('hint', { text: completed ? '存檔失敗，這次交件沒有記錄，獎勵也還沒發。請確認儲存空間後再交一次。' : step.choices ? '存檔失敗，這次選擇沒有記錄。請確認儲存空間後再選一次。' : '存檔失敗，剛才這一步沒有記錄。請確認儲存空間後再做一次。' })
      publish()
      return false
    }
    if (accepted) {
      const event = { quest, title: q.title }
      if (bag) event.qpot = bag.gain(0, [['qpot', bottles]])[0]?.[1] ?? 0
      emit('accepted', event)
    }
    if (step.each) emit('playEvent', { ...payload, id: step.each, count })
    if (done) for (const id of step.events ?? []) emit('playEvent', { ...payload, id, flags: { ...s.flags } })
    if (completed) {
      emit('giveXP', { quest, amount: q.xp })
      emit('completed', { quest, title: q.title, amount: q.xp })
    }
    decode()
    publish()
    return true
  }
  function send(on, id) {
    const step = current()
    if (!step || dialog || step.on !== on || id !== (step.id ?? step.target)) return false
    if (step.tide && water !== step.tide) {
      emit('hint', { text: step.hint })
      return false
    }
    if (!step.lines) return advance()
    show(step)
    emit('change')
    return true
  }
  // 下一步才要打的野獸，這一步就先被打倒：記下來，不用再打一次
  function early(id) {
    const step = current()
    if (step?.early?.id !== id || s.flags[step.early.flag]) return false
    s.flags[step.early.flag] = true
    save()
    if (dialog) show(step)
    emit('change')
    return true
  }
  function confirm(index) {
    if (!dialog) return false
    const step = current()
    if (step.tide && water !== step.tide) {
      dialog = null
      emit('hint', { text: step.hint })
      emit('change')
      return false
    }
    const open = step.choices && !decided(step)
    if (open && (!Number.isInteger(index) || !step.choices[index])) return false
    // 唯讀分頁（另一個分頁正在玩）不能替這個角色做第二幕抉擇。
    if (step.atomic && globalThis.RCMP?.writable === false) {
      emit('hint', { text: '目前無法存檔，請回到使用中的分頁再選擇。' })
      return false
    }
    return advance(open ? step.choices[index] : undefined)
  }
  function cancel() {
    if (!dialog || dialog.required) return false
    dialog = null
    emit('change')
    return true
  }
  function enter(x, y) {
    const step = current()
    if (step?.on !== 'enter') return false
    const p = data.targets[step.target]
    return Math.hypot(x - p.x, y - p.y) <= p.radius && send('enter', step.target)
  }
  function tide(value) {
    if (!['low', 'mid', 'high'].includes(value)) return false
    const changed = water !== value
    water = value
    if (!decode() && !changed) return false
    emit('change')
    return true
  }
  // 讀檔時只還原當前互動，不重發獎勵或一次性演出。
  if (current()?.on === 'choice') show(current())
  return {
    data,
    view,
    confirm,
    cancel,
    enter,
    tide,
    sync: publish,
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    talk: (id) => send('talk', id),
    interact: (id) => send('interact', id),
    item: (id) => send('item', id),
    kill: (id) => send('kill', id),
    early,
    learn: (id) => send('learn', id),
  }
}
