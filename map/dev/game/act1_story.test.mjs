// 12-22 劇情修補的守門測試：奧倫不在場、沼背獸獎勵、證據鏈、閒聊不倒退、目標文字、教學卡長度、結尾卡。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createQuestEngine } from './quest.mjs'
import { soloOf } from './act1_cast.mjs'
const text = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const read = (f) => JSON.parse(text(f))
const HTML = text('../../index.html')
const act1 = read('./quests_act1.json'), act2 = read('./quests_act2.json')

test('失蹤的奧倫不站在城裡，也沒有任務、支線、委託、閒聊指向他', () => {
  const npcs = HTML.slice(HTML.indexOf('const NPCS=['), HTML.indexOf('];', HTML.indexOf('const NPCS=[')))
  assert.ok(npcs.includes("'sid'") && !/['"]oren['"]/.test(npcs))
  assert.equal(read('./npc_talk.json').oren, undefined)
  for (const f of ['./quests_act1.json', './quests_act2.json', './side_quests.json', './bounty_board.json', './bounty_act2.json'])
    for (const [id, t] of Object.entries(read(f).targets ?? {})) assert.ok(id !== 'oren' && t.name !== '奧倫' && t.npc !== 'oren', f)
  // 任務裡只能「提到」他，不能要玩家去找他說話
  for (const q of [...Object.values(act1.quests), ...Object.values(act2.quests)]) for (const s of q.steps) assert.doesNotMatch(s.text, /奧倫/)
})

// 主線必打的怪：首殺經驗＋任務經驗，不接支線、委託，也不多打
const DEMO_EXP = 2.625, DEMO_KILL = 1.25
const FOES = { boar: ['boar', 3, 0], wolf: ['wolf', 4, 0], lynx: ['tiger', 5, 1], marsh: ['croc', 9, 1] }
async function mainOnlyLevels() {
  const C = await import('./stats_v2.mjs')
  let lv = 1, exp = 0
  const give = (n) => { exp += Math.round(n); while (exp >= Math.round(C.expNeed(lv) * DEMO_EXP)) exp -= Math.round(C.expNeed(lv++) * DEMO_EXP) }
  const rows = []
  for (const [id, q] of [...Object.entries(act1.quests), ...Object.entries(act2.quests)]) {
    const start = lv
    let boss = null
    for (const s of q.steps) if (s.on === 'kill') {
      const [t, ml, el] = FOES[s.id]
      boss = lv
      give(C.killExp(C.monStats(t, ml, !!el).exp, ml, lv, 0, !!el) * DEMO_KILL)
    }
    give(q.xp)
    rows.push([id, start, boss, lv])
  }
  return rows
}
test('沼背獸打贏有經驗、金幣、掉落與天賦球（菁英公式）；只做主線的等級表', async () => {
  const src = HTML.slice(HTML.indexOf('const GMON='), HTML.indexOf(';', HTML.indexOf('const GMON=')))
  const GMON = Function(src + ';return GMON')()
  assert.deepEqual(GMON.marsh, ['croc', 1])
  const C = await import('./stats_v2.mjs'), { rollKill, SPECIES } = await import('./loot.mjs')
  assert.equal(SPECIES.marsh, 'croc')
  assert.equal(C.killExp(C.monStats('croc', 9, true).exp, 9, 6, 0, true) * DEMO_KILL, 2685)
  const lo = rollKill('marsh', 9, 1, 1, () => 0), hi = rollKill('marsh', 9, 1, 1, () => 0.9999)
  assert.deepEqual([lo.gold, hi.gold], [99, 238])
  assert.deepEqual(lo.items.map((i) => i[0]).sort(), ['meat', 'pelt_croc'])
  // [任務, 接取時等級, 必打的怪出現時等級, 完成後等級]
  const rows = await mainOnlyLevels()
  assert.deepEqual(rows, [
    ['01', 1, 1, 1], ['02', 1, 1, 2], ['03', 2, null, 3], ['04', 3, 3, 4],
    ['05', 4, null, 4], ['06', 4, null, 5], ['07', 5, null, 6], ['08', 6, null, 6], ['09', 6, 6, 7],
  ])
})

test('教學卡：打架時只講攻擊，技能、代價各在用得上的時候講，單張最多 8 秒', () => {
  const src = text('./tutorial.mjs')
  const duration = Function('return ' + /const duration = (\{[^}]+\})/.exec(src)[1])()
  for (const [id, s] of Object.entries(duration)) assert.ok(s <= 8, id + ' ' + s + ' 秒')
  assert.doesNotMatch(src, /unlock\('combat', 'skills', 'risk'\)/)
  // 製作人 12-22 16:30：前三個任務不補格擋、翻滾教學。主線不要求、也不跳專門的練習卡
  assert.doesNotMatch(src + JSON.stringify(act1) + HTML, /guardDrill|case 'guard'/)
  for (const q of Object.values(act1.quests)) for (const s of q.steps) {
    assert.ok(['interact', 'kill', 'learn', 'talk', 'enter', 'choice'].includes(s.on), s.on)
    assert.doesNotMatch(s.text, /格擋|翻滾|舉盾|閃避/)
  }
})

test('任務目標像人在說話：不用公文動詞，也不超過一眼讀得完的長度', () => {
  for (const [id, q] of [...Object.entries(act1.quests), ...Object.entries(act2.quests)])
    for (const s of q.steps) {
      assert.doesNotMatch(s.text, /查閱|取回|確認|讀取|領取|比對|對質|封存|互動|資料|調查|擊敗|擊退|求援信/, id + ' ' + s.text)
      assert.ok([...s.text].length <= 27, id + ' ' + s.text)
    }
})

test('第二幕證據鏈：每一樣證據都有來處，也都用得上', () => {
  const step = (q, n) => act2.quests[q].steps[n]
  const say = (q, n) => step(q, n).lines.join('')
  // 1 船板認得出是奧倫那條船
  assert.match(say('07', 4), /渡七/)
  assert.match(say('08', 0), /渡七號，船夫奧倫/)
  // 2 比對用的郵務紀錄，伊蓮當面交給玩家；官方那份的內容要到現場才看到
  assert.match(say('07', 5), /這行我抄給你/)
  assert.doesNotMatch(say('07', 5), /棄船逃離/)
  // 3 拓片先拓好才被搶走，找回來的就是那兩張
  assert.match(say('08', 1), /拓下來.*一把抓走/)
  assert.match(say('08', 3), /拓片和抄本/)
  // 4 燈芯、繩結在對質時擺上桌；指控不預設玩家撬了箱子
  assert.match(say('08', 4), /燈芯.*船纜/)
  assert.doesNotMatch(say('08', 4), /撬封箱/)
  // 5 扣子是夥計掉的，不是卡斯帕自己外套上那顆
  assert.match(say('08', 4), /撿起.*扣子.*夥計/)
  // 拓片是玩家自己拓的，不再叫「真本」
  assert.doesNotMatch(JSON.stringify(act2) + HTML, /真本/)
})

test('第一幕結尾卡：查到什麼、下一步去哪，照選擇換句，不出現技術詞', async () => {
  const { cardOf } = await import('./act_end.mjs')
  const flat = (c) => [c.act, c.title, ...c.known, c.unknown, c.next, c.rest].join('')
  const clear = flat(cardOf({ flags: { reply: 'clear' } })), partial = flat(cardOf({ flags: { reply: 'partial' } })), none = flat(cardOf())
  assert.match(clear, /主爐要換零件」/)
  assert.match(partial, /只看清半句/)
  for (const t of [clear, partial, none]) {
    assert.match(t, /薩洛坡頂/) // 主線 05 第一步的地點
    assert.doesNotMatch(t, /[A-Za-z0-9]|主線|任務|存檔|載入|版本|系統|undefined/)
  }
  assert.match(act2.quests['05'].steps[0].text, /薩洛坡頂/)
  assert.match(HTML, /id==='act1Complete'\)\{QLYNX=false;.*actEnd\(e\.flags\)/)
})

test('沒打過野豬的舊角色，蓋文不會誇他趕跑野豬；打過的才誇', () => {
  const at = (flags) => {
    const m = new Map([['k', JSON.stringify({ version: 1, quest: '01', step: 1, count: 0, flags, completed: [], rev: 2, pos: '01.4' })]])
    const q = createQuestEngine(act1, { key: 'k', storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } })
    assert.ok(q.talk('gavin'))
    return q.view().dialog.lines
  }
  assert.match(at({ letter: 'keep' })[0], /剛才鬧得挺兇/)
  assert.doesNotMatch(at({ letter: 'keep' }).join(''), /野豬/)
  assert.match(at({ roadClear: true })[0], /野豬是你趕跑的/)
  // 真的打過就會留下這個旗標
  const q = createQuestEngine(act1, { key: 'n' })
  q.interact('letter'); q.confirm(); q.kill('boar')
  assert.equal(q.view().flags.roadClear, true)
})

