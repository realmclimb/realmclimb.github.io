"""武器相關畫面的排版：鐵匠鋪、當前裝備、背包、技能窗、快捷列，在 1920×1080 與 1366×768 都不重疊、不出框、字不被切。
在儲存庫根目錄執行 python3 map/dev/test/smoke/weapon_layout.py 截圖目錄（先接上 map/m、assets）。不連正式站。"""
import json, re, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from smoke import ROOT, Local, sync_playwright

shots = Path(sys.argv[1]); shots.mkdir(parents=True, exist_ok=True)
http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT)))
threading.Thread(target=http.serve_forever, daemon=True).start()
fails = []
SK, IT = (lambda i: dict(t='sk', id=i)), (lambda i: dict(t='it', id=i))
BAR = [SK('cleave'), SK('pierce'), SK('flurry'), SK('fire'), IT('potion'), None, SK('heal'), IT('qpot'), SK('wall')] + [None] * 11
BAR2 = [SK('fire'), SK('missile'), SK('cleave'), None, IT('potion'), None, SK('heal'), IT('qpot'), SK('wall')] + [None] * 11
SAVE = {'rc_cid': 't1', 'rc_name': '測試', 'rc_hotbar_t1': json.dumps(BAR), 'rc_hotbar2_t1': json.dumps(BAR2),
        'rc_inv_t1': json.dumps(dict(v=2, gold=400, inv=dict(potion=5, qpot=5, pelt_wolf=12, tusk=4, ore_iron=9, meat=3), swords=['steel'], style='steel', h6=dict(w=[[0, 1, 0, 0, 0], [1, 2, 0, 0, 0]], td=0, ck=0))),
        'rc_grow': json.dumps(dict(lv=10, exp=9000, st=dict(str=20, agi=15, acc=5, int=20, luk=5, end=15), pts=0, kc={}, sk=['cleave', 'pierce', 'flurry', 'fire', 'missile', 'heal', 'wall'], orb=1)),
        'rc_tut': json.dumps(dict(version=1, done=['move', 'camera', 'elaine', 'attack', 'risk'], ready=[]))}
# 面板內：每一列的按鈕、圖示、文字互不相疊，沒有橫向捲動，字沒有被切掉
INSIDE = '''(sel)=>{const P=document.querySelector(sel),bad=[],R=e=>e.getBoundingClientRect(),pr=R(P);
  if(pr.left<0||pr.top<0||pr.right>innerWidth||pr.bottom>innerHeight)bad.push('面板超出畫面');
  const hit=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
  for(const e of P.querySelectorAll('*')){if(e.closest('svg'))continue;const s=getComputedStyle(e);
    if(e.scrollWidth>e.clientWidth+1&&e.clientWidth&&s.display!=='inline')bad.push('橫向超出：'+e.className+'｜'+e.textContent.slice(0,16));
    const kids=[...e.children].filter(c=>{const q=getComputedStyle(c);return q.position==='static'&&q.display!=='none'&&R(c).width&&R(c).height&&c.tagName!=='BR'});
    for(let i=0;i<kids.length;i++)for(let j=i+1;j<kids.length;j++)if(hit(R(kids[i]),R(kids[j]))&&getComputedStyle(kids[i]).display!=='inline'&&getComputedStyle(kids[j]).display!=='inline')bad.push('相疊：'+kids[i].textContent.slice(0,14)+'／'+kids[j].textContent.slice(0,14))}
  return bad}'''
# 平常畫面：快捷列、聊天、小地圖、血魔球、金幣、選單鈕、任務追蹤互不相疊
HUD = '''()=>{const s=['#skBar','#rcChat','#mm','#rcGold','.rcq-track','#rcClock','#bgmName'],bad=[],box=s.map(q=>{const e=document.querySelector(q);if(!e)return null;const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width&&r.height&&c.visibility!=='hidden'&&+c.opacity>.05?[q,r]:null}).filter(Boolean);
  for(let i=0;i<box.length;i++)for(let j=i+1;j<box.length;j++){const a=box[i][1],b=box[j][1],w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(w>1&&h>1)bad.push(box[i][0]+'×'+box[j][0]+' '+Math.round(w)+'×'+Math.round(h))}
  const row=[...document.querySelectorAll('#skBar .hbMain>*')].filter(e=>!e.hidden).map(e=>e.getBoundingClientRect()),bar=document.querySelector('#skBar').getBoundingClientRect();
  for(let i=1;i<row.length;i++)if(row[i].left<row[i-1].right-.5)bad.push('快捷列格子相疊 '+i);
  if(row[0].left<bar.left||row.at(-1).right>bar.right)bad.push('格子超出快捷列');
  for(const e of document.querySelectorAll('#skBar .hbMain .sk>span')){if(e.scrollWidth>e.clientWidth+1)bad.push('字被切：'+e.textContent);const g=document.createRange();g.selectNodeContents(e);if(g.getBoundingClientRect().height>26)bad.push('名字折成兩行：'+e.textContent)}
  return{bad,seen:box.map(b=>b[0]),bar:[bar.left,bar.right].map(Math.round),chat:Math.round(document.querySelector('#rcChat')?.getBoundingClientRect().right||0)}}'''


