// 12-21 第二幕〈七燈舊渡〉主線 05～09 的場景狀態（純函式，可在 node 測試）與兩岸燈號輸入面板。
// 地圖（index.html）每 0.25 秒依任務進度呼叫 scene(view)，照結果擺放暫代人物、道具、個人暴雨、任務首領與配樂；
// 讀檔、重整都由同一份進度重建，不靠一次性事件，所以重登不會重播選擇或重發獎勵。
//
// 暫代 → 待建模（製作人 12-21 核准：只在預覽站，正式版要換掉）
//   人物：卡斯帕（05 西岸）、埃德蒙（06 水門）、老錫德（07 西岸）、露米（09 西岸）、博特（09 東岸）都是城裡同一個 NPC 模型複製到現場，
//         只有待機動作；博特受困、被拖出、包紮用「整個模型躺平／坐低」代替（待補受困、拉人、穩燈、包紮動作）。
//   怪物：沼背獸＝野豬模型放大、改成深灰綠，沿用野豬的戰鬥動作與招式（原稿指定鱷魚變體，待補鱷魚戰鬥、預警、受擊、死亡動作與背苔材質）。
//   道具：第七盞倒柱 12-21 換成製作人 Meshy 新模型：斷座 LS1、柱身 LF1、繩樁 LR1（尺寸與姿勢見下方 L7）；
//         纜繩＝程式畫的麻繩色圓管；博特受困＝整個模型沿陡岸斜躺、小腿橫在倒下柱身的斷口端底下（待補受困動作）。
//         07 釣竿 12-21 換成製作人 Meshy 新模型 RD1（主角持竿、拋竿是 IK 暫代，待補持竿／拋竿動作；釣線從竿尖鐵環接出，鉤子與水下繩結待建）；
//         08 紙屑＝白色小紙片；06 燈芯、清單、08 拓片＝對話文字（待做近拍或 2D 特寫）。

export const ACT2 = ['05', '06', '07', '08', '09']

// 兩岸燈號：信上的順序。04 守住燈號（clear）看得到全部；放開燈柄（partial）中間那一下要到現場試。
export const CODE = { west: ['long', 'short', 'long'], east: ['short', 'long', 'short'] }
export const WORD = { long: '長', short: '短' }
export function codeHint(reply, side) {
  const c = CODE[side]
  return c.map((k, i) => (reply === 'clear' || i !== 1 ? WORD[k] : '？')).join('、')
}
// 比對一次輸入。錯了只重試這一岸；partial 打錯一次後揭露中間那一下（對岸回一下光）。
export function checkCode(side, input) {
  const c = CODE[side]
  if (input.length !== c.length) return { ok: false, wrong: -1 }
  const wrong = c.findIndex((k, i) => input[i] !== k)
  return { ok: wrong < 0, wrong }
}

const at = (v, q, a, b = a) => v.quest === q && v.step >= a && v.step <= b
// 依任務進度回傳場景：actors 暫代人物、pillar 第七盞燈柱（null＝原樣立著／'fallen'＝倒向河面／'held'＝纜繩拉住斜立）、storm 個人暴雨、
// boss（null／'wait'＝待登場／'fight'＝重建一隻任務獸）、scraps 紙屑引路、line 釣線、west／east 兩岸信號燈亮度。
// 第 n 盞燈（2～7）亮不亮：看任務旗標；第七盞只看 09 完成了沒（柱子修好才亮，lamp7 旗標只記當時先穩住燈柱）。第六盞仍留給主線 21
export const lampOn = (v, n) => (n === 7 ? !!v?.completed?.includes('09') : !!v?.flags?.['lamp' + n])

export function scene(v) {
  const out = { actors: [], pillar: null, storm: false, boss: null, scraps: false, line: null, west: 0, east: 0 }
  if (!v || !v.quest) {
    // 第二幕完成：兩岸信號燈常亮（第六盞仍留給主線 21）
    if (v?.completed?.includes('09')) {
      out.west = out.east = 0.6
      // 12-23 製作人：任務結束後，所有人都看到燈柱修好亮著（pillar 維持 null）。先救人還是先穩燈，差別只留在博特的態度（npc_talk）
      //   由「09 已完成」推導，舊存檔也一樣；不補寫 lamp7 旗標，那個旗標仍只代表當時先穩住燈柱
    }
    return out
  }
  const f = v.flags || {}
  // 人留到哪一步都寫在進度裡：下一步的目標在 50 公尺外，走到那裡才換步、才收人，所以重新整理看到的和沒有重新整理時一樣
  if (at(v, '05', 4, 5) || at(v, '06', 0)) out.actors.push({ id: 'caspar', x: 632, y: 650, face: [628.5, 653.5] })
  if (at(v, '06', 0)) out.actors.push({ id: 'edmund', x: 603, y: 588.5, face: [610, 586] })
  // 06 瓦登會巡守（製作人 12-21 Meshy 建模 N19）：找到清單後「燈房外傳來腳步聲」，停在燈房東門前；選「當面要他開箱」才留到取燈芯之後，選「躲開」就走遠
  if (at(v, '06', 4) || ((at(v, '06', 5) || at(v, '07', 0)) && f.a2Wick === 'confront')) out.actors.push({ id: 'warden', ...WARDEN })
  if (at(v, '07', 0, 1)) out.actors.push({ id: 'sid', x: 624, y: 655, face: [628, 650] })
  if (at(v, '07', 3)) out.line = 'taut'
  if (at(v, '08', 2)) out.scraps = true
  if (v.quest === '09') {
    const s = v.step
    // 博特：先在東岸燈柱下坡側顧燈（燈柱倒的那一側），燈柱倒下後小腿被斷口端壓住（躺在陡岸上、頭朝下坡），
    //   抉擇後被拖出、退到高地，戰後站起來交代下一站
    if (s <= 4) {
      // 從等候到受困沿用同一個腳跟支點與朝向。落地時只改姿態。
      const { x, y, face } = bortPin()
      out.actors.push({ id: 'bort', x, y, face, ...(s >= 3 ? { pose: 'pinned' } : {}) })
    } else if (s <= 6) out.actors.push({ id: 'bort', x: 707.5, y: 667.5, face: [705, 678], pose: 'sit' })
    else if (s === 7) out.actors.push({ id: 'bort', x: 705, y: 669, face: [705, 674] })
    // 露米到西岸信號柱掌燈（城裡的露米照常，個人進度只改這裡看得到的人）
    if (s >= 1 && s <= 8) out.actors.push({ id: 'lumi', x: 625, y: 653.5, face: [640, 660] })
    const lamp = f.a2Priority === 'lamp'
    // 斜著的柱子留到 09 交件：那時人在城裡，不會站在對岸看著它一格跳直
    out.pillar = s <= 2 ? null : s >= 5 && lamp ? 'held' : 'fallen'
    if (s >= 5 && !lamp) out.tied = true   // 先救人：漁夫已經把倒柱捆在斷座上（和對白「接手拉住纜繩」一致）
    out.west = f.a2West ? 0.6 : 0
    out.east = f.a2East && out.pillar !== 'fallen' ? 0.6 : 0
    out.storm = !!f.a2East && !f.a2Defeated
    out.boss = s === 6 ? 'fight' : null
  }
  return out
}

