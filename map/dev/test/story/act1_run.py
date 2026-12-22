"""第一幕實際流程計時與截圖（12-22）：新角色從西門外出生點開始，照任務標記自己走路、打野獸、對話，跑完 01～04，全程不傳送。
用法：從工作樹根目錄執行 python3 map/dev/test/story/act1_run.py 輸出目錄 [--ref origin/main] [--walk] [--until 02] [--shots]
  --ref   那幾個改過的檔改用這個版本的內容（量改版前）
  --walk  不按衝刺
  --foot  不按 Shift 時照 claude/hero-motion 的 3.05 公尺／秒（那個分支還沒併進來，由這裡改網頁內容）
操作：互動、下一句、選項、學技能、喝藥都送真的按鍵或點畫面上的按鈕；不補血、不傳送（分段接續時從上次存檔的位置開始）。
計時只算遊戲時間：走路與戰鬥逐格算（1/30 秒）；讀對話照每秒 9 個字加每句 0.6 秒估；開技能窗學招估 6 秒。"""
import argparse, json, subprocess, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import unquote, urlsplit
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
from smoke import Local, ROOT, scripts

ap = argparse.ArgumentParser()
ap.add_argument('out'); ap.add_argument('--ref'); ap.add_argument('--walk', action='store_true'); ap.add_argument('--pick', type=int, default=0, help='每次抉擇選第幾個'); ap.add_argument('--falls', type=int, default=999, help='倒下幾次就停'); ap.add_argument('--q', default='low'); ap.add_argument('--foot', action='store_true')
ap.add_argument('--until', default='05'); ap.add_argument('--shots', action='store_true'); ap.add_argument('--tag', default='new')
ap.add_argument('--resume', action='store_true', help='從上次中斷的那一步接著跑（工作機記憶體不夠時分段）'); ap.add_argument('--mash', action='store_true', help='只會按攻擊、不擋不閃的玩家'); ap.add_argument('--save', help='起始任務存檔（JSON）'); ap.add_argument('--at', help='起始位置 x,y'); ap.add_argument('--repl', help='除錯：載入後逐一執行這個資料夾裡的 .js，結果寫成 .out')
A = ap.parse_args()
out = Path(A.out); out.mkdir(parents=True, exist_ok=True)
STATE = out / f'{A.tag}.state.json'
state = json.loads(STATE.read_text()) if A.resume and STATE.exists() else None
old = {}
if A.ref:
    git = lambda *a: subprocess.run(['git', *a], cwd=ROOT, capture_output=True, check=True).stdout
    for f in git('diff', '--name-only', '--diff-filter=M', A.ref, '--', 'map', 'js').decode().split():
        old['/' + f] = git('show', A.ref + ':' + f)
if A.foot:
    src = old.get('/map/index.html') or (ROOT / 'map/index.html').read_bytes()
    a = b'v=speed*(sprint?1.38:WALK_K)*'
    assert src.count(a) == 1
    old['/map/index.html'] = src.replace(a, b'v=speed*(sprint?1.38:P.swim||cbs&&cbs.mul?WALK_K:.4)*')
TYPES = {'.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css'}


class H(Local):
    def do_GET(self):
        path = unquote(urlsplit(self.path).path)
        if path not in old:
            return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type', TYPES.get(Path(path).suffix, 'application/octet-stream') + ';charset=utf-8')
        self.send_header('Content-Length', str(len(old[path])))
        self.end_headers()
        self.wfile.write(old[path])


