// 換武器拍攝用：在真的遊戲頁面（正常跑、不用逐格）主控台叫這幾個函式。遊戲本身不載這個檔。
//   const S = await import('/map/dev/test/smoke/weapon_shoot.mjs')
// 先開同網域的 privacy.html 執行 await S.seed()，再開遊戲。會整個換掉這個網域的存檔，所以只准在空的或驗收用的瀏覽器資料夾做。
const nap = (s) => new Promise((r) => setTimeout(r, 1000 * s)), hand = () => __inv.arms.kind()
export async function seed() {
  if (localStorage.length && localStorage.rc_cid !== 'qa') throw Error('這個瀏覽器已經有別的角色存檔，換一個乾淨的瀏覽器資料夾再做')
  const d = await (await fetch(new URL('./weapon_save.json', import.meta.url))).json()
  for (const k in d) localStorage[k] = typeof d[k] === 'string' ? d[k] : JSON.stringify(d[k])
}
async function until(f, sec, what) { for (let t = performance.now(); !f(); await nap(0.03)) if (performance.now() - t > sec * 1000) throw Error('等太久：' + what) }
// 站好、面向鏡頭右前方、手上拿 a、另一把是 b（sw 單手劍 gs 雙手劍 tw 雙刀 bo 弓 st 法杖），等到按下去就能換
export async function ready(a = 'sw', b = 'tw', { hour = 12, x = 512, y = 220, yaw = 2.2, dist = 4.2, pitch = 0.14 } = {}) {
  window.RC_QA = true // 弓、法杖還沒開賣，驗收才裝得上
  await until(() => window.__dbg?.heroRoot && window.__inv?.arms && window.__gameTime && __mpHost.weaponTrial, 120, '進場')
  const d = __dbg, C = d.CB, L = __inv.arms
  for (const m of d.MOBS) { m.X = m.hx = 1100; m.Y = m.hy = 1000 }
  for (const e of document.querySelectorAll('#rcChat,.rcq-track')) e.style.display = 'none'
  __gameTime.fix(hour); d.teleport(x, y); d.P.head = d.cam.yaw = yaw; d.cam.dist = dist; d.cam.pitch = pitch
  __mpHost.weaponTrial.choose(hand() === 'sw' ? '' : hand())
  if (L.on) L.toggle()
  L.put(1, ''); if (hand() !== a) L.put(0, a)
  if (!L.put(1, b) || hand() !== a) throw Error('裝不上 ' + a + '／' + b)
  C.hp = 200; C.st = 100; C.lock = null; C.engagedT = 1e4
  await until(() => C.blade.p === 1 && __mpHost.weaponTrial.choice === (a === 'sw' ? '' : a) && !__mpHost.weaponTrial.waits(b === 'sw' ? '' : b), 60, '武器備妥')
  await nap(0.5)
}
// 等待上限給得很寬：沒有顯示卡的機器一秒只跑幾格。
// 按一次切換鍵。畫面 0.35 秒換完；回傳換到哪一把
export async function swap() {
  const was = hand()
  for (const t of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(t, { code: 'KeyX', key: 'x', bubbles: true, cancelable: true }))
  await until(() => hand() !== was, 30, '換手'); await until(() => __dbg.CB.blade.p === 1, 60, '拿好')
  return hand()
}
// 切換鈕圖示閃：假裝另一把還要 sec 秒才備妥，按一次切換鍵，備妥後自己換過去
export async function blink(sec = 1.2) {
  const W = __mpHost.weaponTrial, real = W.waits, end = performance.now() + sec * 1000
  W.waits = (...a) => performance.now() < end || real.apply(W, a)
  try { return await swap() } finally { W.waits = real }
}
// 收到背後、從背後拔出（平常的動作，收 0.69 秒、拔 0.46 秒）
export async function stow() { const C = __dbg.CB; C.engagedT = 0; C.lock = null; C.blade.idle = 0; C.blade.dir = -1; await until(() => C.blade.p === 0, 60, '收好') }
export async function draw() { __dbg.CB.engagedT = 1e4; await until(() => __dbg.CB.blade.p === 1, 60, '拔好') }
// 劍盾還沒接進換手（盾沒開賣），只能直接換成那個樣子看收和拔
export async function shield() { __mpHost.weaponTrial.choose('sh'); await until(() => !!__dbg.CB.weaponFX, 30, '劍盾載入'); await nap(0.5) }
export const quality = (q) => document.querySelector(`#qSel button[data-q=${q}]`).onclick() // low mid high ultra extreme
