// v0.20 技能視窗。這裡只管「看到什麼」：card() 把一招整理成要顯示的內容（純函式，skill_window020.test.mjs 逐項測），createSkillWindow() 畫出來。
// 學習、存檔、快捷列、施放都由呼叫端（combat.js）做，經 host 傳進來；接點列在 createSkillWindow 上面。
import * as R from './skill_rules.mjs'

const assetPath = p => (globalThis.rcVersioned ? globalThis.rcVersioned(p) : p)
// 兩張圖集：舊 27 格一排（ui/skills.png）、新 21 格 7×3（ui/skills020.jpg）
const OLD = ['cleave', 'dash', 'quake', 'flurry', 'pierce', 'kick', 'wall', 'blade', 'fire', 'heal', 'warcry', 'blink', 'missile', 'judge', 'reap',
  'bowQuick', 'bowCharge', 'bowPierce', 'bowRain', 'iceSpear', 'thunder', 'enFire', 'enIce', 'flameSlash', 'thunderThrust', 'guardLight', 'thousand_cranes']
const NEWER = ['gsSweep', 'gsCrag', 'gsLunge', 'gsGuard', 'gsSever', 'gsWave', 'gsSky', 'twCross', 'twFlow', 'twWhirl', 'twSunder', 'twFlurry', 'twBack',
  'bowHop', 'bowTriple', 'bowBind', 'bowEagle', 'nova', 'frostBloom', 'chainBolt', 'meteor']
export function iconOf(id) {
  let i = NEWER.indexOf(id)
  if (i >= 0) return { cls: 'a2', pos: ((i % 7) / 6) * 100 + '% ' + (Math.floor(i / 7) / 2) * 100 + '%' }
  i = OLD.indexOf(id)
  return i < 0 ? null : { cls: 'a1', pos: (i / (OLD.length - 1)) * 100 + '% 0' }
}
const art = (id, cls = '') => {
  const q = iconOf(id)
  return q ? `<i class="art ${q.cls} ${cls}${id==='gsSweep'?' sweepTone':''}" style="background-position:${q.pos}"></i>` : `<i class="art none ${cls}"></i>`
}

const n1 = x => String(+x.toFixed(1)), ROMAN = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ']
const EL = { fire: '火', ice: '冰', bolt: '雷' }
function reach(S) {
  const G = S.shape
  if (G.t === 'circle') return '周圍 ' + G.r + ' m'
  if (G.t === 'arc') return S.blink ? '瞬移 ' + S.blink.range + ' m' : '前方 ' + G.range + ' m'
  if (G.t === 'lane') return '直線 ' + G.len + ' m'
  if (G.t === 'path') return '突進 ' + S.move.dist + ' m'
  if (G.t === 'spot') return '落點 ' + G.dist + ' m 內・半徑 ' + G.r + ' m'
  return '射程 ' + G.range + ' m'
}
// 現有技能沿用正式版的說明，只有寫到倍率的兩招改成實際意思
const TIDY = { flurry: S => '向前連砍 ' + S.n + ' 刀，最後一刀最重。', warcry: S => S.dur + ' 秒內造成的傷害提高 ' + Math.round((S.mul - 1) * 100) + '%。' }

/* 一招要顯示的全部內容。s＝host.state()：
   g 成長（growView）｜stats 有效能力｜d 派生值｜gear 裝備｜hand 手上的武器｜cooldown(秒) 套用冷卻縮短
   old(id, 階) 現有技能的 { name, one 每段傷害, all 合計, n, heal, mp, cd, desc, S }｜slot(id) 在快捷列哪裡｜live(id) 這招能不能真的用｜on 開啟中的附魔｜readOnly 唯讀 */
