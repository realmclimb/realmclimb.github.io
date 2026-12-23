// 非正式站和離線測試保留原本的查詢版本章。
const assetPath = globalThis.rcVersioned ?? (path => path)
import { setupReport } from './problem_report.mjs'
import { mountBackups } from '../../mp/backup_ui.mjs'
import { LOW, TIGHT, pastList, roomFor } from '../../mp/backup.mjs'
import { mouse, saveMouse } from './mouse_view.mjs'
import { actions, input, keyName, toggleGameFullscreen, touchControls, valid } from './input.mjs'

export function settingsUI({ reportData, account, quality, setQuality, refresh, clearDrag, onPanel = () => {}, qualityInfo = null, modelStatus, retryModels, notify = () => {} }) {
  const sheet = document.createElement('link')
  sheet.rel = 'stylesheet'
  sheet.href = new URL(assetPath('./settings.css?v=bfda4decee'), import.meta.url).href
  document.head.append(sheet)
  const dialog = document.createElement('dialog')
  dialog.id = 'rcSettings'
  dialog.setAttribute('aria-labelledby', 'rcHeading')
  dialog.innerHTML = `
 <header><div><small>登界　／　REALMCLIMB</small><h2 id="rcHeading">遊戲選單</h2></div><button id="rcBack">關閉</button></header>
 <section id="rcHome">
 <button id="rcResume" class="primary">繼續遊戲</button>
 <button id="rcEquip" hidden>當前裝備 <span>›</span></button>
 <button id="linkGoogle" hidden>綁定 Google（保留目前角色）</button>
 <button id="unlinkGoogle" hidden>登出 Google 帳號</button>
 <small id="accountMenu" role="status"></small>
 <button id="rcCleanup" hidden>清理舊備份（這台電腦的存檔空間快滿了） <span>›</span></button>
 <button id="rcKeys">按鍵設定 <span>›</span></button>
 <div class="rcRow"><span>畫質</span><div class="rcQual" role="group" aria-label="畫質" aria-describedby="rcGpu"><button data-quality="auto">自動</button><button data-quality="low">低</button><button data-quality="mid">中</button><button data-quality="high">高</button><button data-quality="ultra" aria-describedby="rcGpu">超高</button><button data-quality="extreme" aria-describedby="rcGpu">極限</button></div></div>
 <small id="rcGpu">超高建議 RTX 3060 12 GB，極限建議 RTX 4080 16 GB 或同級顯卡。首次載入較久。</small>
 <button data-model-retry hidden>部分模型暫用一般版・重試</button>
 <p class="rcQInfo" data-qinfo></p>
 <label class="rcRow">滑鼠靈敏度<input type="range" id="rcSensitivity" min="20" max="300" step="5"><output id="rcPercent"></output></label>
 <label class="rcRow">反轉 Y 軸<input id="rcInvert" type="checkbox"></label>
 <label class="rcRow">音樂音量<input type="range" id="rcVolume" min="0" max="100"><output></output></label>
 <div class="rcRow"><button id="rcMusic"></button><button id="rcSound"></button></div>
 <div class="rcRow"><button id="rcFull"></button></div>
 <div class="rcRow rcSupport"><button id="rcHelp">操作說明 <span>›</span></button><button id="rcProblem">回報問題 <span>›</span></button></div>
 <p>選單開啟時，遊戲世界仍會繼續運作。</p></section>
 <section id="rcBindings" hidden>
 <p>點選鍵位，再按下新鍵或滑鼠按鈕。快捷列可放技能和道具。</p>
 <div class="rcGrid"><b>動作</b><b>主鍵</b><b>副鍵</b></div>
 <div id="rcList"></div>
 <div class="rcRow"><button id="rcDefaults">恢復預設</button><button id="rcDone" class="primary">完成</button></div></section>
 <section id="rcReport" hidden>
 <label for="rcDescription">發生了什麼事？</label>
 <textarea id="rcDescription" rows="2" maxlength="240" spellcheck="false" autocomplete="off" placeholder="例如：在北門打灰狼時，畫面突然停了兩秒。"></textarea>
 <p>請勿填寫姓名、帳號或聯絡方式。內容只會複製到剪貼簿，不會自動送出。</p>
 <label for="rcDetails">一併附上的遊戲資訊</label>
 <textarea id="rcDetails" readonly spellcheck="false"></textarea>
 <button class="primary" id="rcCopy">複製回報內容</button>
 <p>複製後，請貼到 LINE 或 Discord 給製作人。</p>
 </section>
 <section id="rcBackups" hidden></section>
 <section id="rcGuide" hidden></section>
 <div id="rcCapture" hidden><article><strong></strong><p></p><div class="rcRow"><button id="rcCancel">取消</button><button id="rcClear">清除鍵位</button><button id="rcSwap" class="primary">交換</button></div></article></div>
 <div id="rcNotice" role="status"></div>`
  document.body.append(dialog)
  account?.mount(dialog)
  const $ = (id) => dialog.querySelector('#rc' + id)
  // 換帳號留下的舊備份從不自動刪。快滿了才出現清理入口，由玩家自己選。有舊備份可以清才需要量空間
  const pasts = () => { try { return pastList(localStorage).length > 0 } catch { return false } }
  const short = (chars) => { try { return pasts() && !roomFor(localStorage, chars) } catch { return false } }
  const old = mountBackups($('Backups'))
  let told = false
  function warnFull() {
    if (told || dialog.open || !short(TIGHT)) return
    told = true
    notify('這台電腦的存檔空間快滿了。請打開遊戲選單，用「清理舊備份」空出位置。')
  }
  setTimeout(warnFull, 20000)
  setInterval(warnFull, 300000)
  const report = setupReport($, reportData)
  new MutationObserver(() => {
    if (!dialog.open) report.reset()
    onPanel(dialog.open)
  }).observe(dialog, { attributes: true, attributeFilter: ['open'] })
  const launcher = document.createElement('button')
  launcher.id = 'rcLauncher'
  launcher.textContent = '☰'
  launcher.title = '遊戲選單'
  launcher.setAttribute('aria-label', '遊戲選單')
  document.body.append(launcher)
  const music = document.getElementById('bgmA'),
    toggle = document.getElementById('bMus'),
    sound = document.getElementById('bSfx')
  $('Sensitivity').value = Math.round(100 * mouse.sensitivity)
  $('Percent').value = $('Sensitivity').value + '%'
  $('Invert').checked = mouse.invert
  $('Sensitivity').oninput = () => {
    $('Percent').value = $('Sensitivity').value + '%'
    mouse.sensitivity = +$('Sensitivity').value / 100
    saveMouse()
  }
  $('Invert').onchange = () => {
    mouse.invert = $('Invert').checked
    saveMouse()
  }
  let volume = 45
  try {
    const value = localStorage.getItem('rc_music_volume')
    if (value !== null && +value >= 0 && +value <= 100) volume = +value
  } catch {}
  function audio() {
    // 標題曲交接時的淡出不能被 volumechange 反覆拉回設定值。
    if (!music.dataset.fading && music.volume !== volume / 100) music.volume = volume / 100
    $('Volume').value = volume
    $('Volume').nextElementSibling.value = volume + '%'
    $('Music').textContent = '音樂　' + (toggle.classList.contains('off') ? '關' : '開')
    $('Sound').textContent = '音效　' + (sound.classList.contains('on') ? '開' : '關')
  }
  music.addEventListener('volumechange', audio)
  $('Volume').oninput = (e) => {
    volume = +e.target.value
    try {
      localStorage.setItem('rc_music_volume', volume)
    } catch {}
    audio()
  }
  $('Music').onclick = () => {
    toggle.click()
    audio()
  }
  $('Sound').onclick = () => {
    sound.click()
    audio()
  }
  // 12-20 製作人：遊戲全螢幕。Chrome／Edge 會再用鍵盤鎖定把 F1～F12 交給遊戲（F11 也不會退出全螢幕，長按 Esc 退出）；
  // 不支援或被拒絕時照樣全螢幕，F 鍵仍由一般攔截處理
  const paintFull = () => {
    $('Full').textContent = document.fullscreenElement ? '結束全螢幕' : '遊戲全螢幕'
    $('Full').hidden = !document.fullscreenEnabled
  }
  $('Full').onclick = async () => {
    await toggleGameFullscreen()
    paintFull()
  }
  document.addEventListener('fullscreenchange', paintFull)
  paintFull()
  const retry = dialog.querySelector('[data-model-retry]')
  let retrying = false
  function paintRetry() {
    if (!modelStatus) return
    const { failed, busy } = modelStatus()
    if (!busy) retrying = false
    retry.hidden = !failed && !retrying
    retry.disabled = busy
    retry.textContent = retrying ? '正在重試模型…' : '部分模型暫用一般版・重試'
  }
  retry.onclick = () => {
    if (!retryModels || retry.disabled) return
    retrying = true
    retryModels()
    paintRetry()
  }
  // 等同一批 Promise 的失敗標記寫完再更新選單。
  let pending = false
  window.addEventListener('rc:hq-progress', () => {
    if (!dialog.open || page !== 'Home' || pending) return
    pending = true
    setTimeout(() => {
      pending = false
      paintRetry()
    }, 0)
  })
  function paintQuality() {
    paintRetry()
    for (const b of dialog.querySelectorAll('[data-quality]')) {
      b.setAttribute('aria-pressed', b.dataset.quality === quality())
      b.onclick = () => {
        retrying = false
        setQuality(b.dataset.quality)
        paintQuality()
      }
    }
    // 12-17 T119 A5：寫出目前實際生效的級別與各級差異，卡頓時知道降一級少了什麼
    const info = dialog.querySelector('[data-qinfo]')
    if (info) {
      info.textContent = qualityInfo ? qualityInfo() : ''
      info.hidden = !info.textContent
    }
  }
  let page = 'Home',
    waiting = null
  const cells = []
  for (const [id, name] of actions) {
    const row = document.createElement('div')
    row.className = 'rcGrid'
    row.dataset.skill = /^skill\d+$/.test(id) ? '1' : '0'
    const title = document.createElement('span')
    title.textContent = name
    row.append(title)
    for (const slot of [0, 1]) {
      const b = document.createElement('button')
      b.dataset.action = id
      b.dataset.slot = slot
      b.setAttribute('aria-label', name + (slot ? '副鍵' : '主鍵'))
      b.onclick = () => {
        waiting = { id, slot }
        $('Capture').hidden = false
        $('Capture').querySelector('strong').textContent = b.getAttribute('aria-label')
        $('Capture').querySelector('p').textContent = '按下新鍵、Alt＋字母，或點擊滑鼠左、中、右鍵。'
        $('Swap').hidden = true
        $('Clear').hidden = false
        $('Cancel').focus()
      }
      row.append(b)
      cells.push(b)
    }
    $('List').append(row)
  }
  function labels() {
    for (const b of cells) b.textContent = keyName(input.code(b.dataset.action, +b.dataset.slot))
    const k = input.label
    $('Guide').textContent = [
      k('forward') +
        ' ' +
        k('left') +
        ' ' +
        k('back') +
        ' ' +
        k('right') +
        '　移動　　' +
        k('sprint') +
        '　衝刺',
      k('jump') + '　跳躍　　' + k('dodge') + '　翻滾／閃避',
      k('attack') + '　點按普通攻擊，按住蓄力，放開劈斬',
      k('heavy') + '　直接重擊或接續連招　　' + k('guard') + '　按住格擋',
      k('lock') + '　鎖定或解除　　' + k('nextTarget') + '　下一個目標',
      '快捷列共 20 格，可放技能、回復道具和傳送卷軸。',
      '下排　' +
        actions
          .filter(([id]) => /^skill[1-8]$/.test(id))
          .map(([id]) => k(id))
          .join('　'),
      '上排　' +
        actions
          .filter(([id]) => /^skill(9|1\d|20)$/.test(id))
          .map(([id]) => k(id))
          .join('　'),
      k('interact') + '　互動／攀繩　　' + k('map') + '　大地圖　　' + k('journal') + '　任務日誌',
      k('char') + '　能力值　　' + k('skills') + '　技能窗　　' + k('equip') + '　當前裝備　　' + k('swap') + '　切換主、副武器',
      k('bag') + '　背包　　' + k('heal') + '　使用回復道具　　' + k('view') + '　切換人稱',
      k('menu') + '　遊戲選單（全螢幕時長按 Esc 才會離開全螢幕）',
      k('party') + '　隊伍／攻略團　　對準玩家，按住中鍵再按右鍵邀請組隊',
      '點一下場景後，移動滑鼠轉動視角。按住中鍵再按住左鍵可環視角色。第三人稱可用滾輪調整距離。' +
        (['AltLeft', 'AltRight'].some((code) => input.action(code) === 'jump')
          ? '短按 Alt 跳躍，按住 Alt 會暫時放出滑鼠，可以點畫面上的提示框，放開就回到轉視角。'
          : ''),
    ].join('\n')
    launcher.title = '遊戲選單　' + k('menu')
    refresh()
  }
  function cancel() {
    waiting = null
    $('Capture').hidden = true
  }
  function done(result) {
    cancel()
    $('Notice').textContent = result.saved ? '已儲存按鍵設定' : '無法儲存按鍵設定，變更只在本次遊戲生效。'
  }
  function choose(code) {
    const { id, slot } = waiting
    const result = input.bind(id, slot, code)
    if (!result.conflict) {
      done(result)
      return
    }
    const other = actions.find((a) => a[0] === result.conflict.id)
    const previous = input.code(id, slot)
    $('Capture').querySelector('p').textContent =
      keyName(code) +
      ' 已用於「' +
      other[1] +
      '」，交換後該鍵位將改為' +
      (previous ? keyName(previous) : '未設定') +
      '。'
    waiting.conflict = true
    $('Swap').hidden = false
    $('Clear').hidden = true
    $('Swap').onclick = () => done(input.bind(id, slot, code, true))
  }
  $('Clear').onclick = () => choose(null)
  $('Cancel').onclick = cancel
  $('Defaults').onclick = () => done(input.restore())
  function show(name) {
    if (page === 'Report' && name !== page) report.reset()
    page = name
    cancel()
    const skills = page === 'Skills'
    for (const key of ['Home', 'Bindings', 'Guide', 'Report', 'Backups']) $(key).hidden = key !== (skills ? 'Bindings' : page)
    for (const row of $('List').children) row.hidden = skills && row.dataset.skill !== '1'
    $('Defaults').hidden = skills
    $('List').scrollTop = 0
    $('Heading').textContent = {
      Home: '遊戲選單',
      Bindings: '按鍵設定',
      Skills: '快捷列設定',
      Guide: '操作說明',
      Report: '回報問題',
      Backups: '清理舊備份',
    }[page]
    $('Back').textContent = page === 'Home' || skills ? '關閉' : '返回'
    $('Notice').textContent = ''
    $('Equip').hidden = !touchControls()
    if (page === 'Home') {
      paintQuality()
      const note = window.RCMP?.cloudNote
      account?.paint?.(note ? note.title + '。' + note.why + note.how : '')
      $('Cleanup').hidden = !short(LOW)
    }
    if (page === 'Backups') old.paint()
    if (!dialog.open) {
      report.capture()
      input.reset()
      clearDrag()
      audio()
      dialog.showModal()
    }
    if (page === 'Report') report.open()
    dialog.scrollTop = 0
  }
  function back() {
    if (waiting) cancel()
    else if (page === 'Home' || page === 'Skills') dialog.close()
    else show('Home')
  }
  dialog.oncancel = (e) => {
    e.preventDefault()
    back()
  }
  dialog.oncontextmenu = (e) => e.preventDefault()
  $('Keys').onclick = () => show('Bindings')
  $('Cleanup').onclick = () => show('Backups')
  $('Problem').onclick = () => show('Report')
  $('Help').onclick = () => show('Guide')
  $('Back').onclick = back
  $('Resume').onclick = () => dialog.close()
  $('Equip').onclick = () => {
    dialog.close()
    window.dispatchEvent(new Event('rc:open-equip'))
  }
  $('Done').onclick = back
  launcher.onclick = () => show('Home')
  input.onPress('menu', launcher.onclick)
  input.onChange(labels)
  labels()
  audio()
  return {
    frame: report.frame,
    skills() {
      show('Skills')
    },
    home: launcher.onclick,
    get open() {
      return dialog.open
    },
    capture(code, repeat, down, alt) {
      if (!down) {
        if (waiting?.alt === code && !waiting.conflict) choose(code)
        return false
      }
      if (waiting && !waiting.conflict && code.startsWith('Alt')) {
        waiting.alt = code
        return true
      }
      if (waiting && alt && /^Key[A-Z]$/.test(code)) code = 'Alt+' + code
      if (!waiting && page === 'Skills' && input.action(code) === 'skills') {
        if (!repeat) dialog.close()
        return true
      }
      if (
        code === 'Escape' ||
        (!waiting && input.action(code) === 'menu' && !document.activeElement.matches('input,textarea'))
      ) {
        if (!repeat) back()
        return true
      }
      if (!waiting) return false
      if (!repeat && !waiting.conflict && valid(code)) choose(code)
      return true
    },
    captureMouse(code, target) {
      if (!waiting || waiting.conflict || target.closest('button')) return false
      choose(code)
      return true
    },
  }
}