// ---- 第七盞倒柱（12-21 製作人 Meshy 建模：斷座 LS1、柱身 LF1，各有近 3.6 萬／遠 9 千面兩級） ----
// 座標同地圖：X 往東、Y 往北、h 往上（公尺）。地圖（index.html）只負責載入、擺放與碰撞開關，尺寸與姿勢都在這裡算，可在 node 測試。
// 現場地形（12-21 實測）：第七盞立在一道朝南的陡岸中段（地面 4.9 m，往南每公尺降約 1.15 m），北邊 Y≈661 以上是 11 m 高的岸頂平台；
//   陡岸腳下 Y≈646～651 是會淹潮水的河溝（溝底 0.1～1 m；低潮約 −0.2、中潮 0.8、高潮 1.6 m），溝上架著 SC2 霍姆洲高處棧道
//   （板面 3.2 m、北緣 Y≈649.1（X 686）～650（X 700）），棧道西端接到 X≈685 的小丘，再往西才是艾柏河主流。
//   12-21 驗收：原本往南偏東 20° 倒，柱身整根穿過棧道底下、頂端插在棧道下面；博特躺在 3 m 外的上坡，根本沒被壓到。
//   → 改成往西南（235°）順著陡岸斜倒：斷口端落在斷座西南側的坡上，柱身中段壓住博特小腿，頂端落進棧道西段北邊的河溝
//     （中潮就泡在水裡，「半截泡進暴漲的河水裡」），柱身離棧道北緣還有 0.5 m 以上、整根比棧道板面低，不擋 SC2。
//   斷座：原燈（LP1，高 8 m、石座寬 2.9 m）的位置、朝向與地基高度，漩渦浮雕（模型 +z）朝原本正面（南偏西）；
//         放大 2.2 倍 → 高 4.2 m、石座寬 2.4 m、石座高 1.5 m（對齊原燈三層石座的中段），木樁半徑 0.7 m。
//   柱身：放大 3.5 倍 → 長 6.7 m、木身半徑 0.59 m（同原燈木身）。斷口（模型 -y）是尖刺木頭和半截鐵箍，頂端（+y）是鐵蓋。
//   倒下：整根貼著坡面躺（restLine：連柱身左右兩側的坡面一起算，不懸空、不穿地）；博特被撞倒、頭朝下坡，小腿壓在柱身底下（bortPin）。
//   拉住：斷口卡在斷座尖刺中段，柱身斜 22° 往同一個方向（西南）倒；纜繩從柱身上段（全長 72%）往東北拉到岸頂平台邊的繩樁 LR1，
//         繩子跟柱身傾倒方向相反，才拉得住（原本繩樁在正北、柱子往南偏東倒時也是相反；柱子改方向，繩樁跟著移到東北）。
//   繩樁倒下、拉住時都在（倒下時纜繩鬆垂在地上，從斷座南邊繞過去接到柱身）；纜繩本身是程式畫的麻繩色圓管。
export const L7 = {
  at: [697, 655],
  h: 1.903, // 兩個模型的原始高（Meshy 單位）
  stumpK: 2.2,
  shaftK: 3.5,
  crown: 0.88, // 斷座尖刺中段（佔全高的比例）：拉住時柱身斷口卡在這裡
  stumpR: 1.25, // 斷座碰撞半徑（石座）
  // 柱身截面剖面：每 2% 長度一段（斷口 → 頂端），單位＝模型單位（99.5 百分位，含鐵箍、繩圈、鐵蓋凸出）。
  //   prof＝上下（躺平時模型 ±z 朝上下）、side＝左右（模型 ±x）；斷口的半截鐵箍往左右彎開，所以左右比上下寬
  prof: [0.05, 0.06, 0.13, 0.15, 0.15, 0.15, 0.16, 0.18, 0.19, 0.18, 0.17, 0.16, 0.16, 0.16, 0.16, 0.16, 0.16, 0.16, 0.16, 0.16,
    0.18, 0.2, 0.19, 0.2, 0.19, 0.2, 0.18, 0.16, 0.16, 0.16, 0.16, 0.16, 0.16, 0.16, 0.19, 0.19, 0.19, 0.17, 0.16, 0.16,
    0.16, 0.16, 0.16, 0.16, 0.16, 0.18, 0.22, 0.22, 0.22, 0.2],
  side: [0.04, 0.06, 0.12, 0.21, 0.22, 0.24, 0.25, 0.24, 0.2, 0.19, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17,
    0.19, 0.2, 0.19, 0.2, 0.19, 0.2, 0.19, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.17, 0.2, 0.21, 0.2, 0.17, 0.17, 0.17,
    0.17, 0.17, 0.17, 0.16, 0.16, 0.18, 0.22, 0.22, 0.22, 0.2],
  fall: [Math.sin((235 * Math.PI) / 180), Math.cos((235 * Math.PI) / 180)], // 倒向（水平單位向量，北＝0°順時針）：235°＝西南，順著陡岸倒向河溝
  fallen: { gap: 1.8, sink: 0.06 }, // 斷口離斷座中心的水平距離；sink＝陷進泥裡的深度
  held: { tilt: 0.38 }, // 斜 22°，方向同 fall
  // 棧道 SC2 西段（河溝上 3.2 m 高的木板路）：柱身與倒下動畫都不能碰到。北緣 Y＝deck.y0＋(X−686)×deck.k（實測），板面高 deck.top
  deck: { y0: 649.1, k: 0.064, x0: 684, top: 2.9 },
  anchor: [705, 662], // 繩樁 LR1 位置：岸頂平台邊、燈柱東北方（地面約 11.3 m、較平），纜繩跟柱身傾倒方向相反
  // 繩樁 LR1（製作人 12-21 Meshy 建模：整根原木、頂端敲寬、細鐵箍、中段兩圈麻繩加綁結）：放大 0.62 倍 → 高 1.18 m、直徑 0.46 m；
  //   底部埋進土裡 0.24 m（從腳下最低點算，坡上也不懸空）→ 露出約 0.95 m；綁結在全高 49%、模型 +z 0.39（正面），朝向燈柱
  post: { k: 0.62, bury: 0.24, r: 0.24, knot: [0.49, 0.39] },
  // 倒下時纜繩鬆垂在地上：從繩樁綁結沿陡岸往下，經斷座南邊（繞開斷座、博特），接到柱身上段（路線點，地圖照地形貼地）
  slack: [[701.5, 657.2], [698.7, 652.6], [694.8, 651.2]],
  rope: 0.72, // 纜繩綁在柱身全長 72% 處（上鐵箍下方）
}
// 博特受困（暫代：城裡博特模型整個往後躺，待補受困動作）：被倒下的柱身撞倒、頭朝下坡滑下去，小腿被柱身木身壓住。
//   柱身直徑 1.2 m、陡岸側坡 42°：柱身靠上坡那一側貼地，柱軸正下方離地約 0.2 m＝小腿的厚度；頭朝下坡時身體離柱身越來越遠（不會被蓋住或穿模），
//   頭朝上坡的話上坡的地面升得比柱身底面快，大腿、身體會穿進柱身，所以頭朝下坡。
//   d＝壓腿點在柱軸上離斷口的水平距離（斷口下方第一圈鐵箍：柱身靠它和頂端鐵蓋貼地，正下方離地約 0.2 m）；shin＝壓到的地方離腳底多遠（沿身體）；len＝身長
export const PIN = { d: 0.9, shin: 0.3, len: 1.56 }
export const shaftLen = () => L7.h * L7.shaftK
export const stumpH = () => L7.h * L7.stumpK
// 柱身沿長度 t（0＝斷口、1＝頂端）的半徑（公尺）；side＝左右半寬
export function shaftR(t, side = false) {
  const p = side ? L7.side : L7.prof, i = Math.min(p.length - 1, Math.max(0, Math.floor(t * p.length)))
  return p[i] * L7.shaftK
}
const unit2 = (a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1
  return [dx / l, dy / l]
}
// 倒下時斷口端的水平位置（不靠地形，scene() 擺博特也用這個）
export const fallStart = () => [L7.at[0] + L7.fall[0] * L7.fallen.gap, L7.at[1] + L7.fall[1] * L7.fallen.gap]
// 柱身躺在地上：斷口在 a（水平位置）、往水平方向 dir 倒，柱身長 len。對每個仰俯角 φ（往下為負），
// 每個取樣點、柱身左右各取 5 條線（側坡上靠上坡那一側先碰到地；截面當圓、半徑取上下剖面 prof，
// 斷口那圈往左右外翻的鐵箍不算：它是細鐵條，算進去會把整根撐離坡面 0.3～0.5 m），都要「柱身底面 ≥ 地面 − sink」，求出需要的斷口高度；
// 取平均高度最低的姿勢 → 柱身靠在一～兩個最高點上（不懸空、不穿地），三維長度固定為 len。回傳兩端軸心 {a:[X,Y,h], b:[X,Y,h]}。
export const LAT = [-0.9, -0.5, 0, 0.5, 0.9]
export function restLine(ground, a, dir, len = shaftLen(), sink = L7.fallen.sink) {
  // 剖面每 2% 一段、段內半徑固定：取每段頭尾兩點（地面在段內近似直線，最高點一定在兩端）
  const n = L7.prof.length, ts = [], nx = -dir[1], ny = dir[0]
  for (let i = 0; i < n; i++) ts.push(i / n, (i + 0.999) / n)
  let best = null
  for (let deg = -70; deg <= 30.0001; deg += 0.25) {
    const f = (deg * Math.PI) / 180, ch = Math.cos(f), sh = Math.sin(f)
    let c = -Infinity
    for (const t of ts) {
      const X = a[0] + dir[0] * len * ch * t, Y = a[1] + dir[1] * len * ch * t, r = shaftR(t)
      for (const k of LAT) {
        // 左右偏 k×半徑處的柱身底面（圓截面：軸心往下 √(r²−o²)，斜躺時再除以 cos φ）
        const o = k * r, drop = (r * Math.sqrt(1 - k * k)) / ch
        c = Math.max(c, ground(X + nx * o, Y + ny * o) + drop - sink - sh * len * t)
      }
    }
    const avg = c + (sh * len) / 2
    if (!best || avg < best.avg - 1e-9) best = { c, ch, sh, avg }
  }
  return { a: [a[0], a[1], best.c], b: [a[0] + dir[0] * len * best.ch, a[1] + dir[1] * len * best.ch, best.c + best.sh * len] }
}
// 博特受困的位置：腳底（模型原點）、面向（腳尖那一側＝上坡）、down＝頭朝的水平方向（垂直柱身、往下坡）。
// slope＝身體方向每公尺水平的地面落差（給地圖算斜躺角度；不給就用陡岸實測 0.92）
export function bortPin(slope = 0.92) {
  const a = fallStart(), d = L7.fall, down = [-d[1], d[0]], P = PIN, h = P.shin / Math.hypot(1, slope)
  const p = [a[0] + d[0] * P.d, a[1] + d[1] * P.d], x = p[0] - down[0] * h, y = p[1] - down[1] * h
  return { x, y, face: [x - down[0], y - down[1]], down }
}
// 倒下的姿勢（地面函式 ground(X,Y) 由地圖給）
export function fallenPose(ground) {
  return restLine(ground, fallStart(), L7.fall)
}
// 拉住的姿勢：斷口卡在斷座尖刺中段，往 held.to 方向斜 tilt。base＝原燈地基高度。回傳軸心兩端與纜繩起點。
export function heldPose(base) {
  const H = L7.held, len = shaftLen(), d = L7.fall, s = Math.sin(H.tilt), c = Math.cos(H.tilt)
  const a = [L7.at[0], L7.at[1], base + stumpH() * L7.crown]
  const b = [a[0] + d[0] * s * len, a[1] + d[1] * s * len, a[2] + c * len]
  const k = L7.rope, r = shaftR(k), m = [a[0] + d[0] * s * len * k, a[1] + d[1] * s * len * k, a[2] + c * len * k]
  const w = unit2(m, L7.anchor) // 繩子從柱身朝綁點那一側的表面出發
  return { a, b, rope: [m[0] + w[0] * r * 0.9, m[1] + w[1] * r * 0.9, m[2]] }
}
// 繩樁：底部埋進地面（腳下一圈最低點再往下 bury）、綁結朝 toward（地圖 X,Y）。回傳 {base 模型底高, rot 朝向（同 placeM：0＝正面朝南）, knot 綁結 [X,Y,h], top 樁頂高}
export function postPose(ground, toward) {
  const P = L7.post, [x, y] = L7.anchor, H = L7.h * P.k
  let g = ground(x, y)
  for (let i = 0; i < 8; i++) g = Math.min(g, ground(x + Math.cos((i * Math.PI) / 4) * P.r, y + Math.sin((i * Math.PI) / 4) * P.r))
  const base = g - P.bury, d = unit2([x, y], toward)
  return { base, rot: Math.atan2(d[0], -d[1]), knot: [x + d[0] * P.knot[1] * P.k, y + d[1] * P.knot[1] * P.k, base + P.knot[0] * H], top: base + H }
}
// 倒下時鬆垂纜繩的水平路線：綁結 → 路線點 → 柱身上段（全長 72%）朝路線那一側的表面。回傳 {pts:[[X,Y]…], end:[X,Y,h]}
export function slackPath(line, knot) {
  const [ax, ay, ah] = line.a, [bx, by, bh] = line.b, k = L7.rope
  const m = [ax + (bx - ax) * k, ay + (by - ay) * k, ah + (bh - ah) * k], last = L7.slack[L7.slack.length - 1]
  const w = unit2(m, last), r = shaftR(k, true)
  const end = [m[0] + w[0] * r * 0.9, m[1] + w[1] * r * 0.9, m[2]]
  return { pts: [[knot[0], knot[1]], ...L7.slack, [end[0], end[1]]], end }
}
// 鬆垂纜繩的立體走線：平面上轉彎走圓弧，整段貼地；兩頭從綁結、柱身自然垂下來再躺平（不是直角折下去）。
// 每 0.12 m 一點；地面取腳下一小圈的最高處，坡面鼓起來的地方才不會鑽進土裡。r＝繩子半徑。回傳 [[X,Y,h]…]
export function slackLine(ground, path, knot, r = 0.05) {
  const p = path.pts, P = [p[0], ...p, p[p.length - 1]], flat = []
  for (let i = 1; i + 2 < P.length; i++) {
    const [a, b, c, d] = [P[i - 1], P[i], P[i + 1], P[i + 2]], n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 0.12))
    const la = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l = Math.hypot(c[0] - b[0], c[1] - b[1]), ld = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1
    // 切線照前後段長度加權，長短不一的段落接起來也不會甩出去
    const tan = (k) => [((b[k] - a[k]) / la * l + (c[k] - b[k]) / l * la) / (la + l) * l * 0.6, ((c[k] - b[k]) / l * ld + (d[k] - c[k]) / ld * l) / (l + ld) * l * 0.6]
    const [tx0, tx1] = tan(0), [ty0, ty1] = tan(1)
    for (let j = i === 1 ? 0 : 1; j <= n; j++) {
      const t = j / n, t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2
      flat.push([h0 * b[0] + h1 * tx0 + h2 * c[0] + h3 * tx1, h0 * b[1] + h1 * ty0 + h2 * c[1] + h3 * ty1])
    }
  }
  const low = ([x, y]) => { let g = ground(x, y); for (let k = 0; k < 6; k++) g = Math.max(g, ground(x + 0.09 * Math.cos((k * Math.PI) / 3), y + 0.09 * Math.sin((k * Math.PI) / 3))); return g + r * 0.8 }
  const N = flat.length - 1, h = flat.map(low), run = [0]
  for (let i = 1; i <= N; i++) run.push(run[i - 1] + Math.hypot(flat[i][0] - flat[i - 1][0], flat[i][1] - flat[i - 1][1]))
  const up0 = knot[2] - h[0], up1 = path.end[2] - h[N], hang = (d) => Math.exp(-((d / 0.26) ** 1.3))
  return flat.map(([x, y], i) => [x, y, h[i] + up0 * hang(run[i]) + up1 * hang(run[N] - run[i])])
}
// 捆繩繞在木頭真正的外緣上。[全高比例, 24 個方向的木面半徑]，模型單位，由 LS1、LF1 的三角面量得（角度 0＝模型 +x、90°＝+z）。
//   木面不是正圓，用正圓的繩圈會一側陷進木頭、另一側浮空（量到 −4.8～+3.9 公分）
export const WRAP = {
  stump: [
    [0.61, [0.308, 0.302, 0.3, 0.302, 0.303, 0.303, 0.307, 0.307, 0.312, 0.319, 0.324, 0.326, 0.331, 0.325, 0.32, 0.316, 0.31, 0.309, 0.306, 0.302, 0.3, 0.3, 0.304, 0.303]],
    [0.65, [0.304, 0.3, 0.296, 0.299, 0.299, 0.301, 0.305, 0.305, 0.309, 0.318, 0.32, 0.322, 0.327, 0.322, 0.315, 0.312, 0.306, 0.306, 0.305, 0.298, 0.297, 0.298, 0.299, 0.299]],
  ],
  shaft: [
    [0.235, [0.168, 0.166, 0.164, 0.164, 0.163, 0.158, 0.159, 0.158, 0.162, 0.163, 0.164, 0.167, 0.171, 0.172, 0.168, 0.164, 0.163, 0.162, 0.162, 0.162, 0.164, 0.165, 0.166, 0.167]],
    [0.27, [0.168, 0.165, 0.164, 0.164, 0.163, 0.159, 0.159, 0.159, 0.162, 0.163, 0.165, 0.166, 0.17, 0.17, 0.167, 0.165, 0.163, 0.161, 0.162, 0.162, 0.164, 0.165, 0.166, 0.167]],
  ],
}
export const TIES = [[6, 11], [12, 4]] // 兩道短索：[斷座繩圈第幾格, 柱身繩圈第幾格]
// 一圈拉緊的繩：木面外緣放大 k、往外墊半條繩，凹處直接拉直過去。回傳繩心在模型座標（公尺）的 [[x, 高, z]…]
export function wrapRing([t, prof], k, rope) {
  const n = prof.length, r = prof.map((v) => v * k + rope * 0.92), out = r.slice()
  for (let i = 0; i < n; i++) for (let d = 2; d < n / 3; d++) {
    const j = (i + d) % n, A = (d * 2 * Math.PI) / n
    for (let q = 1; q < d; q++) { const b = (q * 2 * Math.PI) / n, m = (i + q) % n; out[m] = Math.max(out[m], (r[i] * r[j] * Math.sin(A)) / (r[i] * Math.sin(b) + r[j] * Math.sin(A - b))) }
  }
  return out.map((v, i) => [v * Math.cos((i * 2 * Math.PI) / n), t * L7.h * k, v * Math.sin((i * 2 * Math.PI) / n)])
}
// 第七盞的坡腳疊石：燈座立在陡坡上，下坡那側（東南～西南）石座露在坡外 0.9 公尺高。沿露出的那一側疊兩層石塊、縫裡填土，
//   從坡面一路接到鐵箍下緣。原燈、斷座共用同一個位置，倒下、斜立、修好都看得到同一圈。
// 每塊：[方位（北＝0°順時針）, 離燈心, 大小, 高度, 自轉]；高度是石塊中心比坡面（下層）或比座底（上層）高多少
export const FOOTING = {
  low: [[92, 1.42, 0.36, -0.19, 0.4], [117, 1.56, 0.43, 0.14, 2.1], [143, 1.66, 0.46, 0.16, 4.0], [170, 1.7, 0.44, 0.18, 1.2], [197, 1.72, 0.47, 0.16, 5.3], [222, 1.6, 0.34, -0.02, 3.1], [251, 1.5, 0.34, 0.06, 0.9], [274, 1.42, 0.34, -0.28, 2.6]],
  high: [[106, 1.24, 0.34, 1.34, 1.7], [131, 1.3, 0.38, 1.26, 0.2], [157, 1.32, 0.37, 1.24, 3.6], [183, 1.33, 0.39, 1.23, 5.0], [209, 1.36, 0.38, 1.24, 2.4], [235, 1.36, 0.36, 1.24, 4.4], [259, 1.26, 0.34, 1.32, 1.0]],
  fill: { from: 78, to: 288, r0: 0.95, r1: 1.95, top: 1.56 }, // 填土：從石座頂往外落到坡面
}
// 疊石的擺法。base＝座底高度。回傳 {stones:[{x,y,h,s,rot,tier}], fill:{at:[[X,Y,h]…], across}}
export function footing(ground, base) {
  const [cx, cy] = L7.at, q = Math.PI / 180, spot = (b, r) => [cx + Math.sin(b * q) * r, cy + Math.cos(b * q) * r], stones = []
  for (const tier of ['low', 'high']) for (const [b, r, s, up, rot] of FOOTING[tier]) { const [x, y] = spot(b, r); const h = tier === 'low' ? ground(x, y) + up : base + up
    // 碰撞：石塊凹凸最多比大小多近三成；壓平在坡面的（up<−0.2）當地面不擋。under＝在倒柱斷口正下方，柱子躺著時由柱身的碰撞負責，人才不會夾在中間
    stones.push({ x, y, s, rot, tier, h, col: up < -0.2 ? null : { r: s * 1.27, top: Math.max(h + s, ground(x, y) + 0.8) }, under: b > 215 && b < 262 })
  }
  const F = FOOTING.fill, N = 30, K = 8, at = []
  for (let i = 0; i <= N; i++) for (let k = 0; k <= K; k++) {
    const b = F.from + ((F.to - F.from) * i) / N, u = k / K, [x, y] = spot(b, F.r0 + (F.r1 - F.r0) * u), g = ground(x, y), edge = Math.min(1, i / 4, (N - i) / 4)
    // 中段高、兩端與外緣收進坡面底下，接縫埋在土裡
    const top = base + F.top - u * 0.75 + 0.05 * Math.sin(b * 0.31 + u * 7), want = Math.max(g, top) * edge + (g - 0.12) * (1 - edge)
    at.push([x, y, k === K ? g - 0.15 : want])
  }
  return { stones, fill: { at, across: K + 1 } }
}
// 棧道 SC2 西段北緣（Y）：柱身、倒下動畫都要在這條線以北
export const deckEdge = (X) => L7.deck.y0 + (X - 686) * L7.deck.k
// 倒下柱身的碰撞：沿軸切成約 1.1 m 一段的長方框（半寬＝該段最寬的左右半寬），頂＝該段最高的柱身頂面。
// 柱身斜躺，頂端鐵蓋的下緣會比軸心多伸出去 r×sin（仰俯角），最後一段跟著加長，人的手腳才不會陷進鐵蓋
export function shaftCols(line, seg = 1.1) {
  const [ax, ay, ah] = line.a, [bx, by, bh] = line.b, L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / seg))
  const ang = Math.atan2(by - ay, bx - ax), len = Math.hypot(L, bh - ah), k = len / L, over = (shaftR(0.99) * Math.abs(bh - ah)) / len, out = [] // k＝1／cos（仰俯角）：斜躺時頂面比軸心高 r／cos
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, more = i === n - 1 ? over : 0, tm = (t0 + t1) / 2 + more / 2 / L
    let r = 0, w = 0
    for (let t = t0; t <= t1 + 1e-9; t += 0.02) r = Math.max(r, shaftR(Math.min(t, 0.999))), w = Math.max(w, shaftR(Math.min(t, 0.999), true))
    out.push({ x: ax + (bx - ax) * tm, y: ay + (by - ay) * tm, ang, hl: L / n / 2 + more / 2, hw: w, top: Math.max(ah + (bh - ah) * t0, ah + (bh - ah) * t1) + r * k })
  }
  return out
}