JS = r"""({walk,until,mash})=>{
 const d=__dbg,P=d.P,R=window.RUN={t:0,rows:[],log:[],done:false,stop:null};
 const draw=d.renderer.render.bind(d.renderer);R.draw=on=>{d.renderer.render=on?draw:()=>{}};R.draw(false);
 const pn=performance.now.bind(performance);R.clock=on=>{R.vc=on?pn()-R.t*1000:null};performance.now=()=>R.vc==null?pn():R.vc+R.t*1000;   // 逐格拍演出時，鏡頭用遊戲時間算，不受截圖花的時間影響
 R.path=0;R.toasts=[];R.cards=[];
 let px=P.X,py=P.Y,tt='',ct='';
 const tick=(n=1)=>{for(let i=0;i<n;i++){d.frame(1,1/30);R.t+=1/30;const m=Math.hypot(P.X-px,P.Y-py);if(m<2)R.path+=m;px=P.X;py=P.Y;
  if(R.tr&&R.tr.length<420){const w=__npc.walkers.find(q=>q.n==='gavin');R.tr.push([+Math.hypot(w.X-P.X,w.Y-P.Y).toFixed(2),+(w.tilt?.rotation.x??0).toFixed(2),+w.X.toFixed(1),+w.Y.toFixed(1),d.MOBS.some(m=>m.sp==='lynx'&&!m.hide)?1:0])}
  if(i%6===0){const a=document.getElementById('toast'),b=document.querySelector('.rc-tut');const u=a?.classList.contains('show')?a.textContent:'',c=b&&!b.hidden?b.textContent:'';if(u!==tt&&(tt=u))R.toasts.push([+R.t.toFixed(1),u,R.path]);if(c!==ct&&(ct=c))R.cards.push([+R.t.toFixed(1),c])}}};
 window.RUNTICK=tick;const press=code=>{for(const t of['keydown','keyup'])(document.activeElement||document.body).dispatchEvent(new KeyboardEvent(t,{code,key:code.slice(-1).toLowerCase(),bubbles:true,cancelable:true}))};
 const ok=(x,y)=>{const g=d.walkTop(x,y,999);return !d.blocked(x,y,g)&&d.waterAt(x,y)<g+.3?g:null};
 const memo=new Map(),cell=(i,j)=>{const k=i*4096+j;if(!memo.has(k))memo.set(k,ok(i*1.5,j*1.5));return memo.get(k)};
 // A*：1.5 m 一格，八向，高低差限制同主角可走坡度
 function path(x0,y0,x1,y1,r){const s=[Math.round(x0/1.5),Math.round(y0/1.5)],open=[[0,s[0],s[1]]],came=new Map(),cost=new Map([[s[0]*4096+s[1],0]]);let best=null,n=0;
  const h=(i,j)=>Math.hypot(i*1.5-x1,j*1.5-y1);
  const push=e=>{let i=open.push(e)-1;while(i&&open[(i-1)>>1][0]>open[i][0]){const p=(i-1)>>1;[open[p],open[i]]=[open[i],open[p]];i=p}};
  const pop=()=>{const a=open[0],b=open.pop();if(open.length){open[0]=b;let i=0;for(;;){let c=2*i+1;if(c>=open.length)break;if(c+1<open.length&&open[c+1][0]<open[c][0])c++;if(open[c][0]>=open[i][0])break;[open[c],open[i]]=[open[i],open[c]];i=c}}return a};
  while(open.length&&n++<120000){const[,i,j]=pop();const k=i*4096+j;if(h(i,j)<=r){best=k;break}
   for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){if(!a&&!b)continue;let g=cell(i+a,j+b);const close=Math.hypot(i+a-s[0],j+b-s[1])<4;if(g==null){if(!close)continue;g=d.walkTop((i+a)*1.5,(j+b)*1.5,999)}const g0=cell(i,j);if(!close&&g0!=null&&Math.abs(g-g0)>1.1*Math.hypot(a,b))continue;if(!close&&a&&b&&(cell(i+a,j)==null||cell(i,j+b)==null))continue;
    let near=0;for(const[u,v]of[[1,0],[-1,0],[0,1],[0,-1]])if(cell(i+a+u,j+b+v)==null)near=3;
    const q=(i+a)*4096+j+b,c=cost.get(k)+1.5*Math.hypot(a,b)*(1+near+(cell(i+a,j+b)==null?6:0));if(c<(cost.get(q)??1e9)){cost.set(q,c);came.set(q,k);push([c+h(i+a,j+b),i+a,j+b])}}}
  if(best==null)return null;const L=[];for(let k=best;k!==undefined;k=came.get(k))L.unshift([Math.floor(k/4096)*1.5,(k%4096)*1.5]);return L}
 const keys=on=>{d.keys.KeyW=on;d.keys.ShiftLeft=on&&!walk&&!R.walk};
 async function go(X,Y,r,until){let L=path(P.X,P.Y,X,Y,Math.max(1,r-.6));if(!L){R.log.push('無路 '+[P.X|0,P.Y|0,X|0,Y|0]);return false}
  let i=0,stall=0,lx=P.X,ly=P.Y,t0=R.t,ni=0,nt=R.t;
  while(Math.hypot(P.X-X,P.Y-Y)>r){if(until&&until())break;if(R.see&&(tt+ct).includes(R.see)){keys(false);R.stop='see';return false}if(R.see)await new Promise(r=>setTimeout(r,110));if(R.t-t0>150){keys(false);R.log.push('走太久 '+[P.X,P.Y,X,Y,L.length,i].map(v=>Math.round(v*10)/10));return false}
   // 走偏到橋底下（頭頂有橋面）：先退到旁邊沒有橋面的地方再重找路，同真人會做的事
   if(R.t-nt>1.5&&P.onG&&d.walkTop(P.X,P.Y,999)-P.y>1.2){let b=null,bd=99;for(let a=-9;a<=9;a++)for(let c=-9;c<=9;c++){const u=P.X+a,w=P.Y+c,h=d.walkTop(u,w,999),D=Math.hypot(a,c);if(D>1&&D<bd&&Math.abs(h-P.y)<D*.7&&!d.blocked(u,w,h)){bd=D;b=[u,w]}}
    if(!R.under)R.log.push('走到橋下 '+[P.X|0,P.Y|0]);R.under=(R.under||0)+1;if(b){d.cam.yaw=Math.atan2(b[0]-P.X,b[1]-P.Y)+(R.under%5===4?1.2:0);keys(true);tick(18);L=path(P.X,P.Y,X,Y,Math.max(1,r-.6))||L;i=0;continue}}
   while(i<L.length-1&&Math.hypot(P.X-L[i][0],P.Y-L[i][1])<.8)i++;if(i!==ni){ni=i;nt=R.t}
   // 卡在欄杆角繞著同一個路徑點打轉（真人看得到欄杆不會這樣）：兩秒沒前進就往旁邊讓開再重找路
   if(R.t-nt>2&&i<L.length-1){for(const w of[-1,1,-2,2,3]){const u=Math.atan2(L[i][0]-P.X,L[i][1]-P.Y)+w*.8,gx=P.X+Math.sin(u)*1.6,gy=P.Y+Math.cos(u)*1.6;if(!d.blocked(gx,gy,d.walkTop(gx,gy,999))){d.cam.yaw=u;keys(true);tick(8);break}}memo.set(Math.round(L[i][0]/1.5)*4096+Math.round(L[i][1]/1.5),null);L=path(P.X,P.Y,X,Y,Math.max(1,r-.6))||L;i=0;nt=R.t;continue}
   const[a,b]=i>=L.length-1?[X,Y]:L[i];d.cam.yaw=Math.atan2(a-P.X,b-P.Y);keys(true);tick(i<L.length-1&&Math.hypot(P.X-a,P.Y-b)<2.2?1:3);
   if(Math.hypot(P.X-lx,P.Y-ly)<.03){if(++stall>8){memo.set(Math.round((P.X+Math.sin(d.cam.yaw)*1.2)/1.5)*4096+Math.round((P.Y+Math.cos(d.cam.yaw)*1.2)/1.5),null);d.cam.yaw+=1.6*(Math.random()<.5?-1:1);tick(12);L=path(P.X,P.Y,X,Y,Math.max(1,r-.6))||L;i=0;stall=0}}else stall=0;lx=P.X;ly=P.Y;
   if(((R.t*30)|0)%60<3)await new Promise(r=>setTimeout(r,0))}
  keys(false);tick(4);return true}
 // 打野獸：走近、面向、一直按攻擊；看到牠起手時有六成五的機會舉盾擋住（--mash 完全不擋）。學會重斬後會放
 async function fight(sp){const t0=R.t;let hurt0=d.CB.hp,first=null,hits=0;
  const pick=()=>d.MOBS.filter(m=>m.sp===sp&&!m.hide&&m.cb&&m.cb.st!=='dead'&&m.cb.hp>0).sort((a,b)=>Math.hypot(a.X-P.X,a.Y-P.Y)-Math.hypot(b.X-P.X,b.Y-P.Y))[0];
  while(R.t-t0<150){const m=pick();if(!m)break;const D=Math.hypot(m.X-P.X,m.Y-P.Y);if(D>40)break;
   d.cam.yaw=Math.atan2(m.X-P.X,m.Y-P.Y);if(sp==='lynx')R.foeHp=Math.round(m.cb.hp);if(d.CB.hp<D0()*.45&&R.t-(R.pot||-99)>12){R.pot=R.t;press('KeyR');tick(2)}
   if(m.cb.st==='wind'&&m.cb.t<.1&&m!==R.foe){R.foe=m;R.block=!mash&&Math.random()<.65}else if(m.cb.st!=='wind'&&m.cb.st!=='strike'){R.foe=null}
   if(R.foe===m&&R.block&&D<9){keys(false);if(m.cb.t>.22||m.cb.st==='strike'){d.CB.guardHeld=true}tick(2);continue}d.CB.guardHeld=false;
   if(D<4&&__grow&&JSON.parse(localStorage.rc_grow||'{}').sk?.length&&!(d.CB.skCd.cleave>0)&&d.CB.mp>30&&R.t-(R.sk||0)>8){R.sk=R.t;press('Digit1');tick(6)}
   if(D>3.4){keys(true);tick(2)}else{keys(false);if(first==null)first=R.t;d.cbPress('atk');tick(6)}
   if(d.CB.dead){R.falls=(R.falls||0)+1;d.CB.guardHeld=false;R.log.push('倒下 '+sp+(sp==='lynx'?' 對方剩 '+R.foeHp:''));for(let i=0;i<40&&d.CB.dead;i++){tick(6);document.querySelector('#rcRevive[open] button')?.click();await new Promise(r=>setTimeout(r,60))}R.t+=4;tick(20);return false}
   if(R.kill!==R.seen){R.seen=R.kill;break}await new Promise(r=>setTimeout(r,0))}
  d.CB.guardHeld=false;keys(false);tick(10);return true}
 addEventListener('rc:kill',()=>{R.kill=(R.kill||0)+1});
 const D0=()=>R.mx=Math.max(R.mx||120,d.CB.hp);
 const read=lines=>lines.reduce((s,l)=>s+l.length/9+.6,0);
 const say=async()=>{const v=__quest.view();if(!v.dialog)return false;if(R.hold==='dialog')return true;const s=read(v.dialog.lines);R.t+=s;R.read=(R.read||0)+s;
  // 真的點「下一句」「接受任務」或第一個選項
  for(let i=0;i<60&&__quest.view().dialog;i++){const cs=document.querySelectorAll('.rcq-modal[open] .rcq-choice'),b=cs[R.pick]||cs[0]||document.querySelector('.rcq-modal[open] .rcq-go');if(b)b.click();else R.log.push('對話框沒有按鈕');await new Promise(r=>setTimeout(r,200))}
  if(v.quest+'.'+v.step==='04.3'){R.tr=[];R.clock(true)}   // 對話框防連點用真實時間，關掉之後才換成遊戲時間
  if(__quest.view().dialog)R.log.push('對話關不掉');tick(R.tr?1:8);return true};
 R.step=async()=>{   // 走一步任務；回傳目前是哪一步
  const v0=__quest.view();if(!v0.quest||v0.quest>=until)return R.done=true;
  const at=v0.quest+'.'+v0.step+'.'+v0.count,t0=R.t,m=v0.marker,d0=R.path,n0=R.toasts.length;R.read=0;
  const same=()=>{const v=__quest.view();return v.quest+'.'+v.step+'.'+v.count===at&&!v.dialog};
  const pos=()=>{const q=d.qM;return isFinite(q[0])?q:[m.x,m.y]};
  tick(10);
  if(!v0.dialog){
   if(m.on==='kill'){const sp=m.id==='lynx'?'lynx':m.id;let n=0;while(same()&&n++<(sp==='lynx'?40:8)){const[x,y]=pos();await go(x,y,7,()=>d.MOBS.some(q=>q.sp===sp&&!q.hide&&q.cb?.st!=='dead'&&Math.hypot(q.X-P.X,q.Y-P.Y)<7));if(R.hold==='fight'){R.stop='fight';return at}if(!await fight(sp)&&sp==='lynx')break}}
   else if(m.on==='enter')await go(m.x,m.y,m.radius*.7);
   else if(m.on==='learn'){if(R.hold==='learn'){R.stop='learn';return at}const w=document.querySelector('#skWin');if(w.hidden)dispatchEvent(new CustomEvent('rc:open-skills',{cancelable:true}));tick(2);w.querySelector('[data-learn=cleave]')?.click();tick(2);if(!w.hidden)w.querySelector('[data-x]')?.click();R.t+=6;tick(12)}
   else{if(R.hold==='use'){const[x,y]=pos();await go(x,y,4.2);d.cam.yaw=Math.atan2(x-P.X,y-P.Y)+.55;d.cam.pitch=.62;d.cam.dist=5;tick(4);R.stop='use';return at}
    for(let k=0;k<4&&same();k++){const[x,y]=m.target==='L2'?[585,348]:pos(),r=m.on==='talk'?2.2:Math.max(2.1,Math.min(m.radius,6)-.7);await go(x,y,r);if(R.stop==='see')return at;tick(6);
     press('KeyF');tick(4)}}
  }
  if(R.hold==='dialog'&&__quest.view().dialog){R.stop='dialog';return at}
  await say();tick(R.tr&&R.tr.length<9?1:10);
  // 演出中（點燈、撞台）等鏡頭回來
  R.rows.push({at,on:m.on,text:v0.objective,sec:+(R.t-t0).toFixed(1),read:+R.read.toFixed(1),dist:Math.round(R.path-d0),ways:R.toasts.slice(n0).filter(q=>/^(蓋文在城門|草叢裡|郵袋破縫|露米在後頭|越往東|石板路上|風裡有|街上的人)/.test(q[1])).map(q=>Math.round(q[2]-d0)),end:+R.t.toFixed(1),hp:Math.round(d.CB.hp),falls:R.falls||0,lv:__grow.get().lv});
  return at}
}"""

