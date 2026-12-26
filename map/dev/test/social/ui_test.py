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
        ev("()=>{fake.members[3].dist=151}"); p.wait_for_timeout(300)
        check(size + ' 三位數距離放得下', ev("[...document.querySelectorAll('.mt')].every(e=>{const s=e.querySelector('small span').getBoundingClientRect(),w=e.querySelector('.wp').getBoundingClientRect(),r=e.getBoundingClientRect();return s.right<=r.right-3&&(s.left>=w.right||s.right<=w.left||s.top>=w.bottom-3)})")); ev('fake.members[3].dist=68.2')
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
        ev("fake.incoming=[{peer:'n1',name:'青禾',size:3,left:41},{peer:'n2',name:'石墨',size:1}];fake.emit({type:'invite',from:'n1',name:'青禾'})"); p.wait_for_timeout(500)
        t = p.inner_text('#rcPartyInv'); check('邀請卡內容', '等級 6・單手劍・目前 3 人・剩 41 秒' in t and '新隊伍' in t, t); shot(p, '組隊_邀請卡')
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


def friends(b, base):
    for w, h in SIZES:
        p = page(b, base, w, h, 'friends'); size = f'{w}x{h}'; ev = p.evaluate
        p.wait_for_function('FRIENDS.enabled')
        if w == 1280:
            check('上線時一張總結，不逐則洗聊天欄', '你有 2 則未讀私訊' in p.inner_text('#rcWhisper') and ev("document.querySelectorAll('#rcChat .pm').length") == 0); shot(p, '好友_上線未讀')
        p.keyboard.press('o'); p.wait_for_timeout(350)
        check(size + ' O 打開並跳到有未讀的人', ev('FRIENDS.isOpen') and p.inner_text('#rcFriend .who h3') == '白露')
        check(size + ' 對話排版', not (q := ev(LAYOUT, 'rcFriend')), q); shot(p, f'好友_{size}_私訊')
        p.click('#rcFriend [data-act=add]'); p.wait_for_timeout(150)
        check(size + ' 加好友排版', not (q := ev(LAYOUT, 'rcFriend')), q); shot(p, f'好友_{size}_加好友')
        if w != 1280: p.context.close(); continue
        T = lambda s='#rcFriend': p.inner_text(s)
        check('讀了就標已讀到最後一則', any(c.startswith('read b2c3d4 ') for c in ev('fakeF.calls')) and p.locator('#rcFriend .fr u:visible').count() == 0)
        names = ev("[...document.querySelectorAll('#rcFriend button.fr b span')].filter(e=>e.getClientRects().length).map(e=>e.textContent).join()")
        check('線上在前、離線也叫得出名字', names == '米朵,白露,石墨,阿澈,小滿', names)
        subs = ev("[...document.querySelectorAll('#rcFriend .fr.off small')].filter(e=>e.getClientRects().length).map(e=>e.textContent).join()")
        check('離線只寫「離線」', subs == '離線,離線', subs)
        check('附近只列 40 公尺內；已是好友不能再加', '小滿' not in T('#rcFriend .ad') and '已是好友' in T('#rcFriend .ad'), T('#rcFriend .ad'))
        check('看得到自己的好友碼', 'K7M2 QX94 TB3H' in T('#rcFriend .code'))
        p.click('#rcFriend [data-peer=n1]'); p.wait_for_timeout(150); check('點附近玩家加好友', 'add n1' in ev('fakeF.calls') and '已送出' in T('#rcFriend .ad') and '已送出好友邀請給 青禾' in T('#rcFriend .ft'))
        p.fill('#rcFriend [name=code]', 'k7m2 qx94 tb3h'); p.keyboard.press('Enter'); p.wait_for_timeout(80); check('擋下自己的好友碼', '你自己的好友碼' in T('#rcFriend .ft'))
        p.fill('#rcFriend [name=code]', '黑白打'); p.keyboard.press('Enter'); p.wait_for_timeout(80); check('好友碼長度不對', '12 個' in T('#rcFriend .ft'))
        p.fill('#rcFriend [name=code]', 'aaaa bbbb cccc'); p.keyboard.press('Enter'); p.wait_for_timeout(150); check('用好友碼加', 'add AAAABBBBCCCC' in ev('fakeF.calls'))
        p.click('#rcFriend [data-tab=q]'); p.wait_for_timeout(100); t = T('#rcFriend .ls'); check('邀請頁：看得到誰想加我和等級、沒用附近加的寫「—」', '青禾' in t and 'Lv.6' in t and '—（FF00）' in t and '等對方接受' in t, t)
        check('邀請頁排版', not (q := ev(LAYOUT, 'rcFriend')), q); shot(p, '好友_邀請')
        p.click('#rcFriend [data-act=accept]'); p.wait_for_timeout(200); check('接受後直接打開對話', T('#rcFriend .who h3') == '青禾' and '打個招呼' in T('#rcFriend .ch'))
        shot(p, '好友_空對話')
        # 私訊：純文字、長度、重複送、失敗還字
        p.click('#rcFriend .fr:has-text("米朵")'); p.wait_for_timeout(100)
        bad = '<img src=x onerror=window.pwn=1> pxo1'
        ev('presses.length=0'); p.click('#rcFriend [name=msg]'); p.keyboard.type(bad); check('打字不觸發快捷鍵', ev('presses.length') == 0 and ev('FRIENDS.isOpen'))
        ev('fakeF.slow=250'); p.keyboard.press('Enter'); p.wait_for_timeout(80); check('送出中先看得到', p.locator('#rcFriend .ms.going').count() == 1)
        p.wait_for_timeout(700); ev('fakeF.slow=0')
        check('訊息是純文字、只出現一次', not ev("window.pwn||document.querySelector('#rcFriend img,#rcChat img')") and ev("[...document.querySelectorAll('#rcFriend .ms')].filter(e=>e.textContent.startsWith('<img')).length") == 1)
        check('自己送的也進聊天欄（紫色）', '你對 米朵 悄悄說' in p.inner_text('#rcChat .pm') and ev("getComputedStyle(document.querySelector('#rcChat .pm')).color") == 'rgb(227, 187, 255)')
        p.fill('#rcFriend [name=msg]', '🐺' * 130); check('最多 120 字', ev("[...document.querySelector('#rcFriend [name=msg]').value].length") == 120 and '120 / 120' in T('#rcFriend .n120'))
        ev("fakeF.fail='limit'"); p.keyboard.press('Enter'); p.wait_for_timeout(120); check('失敗說原因並還回文字', '太快' in T('#rcFriend .ft') and ev("document.querySelector('#rcFriend [name=msg]').value.length") > 0); ev("fakeF.fail=''"); p.fill('#rcFriend [name=msg]', '')
        p.click('#rcFriend .fr:has-text("阿澈")'); p.wait_for_timeout(120); p.fill('#rcFriend [name=msg]', '我先去碼頭'); p.keyboard.press('Enter'); p.wait_for_timeout(200)
        check('離線好友：對方上線後會收到、不能邀請組隊', p.locator('#rcFriend .wt').is_visible() and p.locator('#rcFriend [data-act=invite]').is_hidden()); shot(p, '好友_離線')
        ev("()=>{const l=fakeF.db.f1;l.length=0;for(let i=0;i<50;i++)l.push({seq:1000+i,mine:i%3===0,body:'第 '+i+' 則',sent:new Date(Date.now()-60000*(50-i)).toISOString(),seen:true})}")
        p.click('#rcFriend .fr:has-text("米朵")'); p.wait_for_timeout(150)
        ev("fakeF.seq=2000;fakeF.receive('f1','第五十一則')"); p.wait_for_timeout(200)
        r = ev("()=>{const l=document.querySelector('#rcFriend .log');return [l.querySelectorAll('.ms').length,l.querySelector('.ms').textContent,l.scrollHeight-l.scrollTop-l.clientHeight<2]}")
        check('滿 50 則時最舊的退場、捲到最新', r == [50, '第 1 則', True], r)
        check('開著對話收到就算已讀，不跳提示', p.locator('#rcWhisper').is_hidden() and any(c == 'read a1b2c3 2001' for c in ev('fakeF.calls')))
        p.click('#rcFriend [data-act=invite]'); p.wait_for_timeout(100); check('邀請組隊', 'invite a1b2c3' in ev('fakeF.calls'))
        # 頭像：模組接上後才去要外觀碼，每人一次；外觀換了才再要
        looks=lambda: [c for c in ev('fakeF.calls') if c.startswith('looks')]
        check('沒有頭像模組時不要外觀碼', looks() == [], looks())
        ev("async()=>{const k=await import('/map/dev/game/social_kit.mjs');window.shots=[];k.useAvatars(l=>{shots.push(l);return 'data:image/gif;base64,R0lGODlhAQABAAAAACw='})}"); p.wait_for_timeout(200)
        check('接上後要一次、離線好友也有頭像', len(looks()) == 1 and ev("[...document.querySelectorAll('#rcFriend .fr.off .ph.shot')].length") >= 1, looks())
        for _ in range(3): ev('fakeF.push()')
        p.wait_for_timeout(100); check('名單更新不重要外觀', len(looks()) == 1, looks())
        ev("fakeF.looks.d4e5f6='TkVXNFg=';fakeF.push()"); p.wait_for_timeout(200); check('換外觀後重要一次', len(looks()) == 2 and 'TkVXNFg=' in ev('shots'), looks())
        ev("fakeF.contacts.find(c=>c.id==='f4').online=true;fakeF.contacts.find(c=>c.id==='f4').peer='zz';fakeF.push()"); check('上線馬上移到上面、有等級', 'Lv.7' in p.inner_text('#rcFriend .fr:has-text("阿澈")') and 'off' not in p.get_attribute('#rcFriend .fr:has-text("阿澈")','class'))
        ev("fakeF.contacts.find(c=>c.id==='f4').online=false;fakeF.contacts.find(c=>c.id==='f4').peer=null;fakeF.push()")
        # 刪除、封鎖
        p.click('#rcFriend .mo'); p.wait_for_timeout(60); shot(p, '好友_更多'); p.click('#rcFriend [data-act=ask-remove]'); p.wait_for_timeout(80)
        check('刪除要再確認', not any(c.startswith('remove') for c in ev('fakeF.calls')) and '不能復原' in T('#rcFriend .sure')); shot(p, '好友_確認刪除')
        p.click('#rcFriend [data-act=no]'); check('取消就沒事', not any(c.startswith('remove') for c in ev('fakeF.calls')))
        p.click('#rcFriend .mo'); p.click('#rcFriend [data-act=ask-block]'); p.click('#rcFriend [data-act=yes]'); p.wait_for_timeout(150)
        check('封鎖後離開清單', 'block a1b2c3' in ev('fakeF.calls') and '米朵' not in T('#rcFriend .ls'))
        p.click('#rcFriend [data-tab=b]'); p.wait_for_timeout(80); check('封鎖頁看得到名字', '米朵' in T('#rcFriend .ls')); shot(p, '好友_封鎖')
        p.click('#rcFriend .fr:has-text("米朵") [data-act=unblock]'); p.wait_for_timeout(120); check('解除封鎖', 'unblock a1b2c3' in ev('fakeF.calls') and '米朵' not in T('#rcFriend .ls'))
        # 收到私訊
        p.keyboard.press('Escape'); check('Esc 關閉', not ev('FRIENDS.isOpen||RC_MODAL||RC_TYPING'))
        ev("fakeF.receive('f3','快來，牠又出現了')"); p.wait_for_timeout(450)
        check('關著時：右下提示加聊天欄紫字', '石墨' in T('#rcWhisper') and '快來' in T('#rcWhisper') and '石墨 悄悄說：快來，牠又出現了' in p.inner_text('#rcChat .log')); shot(p, '好友_收到私訊')
        check('提示不壓到小地圖和快捷列', ev("(()=>{const a=rcWhisper.getBoundingClientRect(),m=mm.getBoundingClientRect(),s=skBar.getBoundingClientRect();return a.right<=m.left&&a.bottom<=s.top&&a.left>=0})()"))
        n = ev("document.querySelectorAll('#rcChat .pm').length"); ev('fakeF.push()'); p.wait_for_timeout(150); check('同一則不重複提示', ev("document.querySelectorAll('#rcChat .pm').length") == n)
        ev("fakeF.db.f3.at(-1).seen=true"); p.click('#rcWhisper'); p.wait_for_timeout(200); check('點提示打開那段對話', T('#rcFriend .who h3') == '石墨')
        # P、O 互換與快捷鍵
        p.keyboard.press('p'); check('好友開著按 P 換到隊伍', ev('PARTY.isOpen&&!FRIENDS.isOpen&&RC_MODAL')); p.keyboard.press('o'); check('隊伍開著按 O 換到好友', ev('!PARTY.isOpen&&FRIENDS.isOpen&&RC_MODAL'))
        ev('presses.length=0'); [p.keyboard.press(k) for k in ['Space', 'r', 'x', '1', 'w']]; check('開著視窗按戰鬥鍵沒有反應', ev('presses.length') == 0)
        p.keyboard.press('o'); check('O 再按一次關閉', not ev('FRIENDS.isOpen||RC_MODAL'))
        # 不重建
        r = ev('''async()=>{FRIENDS.open();await new Promise(r=>setTimeout(r,200));let adds=0;const o=new MutationObserver(l=>{for(const m of l)for(const n of m.addedNodes)if(n.nodeType===1)adds++});o.observe(rcFriend,{childList:true,subtree:true});const t=[];for(let i=0;i<300;i++){for(const m of fake.members)m.region='地'+i%7;const a=performance.now();FRIENDS.refresh();t.push(performance.now()-a)}await 0;t.sort((a,b)=>a-b);return [t[150],t[285],t[299],adds]}''')
        print('好友視窗更新一次（毫秒，中位／95%／最長）', [round(v, 2) for v in r[:3]], flush=True); check('更新不重建節點、中位低於 2 毫秒', r[3] == 0 and r[0] < 2, r)
        # 訪客、停用
        ev("fakeF.linked=false;fakeF.contacts=[];fakeF.push()"); p.wait_for_timeout(120); check('訪客說明', T('#rcFriend .guest') == '綁定 Google 後就能加好友' and p.locator('#rcFriend .ad').is_hidden()); shot(p, '好友_訪客')
        ev("window.toasts=[];fakeF.enabled=false;fakeF.push()"); p.wait_for_timeout(80); check('登出後自動收起', not ev('FRIENDS.isOpen||RC_MODAL'))
        p.keyboard.press('o'); p.wait_for_timeout(80); check('停用時按 O 沒有任何反應', not ev('FRIENDS.isOpen||RC_MODAL||toasts.length') and p.locator('#rcWhisper').is_hidden())
        p.context.close()
    for w, h in [(390, 844), (844, 390)]:
        p = page(b, base, w, h, 'friends', touch=True); p.wait_for_function('FRIENDS.enabled'); p.tap('#rcFriendOpen'); p.wait_for_timeout(300)
        q = p.evaluate("()=>{const r=rcFriend.getBoundingClientRect(),b=[];if(r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)b.push('出框');for(const e of rcFriend.querySelectorAll('.who,.sd,.fr,.hd,.ft'))if(e.getClientRects().length&&e.scrollWidth>e.clientWidth+1)b.push('橫向超出 '+e.className);return b}")
        check(f'手機好友 {w}x{h}', not q, q); shot(p, f'好友_手機{w}'); p.tap('#rcFriend [data-x]'); check(f'手機好友 {w} 關閉', not p.evaluate('FRIENDS.isOpen')); p.context.close()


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