// 倒下柱身在 (X, Y) 對主角的作用（地圖的主角移動專用；方框 shaftCols 留給鏡頭與野獸）。圓木身照實際外形算，不是平頂的方框：
//   top＝身體碰得到的這一段柱身最高處、floor＝腳踩得到的高度（腳寬約 0.18 m，先用腳側碰圓木；側面太斜、碰不到＝負無限大）、
//   pen＝身體（半徑 0.35 m）陷進柱身側面多深（公尺，≤0＝沒碰到）、out＝往外的水平方向
export const SHAFT_STEP = 0.45 // 比腳高出這麼多以內跨得上去，再高就是牆（留一點餘裕，大腿才不會碰到木頭）
export function shaftAt(line, X, Y) {
  const [ax, ay, ah] = line.a, [bx, by, bh] = line.b, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L
  const len = Math.hypot(L, bh - ah), k = len / L, over = (shaftR(0.99) * Math.abs(bh - ah)) / len
  const u = (X - ax) * ux + (Y - ay) * uy, v = (Y - ay) * ux - (X - ax) * uy, c = Math.max(0, Math.min(L + over, u)), e = u - c
  // 腳掌、身體前後都有長度：取附近最粗的那一段
  const wide = (d, side) => { let r = 0; for (let q = -d; q <= d + 1e-9; q += 0.06) r = Math.max(r, shaftR(Math.max(0, Math.min(0.999, (c + q) / L)), side)); return r }
  const d = Math.hypot(v, e), at = (q) => ah + (bh - ah) * Math.max(0, Math.min(1, q / L)), r = wide(0.06), w = wide(0.06, true), h = at(c), s = d - 0.18
  // 身體前後 0.36 公尺內最高的那一點（柱身斜躺，往斷口方向越來越高）
  let top = -Infinity
  for (let q = -0.36; q <= 0.361; q += 0.06) top = Math.max(top, at(c + q) + shaftR(Math.max(0, Math.min(0.999, (c + q) / L))) * k + ((c + q) / L < 0.22 ? 0.35 : (c + q) / L > 0.9 ? 0.15 : 0)) // 斷口往上翹的半截鐵箍、頂端鐵蓋的稜角比剖面高（實測 LF1）
  const floor = s <= 0 ? h + r * k : s < w ? h + r * k * Math.sqrt(1 - (s / w) ** 2) : -Infinity
  return { top, floor: floor > top - SHAFT_STEP ? floor : -Infinity, pen: wide(0.36, true) + 0.33 - d, out: d > 1e-6 ? [(e * ux - v * uy) / d, (e * uy + v * ux) / d] : [-uy, ux] }
}

