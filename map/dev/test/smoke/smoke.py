"""正式地圖戰鬥冒煙測試。在儲存庫根目錄執行 python3 map/dev/test/smoke/smoke.py。
需 Python Playwright、Chromium、npm install --no-save --no-package-lock three@0.128.0。
亦可用 THREE 指向已安裝的 three 套件目錄。指定模式全通過回傳 0，失敗回傳 1。
每格固定 1/30 秒，報告為手動 frame 的實際耗時，含介面更新，不含 WebGL 繪製。
"""
import argparse
import os
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]


class Local(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def scripts():
    """12-22 起正式頁改用站上的 map/vendor/three-0.128.0，這裡只給還沒改的舊頁面與比對工具用。"""
    folder = os.getenv('THREE')
    if not folder:
        folder = next((p / 'node_modules/three' for p in (ROOT, *ROOT.parents)
                       if (p / 'node_modules/three/build/three.min.js').is_file()), None)
    if not folder:
        raise RuntimeError('找不到 three@0.128.0，請見檔首安裝說明')
    base = Path(folder)
    return {
        'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js': base / 'build/three.min.js',
        **{f'https://cdn.jsdelivr.net/npm/three@0.128.0/{path}': base / path for path in
           ('examples/js/loaders/GLTFLoader.js', 'examples/js/utils/SkeletonUtils.js')},
    }


def female_preview():
    """只在測試回應模擬 heroSet 接線。正式版接好後，改用 --female 直接驗收。"""
    html = (ROOT / 'map/index.html').read_text(encoding='utf-8')
    changes = [
        ('async function loadHero(){try{',
         """let parseFemale;
async function loadHero(){try{
 const [mod, male, female] = await Promise.all([import('./dev/animation/hero_retarget.mjs'),
   loadJSON('cc/base_m.json'), loadJSON('cc/base_f.json')]);
 parseFemale = mod.femaleMeshyParser(THREE, male, female);"""),
        ("if(MHJ&&RT&&CCH.api.S.sex==='m'&&!/oldmh/.test(location.search)){",
         """if(MHJ&&RT&&!/oldmh/.test(location.search)){
 const female=CCH.api.S.sex==='f';"""),
        ('const c=THREE.AnimationClip.parse(MHJ[n]);',
         'const c=female?parseFemale(MHJ[n]):THREE.AnimationClip.parse(MHJ[n]);'),
        ('for(const t of c.tracks)if(/Hips\\.position$/.test(t.name))for(let i=0;i<t.values.length;i++)t.values[i]*=f;',
         'if(!female)for(const t of c.tracks)if(t.name==="mixamorigHips.position")for(let i=0;i<t.values.length;i++)t.values[i]*=f;'),
    ]
    for before, after in changes:
        if html.count(before) != 1:
            raise RuntimeError('測試接線位置已變更，正式接入後請用 --female')
        html = html.replace(before, after)
    return html


def check(browser, url, files, old, female, preview):
    errors = []
    page = browser.new_page(viewport={'width': 640, 'height': 360})
    if female:
        page.add_init_script("localStorage.setItem('rc_look', btoa(JSON.stringify({sex:'f'})))")
    if preview:
        html = female_preview()
        page.route(url, lambda r: r.fulfill(body=html, content_type='text/html; charset=utf-8'))
    page.on('pageerror', lambda e: errors.append(e.stack or str(e)))

    def console(message):
        if message.type == 'error' or message.text.startswith(
                ('hero fail', 'creature fail', 'cc fail', 'wolf anim fail', 'model fail', 'act1 load fail')):
            errors.append(message.text[:500])

    page.on('console', console)

    def serve_script(route):
        route.fulfill(path=files[route.request.url], content_type='application/javascript')

    for src in files:
        page.route(src, serve_script)
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    try:
        page.goto(url + ('&oldmh' if old else ''), wait_until='domcontentloaded')
        page.wait_for_function("""() => {
          const d = window.__dbg
          if (!d) return false
          d.manual(true)
          // 等生物與背景模型佇列結束，避免用特定物種充當完成訊號。
          return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady
        }""", polling=100, timeout=120000)
        species = set(page.evaluate('__dbg.MOBS.map(m=>m.sp)'))
        if species != {'boar', 'wolf', 'lynx', 'deer', 'croc', 'ibex'}:  # 12-21 岩羊改成正常載入
            raise RuntimeError(f'試玩版生物清單有異常 {sorted(species)}')
        if female:
            page.evaluate(VERIFY_FEMALE)
        result = page.evaluate(TEST, {'old': old, 'female': female})
        print('動作通過', ' → '.join(result['seen']))
        print('近景灰狼', result['near'], '隻，各模式累計格數（三隻合計）', result['modes'], result['moves'])
        for label, key in [('全程', 'all'), ('圍攻', 'wolves')]:
            n, median, p95 = result[key]
            print(f'{label} {n} 格，邏輯耗時中位數 {median:.2f} ms，P95 {p95:.2f} ms', flush=True)
        # 手動批次佔用主執行緒，等頁面實際處理過計時器和下一次畫面更新再關閉。
        page.evaluate('''() => new Promise(resolve =>
            requestAnimationFrame(() => setTimeout(resolve, 300)))''')
    finally:
        page.close()
        for error in errors:
            print(error, file=sys.stderr)
    if errors:
        raise RuntimeError(f'{len(errors)} 個頁面錯誤')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--female-preview', action='store_true', help='女性 Meshy，僅在本機回應模擬接線')
    mode.add_argument('--female', action='store_true', help='女性 Meshy，直接驗收正式頁面')
    args = parser.parse_args()
    female = args.female or args.female_preview
    files = scripts()
    for path in files.values():
        if not path.is_file():
            raise FileNotFoundError(f'缺少 three r128 檔案 {path}')
    handler = partial(Local, directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        url = f'http://127.0.0.1:{server.server_port}/map/index.html?go&q=low'
        failed = False
        for old in ([False] if female else [False, True]):
            label = '女性 Meshy' if female else ('舊片段' if old else 'Meshy')
            print(label, '（測試接線）' if args.female_preview else '', flush=True)
            try:
                check(browser, url, files, old, female, args.female_preview)
            except Exception as error:
                print(error, file=sys.stderr)
                failed = True
        browser.close()
        server.shutdown()
        return int(failed)


# 同名片段可能仍套用男性旋轉，或在 heroSet 又把髖位移乘了一次。直接比對播放器資料。
VERIFY_FEMALE = """async () => {
  const [mod, stride, male, female, clips] = await Promise.all([
    import('./dev/animation/hero_retarget.mjs'), import('./dev/animation/hero_contact.mjs'),
    ...['cc/base_m.json','cc/base_f.json','c/hero_meshy.json'].map(path => fetch(path).then(r => r.json()))
  ])
  const parse = mod.femaleMeshyParser(THREE, male, female)
  for (const [name, raw] of Object.entries(clips)) {
    const clip = window.__dbg.heroActs[name]?.getClip()
    if (!clip) throw Error('缺少女性片段 ' + name)
    const reference = parse(raw)
    // T109 與本機播放器相同，重定向後再平滑雙臂與解鞋底承重，所有軌道仍逐值比對。
    if (name === 'MH_IDLE0') stride.smoothRest(THREE, reference, 'f')
    if (name === 'MH_WALK' && !stride.bakeStride(THREE, window.__dbg.heroRoot, reference))
      throw Error('女性步幅校正失敗')
    if (name === 'MH_ROLL') window.__mpHost.alignRoll(reference)
    // T117 在女性轉接、步幅校正完成後對齊空手擺臂，包含新增的位置軌。
    stride.balanceArms(THREE, window.__dbg.heroRoot, reference, 'f')
    for (const track of reference.tracks) {
      const v = clip.tracks.find(t => t.name === track.name)?.values
      if (!v || v.length !== track.values.length ||
          !v.every((x,i) => Math.abs(x - track.values[i]) < 1e-6))
        throw Error('女性軌道不符 ' + name + ' ' + track.name)
    }
  }
}"""


TEST = r"""({old, female}) => {
  const d = window.__dbg, {CB, M1H, keys, heroActs, P} = d
  const times = [], seen = [], wolves = d.MOBS.filter(m => m.sp === 'wolf').slice(0, 3)
  const check = (ok, label) => {
    if (!ok) throw Error(label + '，第 ' + times.length + ' 格，heroCur=' + d.heroCur +
      '，體力=' + CB.st.toFixed(1) + '，位置=' + [P.X,P.Y].map(Math.round))
  }
  check(THREE.REVISION === '128', 'three 版本錯誤')
  check(d.CCH?.api.S.sex === (female ? 'f' : 'm') && d.heroRoot === d.CCH.root(), '創角身體不符')
  check(!!heroActs.MH_A1 === !old, 'Meshy 開關失效')
  check(wolves.length === 3 && wolves.every(m => m.cb && m.rig), '灰狼未就緒')
  const press = d.cbPress
  const expected = (mh, legacy) => old ? legacy : 'MH_' + mh
  const active = a => a?.isScheduled() && a.enabled && a.getEffectiveWeight() > 0
  // 只略過逐格的 WebGL 繪製，保留地圖、角色、動畫、特效、碰撞和介面更新。
  const render = d.renderer.render
  const draw = () => render.call(d.renderer, d.scene, d.camera)
  d.renderer.render = () => {}
  function frames(count) {
    for (let i = 0; i < count; i++) {
      const start = performance.now()
      d.frame(1, 1/30)
      times.push(performance.now() - start)
    }
  }
  function until(done, label, limit = 90) {
    for (let i = 0; i < limit && !done(); i++) frames(1)
    check(done(), label + ' 逾時')
  }
  function clip(key, name) {
    const a = heroActs[d.heroCur]
    check(d.heroCur === key && active(a) && a.time > 0 && a.getClip().name === name,
          '預期 ' + key + ' → ' + name + '，實際 ' + a?.getClip().name)
    seen.push(name)
  }
  const diagonal = '1H_Melee_Attack_Slice_Diagonal', horizontal = '1H_Melee_Attack_Slice_Horizontal'
  const chop = '1H_Melee_Attack_Chop'
  function attack(move, mh, legacy, input = 'atk') {
    const name = expected(mh, legacy)
    const cold = !old && CB.blade.p === 0
    press(input)
    if (cold) {
      check(!CB.atk && CB.blade.request === input, '背劍時沒有先拔劍')
      until(() => CB.blade.p >= 24/54, '拔劍握柄', 10)
      check(!CB.atk && CB.sword.parent.name.endsWith('RightHand'), '換手格錯誤')
      until(() => !!CB.atk, '拔劍後出招', 12)
    }
    frames(4)
    check(CB.atk?.A === move && move.clip === name, '招式不符 ' + name)
    clip(name, name)
    if (move === M1H.b) draw()
    until(() => !CB.atk, name)
  }
  function light(n) {
    attack(M1H.light[n-1], 'A'+n, [diagonal, horizontal, chop][n-1])
  }
  function dodge(roll) {
    const x = P.X, y = P.Y
    keys.KeyW = roll
    press('dodge')
    if (roll) check(CB.dodgeI === .38 && CB.dodge.G.dur === .56, '翻滾時間或無敵窗改變')
    keys.KeyW = false
    frames(4)
    const key = roll ? 'Dodge_Forward' : 'Dodge_Backward'
    check(CB.dodge?.kind === (roll ? 'roll' : 'back'), '閃避方向錯誤')
    clip(key, expected(roll ? 'ROLL' : 'BACK', key))
    until(() => !CB.dodge, key)
    if (roll) check(Math.abs(Math.hypot(P.X-x,P.Y-y)-4.34)<.01, '平地翻滾距離錯誤')
    check(CB.dashWin > 0, '未進入閃避接招窗')
  }
  // 分層播放的上下半身片段由原始軌道篩選而來，以軌道身分核對來源。
  function split(upper, source, lower, legSource) {
    const actions = heroActs.Idle.getMixer()._actions.filter(active)
    const u = actions.find(a => a.getClip().name === upper)?.getClip()
    const l = actions.find(a => a.getClip().name === lower)
    const tracks = heroActs[source]?.getClip().tracks
    const legTracks = heroActs[legSource]?.getClip().tracks
    check(l?.getClip().tracks.length && l.getClip().tracks.every(t => legTracks?.includes(t)),
          '下半身來源錯誤 ' + lower + ' / ' + legSource)
    check(d.heroCur === '__split' && u?.tracks.length && u.tracks.every(t => tracks?.includes(t)) &&
          l && l.time > 0, '分層播放錯誤 ' + upper + ' / ' + source)
    seen.push(upper + '(' + source + ')+' + lower + '(' + legSource + ')')
  }
  // 讓體力與連擊窗自然恢復，不寫入戰鬥狀態。
  function rest() {
    until(() => !CB.comboT && CB.st >= 85, '回復體力', 150)
    d.teleport(250,385)
    frames(3)
  }
  try {
    rest()
    if (!old) {
      check(heroActs.MH_DRAW && heroActs.MH_SHEATHE && CB.sword.parent.name.endsWith('Spine2'), '初始背劍')
      press('atk'); frames(3)
      keys.KeyW = true; press('dodge'); keys.KeyW = false
      check(CB.dodge?.kind === 'roll' && !CB.blade.request && !CB.atk, '翻滾未取消拔劍')
      until(() => !CB.dodge && !CB.engagedT, '翻滾後脫戰', 120)
      check(!CB.atk && CB.blade.p === 1, '取消後誤出招或未進入持劍')
      frames(117)
      check(CB.blade.p === 1, '提早收劍')
      until(() => CB.blade.dir < 0, '四秒自動收劍', 6)
      until(() => CB.blade.p === 0, '收劍完畢', 24)
      check(CB.sword.parent.name.endsWith('Spine2'), '收劍沒有掛回背部')
      rest()
    }
    light(1); light(2); light(3)
    rest()
    press('heavy')
    until(() => CB.charge?.k === 1, '蓄力')
    split('U_Chop', expected('HV',chop), 'L_Stand', expected('BLOCK','Sword_Block'))
    attack(M1H.heavy, 'HV', chop, 'heavyUp')
    rest()
    light(1); attack(M1H.a2, 'KICK', 'Unarmed_Melee_Attack_Kick', 'heavy')
    rest()
    light(1); light(2); attack(M1H.b, 'SPIN', horizontal, 'heavy')
    rest()
    dodge(false); attack(M1H.back, 'THRUST', '1H_Melee_Attack_Stab')
    rest()
    keys.KeyW = true
    frames(8)
    clip(expected('WALK','Running_A'), expected('WALK','Running_A'))
    keys.ShiftLeft = true
    frames(2)
    if (!old) check(active(heroActs.MH_WALK) && active(heroActs.MH_RUN), '走跑沒有混合')
    frames(14)
    check(CB.sprintT >= .3, '衝刺未成立')
    clip(expected('RUN','Running_A'), expected('RUN','Running_A'))
    attack(M1H.sprint, 'JUMP', chop)
    keys.KeyW = keys.ShiftLeft = false
    rest()
    dodge(true); attack(M1H.dodge, 'TURN', horizontal)
    rest()
    const x = P.X, y = P.Y
    press('block')
    keys.KeyW = true
    frames(18)
    check(CB.guard && Math.hypot(P.X-x,P.Y-y) > .1, '格擋時沒有行走')
    split('U_Block', expected('BLOCK','Sword_Block'), 'L_f', expected('WALK','Running_A'))
    keys.KeyW = false
    press('unblock')
    frames(5)
    check(!CB.guard, '未解除格擋')
    rest()
    const start = times.length
    const modes = {gait:0, pn:0, once:0}, moves = new Set(), near = new Set()
    d.cbSpawnWolves(3)
    check(wolves.every(m => m.cb.agg), '三隻灰狼沒有進入戰鬥')
    // 用 chooseMove 原有的測試佇列固定狼群前三次選招。實際出招者、追擊與命中由遊戲決定。
    const plan = ['wolf_leap', 'wolf_snap', 'wolf_bite']
    const queue = plan.slice()
    const played = new Set()
    for (const m of wolves) m.cb.force = queue
    for (let i=0; i<240; i++) {
      frames(1)
      if (i === 30) draw()
      for (const m of wolves) {
        const r = m.rig
        if (!r.on) continue
        near.add(m)
        if (r.mode === 'pn') {
          check(Number.isFinite(r.pn.time), '灰狼撲擊時間無效')
          if (active(r.actions.M_wolf_jump_loop)) played.add('wolf_leap')
          if (active(r.actions.M_leopard_skill_feipu)) played.add('wolf_bite')
          modes.pn++
          moves.add(m.cb.mv)
        } else if (r.mode === 'show') {
          // 警戒姿勢和長嚎共用原片，演出狀態只在 os 存段號，沒有單次動作的 n。
          const a = r.actions.M_wolf_idle1
          check(['howl','low'].includes(m.cb.show) && r.os?.key === 'show0' &&
                active(a) && Number.isFinite(a.time), '灰狼警戒演出未播放 '+[m.cb.show,r.os?.key,a?.time])
        } else if (r.os) {
          check(r.actions[r.os.n]?.isScheduled(), '灰狼單次動作未播放 '+[r.mode,r.os.key,r.os.n,m.cb.st])
          if (active(r.actions[r.os.n])) played.add(r.os.n)
          modes.once++
          moves.add(r.os.n)
        } else if (r.last && r.actions[r.last]?.isScheduled()) modes.gait++
      }
    }
    const stats = values => {
      const a = values.slice().sort((a,b) => a-b)
      return [a.length, (a[(a.length-1)>>1]+a[a.length>>1])/2, a[Math.ceil(a.length*.95)-1]]
    }
    const report = {seen, modes, moves:[...moves], played:[...played], near:near.size, all:stats(times), wolves:stats(times.slice(start))}
    check(near.size === 3 && Object.values(modes).every(n => n>0) &&
          plan.every(name => moves.has(name) && played.has(name)), JSON.stringify(report))
    return report
  } finally {
    d.renderer.render = render
  }
}"""


if __name__ == '__main__':
    sys.exit(main())
