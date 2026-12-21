import { applyMobs } from './stats_v2_table.mjs'

// 試玩只在本頁持有角色副本。數值是套完全域倍率後的實際值。
// 12-21 ?stats=v2（新數值系統，預定 0.17）也走同一套隔離：單人、不連線、不存檔，正式角色不會多出試驗期間的天賦球。
const variants = {
  lynxA: { hp: 3300, dmg: 15 },
  lynxB: { hp: 4144, dmg: 22 },
}

export function selection(location) {
  const q = new URLSearchParams(location.search)
  const ids = new Set(q.getAll('bal').flatMap(s => s.split(',').map(t => t.trim())))
  const a = ids.has('lynxA'), b = ids.has('lynxB'), pot2 = ids.has('pot2'), statsV2 = q.get('stats') === 'v2'
  if (!a && !b && !pot2 && !statsV2) return null
  if (q.get('mp') === '1') return { disabled: '多人模式・已停用試玩數值・正常存檔' }
  if (/[?#&](code|error|error_code|access_token)=/.test(location.href))
    return { disabled: '帳號回跳・已停用試玩數值・正常存檔' }

  const id = a === b ? null : a ? 'lynxA' : 'lynxB'
  const lynx = variants[id]
  const labels = []
  if (statsV2) labels.push('新數值系統 v2' + (q.get('senba') === 'learn' ? '・千羽迴信直接學會' : ''))
  if (lynx) labels.push('夜鉤猞 ' + id.slice(-1) + ' ' + lynx.hp + ' 血／' + lynx.dmg + ' 攻')
  if (a && b) labels.push('A、B 衝突，維持原值')
  if (pot2) labels.push('補藥×2')
  return {
    pot2,
    statsV2,
    // 〈千羽迴信〉測試開關：?stats=v2&senba=learn 在這次試玩直接學會（隔離副本，不影響正式存檔）
    senbaLearn: statsV2 && q.get('senba') === 'learn',
    label: labels.join('・'),
    apply(mobs) {
      if (statsV2) applyMobs(mobs)
      if (lynx) Object.assign(mobs.lynx, lynx)
    },
  }
}

// 只複製遊戲資料，不觸碰登入憑證。讀寫均不轉送，其他分頁後續進度也不會混入。
function snapshot(page) {
  const data = new Map()
  try {
    const src = page.localStorage
    for (let i = 0; i < src.length; i++) {
      const k = src.key(i)
      if (k && (k.startsWith('rc') || k === 'mp_pos')) data.set(k, src.getItem(k))
    }
  } catch {
    // 禁用瀏覽器儲存時使用全新試玩角色，不沿用不完整副本。
    data.clear()
  }
  return {
    get length() { return data.size },
    key(i) { return Array.from(data.keys())[i] ?? null },
    getItem(k) { return data.get(String(k)) ?? null },
    setItem(k, v) { data.set(String(k), String(v)) },
    removeItem(k) { data.delete(String(k)) },
    clear() { data.clear() },
  }
}

export function startTrial(page) {
  const plan = selection(page.location)
  if (!plan) return null
  const badge = page.document.createElement('div')
  badge.id = 'balanceTrial'
  badge.style.cssText = 'position:fixed;right:62px;bottom:15px;z-index:150;pointer-events:none;color:#ffe5a7;background:#181921ed;border:1px solid #ba9a63;border-radius:6px;padding:5px 10px;text-align:right;font:600 clamp(11px,0.9vw,13px)/1.5 sans-serif;white-space:pre-line'
  badge.textContent = plan.disabled || '試玩數值：' + plan.label + '\n單人試玩・不連線・不存檔'
  page.document.body.append(badge)
  if (plan.disabled) return null
  // 早於遊戲、背包及設定初始化。若隔離失敗就讓啟動流程報錯，不能退回寫正式檔。
  Object.defineProperty(page, 'localStorage', { value: snapshot(page), configurable: true })
  Object.defineProperty(page, 'RC_BAL_TRIAL', { value: true })
  if (plan.statsV2) Object.defineProperty(page, 'RC_STATS_V2', { value: true })
  if (plan.senbaLearn) Object.defineProperty(page, 'RC_SENBA_LEARN', { value: true })
  return plan
}
