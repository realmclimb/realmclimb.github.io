// v0.20 新技能的動作與特效接點。時間全部由資料表算，這裡只寫「要什麼動作、特效掛在哪個提示點」。
// 動作線照 clip 的名字交檔；還沒交之前用 fb（現有動作）頂著，規則不受影響。
// 用法（在 map 目錄）：node dev/game/skill_motion.mjs，重寫 dev/docs/skills020/動作特效接點.md（skill_motion.test.mjs 逐字比對）
import { writeFileSync, mkdirSync } from 'node:fs'
import * as R from './skill_rules.mjs'

export const DOC = new URL('../docs/skills020/動作特效接點.md', import.meta.url)

// 提示點：規則走到這裡會呼叫 W.cue(名稱, 施放中的技能, 資料)
export const CUES = {
  start: '起手第一格', full: '蓄滿、拉滿弓', counter: '格擋結束、開始反砍（資料＝擋下的傷害）', up: '離地，地面攻擊開始打不到', down: '落地', blink: '瞬移完成（資料＝原本的位置）',
  swing: '每一段的命中格（資料＝第幾段，從 0 起算）', shot: '箭、劍氣離手（資料＝飛行物，每格讀它的位置）', mark: '落點決定（資料＝中心與半徑，用來畫地面標記）', chain: '閃電路徑（資料＝依序打到的野獸）',
  land: '落點上每一波的命中格', end: '收招結束，回到戰鬥站姿',
}

