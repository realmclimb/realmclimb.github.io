"""T44 兩個獨立遊戲頁面與 bot。依賴同 mp_test.py，MP_DELAY_MS 預設單向 200。
加 --chat 測雙頁連發與重入。
加 --mixed 以 Git 內的 ef67540 舊頁面與新版同房，需本機有該提交。
加 --overlap 測 4 野豬、4 灰狼圍攻隊友和離線換手。MP_NEAR=1 讓主控也在場。
"""
import json, os, subprocess, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'smoke'))
import smoke
PORT = int(os.getenv('MPPORT', '18789'))
DELAY = int(os.getenv('MP_DELAY_MS', '200'))
URL = f'ws://127.0.0.1:{PORT}/room/realmclimb-08'
errors, packets = [], []
files = smoke.scripts()

class LegacyPage(smoke.Local):
    # 用獨立的本機 HTTP 來源供應舊版差異檔，維持舊頁與本機假中繼的正常連線。
    def do_GET(self):
        path = self.path.partition('?')[0]
        if path not in ('/map/index.html', '/map/mp/mp.js', '/map/mp/mobsync.mjs',
                        '/map/dev/game/input.mjs', '/map/dev/game/party_ui.mjs', '/map/dev/game/shop_ui.mjs',
                        '/map/dev/game/audio.mjs', '/map/dev/game/chat_ui.mjs', '/map/dev/game/adventure.css',
                        '/map/dev/render/model_versions.json'):
            return super().do_GET()
        body = subprocess.check_output(['git', 'show', 'ef67540:' + path[1:]], cwd=HERE)
        self.send_response(200)
        self.send_header('Content-Type', self.guess_type(path))
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def open_game(browser, port, name):
    page = browser.new_page(viewport={'width':640,'height':360})
    page.on('console',lambda m:print(m.text[:220]) if m.type=='error' or m.text.startswith('[mp]') else None)
    page.on('pageerror', lambda e: (errors.append(e.stack), print(e.stack[:400])))
    for url in files:
        page.route(url, lambda r:r.fulfill(path=files[r.request.url],content_type='application/javascript'))
    page.route('**/test/fake-supabase/client.js',lambda r:r.fulfill(path=HERE/'fake_client.js',content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body=''))
    page.add_init_script(f"localStorage.rc_name='{name}'")
    page.goto(f'http://127.0.0.1:{port}/map/index.html?go&q=low&mp=1&relay={URL}&sbfake=http://127.0.0.1:{PORT}&nopos',wait_until='domcontentloaded')
    page.wait_for_function('window.__dbg?.renderer',timeout=120000)
    page.evaluate('__dbg.renderer.render=()=>{}')
    page.wait_for_function('window.__dbg?.heroActs?.Idle && window.__mobSync?.host && window.__inv?.LOOT && __dbg.MOBS.some(m=>m.sp==="lynx")', timeout=180000)
    page.evaluate("""async()=>{
      const d=window.__dbg
      d.renderer.render=()=>{}
      window.boar=d.MOBS.find(m=>m.net?.id===0)
      window.wolf=d.MOBS.find(m=>m.net?.id===100)
      window.kills=[];window.piles=__inv.LOOT;window.g0=__inv.INV.P.gold
      addEventListener('rc:kill',e=>kills.push({...e.detail,t:Date.now()}))
      window.hp=()=>[boar.cb.hp,boar.cb.st,boar.net.mine,__mobSync.hits,__mobSync.skills]
      window.attack=()=>{d.P.head=Math.atan2(boar.X-d.P.X,boar.Y-d.P.Y);d.CB.target=boar;return d.trySkill('quake')}
      if(d.MOBS.some(m=>m.sp==='lynx'&&m.net))throw Error('夜鉤猞不得共享')
    }""")
    print('頁面就緒',name,page.evaluate('__mobSync.me'),page.evaluate('__dbg.MOBS.filter(m=>m.net).length'))
    return page

def watch():
    for line in bot.stdout:
        if line.startswith('RX '):
            data=json.loads(line[3:]).get('d') or {}
            if data.get('w72'): packets.append(data['w72'])

def send(**fields):
    bot.stdin.write(json.dumps(fields)+'\n')
    bot.stdin.flush()

def groups(page, count):
    page.wait_for_function("n => __dbg.MOBS.filter(m=>m.net).length===n", arg=count)
    return page.evaluate("""Object.fromEntries(__dbg.MOBS.filter(m=>m.net)
        .map(m=>[m.net.id,[m.sp,m.hx,m.hy,m.rad]]))""")


