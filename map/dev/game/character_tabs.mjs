import {pieces} from './cosmetics.mjs'

// 共用同一個角色面板，稱號由另一個模組註冊。
const labels = {stats:'能力值',title:'稱號',cosmetic:'外觀'}
export function tabBar(active) {
  return '<nav class="charTabs" aria-label="角色">'+Object.entries(labels).map(([key,label])=>
    `<button data-page="${key}" aria-pressed="${active===key}">${label}</button>`).join('')+'</nav>'
}

const names = {end:'耐力',str:'力量',luk:'幸運',agi:'敏捷',acc:'命中',int:'智力'}
const icons = {
  head:'M3 24 24 9l21 15Q24 34 3 24ZM14 26l10-17 10 17M19 29q5 16 10 0',
  back:'M7 18h34v22H7ZM13 18Q24 -6 35 18M7 19l17 10 17-10M22 28v5h4v-5',
  waist:'M18 14V9a6 6 0 0 1 12 0v5M10 19l14-7 14 7ZM14 20l2 17h16l2-17M13 38h22M24 39v6M20 20l1 17m7-17-1 17'
}
export function wardrobe(inv) {
  if(!inv) return '<p>外觀載入中……</p>'
  const slots=inv.P.cosmetics
  return pieces.map(p=>{
    const own=inv.ownsCosmetic(p.id), on=own && slots[p.slot]===p.id
    return `<div class="wearRow" data-on="${on}">
      <svg viewBox="0 0 48 48" aria-hidden="true"><path d="${icons[p.slot]}"/></svg>
      <div><small>${p.label}　·　${own?(on?'已穿戴':'未穿戴'):'未取得'}</small><strong>${p.name}</strong>${own?'':`<small>完成隱藏任務〈${p.quest}〉</small>`}</div>
      <b>${Object.entries(p.stats).map(([k,n])=>names[k]+' +'+n).join('<br>')}</b>
      <button ${own?'':'disabled'} data-wear="${p.slot}" aria-label="${own?(on?'卸下':'穿戴'):'未取得'}${p.name}">${own?(on?'卸下':'穿戴'):'未取得'}</button>
    </div>`
  }).join('')+`<p role="status">${inv.cosmeticDemo?'示範模式可試穿全部外觀，試穿不寫入存檔。':'完成指定任務後可穿戴外觀，穿戴時套用能力加成。'}</p>`
}