export function card(id, s) {
  const N = R.NEW[id], info = R.infoOf(id), tier = R.tierOf(s.g, id), step = R.nextStep(s.g, id), ck = R.check(s.g, s.stats, id), show = Math.max(1, tier)
  const at = t => {
    if (!N) return s.old(id, t)
    const v = R.shown(id, t, s.d, s.gear)
    return { name: N.name, ...v, mp: N.mp, cd: R.cdOf(id, t), desc: R.describe(id) }
  }
  const now = at(show), next = tier && step ? at(step.tier) : null
  const conds = step && !(tier && !step.orb) ? [
    ...(tier ? [] : [{ k: 'lv', name: '等級', need: step.lv, have: s.g.lv }]),
    ...Object.entries(step.req).map(([k, need]) => ({ k, name: R.STAT[k], need, have: s.stats[k] ?? 0 })),
    ...(step.n ? [{ k: 'orb', name: step.orb === 'rare' ? '稀有天賦球' : '基礎天賦球', need: step.n, have: step.orb === 'rare' ? s.g.orbS[id] || 0 : s.g.orb, rare: step.orb === 'rare' }] : []),
  ].map(c => ({ ...c, ok: c.have >= c.need, short: Math.max(0, c.need - c.have) })) : []
  const live = s.live ? s.live(id) : true, need = R.lacks(id, s.hand)
  // 狀態：已學會｜條件都到了｜還差一些｜稀有技能連球都沒有（封印）
  const state = tier ? 'got' : ck.ok ? 'ready' : R.isRare(id) && !(s.g.orbS[id] > 0) ? 'sealed' : 'short'
  const verb = tier ? '升到第 ' + ROMAN[step?.tier || 0] + ' 階' : '學會'
  const stats = []
  if (now.all) stats.push({ k: 'dmg', name: '傷害', v: String(now.all), sub: now.n > 1 ? '每段 ' + now.one + '，共 ' + now.n + ' 段' : N?.hold ? '點放 ' + now.min + '，拉滿最高' : N?.back ? '正面 ' + now.all + '，背後 ' + now.back : N?.guard ? '擋下的傷害另加，最多 ' + N.guard.cap[show] : '', next: next ? String(next.all) : '' })
  if (now.heal) stats.push({ k: 'heal', name: '治療', v: String(now.heal), sub: '', next: next ? String(next.heal) : '' })
  const cd = s.cooldown(now.cd, now.S), cd2 = next ? s.cooldown(next.cd, next.S) : cd
  stats.push({ k: 'cd', name: '冷卻', v: n1(cd), unit: '秒', next: n1(cd2) !== n1(cd) ? n1(cd2) : '' }, { k: 'mp', name: '魔力', v: String(now.mp), unit: info.aid === 'ench' ? '／秒' : '', sub: now.S?.mpUp && s.g.lv < now.S.mpUp.lv ? 'Lv ' + now.S.mpUp.lv + ' 起 ' + now.S.mpUp.mp : '' })
  return {
    id, name: now.name, tier, max: info.noTier ? 1 : R.TIER.max, rare: R.isRare(id), state, need, live, conds, next, stats,
    desc: TIDY[id] ? TIDY[id](now.S) : now.desc,
    tags: [R.weaponOf(id) ? R.WEAPON[R.weaponOf(id)] : '不限武器', EL[info.el] ? EL[info.el] + '屬性' : '', N ? reach(N) : ''].filter(Boolean),
    // 三階各是多少：先看得到升上去值不值得
    ladder: info.noTier || (!now.all && !now.heal) ? [] : [1, 2, 3].map(t => { const q = at(t); return { t, v: q.all || q.heal, cd: n1(s.cooldown(q.cd, q.S)), on: t <= tier } }),
    slot: tier ? s.slot?.(id) || '' : '', on: s.on === id,
    action: !step ? (tier ? { kind: 'max', text: info.noTier ? '已學會' : '已達最高階' } : null) : {
      kind: live && ck.ok && !s.readOnly ? 'go' : 'no', text: !live ? '即將開放' : verb, orb: step.orb, n: step.n,
      why: !live ? '' : ck.lack.map(q => (q.k === 'orb' ? '缺' + (step.orb === 'rare' ? '「' + now.name + '」稀有天賦球' : '基礎天賦球') + ' ' + (q.need - q.have) + ' 顆' : q.k === 'lv' ? '還差 ' + (q.need - q.have) + ' 級' : R.STAT[q.k] + '還差 ' + (q.need - q.have))).join('、'),
    },
  }
}
// 開視窗時先選哪一招：能學的 → 能升階的 → 第一招
export const firstPick = cards => (cards.find(c => c.state === 'ready' && c.action?.kind === 'go') || cards.find(c => c.action?.kind === 'go') || cards[0])?.id || ''

