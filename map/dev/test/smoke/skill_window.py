"""v0.20 技能視窗進遊戲實測：三種畫面大小截圖、排版不出框不重疊、學會／升階／拖上快捷列／重整後還在、開關沒開時是原本的視窗。
在儲存庫根目錄執行 python3 map/dev/test/smoke/skill_window.py 截圖目錄（先接上 map/m、assets，並排 /tmp/rc_browser.lock）。不連正式站。"""
import json, re, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from smoke import ROOT, Local, sync_playwright

shots = Path(sys.argv[1]); shots.mkdir(parents=True, exist_ok=True)
http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT)))
threading.Thread(target=http.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{http.server_port}/map/'
ST = dict(str=41, agi=17, acc=9, int=5, luk=5, end=33)
SAVE = {'rc_cid': 'sk', 'rc_name': '測試', 'rc_grow': json.dumps(dict(lv=9, exp=900, st=ST, pts=80 - sum(v - 5 for v in ST.values()), kc={}, orb=4,
        sk=['cleave', 'dash', 'quake', 'flurry', 'heal', 'wall', 'enFire'], orbS={'gsGuard': 2})),
        'rc_hotbar_sk': json.dumps([dict(t='sk', id='cleave'), dict(t='sk', id='dash'), dict(t='it', id='potion')] + [None] * 17),
        'rc_inv_sk': json.dumps(dict(v=2, gold=400, inv=dict(potion=5))), 'rc_tut': json.dumps(dict(version=1, done=['move', 'camera', 'elaine', 'attack', 'risk'], ready=[]))}
LAYOUT = '''()=>{const P=document.querySelector('#skWin'),R=e=>e.getBoundingClientRect(),r=R(P),s=R(document.querySelector('#skBar')),b=[];
  if(r.left<0||r.top<0||r.right>innerWidth||r.bottom>s.top+1)b.push('出框或壓到快捷列 '+[r.left,r.top,r.right,r.bottom,s.top].map(Math.round));
  for(const e of P.querySelectorAll('.hd,.tb,.sb,.card,.nums>div,.conds li,.lad li,.nd strong,.nd small,.go,.why,.col,.path,.shelves'))if(e.scrollWidth>e.clientWidth+1&&e.clientWidth&&getComputedStyle(e).display!=='inline')b.push('橫向超出 '+e.className+' '+e.textContent.slice(0,12));
  for(const q of ['.shelves','.card','.lad']){const e=P.querySelector(q);if(e&&e.scrollHeight>e.clientHeight+1)b.push('要捲動 '+q+' '+e.scrollHeight+'>'+e.clientHeight)}
  const N=[...P.querySelectorAll('.nd')].map(e=>[e.dataset.k,R(e)]);for(let i=0;i<N.length;i++)for(let j=i+1;j<N.length;j++){const a=N[i][1],c=N[j][1];if(Math.min(a.right,c.right)-Math.max(a.left,c.left)>1&&Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top)>1)b.push('相疊 '+N[i][0]+' '+N[j][0])}
  return b}'''
fails = []


def check(name, good, info=''):
    print('通過' if good else '不過', name, '' if good else info, flush=True)
    if not good: fails.append(name)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--mute-audio', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1', '--js-flags=--max-old-space-size=1400'])
    ctx = b.new_context(viewport=dict(width=1920, height=1080)); p = ctx.new_page(); p.set_default_timeout(120000)
    errs = []; p.on('pageerror', lambda e: errs.append(str(e)[:200])); p.on('console', lambda m: errs.append(m.text[:200]) if '技能視窗載入失敗' in m.text else None)
    for z in ('sfx', 'bgm'): p.route(f'**/map/{z}/**', lambda r: r.abort())
    town = re.compile(r'/m/(SW\d|cloak|index\.json|[AH]\d{0,2}[A-Z]?\d*[f_.])')   # 記憶體有限：背景只留城裡房子
    p.route('**/map/m/**', lambda r: r.continue_() if town.search(r.request.url) else r.abort())
    ev = p.evaluate

    def enter():
        p.goto(base + 'index.html?go&q=low&mp=0&nopos&gt=11&wx=clear', wait_until='domcontentloaded')
        p.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual||!d.heroActs?.MH_DRAW||!window.__inv||!window.__grow?.get().derived||document.querySelector('#load:not(.out)'))return false;d.manual(true);return true}", polling=500, timeout=560000)

    def frame(n=3): ev('n=>{for(let i=0;i<n;i++)__dbg.frame(1,1/60)}', n)
    grow = lambda: json.loads(ev("localStorage.rc_grow"))

    # 開關沒開：原本的視窗
    p.goto(base + 'privacy.html'); ev('d=>{for(const k in d)localStorage[k]=d[k]}', SAVE)
    enter(); ev("dispatchEvent(new CustomEvent('rc:open-skills',{cancelable:true}))")
    old = ev("()=>[skWin.classList.contains('v20'),skWin.querySelectorAll('.row').length,performance.getEntriesByType('resource').filter(r=>/skill_window|skill_rules|skills020/.test(r.name)).length]")
    check('開關沒開：原本的視窗，也沒有多載檔案', old[0] is False and old[1] > 5 and old[2] == 0, old)

    p.add_init_script("window.RC_SK020='all'")
    enter(); p.wait_for_function('window.__skw20'); frame()
    ev("()=>{const d=__dbg;for(const m of d.MOBS){m.X=m.hx=1100;m.Y=m.hy=1000}d.teleport(512,220);d.cam.dist=4.6;d.cam.pitch=.12;d.frame(20,.033)}")
    ev("dispatchEvent(new CustomEvent('rc:open-skills',{cancelable:true}))"); p.wait_for_selector('#skWin.v20 .nd'); p.wait_for_timeout(800)
    for w, h in ((1920, 1080), (1366, 768), (1280, 720)):
        p.set_viewport_size(dict(width=w, height=h)); frame(); p.wait_for_timeout(300)
        for name, pick in (('單手劍', 'flurry'), ('雙手劍', 'gsLunge'), ('雙手劍_封印', 'gsWave'), ('雙刀', 'twCross'), ('弓', 'bowTriple'), ('法杖', 'iceSpear'), ('輔助', 'heal')):
            ev('k=>__skw20.open(k)', pick); p.wait_for_timeout(150); q = ev(LAYOUT)
            check(f'{w}×{h} {name}', not q, q)
            if name in ('雙手劍', '雙手劍_封印', '法杖') or w == 1920: p.screenshot(path=str(shots / f'{w}x{h}_{name}.jpg'), type='jpeg', quality=90)
    p.set_viewport_size(dict(width=1920, height=1080)); frame()

    ev("__skw20.open('gsLunge')"); p.click('[data-learn=gsLunge]'); g = grow(); check('新基礎技能：學會、不扣球', 'gsLunge' in g['sk'] and g['orb'] == 4, g)
    ev("__skw20.open('gsGuard')"); p.click('[data-learn=gsGuard]'); p.click('[data-learn=gsGuard]'); g = grow()
    check('稀有技能：學會再升一階，只扣自己的球', 'gsGuard' in g['sk'] and g['skT'].get('gsGuard') == 2 and 'orbS' not in g and g['orb'] == 4, g)
    ev("__skw20.open('cleave')"); d1 = int(ev("+skWin.querySelector('.nums .dmg b').textContent")); p.click('[data-learn=cleave]'); d2 = int(ev("+skWin.querySelector('.nums .dmg b').textContent")); g = grow()
    check('現有技能升階：扣 1 顆基礎球、傷害變高', g['skT'].get('cleave') == 2 and g['orb'] == 3 and d2 > d1, [g, d1, d2])
    ev("__skw20.open('heal')"); box = p.locator('.nd[data-k=heal] .fr').bounding_box(); to = p.locator('#skBar .sk[data-i="4"]').bounding_box()
    p.mouse.move(box['x'] + 30, box['y'] + 30); p.mouse.down(); p.mouse.move(box['x'] + 60, box['y'] + 80, steps=4); p.mouse.move(to['x'] + 15, to['y'] + 15, steps=6); p.mouse.up()
    bar = json.loads(ev('localStorage.rc_hotbar_sk')); check('拖到快捷列第 5 格', bar[4] == dict(t='sk', id='heal') and bar[0]['id'] == 'cleave', bar[:6])
    p.click('.nd[data-k=wall]'); check('只點一下是選取，不會亂放', ev("skWin.querySelector('.card h3').textContent") == '鐵壁' and json.loads(ev('localStorage.rc_hotbar_sk')) == bar)
    p.click('[data-put=wall]'); bar = json.loads(ev('localStorage.rc_hotbar_sk')); check('放上快捷列：放進第一個空格', bar[3] == dict(t='sk', id='wall'), bar[:6])
    p.keyboard.press('Escape'); check('Esc 關閉、遊戲接回操作', ev("skWin.hidden&&!RC_MODAL"))
    enter(); p.wait_for_function('window.__skw20'); ev("dispatchEvent(new CustomEvent('rc:open-skills',{cancelable:true}))"); ev("__skw20.open('cleave')")
    check('重整後還在：重斬第 2 階、鐵壁迎擊第 2 階', ev("skWin.querySelector('.nd[data-k=cleave] .pips').querySelectorAll('.on').length") == 2 and grow()['skT'] == {'gsGuard': 2, 'cleave': 2})
    check('沒有頁面錯誤', not errs, errs[:4])
    b.close()
print('全部通過' if not fails else '不過：' + '、'.join(fails)); sys.exit(bool(fails))
