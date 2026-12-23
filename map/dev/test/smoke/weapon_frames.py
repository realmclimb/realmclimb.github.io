"""換武器逐格檢查：五種武器兩兩互換，每一格身上都剛好一套武器（不空手、不重疊、不閃出第三把），
換到一半倒下、換區、開視窗、攀繩、游泳、暈眩、換外觀都停在完整的一把；出招間隔各算各的；男女、白天夜晚、遠中近拍圖。
在儲存庫根目錄執行 python3 map/dev/test/smoke/weapon_frames.py 截圖目錄 [段落 ...] [舊版 weapon_trial.mjs]（先接上 map/m、assets）。
段落：m 或 f（男、女），rule 或 pic（只查規則、只拍圖）；拍圖還可指定 sw-gs 這種組合或 far（遠中近）；不寫就全跑。記憶體小的機器分段跑。
給舊版檔案時只拍雙手劍換雙刀那一段，做前後對照。存檔用同目錄的 weapon_save.json。不連正式站。"""
import base64, io, json, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from PIL import Image, ImageDraw
from smoke import ROOT, Local, sync_playwright

shots = Path(sys.argv[1]); shots.mkdir(parents=True, exist_ok=True)
args = sys.argv[2:]
old = next((Path(a).read_text() for a in args if a.endswith('.mjs')), '')
sexes = [x for x in 'mf' if x in args] or ['m', 'f']
only = [a for a in args if '-' in a and not a.endswith('.mjs') or a == 'far']
RULE, PIC = 'pic' not in args or 'rule' in args, 'rule' not in args or 'pic' in args
http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT)))
threading.Thread(target=http.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{http.server_port}/map/'
SAVE = {k: v if isinstance(v, str) else json.dumps(v, ensure_ascii=False) for k, v in json.loads((Path(__file__).parent / 'weapon_save.json').read_text()).items()}
fails = []
KIT = '''()=>{const d=__dbg,C=d.CB;for(const m of d.MOBS){m.X=m.hx=1100;m.Y=m.hy=1000}d.teleport(512,220);C.hp=200;
  for(const e of document.querySelectorAll('#rcChat,.rcq-track'))e.style.opacity=0;
  window.K=(t,c)=>document.body.dispatchEvent(new KeyboardEvent(t,{code:c,key:c.replace('Key',''),bubbles:true,cancelable:true}));
  window.tap=c=>{K('keydown',c);K('keyup',c)};window.go=n=>{for(let i=0;i<n;i++)d.frame(1,1/60)};
  // 這一格畫面上看得到的武器：原本的劍算 sw，其他照零件名字
  const up=o=>{for(;o;o=o.parent){if(!o.visible)return false;if(o===d.scene)return true}return false};
  window.seen=()=>{const a=[];if(C.sword&&up(C.sword))a.push('sw');d.heroRoot.traverse(o=>{if(o.name.startsWith('trial-')&&up(o))a.push(o.name)});return a.filter(n=>n!=='trial-arrow'||!a.includes('trial-bow')).sort().join('+')};   // 弦上的箭跟著姿勢出現、收起，屬於弓；沒有弓卻露出箭照樣算不過
  window.wear=(a,b)=>{const L=__inv.arms;if(L.on)L.toggle();L.put(1,'');if(L.kind()!==a)L.put(0,a);if(b)L.put(1,b);C.engagedT=1e4;C.st=100};
  window.st=()=>({hand:__inv.arms.kind(),p:C.blade.p,seen:seen(),shown:__mpHost.weaponTrial.choice});go(20)}'''


def check(name, good, info=''):
    print('通過' if good else '不過', name, '' if good else info, flush=True)
    if not good: fails.append(name)


def run(pw, sex, hour):
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--mute-audio', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1', '--js-flags=--max-old-space-size=1400'])
    p = b.new_context(viewport=dict(width=960, height=540)).new_page(); p.set_default_timeout(90000); ev = p.evaluate
    errs = []; p.on('pageerror', lambda e: errs.append(str(e)[:200])); p.on('console', lambda m: '試用裝備' in m.text and errs.append(m.text[:300]))
    p.route('**/map/m/**', lambda r: r.continue_() if any(k in r.request.url for k in ('/SW', 'cloak', 'index.json')) else r.abort())
    for z in ('sfx', 'bgm'): p.route(f'**/map/{z}/**', lambda r: r.abort())
    if old: p.route('**/animation/weapon_trial.mjs*', lambda r: r.fulfill(body=old, content_type='text/javascript'))
    p.add_init_script("window.RC_QA=true;Object.defineProperty(window,'__dbg',{configurable:true,set(d){Object.defineProperty(window,'__dbg',{value:d,writable:true,configurable:true});if(d?.renderer){d.renderer.render0=d.renderer.render.bind(d.renderer);d.renderer.render=()=>{};d.renderer.shadowMap.enabled=false}}})")
    look = {} if sex == 'm' else {'rc_look': base64.b64encode(json.dumps(dict(sex='f', hair=2, hairColor=7)).encode()).decode()}
    p.goto(url + 'privacy.html'); ev('d=>{for(const k in d)localStorage[k]=d[k]}', {**SAVE, **look})
    p.goto(url + f'index.html?go&q=low&mp=0&nopos&gt={hour}&wx=clear', wait_until='domcontentloaded')
    p.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual||!d.heroRoot||!d.heroActs?.MH_A1||!d.heroActs?.MH_DRAW||!window.__inv?.arms||!__mpHost.weaponTrial||document.getElementById('load'))return false;d.manual(true);return true}", polling=300, timeout=280000)
    ev(KIT); tag = {'m': '男', 'f': '女'}[sex] + ('夜' if hour > 19 else '日')

    def pic(box=None):
        # 畫完同一格就取，隔一下畫布會被清掉
        im = Image.open(io.BytesIO(base64.b64decode(ev("()=>{const r=__dbg.renderer;r.render0(__dbg.scene,__dbg.camera);return r.domElement.toDataURL('image/jpeg',.9)}").split(',')[1])))
        return im.crop(box) if box else im
    if ev('__dbg.CCH.api.S.sex') != sex: check(f'{tag}：外觀', False, ev('__dbg.CCH.api.S.sex'))

    def view(dist, side=.6): ev('([d,s])=>{const D=__dbg;D.cam.dist=d;D.cam.pitch=.12;D.cam.yaw=D.P.head+s;go(3)}', [dist, side])
    steady = {}
    for k in ('sw', 'gs', 'tw', 'bo', 'st'):
        ev('k=>wear(k,k==="sw"?"gs":"sw")', k)
        for _ in range(80):
            ev('go(4)'); s = ev('st()')
            if s['p'] == 1 and (s['seen'] == 'sw') == (k == 'sw'): break
            p.wait_for_timeout(250)
        steady[k] = ev('st()')['seen']
    check(f'{tag}：五種武器各有自己的模型', len(set(steady.values())) == 5 and all(steady.values()), steady)
    pairs = [('gs', 'tw')] if old else [(x, y) for x in steady for y in steady if x != y] if RULE else []
    slow = []
    for x, y in pairs:
        for run_, stowed in ((0, 0), (1, 0), (0, 1)):
            r = ev('''([x,y,run,stowed])=>{const C=__dbg.CB;wear(x,y);__dbg.teleport(512,220);if(stowed){C.engagedT=0;C.lock=null;C.blade.p=0;C.blade.dir=0;C.blade.idle=0}go(stowed?20:70);if(run)K('keydown','KeyW');go(run?25:1);const a=[st()],ms=[];tap('KeyX');
              for(let i=0;i<30;i++){const t=performance.now();go(1);ms.push(performance.now()-t);a.push(st())}K('keyup','KeyW');go(5);return{a:a.map(q=>[q.seen,+q.p.toFixed(2),q.hand]),ms}}''', [x, y, run_, stowed])
            seq = [q[0] for q in r['a']]; at = next((i for i, q in enumerate(seq) if q != steady[x]), 99)
            good = at < 14 and all(q == steady[y] for q in seq[at:]) and r['a'][-1][2] == y and r['a'][-1][1] == (0 if stowed else 1)
            slow.append((max(r['ms']), sorted(r['ms'])[15], x + y))
            if not good or old: check(f'{tag}：{x}→{y}{"跑步" if run_ else "收著" if stowed else ""} 每格剛好一套', good, r['a'])
    if RULE and not old: check(f'{tag}：五種武器兩兩互換 {len(pairs)} 組 × 站著、跑步、收在背上，每一格都剛好一套武器', not any('每格' in f and f.startswith(tag) for f in fails))
    slow.sort(reverse=True)
    if slow: print('換手那一格耗時（毫秒，最久、平常）', [(round(a, 1), round(m, 1), n) for a, m, n in slow[:5]], '中位', round(sorted(x[0] for x in slow)[len(slow) // 2], 1), flush=True)
    # 連續格圖：背後斜角，看得到背上也看得到手
    for x, y in ([('gs', 'tw')] if old else [('sw', 'gs'), ('gs', 'tw'), ('tw', 'bo'), ('bo', 'st'), ('st', 'sw')] if PIC else []):
        if only and f'{x}-{y}' not in only: continue
        ev("([x,y])=>{wear(x,y);__dbg.teleport(512,220);go(70)}", [x, y]); view(3.2)
        cells = []; ev("tap('KeyX')")
        for i in range(24): ev('go(1)'); cells.append((pic((292, 112, 667, 487)).resize((250, 250)), ev('st()')))
        sheet = Image.new('RGB', (250 * 8, 250 * 3)); dr = ImageDraw.Draw(sheet)
        for i, (im, s) in enumerate(cells): sheet.paste(im, (i % 8 * 250, i // 8 * 250)); dr.text((i % 8 * 250 + 4, i // 8 * 250 + 3), f"{i + 1} {s['seen'].replace('trial-', '')} {s['p']:.2f}", fill='yellow', stroke_width=2, stroke_fill='black')
        sheet.save(shots / f'{"修前_" if old else ""}逐格_{tag}_{x}到{y}.jpg', quality=88)
    if old: b.close(); return
    # 遠中近
    if PIC and (not only or 'far' in only):
        sheet = Image.new('RGB', (384 * 5, 300 * 3 * 2))
        for j, k in enumerate(steady):
            ev('k=>{wear(k,k==="sw"?"gs":"sw");go(80)}', k)
            for back in (0, 1):
                if back: ev("()=>{const C=__dbg.CB;C.engagedT=0;C.lock=null;C.blade.p=0;C.blade.dir=0;go(30)}")
                for i, d in enumerate((2.6, 5, 12)): view(d); sheet.paste(pic((192, 45, 768, 495)).resize((384, 300)), (j * 384, (i + back * 3) * 300))
        sheet.save(shots / f'遠中近_{tag}.jpg', quality=88)
    if not RULE: check(f'{tag}：沒有頁面錯誤', not errs, errs); b.close(); return
    # 換到一半被打斷：第 4 格還沒過中點、第 14 格已經過了
    acts = {'倒下': ("__dbg.heroDie()", "()=>{const C=__dbg.CB;document.querySelectorAll('dialog[open]').forEach(d=>d.close());C.dead=false;C.hp=200;RC_MODAL=false;C.modalAtDeath=false}"),
            '換區': ("__dbg.teleport(560,240)", ''), '開視窗': ("window.dispatchEvent(new CustomEvent('rc:open-equip',{cancelable:true}))", "()=>K('keydown','Escape')"),
            '游泳': ("__dbg.P.swim=true", "()=>{__dbg.P.swim=false}"), '暈眩': ("__dbg.CB.stun=.5", ''), '換外觀': ("__dbg.heroSet(__dbg.heroRoot)", '')}
    for name, (act, undo) in acts.items():
        for wait in (4, 14):
            r = ev('([a,w])=>{const C=__dbg.CB;wear("gs","tw");__dbg.teleport(512,220);C.stun=0;go(70);tap("KeyX");go(w);(0,eval)(a);const q=[];for(let i=0;i<40;i++){go(1);q.push(st())}return q}', [act, wait]); p.wait_for_timeout(150)
            if undo: ev(undo); p.wait_for_timeout(100)
            ev('()=>{__dbg.CB.engagedT=1e4;go(80)}'); s = ev('st()'); a = s['hand']; ev("()=>{tap('KeyX');go(40)}"); s2 = ev('st()')
            whole = all(q['seen'] in (steady['gs'], steady['tw']) for q in r) and r[-1]['p'] in (0, 1) and r[-1]['seen'] == steady[r[-1]['hand']]
            check(f'{tag}：換到第 {wait} 格{name}：停在完整的一把，之後照常能換', whole and s['p'] == 1 and s['seen'] == steady[a] and s2['hand'] != a and s2['seen'] == steady[s2['hand']], [r[0], r[-1], s, s2])
    # 出招間隔各算各的：突進斬收招後立刻換手，另一把的火球馬上放得出來；同一把還是要等
    r = ev("""()=>{const C=__dbg.CB;const reset=()=>{C.skCd={};C.gcd=0;C.mp=100;C.st=100;C.engagedT=60};wear('sw','gs');__dbg.teleport(512,220);reset();go(70);C.gcd=0;__dbg.trySkill('dash');while(C.cast)go(1);
      const left=C.gcd,same=__dbg.trySkill('fire')||!!C.cast;reset();C.gcd=0;go(60);__dbg.trySkill('dash');while(C.cast)go(1);tap('KeyX');go(2);__dbg.trySkill('fire');let n=0;while(!C.cast&&n++<60)go(1);const g=C.cast?.id,cd=C.skCd.dash;while(C.cast)go(1);
      return{left,same,n,g,cd,hand:st().hand}}""")
    check(f'{tag}：出招間隔不跨武器；換手途中按的技能拿好就放；原本那招的冷卻照算', r['left'] > .4 and not r['same'] and r['g'] == 'fire' and r['n'] < 24 and r['hand'] == 'gs' and r['cd'] > 2, r)
    # 沒有對應武器：每一招劍技都寫原因，法術照用
    r = ev("()=>{wear('sw','st');go(70);tap('KeyX');go(40);localStorage.setItem('rc_hotbar2_qa',localStorage.getItem('rc_hotbar_qa'));tap('KeyX');go(40);tap('KeyX');go(40);return[...document.querySelectorAll('#skBar .sk[data-k]')].map(e=>[e.dataset.k,e.classList.contains('need'),e.title])}")
    sword = {'cleave', 'dash', 'quake', 'flurry', 'pierce', 'kick', 'judge', 'reap', 'blade'}
    check(f'{tag}：拿法杖時九招劍技變灰並寫「需要單手劍」，八招法術與防身照用', len(r) == 17 and all(n == (k in sword) and ('需要單手劍' in t) == n for k, n, t in r), r)
    check(f'{tag}：沒有頁面錯誤', not errs, errs); b.close()


with sync_playwright() as pw:
    for x in sexes[:1] if old else sexes: run(pw, x, 12 if x == 'm' else 22)
http.shutdown()
sys.exit('沒過：' + '、'.join(fails) if fails else 0)