def check(name, good, info=''):
    print('通過' if good else '不過', name, '' if good else info, flush=True)
    if not good: fails.append(name)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--mute-audio', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1', '--js-flags=--max-old-space-size=1400'])
    p = b.new_context(viewport=dict(width=1920, height=1080)).new_page(); p.set_default_timeout(120000)
    errs = []; p.on('pageerror', lambda e: errs.append(str(e)[:200]))
    for z in ('sfx', 'bgm'): p.route(f'**/map/{z}/**', lambda r: r.abort())
    # 記憶體有限：背景只留城裡房子的一般版，近看用的細版（檔名帶 n）和其他模型不載
    town = re.compile(r'/m/(SW\d|cloak|index\.json|[AH]\d{0,2}[A-Z]?\d*[f_.])')
    p.route('**/map/m/**', lambda r: r.continue_() if town.search(r.request.url) else r.abort())
    p.add_init_script("Object.defineProperty(window,'__dbg',{configurable:true,set(d){Object.defineProperty(window,'__dbg',{value:d,writable:true,configurable:true});if(d?.renderer){d.renderer.render0=d.renderer.render.bind(d.renderer);d.renderer.render=()=>{}}}})")
    p.goto(f'http://127.0.0.1:{http.server_port}/map/privacy.html'); p.evaluate('d=>{for(const k in d)localStorage[k]=d[k]}', SAVE)
    p.goto(f'http://127.0.0.1:{http.server_port}/map/index.html?go&q=low&mp=0&nopos&gt=10&wx=clear', wait_until='domcontentloaded')
    p.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual||!d.heroActs?.MH_DRAW||!window.__inv?.arms||!__mpHost.weaponTrial||document.querySelector('#load:not(.out)'))return false;d.manual(true);return true}", polling=500, timeout=560000)
    ev = p.evaluate; p.wait_for_timeout(20000)   # 房子慢慢長出來
    ev('''()=>{const d=__dbg;for(const m of d.MOBS){m.X=m.hx=1100;m.Y=m.hy=1000}d.teleport(512,220);d.cam.dist=4.2;d.cam.pitch=.12;
      window.go=n=>{for(let i=0;i<n;i++)d.frame(1,1/60)};window.K=(t,c)=>document.body.dispatchEvent(new KeyboardEvent(t,{code:c,key:c.replace('Key',''),bubbles:true,cancelable:true}));window.tap=c=>{K('keydown',c);K('keyup',c)};go(60)}''')

    def shot(name):
        ev('()=>{go(2);__dbg.renderer.render0(__dbg.scene,__dbg.camera)}'); p.screenshot(path=str(shots / f'{name}.png'))

    def both(name, fn):
        for w, h in ((1920, 1080), (1366, 768)):
            p.set_viewport_size(dict(width=w, height=h)); p.wait_for_timeout(400); ev('go(30)'); fn(f'{w}x{h}'); shot(f'{name}_{w}x{h}')

    def panel(sel):
        def run(size):
            bad = ev(INSIDE, sel); check(f'{sel} {size} 不重疊、不出框', not bad, bad)
        return run
    # 鐵匠鋪：買之前
    ev("__inv.SHOP.talk('brock')"); p.click('[data-tab=purchase]'); both('1_鐵匠鋪', panel('#rcPanel'))
    p.locator('[data-a=buyArm][data-id=st]').scroll_into_view_if_needed(); both('1b_鐵匠鋪往下', panel('#rcPanel'))
    check('四種基礎武器標價：雙手劍、雙刀 60 金，弓、法杖製作中', [p.inner_text(f'[data-a=buyArm][data-id={k}]').replace('\u3000', ' ') for k in ('gs', 'tw', 'bo', 'st')] == ['購買 60 金'] * 2 + ['製作中'] * 2)
    p.click('[data-a=buyArm][data-id=gs]'); p.click('[data-a=buyArm][data-id=tw]'); p.keyboard.press('Escape'); p.wait_for_timeout(300)
    # 當前裝備：副武器空著、裝上之後
    ev("window.dispatchEvent(new CustomEvent('rc:open-equip',{cancelable:true}))"); both('2_當前裝備_副武器空著', panel('#rcPanel'))
    p.click('[data-a=putArm][data-i="1"][data-id=gs]'); both('3_當前裝備_裝上雙手劍', panel('#rcPanel')); p.keyboard.press('Escape'); p.wait_for_timeout(300)
    ev('()=>{__dbg.CB.engagedT=1e4;go(60)}'); p.wait_for_timeout(8000); ev('go(30)')

    def hud(size):
        r = ev(HUD); check(f'平常畫面 {size} 不重疊', not r['bad'], r); print(r, flush=True)
    check('切換格畫的是身上那款單手劍（青鋼）', ev("""async()=>{const m=await import('./dev/game/item_icons.mjs'),v=k=>m.weaponIcon(k).match(/viewBox="([^"]+)/)[1];return document.querySelector('#wpSwap .a svg').getAttribute('viewBox')===v('sword_steel')}"""))
    both('4_主武器快捷列', hud)
    ev("()=>{tap('KeyX');go(60)}"); check('換成雙手劍', ev('__inv.arms.kind()') == 'gs'); both('5_副武器快捷列', hud)
    ev("()=>{__dbg.CB.engagedT=0;__dbg.CB.lock=null;go(10);window.dispatchEvent(new Event('rc:open-skills',{cancelable:true}))}")

    def skills(size):
        panel('#skWin')(size); a, c = (ev("s=>{const r=document.querySelector(s).getBoundingClientRect();return[r.top,r.bottom]}", s) for s in ('#skWin', '#skBar')); check(f'技能窗 {size} 不蓋住快捷列', a[1] <= c[0] + 1, [a, c])
    both('6_技能窗', skills); p.keyboard.press('Escape'); p.wait_for_timeout(300)
    ev("window.dispatchEvent(new CustomEvent('rc:open-bag',{cancelable:true}))"); p.click('#rcPanel [data-sel=gs]'); both('7_背包', panel('#rcPanel')); p.keyboard.press('Escape')
    check('沒有頁面錯誤', not errs, errs); b.close()
http.shutdown()
sys.exit('沒過：' + '、'.join(fails) if fails else 0)
