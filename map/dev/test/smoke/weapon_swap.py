"""主武器、副武器與切換：真的遊戲頁面，買、裝、換、打斷、重開。在儲存庫根目錄執行 python3 map/dev/test/smoke/weapon_swap.py [截圖目錄]。
每格用 __dbg.frame 走，按鍵送真的鍵盤事件。不連正式站。"""
import json, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from smoke import ROOT, Local, sync_playwright

shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None
if shots: shots.mkdir(parents=True, exist_ok=True)
http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT)))
threading.Thread(target=http.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{http.server_port}/map/'
fails = []
SK, IT = (lambda i: dict(t='sk', id=i)), (lambda i: dict(t='it', id=i))
MAIN = [SK('cleave'), SK('fire'), IT('potion'), None, IT('qpot')] + [None] * 15
OLD = {'rc_cid': 't1', 'rc_name': '測試', 'rc_hotbar_t1': json.dumps(MAIN), 'rc_inv_t1': json.dumps(dict(v=2, gold=400, inv=dict(potion=5, qpot=5), swords=[], style='plain')),
       'rc_grow': json.dumps(dict(lv=10, exp=0, st=dict(str=20, agi=15, acc=5, int=20, luk=5, end=15), pts=40, kc={}, sk=['cleave', 'fire', 'heal'], orb=0)),
       'rc_tut': json.dumps(dict(version=1, done=['move', 'camera', 'elaine', 'attack', 'risk'], ready=[]))}


def check(name, good, *info):
    print('通過' if good else '不過', name, *([] if good else info), flush=True)
    if not good: fails.append(name)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--mute-audio', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1', '--js-flags=--max-old-space-size=1400'])
    ctx = b.new_context(viewport=dict(width=1280, height=720)); p = ctx.new_page(); p.set_default_timeout(90000)
    errs = []; p.on('pageerror', lambda e: errs.append(str(e)[:200])); got = []; p.on('requestfinished', lambda r: '/weapons/' in r.url and got.append(r.url)); logs = []; p.on('console', lambda m: logs.append(m.text[:200]))
    keep = ('/SW', 'cloak', 'index.json')
    p.route('**/map/m/**', lambda r: r.continue_() if any(k in r.request.url for k in keep) else r.abort())
    for z in ('sfx', 'bgm'): p.route(f'**/map/{z}/**', lambda r: r.abort())
    p.add_init_script("Object.defineProperty(window,'__dbg',{configurable:true,set(d){Object.defineProperty(window,'__dbg',{value:d,writable:true,configurable:true});if(d?.renderer){d.renderer.render0=d.renderer.render.bind(d.renderer);d.renderer.render=()=>{}}}})")
    p.goto(url + 'privacy.html'); p.evaluate('d=>{for(const k in d)localStorage[k]=d[k]}', OLD)
    ev = p.evaluate

    def enter():
        p.goto(url + 'index.html?go&q=low&mp=0&nopos&gt=12&wx=clear', wait_until='domcontentloaded')
        try: p.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual||!d.heroRoot||!d.heroActs?.MH_A1||!d.heroActs?.MH_DRAW||!window.__inv?.arms||!__mpHost.weaponTrial||document.getElementById('load'))return false;d.manual(true);return true}", polling=300, timeout=280000)
        except Exception: print('進不了遊戲', errs[:5], [x for x in logs if 'fail' in x or '失敗' in x][-12:], ev("[!!window.__inv?.arms,!!window.__mpHost?.weaponTrial,!!document.getElementById('load'),!!window.__dbg]")); raise
        ev('''()=>{const d=__dbg;for(const m of d.MOBS){m.X=m.hx=1100;m.Y=m.hy=1000}d.teleport(512,220);d.CB.hp=200;
          window.K=(t,code)=>document.body.dispatchEvent(new KeyboardEvent(t,{code,key:code.replace('Key',''),bubbles:true,cancelable:true}));
          window.go=(n,see)=>{for(let i=0;i<n;i++){d.frame(1,1/60);see?.(i)}}
          window.tap=c=>{K('keydown',c);K('keyup',c)}
          window.st=()=>({hand:__inv.arms.kind(),on:__inv.arms.on,p:+d.CB.blade.p.toFixed(2),shown:__mpHost.weaponTrial.choice,bar:[...document.querySelectorAll('#skBar .hbMain .sk[data-i]')].map(e=>e.querySelector('span').textContent),need:document.querySelectorAll('#skBar .sk.need').length,chip:document.querySelector('#wpSwap').hidden?'':document.querySelector('#wpSwap').textContent,dmg:RC_GEAR.dmg})}''')
        ev('go(20)')
    st = lambda: ev('st()')
    snap = lambda n: shots and (ev('__dbg.renderer.render0(__dbg.scene,__dbg.camera)'), p.screenshot(path=str(shots / f'{n}.jpg'), type='jpeg', quality=88))
    enter(); s = st()
    check('舊存檔：拿單手劍、沒有切換鈕、快捷列原樣', s['hand'] == 'sw' and not s['chip'] and s['bar'][0] != '空' and s['bar'][2:5] == ['治療藥水', '空', '速效藥水'], s)
    ev("tap('KeyX');go(2)"); check('沒有副武器時按 X 會說，手上不變', '還沒裝備副武器' in ev('document.body.textContent') and st()['hand'] == 'sw')
    # 買
    ev("__inv.SHOP.talk('brock')"); p.click('[data-tab=purchase]'); snap('1_鐵匠鋪')
    check('弓、法杖製作中不能買', p.locator('[data-a=buyArm][data-id=bo]').is_disabled() and p.inner_text('[data-a=buyArm][data-id=st]') == '製作中')
    p.click('[data-a=buyArm][data-id=gs]'); p.click('[data-a=buyArm][data-id=tw]')
    check('買兩把扣 120 金，不能再買', ev('__inv.INV.P.gold') == 280 and p.inner_text('[data-a=buyArm][data-id=gs]') == '已擁有')
    p.keyboard.press('Escape'); p.wait_for_timeout(200); ev("window.dispatchEvent(new CustomEvent('rc:open-equip',{cancelable:true}))")
    p.click('[data-a=putArm][data-i="1"][data-id=gs]'); snap('2_當前裝備')
    text = p.inner_text('#rcPanel'); check('裝備頁有主、副兩格', '主武器（手上）' in text and '副武器' in text and '雙手劍' in text, text[:200])
    p.keyboard.press('Escape'); p.wait_for_timeout(200)
    check('主武器快捷列一個字都沒動；第二套只有道具', ev('localStorage.rc_hotbar_t1') == OLD['rc_hotbar_t1'] and [x and x['id'] for x in json.loads(ev('localStorage.rc_hotbar2_t1'))][:5] == [None, None, 'potion', None, 'qpot'])
    for _ in range(120):   # 裝上副武器就先載好，換手不用等
        ev('go(1)'); p.wait_for_timeout(500)
        if any('/gs' in u and '.bin' in u for u in got): break
    p.wait_for_timeout(2500); check('裝上副武器就先把模型與動作載好', any('/gs' in u and '.bin' in u for u in got) and any('GS1' in u for u in got), got[-5:])
    # 換手
    # 剛裝好就按：手形可能還在分格解。只按一次，備妥要自己換，不能把按鍵吃掉
    r = ev("async()=>{const C=__dbg.CB,wait=__mpHost.weaponTrial.waits('gs');C.engagedT=60;tap('KeyX');let n=0;while(st().hand!=='gs'&&n<400){go(1);n++;await new Promise(r=>setTimeout(r,16))}go(40);const h=st().hand;tap('KeyX');go(40);return{wait,n,h,back:st().hand}}"); print('剛裝好按一次', r)
    check('剛裝好就按一次切換鍵：備妥後自己換過去，不用再按', r['h'] == 'gs' and r['back'] == 'sw' and r['n'] <= 180, r)
    ev('__dbg.CB.engagedT=60;go(60)')
    snap('3_主武器在手')
    r = ev("()=>{const P=__dbg.P,a=[];K('keydown','KeyW');go(30);const x=P.X,y=P.Y;let gap=0,wx=x,wy=y;tap('KeyX');for(let i=0;i<24;i++){if(i===3||i===8)tap('KeyX');go(1);a.push([st().hand,st().p]);gap+=Math.hypot(P.X-wx,P.Y-wy)<1e-4;wx=P.X;wy=P.Y}K('keyup','KeyW');go(20);return{a,gap,moved:Math.hypot(P.X-x,P.Y-y),s:st()}}")
    n = next((i for i, x in enumerate(r['a']) if x[0] == 'gs'), 99)
    check('走路中換手：中點換過去、0.35 秒拿好、移動沒停、連按不重來', 8 <= n <= 10 and r['a'][21][1] == 1 and not r['gap'] and r['moved'] > .5 and r['s']['hand'] == 'gs', r)
    check('畫面上的武器、快捷列、切換鈕一起換', r['s']['shown'] == 'gs' and r['s']['bar'][:3] == ['空', '空', '治療藥水'] and '副雙手劍' in r['s']['chip'], r['s'])
    ev('go(40)'); snap('4_副武器在手')
    check('模型真的換了，原本的劍沒露出來', ev('!!__dbg.CB.weaponFX&&!__dbg.CB.sword.visible'))
    ev("()=>{tap('KeyX');go(30);localStorage.setItem('rc_hotbar2_t1',JSON.stringify([{t:'sk',id:'cleave'},{t:'sk',id:'heal'},...Array(18).fill(null)]));tap('KeyX');go(30)}")
    s = st(); check('劍技變灰寫需要單手劍，治癒之光照用', s['need'] == 1 and s['bar'][0] == '需單手劍' and s['bar'][1] != '需單手劍', s); snap('5_技能變灰')
    r = ev("()=>{const C=__dbg.CB;C.mp=40;const m=C.mp;__dbg.trySkill('cleave');go(2);return[!!C.cast,C.mp>=m,C.skCd.cleave||0]}"); check('雙手劍按劍技：不出招、不扣魔、不進冷卻', r == [False, True, 0], r)
    # 製作人 13:12：技能各算各的冷卻，同一招兩排都有放就是同一個冷卻，切武器不重置；道具兩邊共用
    r = ev("()=>{const C=__dbg.CB,I=__inv.INV;C.skCd.cleave=9;C.skCd.heal=0;C.st=30;C.stDelay=9;C.hp=50;I.use('qpot',.3);const q=I.qLeft();const b=st().hand;tap('KeyX');go(24);return{b,cleave:C.skCd.cleave,heal:C.skCd.heal||0,st:C.st,hand:st().hand,q,q2:I.qLeft()}}")
    check('換手不洗冷卻與體力；別招不受影響；藥水冷卻兩邊共用', 8.5 < r['cleave'] < 9 and not r['heal'] and abs(r['st'] - 30) < .5 and r['hand'] != r['b'] and r['q2'] > 8, r)
    # 出招前段不能換，收招後段可以
    r = ev("()=>{const C=__dbg.CB;C.st=100;C.skCd.cleave=0;C.hs=0;C.engagedT=60;if(st().hand!=='sw'){tap('KeyX')}go(60);__dbg.tryAttack();const log=[];for(let i=0;i<60;i++){if(i===4||i===22)tap('KeyX');const a=C.atk;go(1);log.push([!!a,a?+a.t.toFixed(3):-1,a?.done||false,a?a.hit:0,a?a.dur:0,st().hand])}return log}")
    i = next((k for k, x in enumerate(r) if x[5] == 'gs'), 99); last = next((x for x in reversed(r[:min(i, 60)]) if x[0]), None)
    check('命中前按的不算，收招後段才換得過去', i < 60 and last and last[2] and last[1] >= last[3] + (last[4] - last[3]) * .5 - .03 and all(x[5] == 'sw' for x in r[:20]), [i, last, r[:i + 1][-14:]])
    # 換到一半翻滾、受擊
    for name, act in (('翻滾', "K('keydown','KeyW');tap('Space')"), ('受擊', '__dbg.CB.hurt={t:0,lock:.3}')):
        for wait in (4, 14):
            r = ev("([a,w])=>{const C=__dbg.CB;C.st=100;C.engagedT=60;C.dodge=null;go(80);const h=st().hand;tap('KeyX');go(w);(0,eval)(a);go(2);const mid=st();K('keyup','KeyW');go(90);return[h,mid,st(),!!C.weaponFX]}", [act, wait])
            check(f'換到第 {wait} 格被{name}打斷：武器完整在手上', r[1]['p'] == 1 and r[2]['p'] == 1 and r[2]['hand'] == r[1]['hand'] and (r[1]['hand'] == r[0]) == (wait < 9), r)
    r = ev("()=>{const C=__dbg.CB;C.engagedT=60;C.st=100;go(60);if(st().hand!=='gs'){tap('KeyX');go(40)}K('keydown','KeyG');const c=!!C.charge;K('keyup','KeyG');go(80);C.guardHeld=true;go(6);const g=C.guard;C.guardHeld=false;go(20);return[c,g,st()]}"); check('雙手劍也能重擊、格擋', r[0] and r[1], r)
    r = ev("()=>{const C=__dbg.CB;C.st=100;go(60);tap('KeyX');go(3);__dbg.tryAttack();go(3);const early=!!C.atk;let k=0;while(!C.atk&&k++<30)go(1);return[early,k]}"); check('換手中按攻擊：拿好才出手', not r[0] and r[1] < 25, r)
    # 不能換的狀態：按下去那一刻是這個狀態，之後恢復，手上不該變
    r = ev("""()=>{const d=__dbg,C=d.CB,P=d.P,M=__mine.MN,Q=__questUI,out={};
      const at={攀繩:()=>{P.climb={};return()=>P.climb=null},游泳:()=>{P.swim=true;return()=>P.swim=false},倒下:()=>{C.dead=true;return()=>C.dead=false},
        敲礦:()=>{M.on=true;return()=>M.on=false},對話:()=>{Object.defineProperty(Q,'busy',{value:true,configurable:true,writable:true});return()=>Q.busy=false},開著視窗:()=>{window.RC_MODAL=true;return()=>window.RC_MODAL=false},
        受擊:()=>{C.hurt={t:0,lock:.3};return()=>C.hurt=null},暈眩:()=>{C.stun=1;return()=>C.stun=0},蓄力:()=>{C.charge={t:0,k:0,held:true};return()=>C.charge=null}};
      for(const k in at){go(60);const h=st().hand,undo=at[k]();tap('KeyX');undo();go(30);out[k]=st().hand===h}
      go(60);const h=st().hand;tap('KeyX');go(30);out['平常可以換']=st().hand!==h;return out}""")
    check('攀繩、游泳、倒下、敲礦、對話、開視窗、受擊、暈眩、蓄力中都不能換', all(r.values()), r)
    # 真的敲礦：敲到一半按切換沒有反應、礦照樣敲完；敲完鎬還在手上時換，拿出來的是武器
    r = ev("""()=>{const d=__dbg,C=d.CB,I=__inv.INV,g=()=>!!C.sword.userData.pick;for(const m of d.MOBS){m.X=m.hx=1100;m.Y=m.hy=1000}if(st().hand!=='sw'){tap('KeyX');go(40)}
      I.gain(0,[['pickaxe',1]]);const o=__mine.VEINV[0],v=o.v;C.engagedT=0;C.lock=null;d.teleport(v.X+Math.sin(v.face)*-1.6,v.Y-Math.cos(v.face)*1.6);go(30);C.engagedT=0;__mine.start(v.id);go(40);
      const on=__mine.MN.on,pick=g(),n=I.count('ore_iron');tap('KeyX');go(6);const mid=[st().hand,g(),__mine.MN.on];let k=0;while(__mine.MN.on&&k++<400)go(1);const ore=I.count('ore_iron')-n,held=g();tap('KeyX');go(40);const s=st();
      return{on,pick,mid,ore,held,hand:s.hand,shown:s.shown,left:g()}}""")
    check('敲礦中換不了、礦照樣敲完；敲完再換，鎬收起來、拿出雙手劍', r['on'] and r['pick'] and r['mid'] == ['sw', True, True] and r['ore'] > 0 and r['hand'] == 'gs' and r['shown'] == 'gs' and not r['left'], r)
    # 收劍收到一半時換：武器不會先彈回手上
    r = ev("()=>{const C=__dbg.CB,b=C.blade;__dbg.teleport(512,220);C.engagedT=0;C.lock=null;C.mode=false;let k=0;go(30);while(!(b.dir<0&&b.p<.75&&b.p>.5)&&k++<600)go(1);const p=[b.p];tap('KeyX');for(let i=0;i<9;i++){go(1);p.push(b.p)}go(30);return p}")
    check('收劍收到一半時換：接著往下收', all(y <= x + 1e-6 for x, y in zip(r, r[1:])) and r[0] < .75, r)
    # 技能窗：不關窗就能翻到另一套排技能
    ev("()=>{go(80);if(st().hand!=='gs'){tap('KeyX');go(40)};__dbg.CB.engagedT=0;go(10);window.dispatchEvent(new Event('rc:open-skills',{cancelable:true}))}")
    text = p.inner_text('#skWin .hand'); p.click('#skWin [data-hand]'); a1 = st(); p.keyboard.press('x'); a2 = st(); p.locator('#wpSwap').dispatch_event('pointerdown'); a3 = st(); snap('6_技能窗')
    check('技能窗寫明在設定哪一套，按鈕、切換鍵、切換鈕都能翻', '副武器・雙手劍' in text and [a1['hand'], a2['hand'], a3['hand']] == ['sw', 'gs', 'sw'] and a1['bar'][0] == '重斬', [text, a1, a2, a3])
    p.keyboard.press('Escape'); p.wait_for_timeout(200)
    ev("()=>{go(80);if(st().hand!=='gs'){tap('KeyX');go(40)}}")
    before = ev('localStorage.rc_equip_t1'); enter(); s = st(); check('重開：還是副武器那把、快捷列也對', json.loads(before) == dict(v=1, slot=['sw', 'gs'], on=1) and s['hand'] == 'gs' and s['bar'][1] != '空', [before, s])
    # 收招前按切換，馬上開技能窗、0.1 秒後關掉：不能自己換（Astra 12-24 重現）；不開視窗就照常收完自動換
    r = ev('''async()=>{const C=__dbg.CB,o=[];for(const open of[1,0]){C.stun=0;C.hp=200;C.engagedT=60;C.st=100;C.mp=100;C.skCd={};C.gcd=0;go(90);const h=st().hand;__dbg.tryAttack();go(3);const atk=!!C.atk;tap('KeyX');const same=st().hand===h;
      if(open){window.dispatchEvent(new Event('rc:open-skills',{cancelable:true}));o.push(!!window.RC_MODAL);go(6);K('keydown','Escape');await new Promise(r=>setTimeout(r,60));o.push(!window.RC_MODAL)}go(90);o.push(atk,same,st().hand===h)}return o}''')
    check('收招前按切換再開技能窗、關掉：不自己換；沒開視窗：收完自動換', r == [True, True, True, True, True, True, True, False], r)
    # 給拍攝用的函式（weapon_shoot.mjs）：每一個都真的跑一次；順便驗等待提示只有圖示閃、沒有文字
    p.goto(url + 'privacy.html'); refuse = ev("async()=>{try{await(await import('/map/dev/test/smoke/weapon_shoot.mjs')).seed();return false}catch{return localStorage.rc_cid}}"); check('拍攝存檔：已有別的角色就拒絕，不蓋掉', refuse == 't1', refuse)
    ev("async()=>{localStorage.clear();await(await import('/map/dev/test/smoke/weapon_shoot.mjs')).seed()}"); enter()
    ev("async()=>{window.S=await import('/map/dev/test/smoke/weapon_shoot.mjs');setInterval(()=>__dbg.frame(1,1/60),16)}")
    r = ev('''async()=>{await S.ready('sw','tw');const el=document.querySelector('#wpSwap'),w=el.querySelector('s.w'),a=[];let go=true;const t0=performance.now();
      const watch=(async()=>{while(go){a.push([Math.round(performance.now()-t0),el.classList.contains('wait'),+getComputedStyle(el.querySelector('s.w')).opacity,/備妥|載入中|就換/.test(document.body.innerText)]);await new Promise(r=>setTimeout(r,25))}})();
      const h=await S.blink(1.5);go=false;await watch;return{h,a,after:el.classList.contains('wait'),bg:getComputedStyle(w).backgroundColor}}''')
    on = [q for q in r['a'] if q[1]]; flips = sum(x[2] != y[2] for x, y in zip(on, on[1:])); long = (on[-1][0] - on[0][0]) / 1000 if on else 0
    print('閃', len(on), '次取樣', flips, '次明暗切換', long, '秒')
    check('等待時只有圖示閃：先亮、每秒約兩輪半、不超過三輪、沒有任何文字、備妥自己換過去就停', on and on[0][2] == 1 and 3 <= flips <= 6 * long + 1 and set(q[2] for q in on) == {0, 1} and not any(q[3] for q in r['a']) and r['h'] == 'tw' and not r['after'], r)
    r = ev("async()=>{const o=[];for(const[a,b]of[['bo','st'],['st','bo'],['sw','bo'],['gs','st']]){await S.ready(a,b);o.push(await S.swap())}await S.stow();const p=__dbg.CB.blade.p;await S.draw();const q=__dbg.CB.blade.p;await S.shield();const c=__mpHost.weaponTrial.choice;await S.stow();await S.draw();const Q=[];for(const k of['mid','high','ultra','extreme','low']){S.quality(k);Q.push(__dbg.quality===k)}await S.ready('sw','tw',{hour:22});return{o,p,q,c,Q,h:Math.round(__gameTime.hour),n:__gameTime.night}}")
    check('拍攝函式都能用：弓杖互換、收、拔、劍盾外觀、五檔、夜晚', r['o'] == ['st', 'bo', 'bo', 'st'] and r['p'] == 0 and r['q'] == 1 and r['c'] == 'sh' and all(r['Q']) and r['h'] == 22 and r['n'], r)
    check('沒有頁面錯誤', not errs, errs)
    b.close()
http.shutdown()
sys.exit('沒過：' + '、'.join(fails) if fails else 0)