test('先打倒灰狼再看腳印：改說事後的話，不用再打一次，讀檔後也一樣', () => {
  const m = new Map([['k', JSON.stringify({ version: 1, quest: '02', step: 1, count: 0, flags: {}, completed: ['01'] })]])
  const st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }
  const load = () => createQuestEngine(act1, { key: 'k', storage: st })
  let q = load()
  assert.equal(soloOf(q.view()), 'q-wolf')
  assert.equal(q.kill('wolf'), false)
  assert.ok(q.early('wolf'))
  assert.equal(q.early('wolf'), false)
  q = load()
  assert.equal(soloOf(q.view()), null, '不再放第二隻')
  assert.ok(q.interact('S5'))
  assert.match(q.view().dialog.lines[1], /先動手了/)
  assert.ok(q.confirm())
  assert.equal(q.view().step, 3)
  assert.equal(q.view().marker.on, 'enter')
  // 沒有先打倒的照原本走
  m.set('k', JSON.stringify({ version: 1, quest: '02', step: 1, count: 0, flags: {}, completed: ['01'] }))
  q = load()
  assert.ok(q.interact('S5'))
  assert.match(q.view().dialog.lines[1], /有東西在動/)
  assert.ok(q.confirm())
  assert.equal(q.view().marker.on, 'kill')
})