// move：身體怎麼動｜feet：腳與位移｜fx：特效，寫明掛哪個提示點｜fb：現有動作暫代
export const MOTION = {
  gsSweep: { clip: 'GS_SWEEP', fb: 'MH_SPIN', move: '雙手把劍拉到身體右後方，腰先轉、劍後到，水平掃一整圈；劍高在腰與胸之間。', feet: '左腳為軸、右腳跟著轉一圈，原地不位移。', fx: 'swing：腰高的水平圓弧刀光，半徑 3.2 m；外圈塵土往外推。' },
  gsCrag: { clip: 'GS_CRAG', fb: 'MH_HV', move: '雙手舉劍過頭、停約 0.1 秒看得到重量，垂直劈到地面；命中後劍尖壓在地上再抬起。', feet: '左腳跨前一步踩實才劈，命中格兩腳都著地。', fx: 'swing：前方 5 m 直線裂地、碎石依序隆起，畫面震動最強的一招。' },
  gsLunge: { clip: 'GS_LUNGE', fb: 'MH_THRUST', move: '雙手收劍到右腰，上身壓低，整個人跟著劍尖往前刺直；命中格手臂伸直。', feet: '後腳蹬地後前進 7 m（位移由程式帶，動作檔留在原地），命中格前腳踩實煞住。', fx: 'start：腳下蹬地塵；start 到 swing：劍尖拖出直線流光；swing：正前方刺破的氣圈。' },
  gsGuard: { clip: 'GS_GUARD', fb: 'MH_BLOCK', move: '0.12 秒內把劍橫到胸前、左手扶劍身，穩定停住；0.8 秒後順勢往右帶開，反手橫砍一刀。', feet: '兩腳前後站穩、重心放低；反砍時前腳小半步，不位移。', fx: 'start：劍身前方薄光盾；每次擋下（guardHit 回 true）：火花與劍身亮度加一級；counter、swing：把累積的亮度放進橫砍刀光。', note: '格擋段要能停住循環呼吸，任何一格被中斷都要接得回受擊動作。' },
  gsSever: { clip: 'GS_SEVER', fb: 'MH_REAP', move: '劍收到左後方，整個人壓低，雙手水平拉一刀到右側；速度集中在命中前後 0.1 秒。', feet: '右腳往前踏一大步踩實，不滑步。', fx: 'swing：細長的水平斬線，前方 6 m、左右各約 69°；命中點有切開的亮縫。' },
  gsWave: { clip: 'GS_WAVE', fb: 'MH_HV', move: '劍舉到右肩後方蓄力 1 秒，身體慢慢轉緊、劍身微微抖動；蓄滿後大幅斜劈，把劍氣甩出去。', feet: '蓄力時兩腳不動，出手時左腳往前踏。', fx: 'start 到 full：光往劍身收攏；full：劍身亮一下提示蓄滿；shot：巨大劍氣，判定半徑 1.3 m、飛 9 m、每秒 24 m。', note: '蓄力段會被打斷，前 1 秒任何一格都要接得回受擊動作。' },
  gsSky: { clip: 'GS_SKY', fb: 'MH_JUDGE', move: '雙手把劍舉直指天、停一下，再往前下方斬落，視線跟著落點。', feet: '原地，舉劍時踮起、斬落時踩實。', fx: 'start：天空聚光；mark：落點地面圓形標記，半徑 4 m；land：綠白色光劍從天插下，衝擊環。' },
  twCross: { clip: 'TW_CROSS', fb: 'MH_A1', move: '右刀由右上往左下、左刀由左上往右下，兩刀交叉成十字；第二刀接在第一刀收勢上，中間不停。', feet: '第一刀左腳踏前，第二刀右腳跟上；都是原地小步，程式不帶位移。', fx: 'swing 0、1：各一道斜刀光，第二道和第一道交成紅色十字。' },
  twFlow: { clip: 'TW_FLOW', fb: 'MH_STEP', move: '身體壓低往前滑，雙刀拖在身體兩側往後，命中格同時往外帶開。', feet: '前腳貼地滑行 4 m（位移由程式帶），結束時前腳踩實、後腳收回。', fx: 'start 到 swing：身後桃紅人形殘影；swing：路徑兩側各一道低刀光。', note: '會穿過小型野獸，動作不要有撞擊停頓。' },
  twWhirl: { clip: 'TW_WHIRL', fb: 'MH_SPIN', move: '蹬地後身體抽直、雙刀張開，在空中轉約兩圈；落地屈膝。', feet: '最高約 0.9 m；離地與落地要和提示點 up、down 同一格（高度由程式帶，動作檔留在原地）。', fx: 'up：腳下氣旋；swing 0～3：每次一圈紫金刀光，往上螺旋；down：落地塵。', note: '空中那段地面攻擊打不到，畫面上腳要明顯離地。' },
  twSunder: { clip: 'TW_SUNDER', fb: 'MH_A3', move: '雙刀先插入再往兩側撕開，像把護甲扯開；重點在往外撕的那一下。', feet: '左腳踏前踩實，不位移。', fx: 'swing：橘色裂紋沿命中點撕開；目標身上掛破甲標記 5 秒，重複命中只重新計時，不要疊第二個。' },
  twFlurry: { clip: 'TW_FLURRY', fb: 'MH_A2', move: '左右手輪流連斬六刀，肩膀帶動、手腕不甩；前五刀小而快，第六刀雙刀一起往下重斬。', feet: '原地小碎步換重心，程式不帶位移；第六刀踩實。', fx: 'swing 0～4：短紫色刀光，左右交替；swing 5：金色大刀光，用暴擊等級的停頓與震動。', note: '可以翻滾取消，每一刀之間都要接得上翻滾起手。' },
  twBack: { clip: 'TW_BACK', fb: 'MH_THRUST', move: '身體前傾消失，在目標背後出現時已經蹲低、雙刀反握；起身同時往前刺入。', feet: '瞬移由程式帶；出現那一格兩腳就要踩在地上。', fx: 'start：原地暗影收縮；blink：原位置與背後各一團暗影，中間一道細線；swing：背擊時金色加亮，正面命中用普通刀光。' },
  bowQuick: { clip: 'BO_QUICK', fb: 'Throw', move: '站穩側身，短拉弦放第一箭，手直接回箭袋搭第二箭再放；肩膀不垮。', feet: '兩腳前後站定，不位移。', fx: 'shot（兩次）：銀白短流線；弓弦彈回的細光。' },
  bowCharge: { clip: 'BO_CHARGE', fb: 'Throw', move: '抬弓、慢慢拉到臉頰旁停住（可以循環呼吸），放開時弦手往後彈、弓往前送。', feet: '拉弓時可以慢慢走（速度 45%），所以下半身要能和走路動作分開播；放箭那一格站定。', fx: 'start 前（按住時）：光點往箭頭收攏；full：箭頭亮起提示拉滿；shot：琥珀色流光，拉越滿越亮。', note: '分三段交：抬弓、拉滿循環、放箭。長度欄是拉滿 1.2 秒再放的總長。' },
  bowPierce: { clip: 'BO_PIERCE', fb: 'Throw', move: '重拉弦，上身略往後仰、背肌繃緊，放箭時整個人往前頂一下。', feet: '後腳踩深、前腳腳尖朝目標，不位移。', fx: 'start 到 swing：箭頭冷藍聚光；shot：筆直的細長氣流；命中時橘色金屬碎火花。' },
  bowHop: { clip: 'BO_HOP', fb: 'MH_BACK', move: '前腳蹬地往後躍起，身體在空中側轉、拉弦放箭，落地屈膝。', feet: '往後 5 m（位移由程式帶）；離地高度約 0.6 m，落地兩腳先後著地不滑。', fx: 'start：蹬地處綠色風旋與落葉；shot：綠色流光。' },
  bowRain: { clip: 'BO_RAIN', fb: 'Throw', move: '弓舉向天空 60 度以上，拉滿後往上放箭，視線跟著箭再轉回落點。', feet: '兩腳站寬，不位移。', fx: 'swing：一束箭往天上飛；mark：落點金色圓圈，半徑 4 m；land（六次）：箭落地、小塵土，箭插在地上 1 秒後淡掉。' },
  bowTriple: { clip: 'BO_TRIPLE', fb: 'Throw', move: '一次夾三支箭，弓身略斜，快速連放三下；弦手每次只退一點點。', feet: '站定，不位移。', fx: 'shot（三次）：青藍流線，三條略為分開再收向目標。' },
  bowBind: { clip: 'BO_BIND', fb: 'Throw', move: '箭頭往下壓，瞄準目標腳下的影子放箭；放完弓往下帶。', feet: '前膝微彎，不位移。', fx: 'shot：紫色暗影流光；命中：影子伸出鎖鏈纏住腳，持續到定身結束（一般 2 秒、菁英 1 秒）。' },
  bowEagle: { clip: 'BO_EAGLE', fb: 'Throw', move: '側身拉到極滿、停住約 0.3 秒，放箭時弓臂大幅前送、弦手往後甩開。', feet: '兩腳踩深，放箭時後腳跟離地。', fx: 'start 到 swing：金光聚成鷹形；shot：巨鷹展翅包住箭往前飛，判定半徑 1.1 m、飛 30 m。' },
  iceSpear: { clip: 'ST_ICE', fb: 'Spellcast_Shoot', move: '杖頭往後收，手前凝出冰槍，再往前直刺送出。', feet: '前腳踏出半步踩實，不位移。', fx: 'start 到 swing：冰晶在杖頭前長成槍；shot：冰霧拖尾；命中：碎冰，目標腳下霜氣 3 秒。' },
  thunder: { clip: 'ST_THUNDER', fb: 'Spellcast_Raise', move: '杖高舉過頭，停一下，再往目標方向重重點下。', feet: '站定，點下時重心往前。', fx: 'start：杖頭電弧；mark：目標腳下電光；land：粗閃電從天劈下，地上殘留小電弧。' },
  nova: { clip: 'ST_NOVA', fb: 'Spellcast_Raise', move: '雙手握杖往身前地面一頓，上身往外一震。', feet: '兩腳站寬，頓地那一格膝蓋下沉。', fx: 'swing：紫白球狀震波由身體往外擴到 4.8 m，地面碎石被推開。' },
  frostBloom: { clip: 'ST_BLOOM', fb: 'Spellcast_Raise', move: '杖尾點地、空手往上托起，像把冰從地裡拉出來。', feet: '站定，托起時腳跟微離地。', fx: 'mark：地面霜紋，半徑 4 m；land：冰蓮由中心往外綻開再碎掉；範圍內目標腳下霜氣 4 秒。' },
  chainBolt: { clip: 'ST_CHAIN', fb: 'Spellcast_Shoot', move: '杖橫在身前聚電，往前一甩放出閃電，手腕收住。', feet: '前腳踏半步，不位移。', fx: 'start：杖頭紫電聚集；chain：照順序在野獸之間連線，每跳間隔約 0.05 秒、越後面越細。' },
  meteor: { clip: 'ST_METEOR', fb: 'Spellcast_Raise', move: '雙手舉杖向天，身體後仰蓄勢，最後整個人往前壓、杖指落點。', feet: '蓄勢時站定，指向落點時前腳踏實。', fx: 'start：杖頭火星往上飛；mark：落點暗紅圓圈，半徑 4.5 m，提示 0.5 秒後落下；land：隕石砸落、火環與碎石，畫面震動強。' },
}