// ---- 07 老錫德的釣竿 RD1（製作人 12-21 Meshy 建模：誤建成兩把的檔案裁出上方那把；近 1.4 萬／遠 3500 面） ----
// 模型座標（Meshy 單位）：竿身沿 +x（−0.95 竿尾 → +0.93 竿尖鐵環），竿尾一段繩把，繩把上面兩根繞線柱朝 +y，全長 1.90。
//   放大 0.9 倍 → 全長 1.71 m、繩把直徑約 11 cm（比劍柄粗，握的時候手指放鬆一點：grip）。
//   握點＝繩把上段中心（竿尾露出約 0.2 m 頂在前臂下）；竿尖＝鐵環中心，釣線從這裡接出。
// 持竿（暫代：沒有持竿、拋竿動作）：07 借到竿到標好去向（第 1～4 步）收劍時拿在右手；
//   地圖每格用 IK 把右手拉到身前腰高（hand＝手掌相對右肩的位置，主角座標：右＋x、上＋y、前＋z），手腕轉到握拳方向＝竿身方向，
//   竿身往前上斜 pitch、往右外偏 yaw。拋竿 1.2 秒：先往後舉、再往前甩到竿尖朝水面，鉤子在甩到底時離開竿尖飛向繩圈。
export const ROD = {
  k: 0.9,
  grip: [-0.74, 0.069, -0.01],
  tip: [0.925, 0.169, -0.004],
  hand: [0.06, -0.42, 0.32],
  pitch: 0.55,
  yaw: 0.18,
  grip_s: 0.62, // 手指彎曲（1＝握劍）
  // 拋竿關鍵格 [秒, pitch]：0.35 秒舉到後上方、0.6 秒甩到竿尖朝下、1.2 秒回到持竿角度
  cast: [[0, 0.55], [0.35, 1.3], [0.6, -0.2], [1.2, 0.55]],
  fly: [0.5, 0.95], // 鉤子飛出去的時間（秒）
  steps: [1, 4],
}
// 07 哪幾步拿著竿（借到竿之後、交給伊蓮之前）；老錫德在 07.0 手上拿著竿（還沒借出）
export const rodHeld = (v) => !!v && v.quest === '07' && v.step >= ROD.steps[0] && v.step <= ROD.steps[1]
export const rodWithSid = (v) => !!v && v.quest === '07' && v.step === 0
// 模型座標 → 握點座標（公尺；握點在原點，竿尾段沿 +x、繞線柱朝 +y）
export const rodLocal = (p) => [(p[0] - ROD.grip[0]) * ROD.k, (p[1] - ROD.grip[1]) * ROD.k, (p[2] - ROD.grip[2]) * ROD.k]
// 拋竿第 t 秒的竿身仰角（關鍵格之間平滑內插）；t 不在拋竿中就是持竿角度
export function rodPitch(t) {
  const K = ROD.cast
  if (!(t >= 0) || t >= K[K.length - 1][0]) return ROD.pitch
  for (let i = 0; i + 1 < K.length; i++) {
    const [t0, a] = K[i], [t1, b] = K[i + 1]
    if (t <= t1) { const u = (t - t0) / (t1 - t0), e = u * u * (3 - 2 * u); return a + (b - a) * e }
  }
  return ROD.pitch
}
// 鉤子飛出去的進度（0＝還在竿尖、1＝落在繩圈）
export function hookFly(t) {
  const [a, b] = ROD.fly
  return t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a)
}