// ============================== 畫面 ==============================
const orb = (kind, n) => `<span class="orb ${kind}"><i></i>${n}</span>`
const pips = c => `<span class="pips">${Array.from({ length: c.max }, (_, i) => `<i class="${i < c.tier ? 'on' : ''}"></i>`).join('')}</span>`
const STATE = { ready: '可以學了', sealed: '封印中' }
function node(c, sel) {
  const gap = c.conds.filter(q => !q.ok && q.k !== 'orb'), line = c.tier || c.unique ? '' : c.state === 'ready' ? (c.live ? STATE.ready : '即將開放') : c.state === 'sealed' ? STATE.sealed : gap.length ? (gap[0].k === 'lv' ? 'Lv ' + gap[0].need : gap[0].name + ' ' + gap[0].need) : '缺天賦球'
  return `<button type="button" class="nd ${c.state}${c.rare ? ' rare' : ''}${c.tier ? ' got' : ''}${sel ? ' sel' : ''}${c.need ? ' other' : ''}${c.on ? ' lit' : ''}" data-k="${c.id}" aria-pressed="${sel}" aria-label="${c.name}，${c.tier ? '第 ' + c.tier + ' 階' : line}">
<span class="fr">${art(c.id)}${c.state === 'sealed' ? '<b class="seal"></b>' : ''}${c.on ? '<em class="on">開啟中</em>' : ''}</span><strong>${c.name}</strong>${c.tier ? pips(c) : `<small>${line}</small>`}</button>`
}
function shelf(groups, cards, pick, rare) {
  const wide = groups.length > 1
  if (rare && groups.every(q => !q.rare.length)) return `<div class="cols one"><p class="none">${wide ? '這一類' : '這種武器'}目前沒有稀有技能</p></div>`
  return `<div class="cols${wide ? '' : ' one'}${!wide && groups[0].basic.length < 6 ? ' few' : ''}" style="--c:${groups.length}">${groups.map(q => {
    const ids = q[rare ? 'rare' : 'basic']
    return `<div class="col">${wide && !rare ? `<h4 class="el-${q.sub}">${q.name}</h4>` : ''}${ids.length ? `<div class="path">${ids.map(id => node(cards[id], id === pick)).join('')}</div>` : rare ? '<p class="none">尚無</p>' : ''}</div>`
  }).join('')}</div>`
}
function detail(c) {
  if (!c) return ''
  const bar = q => `<li class="${q.ok ? 'ok' : 'no'}${q.rare ? ' rare' : ''}"><span>${q.name}</span><i style="--p:${Math.min(1, q.have / q.need)}"></i><b>${Math.min(q.have, 999)}<small>／${q.need}</small></b><em>${q.ok ? '達成' : '差 ' + q.short}</em></li>`
  const A = c.action
  return `<div class="glow">${art(c.id)}</div>
<div class="top"><span class="fr${c.rare ? ' rare' : ''}${c.state === 'sealed' ? ' sealed' : ''}">${art(c.id)}</span><div><p class="kind ${c.rare ? 'rare' : ''}">${c.unique ? '獨特技能' : c.rare ? '稀有技能' : '基礎技能'}${c.tier ? '・第 ' + ROMAN[c.tier] + ' 階' : ''}</p><h3>${c.name}</h3><p class="tags">${c.tags.map(t => `<span>${t}</span>`).join('')}</p></div></div>
<p class="desc">${c.desc}</p>
<dl class="nums">${c.stats.map(q => `<div class="${q.k}"><dt>${q.name}</dt><dd><b>${q.v}</b>${q.unit ? `<small>${q.unit}</small>` : ''}${q.next ? `<span class="up">${q.next}</span>` : ''}</dd>${q.sub ? `<dd class="sub">${q.sub}</dd>` : ''}</div>`).join('')}</dl>
${c.ladder?.length ? `<ol class="lad">${c.ladder.map(q => `<li class="${q.on ? 'on' : ''}"><b>${ROMAN[q.t]}</b><span>${q.v}</span><small>${q.cd} 秒</small></li>`).join('')}</ol>` : ''}
${c.conds.length ? `<h4>${c.tier ? '升階需要' : '學習條件'}</h4><ul class="conds">${c.conds.map(bar).join('')}</ul>` : ''}
<div class="act">${c.need && c.tier ? `<p class="lack">${c.need}才能施放</p>` : ''}${A?.kind === 'max' ? `<p class="full">${A.text}</p>` : A ? `<button type="button" class="go" data-learn="${c.id}"${A.kind === 'go' ? '' : ' disabled'}>${A.text}${A.n ? orb(A.orb, '×' + A.n) : ''}</button>${A.why ? `<p class="why">${A.why}</p>` : ''}` : ''}${c.tier && c.live ? `<p class="tip">${c.slot ? '已放在' + c.slot : '按住圖示拖到快捷列，或點「放上快捷列」'}</p>${c.slot ? '' : `<button type="button" class="put" data-put="${c.id}">放上快捷列</button>`}` : ''}</div>`
}

