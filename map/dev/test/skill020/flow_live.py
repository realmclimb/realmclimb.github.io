"""流影步在真遊戲裡的檢查（無頭 Chromium，不需要顯示卡，約 5 分鐘）。先用 mfarm.py 把 map/m 接上，並先搶 /tmp/rc_browser.lock。
用法：flow_live.py 輸出目錄 [m|f] [畫質，預設 low] [拍照]
量三件事：
  碰撞　全圖撒點、八個方向真的放招逐格推進：每格位置不可在牆、樹、建築裡，單格落差不可超過 0.6 公尺（掉崖），總長不超過 4 公尺；並回報被擋下的次數（0 次代表沒測到牆）
  野獸　正前方放一隻小型野獸要穿得過，放一隻夜鉤猞要擋住
  演出　實際播放器擺好之後兩手每格轉角、著色器編譯錯誤、播完有沒有收乾淨"""
import json, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
from smoke import ROOT, Local, scripts, sync_playwright
KEEP = ('/SW', '/RK', 'cloak', '/TW', '/GS', 'cols')      # 其餘場景模型只要 .json，省記憶體；碰撞資料不在模型裡
SETUP = """()=>{const d=__dbg,C=d.CB;window.FL={
 go(){__cast20.cast('twFlow');for(let i=0;i<150&&!C.cast;i++){d.frame(1,1/60)}return !!C.cast},      // __dbg.trySkill 是接線之前的舊函式；刀還在背上時會先拔刀
 clear(){for(let i=0;i<90&&C.cast;i++)d.frame(1,1/60);C.skCd={};C.gcd=0;C.gcdOf&&Object.keys(C.gcdOf).forEach(k=>C.gcdOf[k]=0);C.mp=999;C.st=999;C.hp=C.hpM||C.hp;C.stun=0;C.hurt=null;C.dodge=null;C.atk=null;C.target=null},
 far(){for(const m of d.MOBS){m.X0k??=m.hide;m.hide=true;if(m.g)m.g.visible=false}},
 slide(x,y,h){this.clear();d.teleport(x,y);const P=d.P;P.head=h;d.frame(2,1/60);if(P.swim||d.blocked(P.X,P.Y,P.y))return null;P.head=h;const X=P.X,Y=P.Y,y0=P.y,g=(a,b)=>d.gridH(X+a,Y+b),steep=Math.hypot(g(1.5,0)-g(-1.5,0),g(0,1.5)-g(0,-1.5))/3>1.15;if(!this.go())return{no:1};let L=0,drop=0,air=0,bad=[],px=P.X,py=P.Y,pz=P.y,n=0;
  while(C.cast&&n++<60){d.frame(1,1/60);const f=d.walkTop(P.X,P.Y,P.y+.4);drop=Math.max(drop,pz-f);pz=f;air=Math.max(air,P.y-f);if(d.blocked(P.X,P.Y,P.y))bad.push(n);L=Math.hypot(P.X-X,P.Y-Y)}
  return{steep,x:+X.toFixed(2),y:+Y.toFixed(2),h:+h.toFixed(2),L:+L.toFixed(3),drop:+drop.toFixed(2),air:+air.toFixed(2),bad,fall:+(d.walkTop(X,Y,y0+.4)-d.walkTop(P.X,P.Y,P.y+.4)).toFixed(2),end:[+P.X.toFixed(2),+P.Y.toFixed(2)],swim:!!P.swim}}}}"""