// ---- v0.17 場景模型（製作人 12-21 Meshy 建模）：艾柏水門燈房 LH1＋背面窗 LH2、風車塔 WM1＋背面窗 WM2 ----
// 模型座標（Meshy 單位）實測：
//   燈房 LH1：牆身 x −0.71～0.63、z −0.63～0.61（正面＝+z，拱門和門環在這面；背面 −z 是平牆），底 y −0.952、高 1.90；側面多一個捲曲鐵架（不處理）。
//     放大 4.5 倍 → 牆身約 6.0×5.6 m、全高 8.6 m（同暫代的 6×6 方塊＋屋頂）。
//     朝向：06 第 3～5 步要繞到「燈房背面的窗」a2Ledger＝燈房正西邊，所以背面朝西、門朝東（沿水門牆頂維修道 SC1 走過來、巡守站崗的那一側）。
//     水門西北側平台，門朝東。南緣與水門牆分開，門前留出平地，背面窗（614.05,603）供查帳與取燈芯。
//   燈房窗 LH2：拱形木窗、右窗板半開，寬 1.90、高 1.76、厚 0.41，背面（−z）是平的。寬＝牆寬 28% → 放大 0.885（寬 1.68 m），
//     窗台底緣離地 1.2 m，貼在背牆正中（背牆石面 z −0.625），所以窗的世界位置正好落在 a2Ledger。
//   風車塔 WM1：寬 1.25、高 1.90（往上收窄的圓錐塔身＋石基），正面（+z）有門、窗和青銅軸孔（軸心 x 0、y 0.49、軸端 z 0.577），背面沒有窗。
//     放大 5.79 倍 → 全高 11 m、石基直徑 7.2 m；正面朝西北（08 玩家從西北走來）；石基用腳下一圈最低點貼地（坡地不浮空）。
//   風車塔窗 WM2：方窗寬 1.90、厚 0.24，背面（−z）平的；照側面窗的大小（塔身 0.24）放大 0.73（寬 1.39 m），
//     裝在背面正中、跟側面窗同高（y 0.08），背牆往上收窄（每往上 1 單位往內 0.19 → 傾斜 10.7°），窗跟著同樣角度貼齊。
// 巡守站位：燈房東門（門在 x＝617＋3.05）前 2 m，面向門
export const WARDEN = { x: 622, y: 603, face: [617, 603] }
export const HOUSE = { at: [617, 603], k: 4.5, c: [-0.04, -0.952, -0.01], rot: Math.PI / 2, back: -0.625, win: { k: 0.885, sill: 1.2, h: 0.879, d: 0.205 }, col: [3.05, 3.3, 6.0] }
// 石腳比木牆向外多出約 0.25 m。連外沿一起取樣，留 5 cm 入土。
export function houseBase(ground) {
  const { at: [x, y], col: [a, b] } = HOUSE
  let low = Infinity
  for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) low = Math.min(low, ground(x + i * a / 8, y + j * b / 8))
  return low - 0.05
}
// 燈房窗在燈房座標（公尺；原點＝牆身中心的地面、+z＝正面）：窗背面貼背牆，面向 −z（rotY＝π）
export function houseWindow() {
  const H = HOUSE, W = H.win
  return { pos: [0, W.sill + W.h * W.k, (H.back - H.c[2]) * H.k - W.d * W.k], rotY: Math.PI }
}
// 燈房座標 → 地圖 (X, Y, 離地高)（rot＝π/2：燈房 +z 朝東＝地圖 +X、燈房 +x 朝北＝地圖 +Y）
export function houseToMap([x, y, z]) {
  const c = Math.cos(HOUSE.rot), s = Math.sin(HOUSE.rot), wx = x * c + z * s, wz = -x * s + z * c
  return [HOUSE.at[0] + wx, HOUSE.at[1] - wz, y]
}
export const MILL = { at: [[900, 330], [820, 240]], k: 5.79, c: [0, -0.951, -0.002], rot: (-3 * Math.PI) / 4, hub: [0, 0.49, 0.577], r: 3.62, sink: 0.12,
  win: { k: 0.73, y: 0.08, z: -0.425, slope: 0.19, d: 0.121 }, blade: { max: 7, clear: 1.0 },
  // 葉片模型 WB1（原始座標）：葉尖半徑 r、轂背面 z＝back（方軸再往後插進塔）
  sail: { r: 0.95, back: -0.049, gap: 0.05 } }
