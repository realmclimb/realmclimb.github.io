/* 清理舊備份的清單（設定選單的一頁，標題畫面空間滿了時也用）。逐份列出時間、名字、等級，由玩家自己勾選，再按一次才真的刪。 */
import { pastList, pastDrop } from './backup.mjs'

const when = t => t ? new Date(t).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' }) : '時間不明'
export const rowText = b => when(b.t) + '　' + (b.name || (b.lv ? '旅人' : '讀不出內容的備份')) + (b.lv ? '　' + b.lv + ' 級' : '') + '　約 ' + Math.max(1, Math.round(b.size / 1024)) + ' KB' + (b.other ? '　別的帳號' : '')

const CSS = '.rcBk p{margin:0 0 10px;font-size:14px;line-height:1.7}.rcBk ul{list-style:none;margin:0 0 10px;padding:0;max-height:42dvh;overflow:auto;overscroll-behavior:contain}.rcBk li{border-bottom:1px solid rgba(160,185,205,.25)}'
  + '.rcBk label{display:flex;align-items:center;gap:10px;padding:9px 4px;font-size:14px;line-height:1.5;cursor:pointer;text-align:left}.rcBk label input{flex:none!important;width:18px;height:18px;margin:0}.rcBk [role=status]{display:block;min-height:1.6em;margin-top:8px;font-size:13px}'

export function mountBackups(host, { store = localStorage, onChange = () => {} } = {}) {
  host.innerHTML = '<style>' + CSS + '</style><div class="rcBk"><p>這些是切換帳號、或兩份進度選一份時留下來的舊備份。<b>不是現在正在玩的角色</b>，刪掉不會影響目前的進度，但刪掉就找不回來了。</p><ul></ul><button type="button" disabled></button><small role="status"></small></div>'
  const list = host.querySelector('ul'), del = host.querySelector('button'), say = host.querySelector('small')
  let rows = [], sure = false
  const picked = () => rows.filter(r => r.box.checked)
  function label() {
    const n = picked().length
    del.disabled = !n
    del.textContent = sure ? '確定刪除這 ' + n + ' 份，不能復原' : n ? '刪除勾選的 ' + n + ' 份' : '先勾選要刪除的備份'
  }
  function paint() {
    sure = false
    list.textContent = ''
    rows = pastList(store).map(b => {
      const li = document.createElement('li'), row = document.createElement('label'), box = document.createElement('input'), text = document.createElement('span')
      box.type = 'checkbox'; box.onchange = () => { sure = false; say.textContent = ''; label() }
      text.textContent = rowText(b)
      row.append(box, text); li.append(row); list.append(li)
      return { ...b, box }
    })
    label()
  }
  del.onclick = () => {
    const picks = picked()
    if (!picks.length) return
    if (!sure) { sure = true; return label() }
    try { pastDrop(store, picks); say.textContent = '已刪除 ' + picks.length + ' 份舊備份。' } catch { say.textContent = '沒有刪成功，請再試一次。' }
    paint(); onChange()
  }
  paint()
  return { paint() { say.textContent = ''; paint() }, get count() { return rows.length } }
}
