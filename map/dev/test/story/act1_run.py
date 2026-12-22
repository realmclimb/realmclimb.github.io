"""第一幕實際流程計時與截圖（12-22）：新角色從西門外出生點開始，照任務標記自己走路、打野獸、對話，跑完 01～04，全程不傳送。
用法：從工作樹根目錄執行 python3 map/dev/test/story/act1_run.py 輸出目錄 [--ref origin/main] [--walk] [--until 02] [--shots]
  --ref   那幾個改過的檔改用這個版本的內容（量改版前）
  --walk  不按衝刺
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
ap.add_argument('out'); ap.add_argument('--ref'); ap.add_argument('--walk', action='store_true')
ap.add_argument('--until', default='05'); ap.add_argument('--shots', action='store_true'); ap.add_argument('--tag', default='new')
ap.add_argument('--save', help='起始任務存檔（JSON）'); ap.add_argument('--at', help='起始位置 x,y')
A = ap.parse_args()
out = Path(A.out); out.mkdir(parents=True, exist_ok=True)
old = {}
if A.ref:
    git = lambda *a: subprocess.run(['git', *a], cwd=ROOT, capture_output=True, check=True).stdout
    for f in git('diff', '--name-only', '--diff-filter=M', A.ref, '--', 'map', 'js').decode().split():
        old['/' + f] = git('show', A.ref + ':' + f)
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


JS = r"""({walk,until})=>{
 const d=__dbg,P=d.P,R=window.RUN={t:0,rows:[],log:[],done:false,stop:null};
 const draw=d.renderer.render.bind(d.renderer);R.draw=on=>{d.renderer.render=on?draw:()=>{}};R.draw(false);
 const tick=(n=1)=>{for(let i=0;i<n;i++){d.frame(1,1/30);R.t+=1/30}};
 const ok=(x,y)=>{const g=d.walkTop(x,y,999);return !d.blocked(x,y,g)&&d.waterAt(x,y)<g+.3?g:null};
 const memo=new Map(),cell=(i,j)=>{const k=i*4096+j;if(!memo.has(k))memo.set(k,ok(i*1.5,j*1.5));return memo.get(k)};
 // A*：1.5 m 一格，八向，高低差限制同主角可走坡度
 function path(x0,y0,x1,y1,r){const s=[Math.round(x0/1.5),Math.round(y0/1.5)],open=[[0,s[0],s[1]]],came=new Map(),cost=new Map([[s[0]*4096+s[1],0]]);let best=null,n=0;
  const h=(i,j)=>Math.hypot(i*1.5-x1,j*1.5-y1);
  const push=e=>{let i=open.push(e)-1;while(i&&open[(i-1)>>1][0]>open[i][0]){const p=(i-1)>>1;[open[p],open[i]]=[open[i],open[p]];i=p}};
  const pop=()=>{const a=open[0],b=open.pop();if(open.length){open[0]=b;let i=0;for(;;){let c=2*i+1;if(c>=open.length)break;if(c+1<open.length&&open[c+1][0]<open[c][0])c++;if(open[c][0]>=open[i][0])break;[open[c],open[i]]=[open[i],open[c]];i=c}}return a};
  while(open.length&&n++<120000){const[,i,j]=pop();const k=i*4096+j;if(h(i,j)<=r){best=k;break}
   for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){if(!a&&!b)continue;const g=cell(i+a,j+b);if(g==null)continue;const g0=cell(i,j);if(g0!=null&&Math.abs(g-g0)>1.1*Math.hypot(a,b))continue;if(a&&b&&(cell(i+a,j)==null||cell(i,j+b)==null))continue;
    let near=0;for(const[u,v]of[[1,0],[-1,0],[0,1],[0,-1]])if(cell(i+a+u,j+b+v)==null)near=.8;
    const q=(i+a)*4096+j+b,c=cost.get(k)+1.5*Math.hypot(a,b)*(1+near);if(c<(cost.get(q)??1e9)){cost.set(q,c);came.set(q,k);push([c+h(i+a,j+b),i+a,j+b])}}}
  if(best==null)return null;const L=[];for(let k=best;k!==undefined;k=came.get(k))L.unshift([Math.floor(k/4096)*1.5,(k%4096)*1.5]);return L}
 const keys=on=>{d.keys.KeyW=on;d.keys.ShiftLeft=on&&!walk};
 async function go(X,Y,r,until){let L=path(P.X,P.Y,X,Y,Math.max(1,r-.6));if(!L){R.log.push('無路 '+[P.X|0,P.Y|0,X|0,Y|0]);return false}
  let i=0,stall=0,lx=P.X,ly=P.Y,t0=R.t;
  while(Math.hypot(P.X-X,P.Y-Y)>r){if(until&&until())break;if(R.t-t0>240){keys(false);R.log.push('走太久');return false}
   while(i<L.length-1&&Math.hypot(P.X-L[i][0],P.Y-L[i][1])<2)i++;const[a,b]=i>=L.length-1?[X,Y]:L[i];d.cam.yaw=Math.atan2(a-P.X,b-P.Y);keys(true);tick(3);
   if(Math.hypot(P.X-lx,P.Y-ly)<.12){if(++stall>8){memo.set(Math.round((P.X+Math.sin(d.cam.yaw)*1.2)/1.5)*4096+Math.round((P.Y+Math.cos(d.cam.yaw)*1.2)/1.5),null);d.cam.yaw+=1.6*(Math.random()<.5?-1:1);tick(12);L=path(P.X,P.Y,X,Y,Math.max(1,r-.6))||L;i=0;stall=0}}else stall=0;lx=P.X;ly=P.Y;
   if(((R.t*30)|0)%60<3)await new Promise(r=>setTimeout(r,0))}
  keys(false);tick(4);return true}
 // 打野獸：走近、面向、輕攻擊，血低於三成就翻滾拉開（像一般人按攻擊，不求漂亮）
 async function fight(sp){const t0=R.t;let hurt0=d.CB.hp,first=null,hits=0;
  const pick=()=>d.MOBS.filter(m=>m.sp===sp&&!m.hide&&m.cb&&m.cb.st!=='dead'&&m.cb.hp>0).sort((a,b)=>Math.hypot(a.X-P.X,a.Y-P.Y)-Math.hypot(b.X-P.X,b.Y-P.Y))[0];
  while(R.t-t0<150){const m=pick();if(!m)break;const D=Math.hypot(m.X-P.X,m.Y-P.Y);if(D>40)break;
   d.cam.yaw=Math.atan2(m.X-P.X,m.Y-P.Y);if(D>3.4){keys(true);tick(2)}else{keys(false);if(first==null)first=R.t;d.cbPress('atk');tick(6)}
   if(d.CB.dead){R.log.push('倒下 '+sp);tick(150);return false}
   if(R.kill!==R.seen){R.seen=R.kill;break}await new Promise(r=>setTimeout(r,0))}
  keys(false);tick(10);return true}
 addEventListener('rc:kill',()=>{R.kill=(R.kill||0)+1});
 const read=lines=>lines.reduce((s,l)=>s+l.length/9+.6,0);
 const say=()=>{const v=__quest.view();if(!v.dialog)return false;if(R.hold==='dialog')return true;const s=read(v.dialog.lines);R.t+=s;R.read=(R.read||0)+s;__quest.confirm(v.dialog.choices.length?0:undefined);tick(8);return true};
 R.step=async()=>{   // 走一步任務；回傳目前是哪一步
  const v0=__quest.view();if(!v0.quest||v0.quest>=until)return R.done=true;
  const at=v0.quest+'.'+v0.step+'.'+v0.count,t0=R.t,m=v0.marker,x0=P.X,y0=P.Y;R.read=0;
  const same=()=>{const v=__quest.view();return v.quest+'.'+v.step+'.'+v.count===at&&!v.dialog};
  const pos=()=>{const q=d.qM;return isFinite(q[0])?q:[m.x,m.y]};
  tick(10);
  if(!v0.dialog){
   if(m.on==='kill'){const sp=m.id==='lynx'?'lynx':m.id;let n=0;while(same()&&n++<6){const[x,y]=pos();await go(x,y,7,()=>d.MOBS.some(q=>q.sp===sp&&!q.hide&&q.cb?.st!=='dead'&&Math.hypot(q.X-P.X,q.Y-P.Y)<7));if(R.hold==='fight'){R.stop='fight';return at}await fight(sp)}}
   else if(m.on==='enter')await go(m.x,m.y,m.radius*.7);
   else if(m.on==='learn'){if(R.hold==='learn'){R.stop='learn';return at}document.querySelector('#skBar .pg')?.click();tick(2);document.querySelector('[data-learn=cleave]')?.click();tick(2);const k=document.querySelector('#skw');dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',key:'Escape'}));tick(2);if(window.RC_MODAL){document.querySelector('#skWin .x,#skw .x,#skw [data-x]')?.click()}R.t+=6;tick(12)}
   else{for(let k=0;k<4&&same();k++){const[x,y]=pos(),r=m.on==='talk'?2.2:Math.min(m.radius,4)*.75;await go(x,y,r);tick(6);
     if(R.hold==='use'){R.stop='use';return at}
     __demo.useE();tick(4)}}
  }
  if(R.hold==='dialog'&&__quest.view().dialog){R.stop='dialog';return at}
  say();tick(10);
  // 演出中（點燈、撞台）等鏡頭回來
  R.rows.push({at,on:m.on,text:v0.objective,sec:+(R.t-t0).toFixed(1),read:+R.read.toFixed(1),dist:Math.round(Math.hypot(P.X-x0,P.Y-y0)),end:+R.t.toFixed(1),hp:Math.round(d.CB.hp),lv:__grow.get().lv});
  return at}
}"""

http = ThreadingHTTPServer(('127.0.0.1', 0), partial(H, directory=str(ROOT)))
threading.Thread(target=http.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
    p = b.new_page(viewport=dict(width=1600, height=900))
    p.set_default_timeout(240000)
    files = scripts()
    for src in files:
        p.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    p.route('https://accounts.google.com/**', lambda r: r.abort())
    errs = []
    p.on('pageerror', lambda e: errs.append(str(e)[:300]))
    p.on('console', lambda m: 'fail' in m.text and errs.append('console ' + m.text[:200]))
    p.add_init_script("localStorage.rc_cid='story';localStorage.rc_name='晴川';localStorage.rc_look=btoa('{\"sex\":\"m\"}');"
                      + (f"if(!localStorage.rc_quest_act1_story)localStorage.rc_quest_act1_story={json.dumps(A.save)};" if A.save else ''))
    p.goto(f'http://127.0.0.1:{http.server_port}/map/index.html?go&mp=0&q=low&nopos&wx=clear', wait_until='domcontentloaded')
    p.wait_for_function("()=>{if(!window.__dbg?.manual)return false;__dbg.manual(true);return !!window.__quest&&!!window.__inv&&!!__dbg.heroActs?.Idle&&__dbg.creaturesReady&&__dbg.sceneryReady&&window.__npc.walkers.length>4&&!document.querySelector('#load')}", polling=500, timeout=400000)
    e = p.evaluate
    e(JS, dict(walk=A.walk, until=A.until))
    if A.at:
        x, y = map(float, A.at.split(',')); e(f'__dbg.teleport({x},{y})')
    p.wait_for_timeout(1500)

    def shot(name, n=20):
        e(f"async()=>{{for(let i=0;i<{n};i++){{__dbg.frame(1,1/30);await new Promise(r=>setTimeout(r,20))}}RUN.draw(true);__dbg.frame(2,1/30)}}")
        p.wait_for_timeout(600)
        p.screenshot(path=str(out / f'{A.tag}_{name}.jpg'), type='jpeg', quality=86, timeout=120000)
        e('RUN.draw(false)')

    HOLD = {'01.0.0': [('use', '01撿信')], '01.1.0': [('fight', '01第一場戰鬥')], '01.3.0': [('learn', '01學第一招')],
            '02.0.0': [('dialog', '02露米在郵筒旁')], '02.2.0': [('fight', '02落單灰狼')], '04.1.0': [('dialog', '04黃昏')], '04.3.0': [], } if A.shots else {}
    fails = 0
    while not e('RUN.done'):
        at = e("()=>{const v=__quest.view();return v.quest?v.quest+'.'+v.step+'.'+v.count:'end'}")
        if at == 'end': break
        for hold, name in HOLD.pop(at, []):
            e(f"RUN.hold='{hold}';RUN.stop=null"); e('RUN.step()')
            if hold == 'fight':
                e("()=>{const d=__dbg,m=d.MOBS.filter(q=>q.solo&&!q.hide)[0];if(m)d.cam.yaw=Math.atan2(m.X-d.P.X,m.Y-d.P.Y)+.35;d.cbPress('atk');d.frame(5,1/30)}")
            if hold == 'learn':
                p.keyboard.press('k'); p.wait_for_timeout(300)
            shot(name, 6 if hold == 'fight' else 30)
            if hold == 'learn':
                p.keyboard.press('Escape')
            e("RUN.hold=null")
        if at == '04.3.0' and A.shots:
            shot('04撞台抉擇', 60)
        n = len(e('RUN.rows'))
        e('RUN.step()')
        row = e('RUN.rows')[-1]
        now = e("()=>{const v=__quest.view();return v.quest?v.quest+'.'+v.step+'.'+v.count:'end'}")
        print(json.dumps(row, ensure_ascii=False), flush=True)
        fails = fails + 1 if now == at else 0
        if fails >= 3:
            print('卡住', at, e('[__dbg.P.X,__dbg.P.Y,RUN.log,__dbg.qM,__demo.npcNear()]')); shot('卡住'); break
    if A.shots and e("__quest.view().completed.includes('04')"):
        p.wait_for_timeout(3000); shot('結尾卡', 120)
    rows = e('RUN.rows')
    (out / f'{A.tag}.json').write_text(json.dumps(dict(rows=rows, log=e('RUN.log'), errors=errs), ensure_ascii=False, indent=1))
    print('log', e('RUN.log'), 'errors', errs)
    b.close()