def mixed(b, port):
    with ThreadingHTTPServer(('127.0.0.1',0), partial(LegacyPage,directory=str(smoke.ROOT))) as legacy:
        threading.Thread(target=legacy.serve_forever, daemon=True).start()
        try:
            mixed_room(b, port, legacy.server_port)
        finally:
            legacy.shutdown()


def mixed_room(b, port, legacy_port):
    old = open_game(b, legacy_port, '舊版')
    new = open_game(b, port, '新版')
    before, after = groups(old, 32), groups(new, 48)
    assert all(after.get(k)==v for k,v in before.items())
    assert set(map(int,after.keys()-before.keys())) == set(range(14,21)) | set(range(113,119)) | set(range(155,158))
    # 等兩端真的收到彼此心跳且角色已顯示，再檢查雙向選主與傷害隔離。
    for page, peer, hb in [(old,new,'b72'),(new,old,'b72')]:
        pid=peer.evaluate('__mobSync.me')
        page.wait_for_function("""([id,k])=>RCMP.remotes.get(id)?.g.visible && RCMP.remotes.get(id).mix &&
            __mpRoom.peers().some(p=>p.peer===id && p.presence[k]?.[1])""",arg=[pid,hb],timeout=30000)
        assert page.evaluate('__mobSync.host===__mobSync.me && __dbg.MOBS.every(m=>!m.net?.follow)')
    print('兩端角色互見、各自選主、舊 32 個編號和新增 16 個編號通過')
    # 兩版共用心跳欄位。v3 應收到自己的傷害，v4 不得入帳。
    send(mv=3,s=[470,243,6,0,'Idle',0,1,0,0],b72=[1,0,0,1],d72=[[0,1,11]])
    old.wait_for_function('boar.cb.hp===boar.cb.max-11')
    send(mv=6,b72=[1,0,0,1],d72=[[0,1,21]])
    new.wait_for_function("document.getElementById('toast').textContent.includes('遊戲已更新')")
    assert new.evaluate('boar.cb.hp===boar.cb.max && __mobSync.host===__mobSync.me')
    send(mv=6,b72=[2,0,0,1],d72=[[0,1,31]])
    new.wait_for_function('boar.cb.hp===boar.cb.max-31')
    time.sleep(1)
    assert old.evaluate('boar.cb.hp===boar.cb.max-11 && __mobSync.host===__mobSync.me')
    assert new.evaluate('boar.cb.hp===boar.cb.max-31 && __mobSync.host===__mobSync.me')
    assert not errors,errors[:2]
    print('舊版扣 11，新版扣 31，異版傷害隔離與更新通知通過')


