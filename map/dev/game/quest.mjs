// 時間、移動、戰鬥和實體背包由遊戲負責。接取補給沿用角色背包的入袋與存檔流程。
export function createQuestEngine(data, { key = 'realmclimb.act1.v1', storage, onEvent, inventory, earlyPotions = false, nextLowAt, now = Date.now } = {}) {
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
    error = null
  const current = () => data.quests[s.quest]?.steps[s.step]
  const total = (step) => step.count ?? 1
  try {
    if (storage === undefined) storage = globalThis.localStorage
    const raw = storage?.getItem(key)
    if (raw) {
      const saved = JSON.parse(raw)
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
      s = saved
    }
  } catch (e) {
    error = String(e)
  }
  function save() {
    try {
      storage?.setItem(key, JSON.stringify(s))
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
    }
  }
  function show(step) {
    const lines = [...step.lines],
      v = step.variant
    // 開始讀碑後不抽換玩家正在看的句子，選項與博特的分支仍在原步驟結算。
    const rubbing = step.rubbing && water !== 'low'
    if (step.rubbing) lines.unshift(...(rubbing ? [step.rubbing.prompt] : step.rubbing.lines))
    if (v) {
      const line = s.flags[v.flag] === v.equals ? v.line : v.otherwise
      if (line) lines.unshift(line)
    }
    dialog = {
      speaker: step.speaker ?? data.targets[step.target].name,
      lines,
      choices: step.choices?.map((c) => c.label) ?? [],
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
    const payload = { quest, step: s.step, target: step.target }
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
      s.count = 0
      if (++s.step === q.steps.length) {
        completed = true
        s.completed.push(quest)
        s.quest = q.next
        s.step = 0
      }
    }
    dialog = null
    if (!save() && bag) {
      // 01、02、04 第一步沒有旗標或選項。進度無法寫入時保留待接取狀態，避免重開反覆領藥。
      s.step = 0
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
  function confirm(index) {
    if (!dialog) return false
    const step = current()
    if (step.tide && water !== step.tide) {
      dialog = null
      emit('hint', { text: step.hint })
      emit('change')
      return false
    }
    if (step.choices && (!Number.isInteger(index) || !step.choices[index])) return false
    return advance(step.choices?.[index])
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
  }
}