test('守燈與救人：交件、第二幕開頭、求援信、結尾卡說法一致', () => {
  const S = (d, q, n) => d.quests[q].steps[n].variant
  assert.match(S(act1, '04', 6).line, /燈盤/)
  for (const t of [S(act2, '05', 1)?.line ?? JSON.stringify(act2.quests['05']), S(act2, '09', 0).line]) assert.match(t, /燈盤/)
  assert.doesNotMatch(JSON.stringify([act1, act2]), /一字不漏|抄到半句|回光我全抄/)
  // 選完先演完，再放出夜鉤猞（演出本身在 act1_leave.test.mjs 逐格驗）
  assert.match(HTML, /id==='lynxFight'&&!e\.after\)branchStart/)
})

test('夜鉤猞戰倒下：在岬下的安全點重生，離牠出沒處 45 公尺以上，其他時候照舊回西門', () => {
  const spot = /__reviveSpot=\(\)=>.*?target==='lynxArea'\?\{x:(\d+),y:(\d+),look:\[(\d+),(\d+)\]/.exec(HTML)
  assert.ok(spot)
  const [x, y, a, b] = spot.slice(1).map(Number), t = act1.targets.lynxArea
  assert.deepEqual([a, b], [t.x, t.y])
  assert.ok(Math.hypot(x - a, y - b) > 45)
  assert.match(HTML, /CB\.reviveSpot=window\.__reviveSpot\?\.\(\)\|\|null/)
})

test('舊存檔見過的人用熟人招呼；新角色照常自我介紹；蓋文被斷木壓住的說法一致', () => {
  const run = (save) => {
    const m = new Map(save ? [['k', JSON.stringify(save)]] : [])
    return createQuestEngine(act1, { key: 'k', storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } })
  }
  const talk = (step, met) => {
    let q = run({ version: 1, quest: '01', step, count: 0, flags: {}, completed: [] }), seen = {}
    for (let n = 0; q.view().quest === '01' && n < 12; n++) {
      const v = q.view(), s = act1.quests['01'].steps[v.step]
      q[s.on](s.id ?? s.target)
      if (q.view().dialog) { seen[s.target] = q.view().dialog.lines.join(''); q.confirm(q.view().dialog.choices.length ? 0 : undefined) }
    }
    for (const [id, re] of [['gavin', /我叫蓋文/], ['elaine', /我是伊蓮/], ['lumi', /我是露米/]])
      if (seen[id]) assert.equal(re.test(seen[id]), !met.includes(id), step + ' ' + id)
    return seen
  }
  assert.equal(Object.keys(talk(0, [])).length, 5)
  talk(1, ['elaine'])
  talk(2, ['elaine', 'lumi'])
  talk(3, ['elaine', 'lumi', 'gavin'])
  talk(4, ['elaine', 'lumi', 'gavin'])
  assert.doesNotMatch(JSON.stringify(act1) + HTML, /掉下去了|蓋文被撞下|差一點就掉/)
  assert.match(JSON.stringify(act1.quests['04'].steps[3].lines), /壓在斷木下面/)
})