// 葉片模型放在轉軸上的前後位置（轉軸座標：原點＝轂中心點、−0.25＝軸端）：轂背面貼在軸端前 gap
export const sailZ = k => -0.25 + MILL.sail.gap - MILL.sail.back * k
// 風車塔座標（公尺；原點＝塔中心的石基底面、+z＝正面）：軸心位置（葉片轉軸在軸端前 0.25 m）
export const millHub = () => { const M = MILL; return [M.hub[0] * M.k, (M.hub[1] - M.c[1]) * M.k, M.hub[2] * M.k + 0.25] }
// 背面窗：窗背面貼著往上收窄的背牆（傾斜 tilt），面向 −z；回傳窗中心位置與傾角
export function millWindow() {
  const M = MILL, W = M.win, tilt = Math.atan(W.slope), cy = (W.y - M.c[1]) * M.k, cz = W.z * M.k
  // 窗的背面中心貼在牆上，窗中心在牆面外法線方向（往外、略往上）半個窗厚
  const n = [0, Math.sin(tilt), -Math.cos(tilt)], o = W.d * W.k
  return { pos: [0, cy + n[1] * o, cz + n[2] * o], tilt, rotY: Math.PI }
}
// 風車塔石基底高：腳下一圈（半徑 r）最低點再往下 sink（坡地不浮空）
export function millBase(ground, X, Y) {
  let g = ground(X, Y)
  for (let i = 0; i < 16; i++) g = Math.min(g, ground(X + Math.cos((i * Math.PI) / 8) * MILL.r, Y + Math.sin((i * Math.PI) / 8) * MILL.r))
  return g - MILL.sink
}
// 葉片長度：葉尖轉到最低時離地至少 blade.clear（葉片轉盤平面上取樣地面），最長 blade.max
export function bladeLen(ground, X, Y, base) {
  const M = MILL, h = millHub()
  // 塔正面朝向（地圖）：rot 把模型 +z 轉到世界 (sin rot, 0, cos rot)＝地圖 (sin rot, −cos rot)
  const fx = Math.sin(M.rot), fy = -Math.cos(M.rot), cx = X + fx * h[2], cy = Y + fy * h[2], hubH = base + h[1], lx = -fy, ly = fx
  let L = M.blade.max
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI, sx = Math.cos(a), sy = -Math.sin(a) // 下半圈：側向 sx、往下 sy
    for (;;) {
      const gx = cx + lx * sx * L, gy = cy + ly * sx * L, tip = hubH + sy * L
      if (tip >= ground(gx, gy) + M.blade.clear || L < 2) break
      L -= 0.1
    }
  }
  return L
}

