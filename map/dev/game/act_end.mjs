// 12-22 第一幕結尾卡：交件後停一拍，告訴玩家查到了什麼、什麼還不知道、下一步去哪。只在完成當下出現一次，之後在任務日誌回顧。
// 沿用任務對話框的樣式（.rcq-modal），文字依存檔裡的選擇換一句。cardOf 是純函式，可在 node 測試。
export function cardOf({ flags = {} } = {}) {
  const reply = {
    clear: '對岸回了話。你守著燈，燈盤記住了最後三道回光，露米認出來是「主爐要換零件」。',
    partial: '對岸回了話。你跑去救蓋文，露米只看清半句：「主爐……零件。」',
  }[flags.reply] ?? '對岸回了話，好像是主爐要換零件。'
  return {
    act: '第一幕',
    title: '信落艾柏',
    known: [
      '舊郵筒又開始送信了。寫信的人在樓上，第二層的霜燼礦都，爐房值夜班的。',
      '你朝北連亮三次，河對岸的第一盞燈真的亮了。' + reply,
      '夜鉤猞撞斷了觀測台。蓋文掛了彩，瑟琳說養幾天就好。',
    ],
    unknown: '河邊一共有七盞燈，為什麼另外六盞都不亮？',
    next: '帶著凱爾的圖出北門，往西北爬上薩洛坡頂。從那裡可以看見整條河。',
    rest: '想先喘口氣也行：到鐵匠鋪整理裝備，或看看廣場的委託板。',
  }
}

export function mountActEnd({ root = document.body, onModal = () => {}, busy = () => false } = {}) {
  let dialog = null,
    timer
  function close() {
    if (!dialog) return
    const host = dialog.parentNode
    dialog.close()
    host.remove()
    dialog = null
    onModal(false)
  }
  function open(card) {
    if (dialog) return
    const make = (tag, cls, text) => {
      const n = document.createElement(tag)
      if (cls) n.className = cls
      if (text != null) n.textContent = text
      return n
    }
    const host = make('section', 'rcq')
    dialog = make('dialog', 'rcq-modal rcq-end')
    dialog.setAttribute('aria-label', card.act + '結束')
    const box = make('article')
    const top = make('header')
    top.append(make('small', '', card.act + '　完'), make('strong', '', card.title))
    const list = make('ul')
    for (const t of card.known) list.append(make('li', '', t))
    const go = make('button', 'rcq-go', '繼續旅程')
    go.type = 'button'
    go.onclick = close
    const foot = make('footer')
    foot.append(go)
    box.append(top, make('h3', '', '目前查到的'), list, make('h3', '', '還沒想通的'), make('div', 'rcq-end-line', card.unknown),
      make('h3', '', '下一步'), make('div', 'rcq-end-line rcq-end-next', card.next), make('small', '', card.rest), foot)
    dialog.append(box)
    host.append(dialog)
    root.append(host)
    dialog.oncancel = (e) => {
      e.preventDefault()
      close()
    }
    // 結尾曲響起時玩家可能還按著移動或互動鍵：半秒內不收鍵盤，免得卡片一閃就關
    const at = performance.now()
    dialog.addEventListener('keydown', (e) => {
      e.stopPropagation()
      if (performance.now() - at < 500 || e.repeat) e.preventDefault()
    }, true)
    for (const t of ['pointerdown', 'mousedown', 'click', 'wheel']) host.addEventListener(t, (e) => e.stopPropagation())
    onModal(true)
    dialog.showModal()
    go.focus({ preventScroll: true })
  }
  return {
    // 等對話框、選單、戰鬥都結束才出現
    show(card, delay = 2200) {
      clearInterval(timer)
      let left = delay
      timer = setInterval(() => {
        if (document.hidden || busy()) return
        if ((left -= 200) > 0) return
        clearInterval(timer)
        open(card)
      }, 200)
    },
    close,
    get isOpen() {
      return !!dialog
    },
  }
}