def run(b, port):
    a=open_game(b,port,'主控')
    z=open_game(b,port,'隊友')
    # 震地踏需耐力 28、力量 18，另預留 20 點測不同攻速和冷卻。
    for page in (a,z):
        page.evaluate("()=>{for(let i=0;i<6 && __grow.get().lv<7;i++)__grow.exp(__grow.get().need,'test')}")
        assert page.evaluate("()=>__grow.alloc('end',23)&&__grow.alloc('str',13)")
        page.keyboard.press('k')
        page.locator('#skWin [data-learn="quake"]').click()
        page.locator('#skWin [data-x]').click()
        assert page.evaluate("JSON.parse(localStorage.rc_grow).sk.includes('quake')")
    # 同一技能，不同攻速和冷卻。只取自己起手那格，網路重播不應重開冷卻。
    for page,stat in ((a,'agi'),(z,'int')):
        assert page.evaluate('k=>__grow.alloc(k,20)',stat)
        page.evaluate('''()=>{
          let remaining=0
          window.casts=[]
          Object.defineProperty(__dbg.CB.skCd,'quake',{enumerable:true,configurable:true,
            get(){return remaining},set(v){if(v>remaining)casts.push(v);remaining=v}})
        }''')
    assert abs(a.evaluate('__grow.get().derived.miss')-.045)<1e-8
    full=a.evaluate('[boar.cb.max,wolf.cb.max]')
    assert full==z.evaluate('[boar.cb.max,wolf.cb.max]')
    aid=a.evaluate('__mobSync.me')
    z.wait_for_function('id=>__mobSync.host===id&&boar.net.seen&&wolf.net.seen',arg=aid)
    z.wait_for_function('id=>RCMP.remotes.get(id)?.lv===3',arg=aid)
    a.wait_for_function('id=>RCMP.remotes.get(id)?.lv===3',arg=z.evaluate('__mobSync.me'))
    current=groups(a,48)
    assert {int(k) for k,v in current.items() if v[0]=='boar'}==set(range(21))
    assert {int(k) for k,v in current.items() if v[0]=='wolf'}==set(range(100,119))
    assert current==groups(z,48)
    assert {int(k) for k,v in current.items() if v[0]=='deer'}==set(range(150,158))
    for page in (a,z):
        page.evaluate("window.deer=__dbg.MOBS.find(m=>m.net?.id===150);void 0")
    # 主控已角頂過一次，切換主控後不可重置。
    a.evaluate("deer.cb.rammed=true")
    z.wait_for_function("deer.net.seen && deer.cb.rammed && !deer.cb.agg")
    z.wait_for_function('__dbg.MOBS.filter(m=>m.net).every(m=>m.net.follow&&m.net.seen)')
    send(mv=6,s=[470,243,6,0,'Idle',0,1,0,0],b72=[1,0,0,1],e72=[],d72=[])
    a.evaluate("""()=>{
       __dbg.teleport(250,385)
       const {P}=__dbg
       Object.assign(boar,{X:P.X,Y:P.Y-3.7,y:P.y,v1:0})
       Object.assign(boar.cb,{st:'stag',t:0,stagD:60,immune:60,agg:true})
    }""")
    # 重疊時暫用安全狀態，避免主控收到重疊座標後移動野豬，干擾跟隨端的漂移量測。
    z.evaluate('window.RC_SAFE=true;__dbg.teleport(250,385)')
    a.wait_for_function("id=>__mpRoom.peers().some(p=>p.peer===id&&p.presence.b72?.[3])", arg=z.evaluate('__mobSync.me'))
    z.wait_for_function("boar.cb.st==='stag'&&boar.net.left<=0.1&&Math.abs(boar.Y-__dbg.P.Y)<5")
    # 主控身旁的野豬保持靜止，非主控端故意重疊，不能透過分離或轉向修正移動野豬。
    z.wait_for_function('boar.net.follow && boar.cb.capW && Math.hypot(boar.X-boar.net.goalX,boar.Y-boar.net.goalY)<.001')
    gap,drift=z.evaluate("""async()=>{
        const {P}=__dbg,m=boar,c=m.cb,fx=Math.sin(m.head),fy=Math.cos(m.head)
        const x=m.X,y=m.Y,h=m.head
        P.X=x+.08*fy;P.Y=y-.08*fx;P.y=m.y
        let drift=0
        for(let i=0;i<18;i++){
            await new Promise(requestAnimationFrame)
            drift=Math.max(drift,Math.hypot(m.X-x,m.Y-y,m.head-h))
        }
        const dx=P.X-x,dy=P.Y-y,t=Math.max(-c.capB,Math.min(c.capF,dx*fx+dy*fy))
        return [Math.hypot(dx-t*fx,dy-t*fy)-c.capW-.36,drift]
    }""")
    print('非主控端分離後主角間距、野獸漂移',gap,drift)
    assert gap>=-.021 and drift<.001
    z.evaluate('__dbg.teleport(250,385);window.RC_SAFE=false')
    print('初始',a.evaluate('hp()'),z.evaluate('hp()'))
    for p in (a,z): assert p.evaluate('attack()')
    time.sleep(2)
    for p in (a,z): p.wait_for_function('__mobSync.hits>=1 && __mobSync.skills>=1 && boar.net.book.size===2',timeout=12000)
    h=a.evaluate('hp()')
    print('雙人命中',h,z.evaluate('hp()'))
    assert h[0]==z.evaluate('boar.cb.hp')==full[0]-h[2]-z.evaluate('boar.net.mine')
    # 每隻共享野獸一列（野豬＋灰狼＋野鹿共 48 隻）
    shared=a.evaluate('__dbg.MOBS.filter(m=>m.net).length')
    assert packets and len(packets[-1])==shared==z.evaluate('__dbg.MOBS.filter(m=>m.net).length'),(len(packets[-1]),shared)
    # bot 只有施法事件，沒有傷害帳；重播不得再對野豬扣血。
    names='cleave dash quake flurry pierce kick judge reap wall blade fire heal warcry blink missile'.split()
    send(b72=[2,0,0,1],e72=[[i+1,'s',k,250,385,3.14,250,385] for i,k in enumerate(names)])
    for p in (a,z):
        p.wait_for_function('__mobSync.skills>=16',timeout=6000)
    time.sleep(.8)
    assert all(p.evaluate('boar.cb.hp')==h[0] for p in (a,z))
    assert a.evaluate('casts')==[9] and z.evaluate('casts')==[7.2]
    print('敏捷、智力各 +20，雙端震地踏冷卻 9／7.2 秒，十五招遠端特效不重扣血')
    # 提高血量後至少需四輪。等動畫真的收完再按，避免軟體繪圖低幀時吞掉下一次施放。
    for i in range(8):
        for p in (a,z):
            p.wait_for_function("boar.cb.st==='dead'||(!__dbg.CB.cast&&!__dbg.CB.blade.request)",timeout=10000)
        if a.evaluate("boar.cb.st==='dead'"): break
        for p in (a,z):
            p.evaluate('()=>{__dbg.CB.skCd.quake=0;__dbg.CB.mp=100;__dbg.CB.gcd=0;return attack()}')
        time.sleep(1.3)
    for p in (a,z):
        print('結算',p.evaluate('[hp(),kills,piles.count(),localStorage.rc_grow]'))
        p.wait_for_function("boar.cb.st==='dead'&&kills.length===1", timeout=8000)
        assert p.evaluate("""()=>{const g=JSON.parse(localStorage.rc_grow)
        // 12-15 擊殺直接入袋：不生成地上的掉落物，金幣已在背包（兩個參戰者各自拿到自己的一份）
        return boar.cb.hp===0&&!!g.exp&&g.kc.boar===1&&piles.count()===0&&__inv.INV.P.gold>g0}""")
    pos='[kills[0].x,kills[0].y]'
    assert a.evaluate(pos)==z.evaluate(pos)
    skew=abs(a.evaluate('kills[0].t')-z.evaluate('kills[0].t'))
    assert skew<DELAY+850,skew
    print('雙端結算相差',skew,'ms')
    # 主控在遠方，也要替另一端跑 AI。只由近身玩家看自己的閃避與傷害。
    a.evaluate("""()=>{
        __dbg.teleport(470,243)
        boar.cb.t=31
        Object.assign(wolf,{X:250,Y:383.1,head:0,v1:0,y:__dbg.gridH(250,383.1)})
        Object.assign(wolf.cb,{agg:true,st:'chase',t:0,cd:1,force:['wolf_snap']})
    }""")
    z.wait_for_function('boar.net.gen===2&&boar.cb.hp===boar.cb.max&&boar.net.mine===0')
    z.wait_for_function('wolf.cb.st==="wind"&&wolf.cb.tel.wolf_snap.visible',timeout=8000)
    z.wait_for_function('__dbg.CB.log.some(e=>e[0]==="hurt")',timeout=6000)
    assert not a.evaluate('__dbg.CB.log.some(e=>e[0]==="hurt")')
    z.evaluate('__dbg.teleport(470,243)')
    print('遠端預警、自己判受擊、重生清帳通過')
    # bot 模擬累計傷害重送與倒序，主控消失後保留這筆未擊殺的帳。
    def damage(v):
        send(b72=[v,0,0,1],d72=[[100,1,v],[0,1,full[0]]])
        time.sleep(.7)
    damage(17)
    z.wait_for_function('wolf.cb.hp===wolf.cb.max-17', timeout=5000)
    damage(9)
    assert a.evaluate('wolf.cb.hp===wolf.cb.max-17 && boar.cb.hp===boar.cb.max')
    # 在接管瞬間檢查，避免下一格 bodyFix 更新紀錄後把漏重設的錯誤遮住。
    z.evaluate("""()=>{
        const m=wolf,n=m.net
        Object.assign(m,{bfOk:true,bfX:-10,bfY:-20,bfH:-30,lpX:-40,lpY:-50})
        let follows=n.follow
        Object.defineProperty(n,'follow',{configurable:true,get(){return follows},set(v){
            if(follows&&!v)window.resetOK=m.bfOk===false&&m.bfX===m.X&&m.bfY===m.Y&&
                m.bfH===m.head&&m.lpX===m.X&&m.lpY===m.Y
            follows=v
        }})
    }""")
    a.close()
    z.wait_for_function('__mobSync.host===__mobSync.me&&!wolf.net.follow',timeout=10000)
    assert z.evaluate('!deer.net.follow && deer.cb.rammed && !deer.cb.agg')
    assert z.evaluate('window.resetOK===true'), '接管時未重設碰撞紀錄'
    damage(17)
    assert z.evaluate('wolf.cb.hp')==full[1]-17
    damage(25)
    z.wait_for_function('wolf.cb.hp===wolf.cb.max-25',timeout=5000)
    gz=z.evaluate('__inv.INV.P.gold')
    damage(full[1])
    z.wait_for_function('wolf.cb.st==="dead"',timeout=5000)
    time.sleep(.3)
    assert z.evaluate('kills.length===1 && piles.count()===0')
    assert z.evaluate('__inv.INV.P.gold')==gz, '沒出傷害的旁觀者不能拿到戰利品'
    print('換手、重送、未出傷不領獎通過')
    assert not errors,errors[:2]