// 任務地點曲：06 潛入（維修道到燈房）、08 比對紀錄時播潛入曲；離開現場（追逐、回城）就交還地點或區域曲。
export function spot(v, X, Y) {
  if (!v || !v.quest) return null
  if (at(v, '06', 1, 5) && Math.hypot(X - 628, Y - 594) < 70) return 'sneak'
  if (at(v, '08', 1) && Math.hypot(X - 700, Y - 465) < 40) return 'sneak'
  return null
}

// 互動要先過小遊戲的任務點（成功才送任務引擎事件）
export const GATED = { a2WestSignal: 'west', a2EastSignal: 'east', a2Hook: 'hook' }

// 07 拋鉤：失手原地重拋、不耗物品。第三次一定掛上，避免運氣差卡關。
export function castHook(tries, roll) {
  return tries >= 2 || roll < 0.6
}

// 兩岸燈號輸入面板（DOM）。open({side, reply, onDone, onClose}) 期間由 modal(true) 擋住移動與出招。
export function signalPad({ root = document.body, modal = () => {}, flash = () => {}, sound = () => {} } = {}) {
  let box = null,
    input = [],
    cur = null,
    misses = 0
  const css = 'position:fixed;left:50%;bottom:18%;transform:translateX(-50%);z-index:60;min-width:320px;max-width:92vw;padding:16px 18px;border-radius:10px;' +
    'background:rgba(28,22,14,.92);border:1px solid #c9a35a;color:#f3e6c8;font:16px/1.5 "Noto Serif TC",serif;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.5)'
  const btn = 'margin:8px 6px 0;padding:8px 18px;border-radius:6px;border:1px solid #c9a35a;background:#4a3418;color:#fff4dc;font:inherit;cursor:pointer'
  function close() {
    if (!box) return
    box.remove()
    box = null
    removeEventListener('keydown', key, true)
    modal(false)
    cur?.onClose?.()
    cur = null
  }
  function render(msg = '') {
    const side = cur.side === 'west' ? '西岸' : '東岸'
    const hint = codeHint(misses ? 'clear' : cur.reply, cur.side)
    box.innerHTML = ''
    const h = document.createElement('div')
    h.style.cssText = 'font-weight:700;color:#ffd98a;margin-bottom:4px'
    h.textContent = side + '燈號　信上的順序：' + hint
    const p = document.createElement('div')
    p.textContent = input.length ? '已打出：' + input.map((k) => WORD[k]).join('、') : '按「長光」「短光」依序打出三下'
    const m = document.createElement('div')
    m.style.cssText = 'min-height:1.5em;color:#ffb38a;font-size:14px'
    m.textContent = msg
    const row = document.createElement('div')
    for (const [k, label, code] of [['long', '長光（1）', 'Digit1'], ['short', '短光（2）', 'Digit2']]) {
      const b = document.createElement('button')
      b.type = 'button'
      b.style.cssText = btn
      b.textContent = label
      b.dataset.code = code
      b.onclick = () => press(k)
      row.append(b)
    }
    const x = document.createElement('button')
    x.type = 'button'
    x.style.cssText = btn + ';background:#2b2417'
    x.textContent = '稍後（Esc）'
    x.onclick = close
    row.append(x)
    box.append(h, p, m, row)
  }
  function press(k) {
    if (!cur) return
    input.push(k)
    flash(k)
    sound(k)
    if (input.length < 3) return render()
    const r = checkCode(cur.side, input)
    if (r.ok) {
      const done = cur.onDone
      input = []
      misses = 0
      cur.onClose = null
      close()
      done?.()
      return
    }
    misses++
    input = []
    render(cur.reply !== 'clear' && misses === 1
      ? '對岸沒有回應……隔了一下，遠處回了一下' + WORD[CODE[cur.side][1]] + '光。中間那一下，也許是' + WORD[CODE[cur.side][1]] + '的。'
      : '順序不對，對岸沒有回應。再打一次（只要重打這一岸）。')
  }
  function key(e) {
    if (!box) return
    if (e.code === 'Escape') close()
    else if (e.code === 'Digit1' || e.code === 'Numpad1') press('long')
    else if (e.code === 'Digit2' || e.code === 'Numpad2') press('short')
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  return {
    get open() {
      return !!box
    },
    show(opts) {
      if (box) return false
      cur = opts
      input = []
      box = document.createElement('div')
      box.id = 'rcSignalPad'
      box.style.cssText = css
      root.append(box)
      modal(true)
      addEventListener('keydown', key, true)
      render()
      return true
    },
    close,
  }
}