def enter(a, files, port, sex, q, hour=12):
    """開遊戲、裝上雙刀（背包裡沒有也當作有）、把野獸都收起來"""
    for src in files: a.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    a.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css')); a.route('**/map/m/**', lambda r: r.continue_() if r.request.url.split('?')[0].endswith('.json') or any(k in r.request.url for k in KEEP) else r.abort())
    a.add_init_script("window.RC_SK020='all';localStorage.rc_name='測試';localStorage.rc_cid='t1';localStorage.rc_grow=JSON.stringify({lv:10,exp:0,st:{str:20,agi:25,acc:5,int:20,luk:5,end:15},pts:0,kc:{},sk:['twCross','twFlow'],orb:0});localStorage.rc_look=btoa(JSON.stringify({sex:'%s'}))" % sex)
    a.goto(f'http://127.0.0.1:{port}/map/index.html?go&q={q}&mp=0&nopos&gt={hour}&wx=clear&weapons=1', wait_until='domcontentloaded')
    a.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return d.heroRoot&&window.__grow&&d.heroActs?.Idle&&__mpHost.weaponTrial&&window.__inv&&window.__cast20}", polling=500, timeout=560000)
    a.evaluate("()=>{window.R0=__dbg.renderer.render.bind(__dbg.renderer);__dbg.renderer.render=()=>{};__dbg.teleport(250,385);__dbg.frame(3,1/60);__inv.SHOP.toggleEquip()}"); a.evaluate("()=>{document.querySelector('[data-trial=\"tw\"]').click();__inv.SHOP.close();__inv.INV.ownsKind=()=>true;if(__inv.arms.kind()!=='tw')__inv.arms.put(0,'tw')}")
    a.wait_for_function("()=>{__dbg.frame(1,1/60);return __inv.arms.kind()==='tw'&&__mpHost.weaponTrial.choice==='tw'&&!!__dbg.heroRoot.getObjectByName('trial-right')}", polling=200, timeout=90000); a.evaluate(SETUP); a.evaluate("()=>{FL.far();__dbg.frame(60,1/60);FL.slide(250,385,0)}")


def main(out, sex='m', q='low', shots=False):
    out = Path(out); out.mkdir(parents=True, exist_ok=True); http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))); threading.Thread(target=http.serve_forever, daemon=True).start(); files = scripts()
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--js-flags=--max-old-space-size=1800']); a = b.new_page(viewport={'width': 960, 'height': 540}); logs = []
        a.on('pageerror', lambda x: logs.append('頁面錯誤 ' + str(x)[:300])); a.on('console', lambda m: logs.append(m.text[:600]) if m.type == 'error' and 'net::' not in m.text and 'Failed to load' not in m.text else None)
        enter(a, files, http.server_port, sex, q); print('進場', flush=True)
        res = {'空地': a.evaluate("()=>FL.slide(250,385,0)")}; print(res, flush=True)
        # 碰撞：只挑四周有東西或有落差的點，一直抽到夠為止
        spots = a.evaluate("""()=>{const d=__dbg,L=[];let s=7;const r=()=>(s=(s*16807)%2147483647)/2147483647;const T={wall:[],tree:[],cliff:[]};
          for(let i=0;i<60000;i++){const x=60+r()*1040,y=60+r()*1000,g=d.walkTop(x,y,999);if(d.blocked(x,y,g)||d.waterAt(x,y)>g)continue;const h=Math.floor(r()*8)*Math.PI/4,at=k=>[x+Math.sin(h)*k,y+Math.cos(h)*k],[a,b]=at(1.6),[c,e]=at(3),g1=d.gridH(a,b),g2=d.gridH(c,e);
            if(d.gridH(x,y)-Math.min(g1,g2)>1.6&&T.cliff.length<40)T.cliff.push([x,y,h]);else if(d.treeBlocked(a,b,g1)&&T.tree.length<25)T.tree.push([x,y,h]);else if(d.blocked(a,b,g)&&!d.treeBlocked(a,b,g1)&&T.wall.length<70)T.wall.push([x,y,h])}return T}""")
        for k, L in spots.items():
            R = [r for x, y, h in L if (r := a.evaluate("([x,y,h])=>FL.slide(x,y,h)", [x, y, h])) and 'no' not in r]; res[k] = {'點數': len(R), '被擋下': sum(r['L'] < 3.9 for r in R), '最長（起點不是陡坡）': max((r['L'] for r in R if not r['steep']), default=0), '超過 4.1': [r for r in R if r['L'] > 4.1 and not r['steep']][:5], '在牆裡': [r for r in R if r['bad']][:6], '單格落差最大': max((r['drop'] for r in R), default=0), '落差超過 0.6': [r for r in R if r['drop'] > .6 and not r['swim']][:6], '離地最高': max((r['air'] for r in R), default=0), '總落差最大': max((r['fall'] for r in R), default=0), '落水': sum(r['swim'] for r in R)}; print(k, json.dumps(res[k], ensure_ascii=False), flush=True)
        # 野獸：小型的穿過去，夜鉤猞擋住
        print('有的野獸', a.evaluate("()=>[...new Set(__dbg.MOBS.map(m=>m.sp+(m.cb?.elite?'*':'')))]"))
        for sp in ('wolf', 'boar', 'lynx', 'tiger', 'bear', 'bison'):
            res[sp] = a.evaluate("""sp=>{const d=__dbg,m=d.MOBS.find(q=>q.sp===sp&&q.cb&&q.cb.st!=='dead');if(!m)return'沒有這種野獸';FL.far();FL.clear();d.teleport(250,385);d.frame(2,1/60);m.hide=false;m.g.visible=true;m.X=250;m.Y=387;m.head=Math.PI/2;m.cb.st='idle';const hp=m.cb.hp;d.P.head=0;const X=d.P.X,Y=d.P.Y;FL.go();let n=0;while(d.CB.cast&&n++<60){d.frame(1,1/60);m.X=250;m.Y=387;m.head=Math.PI/2}const r={'走了':+Math.hypot(d.P.X-X,d.P.Y-Y).toFixed(2),'重量':m.cb.mass??1,'菁英':!!m.cb.elite,'扣血':+(hp-m.cb.hp).toFixed(1)};FL.far();return r}""", sp); print(sp, res[sp], flush=True)
        # 演出：實際播放器之後的手
        res['演出'] = a.evaluate("""()=>{const d=__dbg,T=__mpHost.THREE,B={};d.heroRoot.traverse(o=>{if(o.isBone)B[o.name.replace(/^mixamorig:?/,'')]=o});const q=n=>B[n].getWorldQuaternion(new T.Quaternion()),out={};FL.clear();d.teleport(250,385);d.frame(90,1/60);FL.go();let P=null,g=0;for(let i=0;i<150;i++){d.frame(1,1/60);const N={R:q('RightHand'),L:q('LeftHand')};if(P)for(const k in N){const v=N[k].angleTo(P[k])*57.3;if(v>(out[k]?.[0]||0))out[k]=[+v.toFixed(1),i]}P=N;g=Math.max(g,__cast20.fx.ghosts)}out.ghosts=g;out.live=__cast20.fx.live;return out}""")
        print('演出', res['演出'], flush=True)
        if shots:      # 每格約幾秒：只拍六張
            for name, yaw in (('back', 0), ('side', 1.35)):
                a.evaluate("()=>{FL.clear();__dbg.teleport(250,385);__dbg.frame(90,1/60);FL.go()}")
                for i in range(1, 32):
                    a.evaluate("([y,s])=>{const d=__dbg;d.cam.yaw=y;d.cam.dist=6;d.renderer.render=s?R0:()=>{};d.frame(1,1/60)}", [yaw, i in (12, 18, 23)])
                    if i in (12, 18, 23): u = a.evaluate("()=>{R0(__dbg.scene,__dbg.camera);return __dbg.renderer.domElement.toDataURL('image/jpeg',.9)}"); import base64; (out / f'{sex}_{q}_{name}_{i}.jpg').write_bytes(base64.b64decode(u.split(',')[1])); print('拍', name, i, flush=True)
        else: a.evaluate("()=>{FL.clear();FL.go();for(let i=0;i<16;i++)__dbg.frame(1,1/60);R0(__dbg.scene,__dbg.camera)}")
        res['錯誤'] = sorted(set(logs))[:12]; print(json.dumps(res['錯誤'], ensure_ascii=False)); (out / f'live_{sex}_{q}.json').write_text(json.dumps(res, ensure_ascii=False)); b.close()


if __name__ == '__main__': main(*sys.argv[1:4], shots='拍照' in sys.argv)