def chat(b, port):
    a = open_game(b, port, '夕照')
    z = open_game(b, port, '夜溪')
    for page, other in [(a, z), (z, a)]:
        page.wait_for_function('id=>__mpRoom.peers().some(p=>p.peer===id&&p.sayBase!=null&&p.presence.s)',
                               arg=other.evaluate('__mobSync.me'))
        page.evaluate("""()=>{
          window.received=[]
          addEventListener('rc:chat', e=>{if(!e.detail.me) received.push(e.detail.text)})
        }""")
    lines = ['請先等等', '我在買藥', '在城門會合']
    a.evaluate("""messages=>{
      for(const t of messages){
        const enter=el=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true}))
        enter(document)
        const el=document.querySelector('#rcChat input')
        el.value=t
        enter(el)
      }
    }""", lines)
    z.wait_for_function('received.length>=3', timeout=5000)
    z.evaluate("RC_CHAT.say('收到')")
    a.wait_for_function('received.length', timeout=5000)
    assert z.evaluate('received') == lines and a.evaluate('received') == ['收到']
    print('雙向聊天及同一工作內連發三句通過')
    peer = z.evaluate('__mobSync.me')
    z.close()
    a.wait_for_function('id=>!RCMP.remotes.has(id)', arg=peer)
    a.evaluate("RC_CHAT.say('離線期間')")
    z = open_game(b, port, '夜溪')
    z.wait_for_function('id=>__mpRoom.peers().some(p=>p.peer===id&&p.sayBase===4)', arg=a.evaluate('__mobSync.me'))
    a.evaluate("RC_CHAT.say('回來了')")
    z.wait_for_function("rcChat.innerText.includes('回來了')", timeout=5000)
    assert all(t not in z.evaluate('rcChat.innerText') for t in lines + ['離線期間'])
    assert not errors, errors[:2]
    print('重入後未重播舊話，正常收到新訊息')