// 兩張圖集先載好、解好，第一次打開視窗才不會一排黑圈。網址從樣式表讀，版本章只有一份
let warmed
export function warmArt(root, load = u => { const i = new Image(); i.src = u; return i.decode().then(() => i) }) {
  return (warmed ||= Promise.all(['a1', 'a2'].map(async c => {
    const e = document.createElement('i')
    e.className = 'art ' + c
    root.append(e)
    const u = getComputedStyle(e).backgroundImage.match(/url\("?([^")]+)/)?.[1]
    e.remove()
    if (!u) throw Error('樣式還沒到')
    return load(u)
  })).catch(() => { warmed = null; return null }))
}

/* host（呼叫端要給的）：
   state() 見 card()，另外可帶 extra：獨特頁籤的招式卡片、bar：{ now 現在設定哪一套, to 另一套 }
   learn(id) 學會或升一階｜drag(事件, id) 開始拖到快捷列｜put(id) 放上快捷列｜close() 關閉｜swapBar() 換設定另一套快捷列 */
export function createSkillWindow(root, host) {
  const tabs = [...R.TABS, {name:'獨特',subs:[]}]
  const unique = tab => tab === R.TABS.length
  let tab = 0, sub = 0, pick = ''
  if (!document.getElementById('skw20css')) {
    const l = document.createElement('link')
    l.id = 'skw20css'
    l.rel = 'stylesheet'
    l.href = new URL(assetPath('./skill_window.css?v=fa48a67560'), import.meta.url).href
    document.head.append(l)
  }
  root.classList.add('v20')
  function model() {
    const s = host.state(), pages = unique(tab) ? [{basic:[],rare:[]}] : R.pageOf(tab), groups = tab === 0 ? [pages[sub]] : pages, cards = {}
    for (const q of groups) for (const id of [...q.basic, ...q.rare]) cards[id] = card(id, s)
    const extra = unique(tab) ? s.extra || [] : []
    if (extra.length) {
      groups[0] = { ...groups[0], basic: extra.map(c => c.id) }
      for (const c of extra) cards[c.id] = c
    }
    return { s, pages, groups, cards }
  }
  const count = ids => { const g = host.state().g; return ids.filter(id => g.sk.includes(id)).length }
  function render() {
    const { s, pages, groups, cards } = model()
    if (!cards[pick]) pick = firstPick(Object.values(cards))
    const keep = root.querySelector('.shelves')?.scrollTop || 0, hot = document.activeElement?.closest?.('#skWin [data-k],#skWin [data-tab],#skWin [data-sub]')
    const focus = hot && ['k', 'tab', 'sub'].map(k => (k in hot.dataset ? `[data-${k}="${hot.dataset[k]}"]` : '')).join('')
    root.innerHTML = `<div class="hd"><strong>技能</strong>${unique(tab) ? '' : orb('basic', '基礎天賦球 ' + s.g.orb)}<button type="button" class="x" data-x>關閉</button></div>
<nav class="tb" role="tablist">${tabs.map((t, i) => `<button type="button" role="tab" aria-selected="${i === tab}" data-tab="${i}">${t.name}</button>`).join('')}</nav>
<div class="main"><section class="book">${tab === 0 ? `<nav class="sb">${pages.map((q, i) => { const all = [...q.basic, ...q.rare]; return `<button type="button" aria-pressed="${i === sub}" data-sub="${i}">${q.name}<small>${count(all)}／${all.length}</small></button>` }).join('')}</nav>` : ''}
<div class="shelves">${unique(tab) ? shelf(groups, cards, pick, false) : `<div class="shelf basic"><h3><span>基礎</span></h3>${shelf(groups, cards, pick, false)}</div>
<div class="shelf rare"><h3><span>稀有</span></h3>${shelf(groups, cards, pick, true)}</div>`}</div>
${s.bar ? `<div class="hand"><span>現在設定的是 <b>${s.bar.now}</b> 的快捷列</span><button type="button" data-hand>改設定${s.bar.to}</button></div>` : ''}</section>
<aside class="card${cards[pick]?.rare ? ' rare' : ''}">${detail(cards[pick])}</aside></div>`
    root.querySelector('.shelves').scrollTop = keep
    if (focus) root.querySelector(focus)?.focus({ preventScroll: true })
  }
  root.addEventListener('click', ev => {
    const b = ev.target.closest('button')
    if (!b || !root.classList.contains('v20')) return
    const D = b.dataset
    if ('x' in D) return host.close()
    if ('tab' in D) { tab = +D.tab; pick = '' } else if ('sub' in D) { sub = +D.sub; pick = '' } else if ('learn' in D) host.learn(D.learn)
    else if ('put' in D) host.put(D.put)
    else if ('hand' in D) host.swapBar()
    else if ('k' in D) pick = D.k
    else return
    render()
  })
  // 已學會的圖示按住拖到快捷列；只點一下就是選取
  root.addEventListener('pointerdown', ev => {
    const f = ev.target.closest('.nd.got .fr,.card .top .fr'), id = f?.closest('[data-k]')?.dataset.k || pick
    if (!f || ev.button !== 0) return
    const { cards } = model()
    if (cards[id]?.tier && cards[id].live) host.drag(ev, id)
  })
  return {
    render,
    // 打開時跳到手上武器那一格；指定招式就直接選它（任務教學用）
    open(id = '') {
      const s = host.state(), w = id ? R.subOf(id) : s.hand, at = R.TABS.map((t, i) => [i, t.subs.findIndex(q => q[0] === w)]).find(q => q[1] >= 0)
      if (s.extra?.some(c => c.id === id)) tab = R.TABS.length
      else if (at) { tab = at[0]; sub = at[0] === 0 ? at[1] : 0 } else if (s.hand === 'st') tab = 2
      pick = id
      render()
    },
    get pick() { return pick },
  }
}
