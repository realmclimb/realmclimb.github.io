"""組隊、好友介面的輕量頁面測試與截圖。只載入正式介面模組，資料是替身，不開 3D、不連線。
用法（儲存庫根目錄）：python3 map/dev/test/social/ui_test.py 截圖目錄 [party] [friends]
SKIN=底圖.jpg 可換背景（只影響截圖）。"""
import os, sys, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
PARTS = sys.argv[2:] or ['party', 'friends']
SIZES = [(1280, 720), (1366, 768), (1920, 1080), (2560, 1440)]
fails, errs = [], []


class Local(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


def check(name, good, info=''):
    print('通過' if good else '不過', name, '' if good else info, flush=True)
    if not good: fails.append(name)


# 出框、壓到快捷列、文字被切掉（名字可以用刪節號）
LAYOUT = '''id=>{const P=document.getElementById(id),R=e=>e.getBoundingClientRect(),r=R(P),s=R(document.getElementById('skBar')),b=[];
 if(r.left<0||r.top<0||r.right>innerWidth||r.bottom>s.top+1)b.push('出框 '+[r.left,r.top,r.right,r.bottom,s.top].map(Math.round));
 for(const e of P.querySelectorAll('button,small,dd,dt,h2,h3,.ft,.kd,.note,.cn'))if(e.getClientRects().length&&getComputedStyle(e).textOverflow!=='ellipsis'&&getComputedStyle(e).display!=='inline'&&(e.scrollWidth>e.clientWidth+1))b.push('文字超出 '+e.className+' '+e.textContent.slice(0,14));
 for(const q of ['.ct','.seats'])for(const e of P.querySelectorAll(q))if(e.scrollHeight>e.clientHeight+1)b.push('要捲動 '+q+' '+e.scrollHeight+'>'+e.clientHeight);
 for(const e of P.querySelectorAll('button')){if(!e.getClientRects().length||e.disabled)continue;const q=R(e);if(q.top<r.top-1||q.bottom>r.bottom+1)b.push('按鈕出框 '+e.textContent)}
 return b}'''


def page(b, base, w, h, query='', touch=False):
    p = b.new_context(viewport=dict(width=w, height=h), has_touch=touch, is_mobile=touch).new_page()
    p.set_default_timeout(15000)
    p.on('pageerror', lambda e: errs.append(str(e)[:300]))
    p.route(lambda u: '127.0.0.1' not in u, lambda r: r.abort())
    if os.getenv('SKIN'): p.route('**/skin.jpg', lambda r: r.fulfill(path=os.environ['SKIN']))
    p.goto(base + 'map/dev/test/social/page.html?' + query)
    p.wait_for_function('window.ready&&document.getElementById("rcSocialCss")?.sheet')
    if os.getenv('SKIN'): p.evaluate("document.body.style.backgroundImage='url(skin.jpg)'")
    if touch: p.evaluate("document.body.classList.add('rc-touch')")
    p.wait_for_timeout(300)
    return p


def shot(p, name):
    p.screenshot(path=str(OUT / (name + '.jpg')), type='jpeg', quality=92)


def party(b, base):
    for w, h in SIZES:
        p = page(b, base, w, h); size = f'{w}x{h}'; ev = p.evaluate
        box = p.locator('#rcPartyFrame .mt').first.bounding_box()
        want = 146 * min(1.35, max(1, w / 1280))
        check(size + ' 隊友列寬度', abs(box['width'] - want) < 1.5, box)
        gold = p.locator('#rcGold').bounding_box()
        check(size + ' 隊友列不壓到金幣', box['y'] >= gold['y'] + gold['height'], [box, gold])
        shot(p, f'組隊_{size}_平常')
        ev("()=>{const m=fake.members;m[1].hp=46;m[2].hp=0;m[2].dead=true;m[2].dist=14;Object.assign(m[3],{dist:68.2,far:true,region:'克雷渡'})}"); p.wait_for_timeout(500)
        check(size + ' 血低、倒地、太遠', ev("[...document.querySelectorAll('.mt small span')].map(e=>e.textContent).join()") == '生命危險,倒地・14 公尺,較遠・69 公尺' and ev("[...document.querySelectorAll('.mt')].map(e=>e.className).join()") == 'mt low,mt down,mt far', ev("rcPartyFrame.innerText"))
        p.hover('#rcPartyFrame .mt:nth-child(3)'); p.wait_for_timeout(200)
        check(size + ' 滑過看詳細', '白露' in p.inner_text('#rcPartyTip') and '收不到共享經驗' in p.inner_text('#rcPartyTip'))
        shot(p, f'組隊_{size}_戰鬥')
        p.mouse.move(w / 2, h / 2); p.keyboard.press('p'); p.wait_for_timeout(350)
        check(size + ' 視窗排版', not (q := ev(LAYOUT, 'rcParty')), q)
        shot(p, f'組隊_{size}_視窗')
        p.click('#rcParty .seat:nth-child(2)'); p.wait_for_timeout(100)
        check(size + ' 隊員卡排版', not (q := ev(LAYOUT, 'rcParty')), q)
        shot(p, f'組隊_{size}_隊員卡')
        if w != 1280: p.context.close(); continue

        # ---- 以下只在 1280 跑：行為
        check('按鈕：標記位置', (p.click('#rcParty [data-mark]'), ev('RC_PARTY_MARK'))[1] == 'p2')
        check('標記再按一次取消', (p.click('#rcParty [data-mark]'), ev('RC_PARTY_MARK'))[1] == '')
        p.click('#rcParty [data-lead]'); p.wait_for_timeout(100)
        check('移交隊長後自己沒有管理按鈕', ev('fake.leader') == 'p2' and p.locator('#rcParty [data-kick]').is_hidden() and p.locator('#rcParty [name=who]').is_disabled())
        ev("fake.leader='p1';fake.emit()")
        ev("()=>{fake.members[1].online=false;fake.emit()}"); p.wait_for_timeout(100)
        check('離線者從左側消失、視窗寫離線、隊長可移出', ev("!rcPartyFrame.textContent.includes('米朵')&&document.querySelector('.seat.off small').textContent==='離線'") and p.locator('#rcParty [data-kick]').is_visible())
        check('離線提示', '米朵 離線，席位先保留' in ev('toasts'), ev('toasts'))
        shot(p, '組隊_離線')
        p.click('#rcParty [data-kick]'); check('移出', 'kick p2' in ev('fake.calls'))
        ev("()=>{fake.members.push(fake.mate('p5','老朋友',null,null,null,null,null,null,null,null,null));fake.members.at(-1).dead=fake.members.at(-1).far=null;fake.emit()}"); p.wait_for_timeout(100)
        p.click('#rcParty .seat[data-peer=p5]'); p.wait_for_timeout(80)
        t = p.inner_text('#rcParty .ct')
        check('舊版玩家缺欄位寫「—」', '等級 —' in t and 'null' not in ev('rcParty.innerText+rcPartyFrame.textContent') and 'NaN' not in ev('rcParty.innerText') and 'undefined' not in ev('rcParty.innerText'), t)
        shot(p, '組隊_舊版玩家')
        # 惡意名字
        bad = '<img src=x onerror=window.pwn=1>'
        ev("n=>{fake.members[1].name=n;fake.near[0].name=n;fake.incoming=[{peer:'n1',name:n,size:3}];fake.emit({type:'invite',from:'n1',name:n})}", bad); p.wait_for_timeout(300)
        check('名字是純文字', not ev("window.pwn||document.querySelector('#rcParty img,#rcPartyFrame img,#rcPartyInv img')") and ev("document.querySelector('#rcPartyInv b').textContent") == bad)
        shot(p, '組隊_惡意名字與邀請')
        ev("fake.incoming=[];fake.members[1].name='阿澈';fake.near[0].name='青禾';fake.emit()")
        # 鍵盤
        p.keyboard.press('Escape'); check('Esc 關閉', not ev('PARTY.isOpen') and not ev('RC_MODAL'))
        p.keyboard.press('p'); check('P 打開', ev('PARTY.isOpen'))
        ev('presses.length=0')
        for k in ['Space', 'r', 'x', '1', 'w']: p.keyboard.press(k)
        check('開著視窗按戰鬥鍵沒有反應', ev('presses.length') == 0 and ev('PARTY.isOpen'), ev('presses'))
        p.click('#rcParty [name=who]'); p.keyboard.type('pxo1 r'); check('打字不觸發快捷鍵、不關視窗', ev("document.querySelector('[name=who]').value") == 'pxo1 r' and ev('PARTY.isOpen') and ev('presses.length') == 0)
        p.keyboard.press('Enter'); p.wait_for_timeout(60); check('找不到玩家會說明', '找不到線上玩家' in p.inner_text('#rcParty .ft'))
        p.fill('#rcParty [name=who]', '石墨'); p.keyboard.press('Enter'); p.wait_for_timeout(100)
        check('輸入名字邀請、席位顯示邀請中', 'invite 石墨' in ev('fake.calls') and '邀請中・60 秒' in p.inner_text('#rcParty .seats') and ev("document.querySelector('[name=who]').value") == '')
        p.click('#rcParty [data-inv=n1]'); check('附近玩家邀請', 'invite n1' in ev('fake.calls'))
        p.keyboard.press('Escape'); check('打字中 Esc 也關閉並放開鍵盤', not ev('PARTY.isOpen') and not ev('RC_TYPING'))
        p.keyboard.press('p'); p.keyboard.press('p'); check('P 再按一次關閉', not ev('PARTY.isOpen'))
        p.keyboard.press('1'); check('關閉後快捷鍵恢復', 'skill1' in ev('presses'))
        # 攻略團
        p.keyboard.press('p'); p.click('#rcParty [data-tab=raid]'); p.wait_for_timeout(80); check('攻略團即將開放', '即將開放' in p.inner_text('#rcParty .rd')); shot(p, '組隊_攻略團'); p.click('#rcParty [data-tab=party]')
        p.click('#rcParty .seat:nth-child(1)'); p.click('#rcParty [data-leave]'); p.wait_for_timeout(80)
        check('離開後只剩自己一席、左側收起', ev('fake.id') == '' and p.locator('#rcPartyFrame').is_hidden() and p.locator('#rcParty .seat.em').count() == 5)
        shot(p, '組隊_沒有隊伍'); p.keyboard.press('Escape')
        # 邀請卡
        ev("fake.incoming=[{peer:'n1',name:'青禾',size:3},{peer:'n2',name:'石墨',size:1}];fake.emit({type:'invite',from:'n1',name:'青禾'})"); p.wait_for_timeout(500)
        t = p.inner_text('#rcPartyInv'); check('邀請卡內容', '等級 6・單手劍・目前 3 人・剩' in t and '新隊伍' in t, t); shot(p, '組隊_邀請卡')
        p.keyboard.press('y'); p.wait_for_timeout(100); check('Y 接受最上面那張', 'accept n1' in ev('fake.calls'))
        p.keyboard.press('n'); p.wait_for_timeout(100); check('N 婉拒下一張', 'decline n2' in ev('fake.calls') and p.locator('#rcPartyInv .card').count() == 0)
        # 隊長斷線
        ev("()=>{fake.id='z';fake.leader='p2';fake.members=[fake.me(),fake.mate('p2','米朵',9,'bo',200,210,58,96,12,.7),fake.mate('p3','阿澈',7,'tw',150,172,40,88,8,-1.2)];fake.emit();fake.members[1].online=false;fake.leader='p1';fake.emit()}")
        check('隊長斷線提示', ev("toasts.at(-1)") == '米朵 離線，由最早入隊的你接任隊長', ev('toasts'))
        # 不重建與耗時：六人、每格血量位置都變
        r = ev('''async()=>{fake.members=[fake.me(),...[2,3,4,5,6].map(i=>fake.mate('p'+i,'隊友'+i,i,'sw',100,100,50,50,10+i,1))];fake.near=[...Array(12)].map((_,i)=>fake.mate('q'+i,'路人'+i,i+1,'st',50,50,20,20,5+i,0));fake.emit();
          let adds=0;const o=new MutationObserver(l=>{for(const m of l)for(const n of m.addedNodes)if(n.nodeType===1)adds++});o.observe(rcPartyFrame,{childList:true,subtree:true});o.observe(rcParty,{childList:true,subtree:true});
          const run=()=>{const t=[];for(let i=0;i<400;i++){for(const m of fake.members){m.hp=20+i%80;m.dist=5+i%60;m.far=m.dist>40;m.angle=i/9}const a=performance.now();PARTY.refresh();t.push(performance.now()-a)}t.sort((a,b)=>a-b);return [t[200],t[380],t[399]]};
          const closed=run();PARTY.open();await 0;await 0;adds=0;const opened=run();await 0;PARTY.close();return {closed,opened,adds}}''')
        print('更新一次的耗時（毫秒，中位／95%／最長）只有左側列', [round(v, 2) for v in r['closed']], '視窗開著', [round(v, 2) for v in r['opened']], flush=True)
        check('更新不重建節點', r['adds'] == 0, r); check('更新耗時中位低於 2 毫秒', r['closed'][0] < 2 and r['opened'][0] < 2, r)
        p.context.close()
    for w, h in [(390, 844), (844, 390)]:
        p = page(b, base, w, h, touch=True); p.tap('#rcPartyOpen'); p.wait_for_timeout(300)
        q = p.evaluate("()=>{const r=rcParty.getBoundingClientRect(),b=[];if(r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)b.push('出框');for(const e of rcParty.querySelectorAll('.rw,.sh,.hd,.ft,.ac,dl'))if(e.scrollWidth>e.clientWidth+1)b.push('橫向超出 '+e.className);return b}")
        check(f'手機 {w}x{h}', not q, q); shot(p, f'組隊_手機{w}')
        p.tap('#rcParty [data-inv=n1]'); check(f'手機 {w} 點得到附近玩家', 'invite n1' in p.evaluate('fake.calls')); p.tap('#rcParty [data-x]')
        check(f'手機 {w} 關閉', not p.evaluate('PARTY.isOpen')); p.context.close()


if __name__ == '__main__':
    http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT)))
    threading.Thread(target=http.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv('CHROME') or which('chromium'), args=['--mute-audio'])
        for part in PARTS:
            globals()[part](b, f'http://127.0.0.1:{http.server_port}/')
        b.close()
    check('沒有頁面錯誤', not errs, errs[:5])
    print('結果：', '全部通過' if not fails else f'{len(fails)} 項不過：{fails}')
    sys.exit(1 if fails else 0)