def overlap(b, port):
    a = open_game(b, port, '主控')
    z = open_game(b, port, '隊友')
    z.wait_for_function('id=>__mobSync.host===id&&__dbg.MOBS.filter(m=>m.net?.seen).length===48',
                        arg=a.evaluate('__mobSync.me'))
    if os.getenv('MP_NEAR') == '1':
        a.evaluate('__dbg.teleport(260,393)')
    # 原本 (250,375) 在灌木叢裡，無法直線衝撞。整組往 Y 正向平移 8 m，保留相對位置。
    z.evaluate('__dbg.teleport(250,393);__dbg.CB.mode=true')
    a.wait_for_function("""id=>__mpRoom.peers().some(p=>p.peer===id&&p.presence.b72?.[2]&&
        !p.presence.b72[3]&&Math.abs(p.presence.s[0]-250)<1)""", arg=z.evaluate('__mobSync.me'))
    a.wait_for_function("boar.net.near(250,393,2)")
    # 沿用 bodycol 的獨立量法，量的是各端當下的骨架膠囊，不含主控預留的距離。
    src = (HERE.parent / 'body/bodycol.js').read_text()
    js = src[src.index(' const CLp='):src.index(' const PTS=')]
    for page in (a, z):
        page.evaluate("""()=>{const d=__dbg,HR=.36;
        """ + js + """
        const list=[0,1,2,8,103,104,105,109].map(id=>d.MOBS.find(m=>m.net?.id===id))
        window.track=list;window.rows=[];
        d.renderer.render=()=>{
          d.CB.hp=9999
          if(!list.every(m=>Math.hypot(m.X-250,m.Y-393)<40))return
          const out=[performance.now(),+list[0].net.follow]
          for(const mode of ['sim','display','goal']){
            const ms=list.map(m=>mode==='sim'?m:{cb:m.cb,r:m.r,...(mode==='display'?
              {X:m.g.position.x+600,Y:550-m.g.position.z,head:Math.PI-m.g.rotation.y}:
              {X:m.net.goalX,Y:m.net.goalY,head:m.net.goalF})})
            for(let i=0;i<ms.length;i++)for(let j=0;j<i;j++)out.push(-mmGap(ms[i],ms[j]))
          }
          rows.push(out)
        }
        }""")
    a.evaluate("""()=>{
       for(const [i,m] of track.entries()){
         // 起手讓後排野豬 0 正對前排同伴 1 衝撞，接著自由圍攻。
         const x=i<2?250:i<4?(i===2?247:253):250+(i%4-1.5)*1.42
         const y=i===0?383:i===1?388:i<4?386:399+Math.abs(i%4-1.5)*2
         Object.assign(m,{X:x,Y:y,head:i<4?0:Math.PI,y:__dbg.gridH(x,y),v1:0,bfOk:false})
         Object.assign(m.cb,{st:'chase',agg:true,t:0,cd:1,orbitDir:i%2?1:-1})
       }
       Object.assign(track[0].cb,{cd:0,force:['boar_charge']})
       Object.assign(track[1].cb,{st:'stag',stagD:1.5})
    }""")
    a.wait_for_function("track[0].cb.mv==='boar_charge'&&track[0].cb.st==='strike'", timeout=5000)
    z.wait_for_function('rows.length>2')
    time.sleep(8)
    host = a.evaluate('rows')
    sizes = [len(json.dumps(w, separators=(',', ':')).encode()) for w in packets if len(w)==48]
    assert sizes and all(len(row)==26 for row in packets[-1])
    print('48 隻共享快照平均位元組', round(sum(sizes)/len(sizes)))
    assert a.evaluate('track.some(m=>m.net.attack>0)&&track.every(m=>m.cb.agg&&!m.net.follow)')
    a.close()
    z.wait_for_function('!track[0].net.follow', timeout=10000)
    time.sleep(2)
    rows = z.evaluate('rows')
    t = next(row[0] for row in rows if not row[1])

    def stats(label, samples):
        # 每對各算連續超過 10 cm 的時間；單位 m、ms，含最後一格到下一格的間距。
        assert len(samples) >= 10
        print(label, len(samples), '格')
        longest = 0
        for k, name in enumerate(('模擬', '畫面', '快照')):
            if k == 2 and label != '跟隨':
                continue
            n = 28
            peak = duration = 0
            start = [None] * n
            for j, row in enumerate(samples):
                end = samples[min(j+1, len(samples)-1)][0]
                for i, depth in enumerate(row[2+k*n:2+(k+1)*n]):
                    peak = max(peak, depth)
                    if depth > .1:
                        if start[i] is None:
                            start[i] = row[0]
                        duration = max(duration, end-start[i])
                    else:
                        start[i] = None
            print(name, round(peak, 4), round(duration))
            longest = max(longest, duration)
        return longest

    worst = max(stats('主控', host), stats('跟隨', [r for r in rows if r[1]]),
                stats('換手', [r for r in rows if -500 <= r[0]-t <= 1000]))
    print('接手第一格', round(max(0, *next(r[2:30] for r in rows if not r[1])), 4))
    assert max(row[2] for row in host) < .10, '後排衝撞穿入前排野豬'
    assert worst < 200, '同一對重疊超過 10 cm 持續 200 ms'
    assert not errors, errors[:2]

srv=subprocess.Popen(['node',str(HERE/'fake_server.mjs'),str(PORT)],env=dict(os.environ,MP_DELAY_MS=str(DELAY)))
bot=None
try:
    time.sleep(.6)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(smoke.Local,directory=str(smoke.ROOT))) as hs,sync_playwright() as pw:
        threading.Thread(target=hs.serve_forever,daemon=True).start()
        b=pw.chromium.launch(executable_path=which('chromium'), env=dict(os.environ,EGL_PLATFORM='surfaceless',LIBGL_ALWAYS_SOFTWARE='1'),args=['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding'])
        bot=subprocess.Popen(['node',str(HERE/'bot.mjs'),URL,'觀測員',''],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
        threading.Thread(target=watch,daemon=True).start()
        (chat if '--chat' in sys.argv else overlap if '--overlap' in sys.argv else mixed if '--mixed' in sys.argv else run)(b,hs.server_port)
        b.close()
finally:
    if bot: bot.terminate()
    srv.terminate()