test('能力值沒配的提醒：第三次點燈前、5 點以上才跳，只出一次，不擋劇情', () => {
  assert.match(HTML, /function pointsHint\(\)\{if\(\(GROW\.pts\|\|0\)>=5\)/)
  assert.match(HTML, /id==='signalFlash'\)\{if\(e\.count<3\)pointsHint\(\)/)
  const src = text('./tutorial.mjs')
  assert.match(src, /rc:pointsHint', \(\) => unlock\('points'\)/)
  assert.match(src, /先把能力值配一配再上去/)
})

// 製作人 12-22 同意：郵管停了三十年（布洛克的師父打過郵筒、莫德婆婆小時候偷聽過都說得通），船夫失蹤是十三年前
test('年代前後一致：郵管停三十年、沉船那一夜十三年前，沒有三百年', () => {
  const all = JSON.stringify([act1, act2, read('./npc_talk.json'), read('./side_quests.json'), read('./hidden_quests.json'), read('./bounty_board.json')]) + HTML
  assert.doesNotMatch(all, /三百年|幾百年|百年前|世紀/)
  assert.match(JSON.stringify(act1.quests['01']), /郵管已經三十年沒送過信/)
  for (const m of all.matchAll(/.{0,12}([一二三四五六七八九十]+)年(前|沒)/g)) assert.ok(['十三', '三十'].includes(m[1]), m[0])
})

test('03 去找莫德婆婆：直線會撞到障礙物，菱形先指向走得通的路口', () => {
  const q = createQuestEngine(act1, { key: 'k', storage: { getItem: () => JSON.stringify({ version: 1, quest: '03', step: 1, count: 0, flags: {}, completed: ['01', '02'] }), setItem() {} } })
  assert.deepEqual(q.view().marker.via, [[548, 282], [530, 285]])
  const src = HTML.slice(HTML.indexOf('const QGO='), HTML.indexOf('function questTick('))
  // 牆：x 520～526、y 262～272（實走卡住的地方），只有繞南邊才通
  const make = new Function('P', 'qMk', `const walkTop=()=>0,blocked=(x,y)=>x>518&&x<530&&y>258&&y<279;${src};return qGuide`)
  const at = (x, y, t) => make({ X: x, Y: y, y: 0 }, { target: 'maud' })(513.4, 283.6, q.view().marker.via, t)
  assert.deepEqual(at(547, 244, 0), [530, 285], '走得到的最遠那個路口')
  assert.ok(at(548, 281, 0)[1] > 282, '到了路口就往下一個')
  assert.deepEqual(at(530, 284, 0), [513.4, 283.6])
  assert.match(HTML, /if\(qMk\.via\)\[x,y\]=qGuide/)
})