http = ThreadingHTTPServer(('127.0.0.1', 0), partial(H, directory=str(ROOT)))
threading.Thread(target=http.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
    p = b.new_page(viewport=dict(width=960, height=540) if A.save == 'x' else dict(width=1280, height=720) if A.shots or A.repl else dict(width=1100, height=620))
    p.set_default_timeout(240000)
    files = scripts()
    for src in files:
        p.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    p.route('https://accounts.google.com/**', lambda r: r.abort())
    p.route('**/*.supabase.co/**', lambda r: r.abort())   # 不碰正式資料庫
    errs = []
    p.on('pageerror', lambda e: errs.append(str(e)[:300]))
    p.on('console', lambda m: 'fail' in m.text and errs.append('console ' + m.text[:200]))
    p.add_init_script("localStorage.rc_cid='story';localStorage.rc_name='晴川';localStorage.rc_look=btoa('{\"sex\":\"m\"}');"
                      + (f"if(!localStorage.rc_quest_act1_story)localStorage.rc_quest_act1_story={json.dumps(A.save)};" if A.save else ''))
    if state:
        p.add_init_script("if(!localStorage.rc_grow){const s=%s;for(const k in s)localStorage[k]=s[k]}" % json.dumps(state['ls'], ensure_ascii=False))
    p.goto(f'http://127.0.0.1:{http.server_port}/map/index.html?go&mp=0&q={A.q}&nopos&wx=clear{'&gt=17.8' if A.save == 'x' else '&gt=10' if A.shots and not A.save else ''}', wait_until='domcontentloaded')
    p.wait_for_function("()=>{if(!window.__dbg?.manual)return false;__dbg.manual(true);return !!window.__quest&&!!window.__inv&&!!__dbg.heroActs?.Idle&&__dbg.creaturesReady&&__dbg.sceneryReady&&window.__npc.walkers.length>4&&!document.querySelector('#load')}", polling=500, timeout=400000)
    e = p.evaluate
    e(JS, dict(walk=A.walk, until=A.until, mash=A.mash)); e(f'RUN.pick={A.pick}')
    if state:
        e('s=>{__dbg.teleport(s.x,s.y);RUN.rows=s.rows;RUN.t=s.t;RUN.falls=s.falls;RUN.toasts=s.toasts||[];RUN.cards=s.cards||[]}', state)
    if A.at:
        x, y = map(float, A.at.split(',')); e(f'__dbg.teleport({x},{y})')
    p.wait_for_timeout(1500)
    if A.save == 'x': e('()=>{const d=__dbg;for(let i=0;i<30;i++)d.frame(1,1/30)}')

    if A.repl:
        import time   # 一律從同一份任務存檔開始
        d, end = Path(A.repl), time.time() + 420
        (d / 'ready').write_text('ok')
        while time.time() < end and not (d / 'quit').exists():
            for f in sorted(d.glob('*.js')):
                o = f.with_suffix('.out')
                if o.exists(): continue
                try: res = e(f.read_text())
                except Exception as x: res = 'ERR ' + str(x)[:600]
                pic = f.with_suffix('.jpg')
                if f.stem.endswith('_s'): p.screenshot(path=str(pic), type='jpeg', quality=80, timeout=120000)
                o.write_text(json.dumps(res, ensure_ascii=False))
            time.sleep(.3)
        print('errors', errs); b.close(); sys.exit()

    def shot(name, n=20):
        e(f"async()=>{{for(let i=0;i<{n};i++){{__dbg.frame(1,1/30);await new Promise(r=>setTimeout(r,20))}}RUN.draw(true);__dbg.frame(2,1/30)}}")
        p.wait_for_timeout(600)
        p.screenshot(path=str(out / f'{A.tag}_{name}.jpg'), type='jpeg', quality=86, timeout=120000)
        e('RUN.draw(false)')

    # 停下來拍的地方：use／dialog／fight／learn＝那一步做到一半；see:…＝畫面出現這句提示時
    HOLD = {'01.0.0': [('use', '01撿起路上的信')], '01.1.0': [('fight', '02第一場戰鬥_野豬')], '01.2.0': [('dialog', '03郵筒吐出第二封信')],
            '01.3.0': [('learn', '04學會第一招')], '01.4.0': [('see:路還長', '05跑步提醒')], '02.0.0': [('see:蓋文在城門邊', '06蓋文在城門提醒'), ('dialog', '06露米在郵筒旁')],
            '02.2.0': [('fight', '07落單的灰狼')], '02.5.0': [('dialog', '08把郵袋帶回來')], '04.2.2': [('dialog', '09黃昏_守燈還是救人')],
            '04.4.0': [('fight', '10夜鉤猞')]} if A.shots else {}
    if A.shots: e('RUN.walk=true')   # 走到跑步提醒跳出來為止都不按 Shift
    fails = falls = 0
    while not e('RUN.done'):
        at = e("()=>{const v=__quest.view();return v.quest?v.quest+'.'+v.step+'.'+v.count:'end'}")
        if at == 'end': break
        for hold, name in HOLD.pop(at, []):
            e(f"RUN.hold='{hold}';RUN.stop=null;RUN.see='{hold[4:] if hold[:4] == 'see:' else ''}'"); e('RUN.step()')
            if hold == 'dialog': e("async()=>{for(let i=0;i<40&&!document.querySelector('.rcq-modal[open] p');i++)await new Promise(r=>setTimeout(r,100))}")
            if hold == 'fight':
                e("()=>{const d=__dbg,m=d.MOBS.filter(q=>!q.hide&&q.cb&&q.cb.st!=='dead').sort((a,b)=>Math.hypot(a.X-d.P.X,a.Y-d.P.Y)-Math.hypot(b.X-d.P.X,b.Y-d.P.Y))[0];if(m)d.cam.yaw=Math.atan2(m.X-d.P.X,m.Y-d.P.Y)+.35;d.cbPress('atk');d.frame(5,1/30)}")
            if hold == 'learn':
                p.keyboard.press('k'); p.wait_for_timeout(300)
            if at == '04.2.2': e('()=>{const d=__dbg;d.cam.yaw=Math.atan2(579.6-d.P.X,349.8-d.P.Y);d.cam.pitch=.3;d.cam.dist=6}')   # 對著倒下的蓋文，看得到黃昏
            shot(name, 6 if hold == 'fight' else 2 if hold[:4] == 'see:' else 90 if at == '04.2.2' else 45)
            if hold == 'learn':
                p.keyboard.press('Escape')
            e("RUN.hold=RUN.stop=null;RUN.see=''")
            if '跑步' in name: e('RUN.walk=false')
        n = len(e('RUN.rows'))
        e('RUN.step()')
        row = e('RUN.rows')[-1]
        now = e("()=>{const v=__quest.view();return v.quest?v.quest+'.'+v.step+'.'+v.count:'end'}")
        print(json.dumps(row, ensure_ascii=False), e('RUN.log.splice(0)') or '', flush=True)
        if now != at: STATE.write_text(json.dumps(e("()=>({ls:{...localStorage},x:__dbg.P.X,y:__dbg.P.Y,rows:RUN.rows,t:RUN.t,falls:RUN.falls||0,toasts:RUN.toasts,cards:RUN.cards})"), ensure_ascii=False))
        if (A.shots or A.save == 'x') and now == '04.4.0' and at != now:   # 二選一之後的演出：逐格記主角離蓋文多遠、蓋文坐起多少
            for k in range(28 if A.shots else 0):
                e('async()=>{RUN.draw(false);RUNTICK(%d);RUN.draw(true);RUNTICK(1);await new Promise(r=>setTimeout(r,200))}' % (5 if k < 16 else 17))
                p.screenshot(path=str(out / f'{A.tag}_演出{k:02d}.jpg'), type='jpeg', quality=80, timeout=120000)
            e('RUN.draw(false);RUN.clock(false)')
            e('RUNTICK(90)'); tr = e('RUN.tr'); print('演出', tr[::10])
        if row['falls'] >= A.falls: print('倒下', row['falls'], '重生在', e('[__dbg.P.X,__dbg.P.Y]')); break
        fails = fails + 1 if now == at and not (row['on'] == 'kill' and row['falls'] > falls) else 0; falls = row['falls']
        if fails >= 3:
            print('卡住', at, e('[__dbg.P.X,__dbg.P.Y,RUN.log,__dbg.qM,__demo.npcNear()]')); sys.exit(3)
    if A.shots and e("__quest.view().completed.includes('04')"):
        p.wait_for_timeout(3000); shot('11第一幕結尾卡', 120)
    rows = e('RUN.rows')
    (out / f'{A.tag}.json').write_text(json.dumps(dict(rows=rows, log=e('RUN.log'), toasts=e('RUN.toasts'), cards=e('RUN.cards'), errors=errs), ensure_ascii=False, indent=1))
    print('log', e('RUN.log'), 'errors', errs)
    b.close()