// 命中時間、長度、位移等數字從資料表算（攻速 1）
export function timesOf(id) {
  const S = R.NEW[id], hold = S.hold?.full || 0, total = S.shape.t === 'spot' ? 1 : S.n
  return {
    length: S.cast + hold, hits: Array.from({ length: total }, (_, i) => +(hold + S.at + i * (S.gap || 0)).toFixed(3)),
    lands: S.shape.t === 'spot' ? Array.from({ length: S.n }, (_, i) => +(hold + S.at + (S.delay || 0) + i * (S.gap || 0)).toFixed(3)) : [],
  }
}
const f2 = x => x.toFixed(2), frame = t => Math.round(t * 60)
function marks(id) {
  const S = R.NEW[id], T = timesOf(id), out = []
  if (S.guard) out.push('0～' + f2(S.guard.win) + ' 格擋（固定，不隨攻速）')
  if (S.charge) out.push('0～' + f2(S.charge) + ' 蓄力（固定，不隨攻速）')
  if (S.hold) out.push('按住拉弓，' + f2(S.hold.min) + '～' + f2(S.hold.full) + ' 拉滿，最久 ' + f2(S.hold.max))
  if (S.safe) out.push(f2(S.safe[0]) + '～' + f2(S.safe[1]) + ' 無敵')
  if (S.air) out.push('離地 ' + f2(S.air[0]) + '、落地 ' + f2(S.air[1]))
  if (S.blink) out.push('瞬移 ' + f2(S.blink.at))
  if (S.move) out.push('位移 ' + Math.abs(S.move.dist) + ' m' + (S.move.dist < 0 ? '（往後）' : '') + '，0～' + f2(S.move.until ?? S.at))
  if (T.lands.length && (S.delay || S.n > 1)) out.push('落點命中 ' + T.lands.map(f2).join('、'))
  return out.join('；') || '—'
}
const HAND = { gs: '雙手握同一把', tw: '左右各一把', bo: '左手弓、右手弦', st: '右手持杖，左手可放開' }
export function doc() {
  const row = r => '| ' + r.join(' | ') + ' |', out = ['# v0.20 新技能：動作與特效接點', '', '由 `dev/game/skill_motion.mjs` 自動產生，請勿手改；秒數改資料表 `skills020.mjs` 後重跑。', '',
    '## 動作檔怎麼交', '',
    '- 檔名照「動作名」，男女各一份。30 格或 60 格都可以，**第 0 秒＝按下技能那一格**，動作檔的秒數就是戰鬥秒數（攻速 1），不用另外標命中比例。',
    '- 命中秒數是判定那一格：刀刃要剛好掃到正前方。誤差不超過 1 格（60 格／秒）。',
    '- 長度＝不能移動的時間。長度之後可以再留 0.2 秒收勢，讓程式淡入戰鬥站姿。',
    '- 位移、升空高度、瞬移都由程式帶，動作檔的骨盆水平位置留在原地。腳步要配合位移，不能滑步。',
    '- 攻速最快約 1.4 倍，整段會等比例加快；標「固定」的蓄力、格擋不變。程式用 `clipTime(c)` 換算，播放端直接拿來設定動作時間。',
    '- 任何一格都可能被打斷，不能有接不回受擊動作的姿勢。', '- 「暫代」是現有動作，新動作交來前先用它。', '',
    '## 提示點（特效、音效共用）', '', row(['名稱', '時機']), '|---|---|', ...Object.entries(CUES).map(([k, v]) => row(['`' + k + '`', v])), '',
    '- 命中火花不掛提示點，由每次命中（W.hit）觸發，才會落在真的打到的位置。', '- 被打斷時呼叫端會拿到 `interrupt(c)`：還沒放出去的特效要收掉，已離手的箭、劍氣、落點照樣播完。', '']
  for (const wp of ['gs', 'tw', 'bo', 'st']) {
    const ids = R.IDS.filter(id => R.NEW[id].wp === wp && MOTION[id])
    if (!ids.length) continue
    out.push('## ' + R.WEAPON[wp] + '（' + HAND[wp] + '）', '', row(['技能', '動作名', '暫代', '長度', '命中秒數（60 格／秒的第幾格）', '其他時間點']), '|---|---|---|---:|---|---|',
      ...ids.map(id => { const T = timesOf(id); return row([R.NEW[id].name, '`' + MOTION[id].clip + '`', '`' + MOTION[id].fb + '`', f2(T.length), T.hits.map(t => f2(t) + '（' + frame(t) + '）').join('、'), marks(id)]) }), '')
    for (const id of ids) { const M = MOTION[id]; out.push('### ' + R.NEW[id].name, '', '- **動作**：' + M.move, '- **腳步**：' + M.feet, '- **特效**：' + M.fx, ...(M.note ? ['- **注意**：' + M.note] : []), '') }
  }
  out.push('秒數裡「長度、命中」都是代理提的初值；動作線做不自然時可以提新秒數，改資料表即可，命中格與判定會一起跟著變。', '')
  return out.join('\n')
}
if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) {
  mkdirSync(new URL('.', DOC), { recursive: true })
  writeFileSync(DOC, doc())
}
