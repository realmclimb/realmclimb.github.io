"""PC 新訪客冷啟。從 map/ 執行 python3 dev/test/perf/t199.py 輸出目錄 high-50 extreme-8。"""
import json
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from startup import Server, configure, smoke
from quality import software_gl

INIT = """(()=>{
 let seed=199
 Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 performance.setResourceTimingBufferSize(6000)
 const m=window.test199={progress:[]}, now=()=>Math.round(performance.now())
 let last
 const timer=setInterval(()=>{
   const box=document.getElementById('ccWorld')
   if(box&&!box.hidden&&!m.ccGo&&m.creator){
     const steps=m.worldSteps??=[],value=box.querySelector('progress').value
     if(steps.at(-1)?.[1]!==value)steps.push([now(),value])
   }
   const l=document.getElementById('load')
   if(l&&!l.classList.contains('out')){
     const t=['lmsg','lstats'].map(k=>document.getElementById(k)?.textContent).join(' ')
     if(last!==t)m.progress.push([now(),last=t])
   }
   if(window.__mpHost && !__mpHost.ccMode && localStorage.rc_name && !window.RC_MODAL){
     m.ready=now()
     m.npcs=__npc.mix.map(o=>__npc.walkers.find(w=>w.m===o)?.n??__npc.list.find(([,x,y])=>x===o.X&&y===o.Y)?.[0])
     m.near=Object.entries(__v6.LAZY).filter(([,z])=>z.st===2).map(([n])=>n)
     clearInterval(timer)
   }
 },100)
 addEventListener('click',e=>{if(['bStart','ccGo'].includes(e.target.id))m[e.target.id]=now()},true)
 new MutationObserver(()=>{
   const l=document.getElementById('load')
   if(!m.title && document.querySelector('#bStart:enabled'))m.title=now()
   if(!m.creator && l?.classList.contains('out'))m.creator=now()
   if(!m.transition && document.querySelector('#ccUI.out'))m.transition=now()
 }).observe(document,{attributes:true,childList:true,subtree:true})
})()"""


def run(ctx, port, case, out):
    q, speed = case.split('-')
    p = ctx.new_page()
    p.set_default_timeout(650000)
    c = ctx.new_cdp_session(p)
    c.send('Network.enable')
    c.send('Network.emulateNetworkConditions', dict(offline=False,latency={'8':80,'20':60,'50':40}[speed],
           downloadThroughput=int(speed)*125000,uploadThroughput=625000))
    rows, errors = {}, []
    def start(e):
        if e['request']['url'].startswith('http'):
            rows[e['requestId']] = dict(url=urlsplit(e['request']['url']).path,t=e['timestamp'],parts=[])
    def chunk(e):
        r = rows.get(e['requestId'])
        if r and e['encodedDataLength']:
            r['parts'].append((e['timestamp'],e['encodedDataLength']))
    def done(e):
        r = rows.get(e['requestId'])
        if r:
            r.update(end=e['timestamp'],size=e['encodedDataLength'])
    c.on('Network.requestWillBeSent',start)
    c.on('Network.dataReceived',chunk)
    c.on('Network.loadingFinished',done)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('response',lambda r:errors.append(r.url) if r.status>=400 else None)
    p.on('console',lambda m:errors.append(m.text[:160]) if m.text.startswith(('KTX2 回退','npc fail','model fail','near fail','bridge model fail','民居回退')) else None)
    p.add_init_script(INIT)
    p.goto(f'http://127.0.0.1:{port}/map/index.html?mp=0&q={q}',wait_until='domcontentloaded')
    p.click('#bStart')
    p.wait_for_function('!!test199.creator',polling=100)
    print(case, '創角',p.evaluate('test199.creator'),errors[:2],flush=True)
    p.click('#ccRail button:last-child')   # 名字在最後一頁
    p.fill('#ccName','艾柏旅人')
    if os.getenv('CHECK_CREATOR'):
        p.wait_for_function('test199.worldSteps?.length>=2',timeout=30000)
        p.screenshot(path=str(out/(case+'-creator.jpg')),quality=92)
        assert p.input_value('#ccName')=='艾柏旅人'
        p.click('#ccUI [data-g=mood] [data-v=dusk]')
        assert p.locator('#ccUI [data-g=mood] [data-v=dusk]').get_attribute('aria-checked')=='true'
        p.click('#ccUI [data-g=mood] [data-v=day]')
    p.click('#ccNext')
    p.click('#ccGo')
    p.wait_for_function('!!test199.ready',polling=100)
    result=p.evaluate('''()=>({...test199,q:__dbg.quality,hq:RC_HQ,origin:[__dbg.P.X,__dbg.P.Y]})''')
    print(case,'解鎖',result['ready'],result['npcs'],errors[:2],flush=True)
    if os.getenv('SNAP'):
        p.screenshot(path=str(out/(case+'-entry.jpg')),quality=90)
    p.keyboard.down('w')
    p.wait_for_function('([x,y])=>Math.hypot(__dbg.P.X-x,__dbg.P.Y-y)>.05',arg=result['origin'],timeout=60000)
    p.keyboard.up('w')
    required = ['elaine','lumi','gavin','kyle','mira','selene']+['fishv','vegv','ropev']*2
    assert all(result['npcs'].count(n)>=required.count(n) for n in required), result['npcs']
    if os.getenv("CHECK_MAIL"):
        result.update(p.evaluate('checkEntry199()'))
        assert result['buildings']>0 and not result['missing'], result.get('missing')
        assert {'P2n','P5n','P32n','P34n','A31n'} <= set(result['near'])
        # 解鎖後立刻到任務點，無須等遠方串流。先驗證實體，再用實際互動鍵。
        p.evaluate("""()=>{__dbg.teleport(581.9,225.2)
            window.addEventListener('rc:talk',e=>test199.talk=e.detail.id,{once:true})}""")
        p.wait_for_function("()=>document.body.innerText.includes('對話（伊蓮')",timeout=60000)
        p.keyboard.press('f')
        p.wait_for_function("test199.talk==='elaine' && !!__quest.view().dialog",timeout=60000)
        result['talk']=p.evaluate('test199.talk')
        if os.getenv('SNAP'):
            # 等待 0.6 秒的對話轉鏡。軟體繪製單幀可能超過一秒，不能只等牆鐘。
            p.evaluate('''()=>new Promise(resolve=>{
              let last=performance.now(), total=0
              function frame(t){
                total+=Math.min(50,Math.max(0,t-last));last=t
                if(total>=800)resolve()
                else requestAnimationFrame(frame)
              }
              requestAnimationFrame(frame)
            })''')
            p.screenshot(path=str(out/(case+'-mail.jpg')),quality=90)
    if os.getenv("DRAIN"):
        p.wait_for_function("""__dbg.sceneryReady && __dbg.creaturesReady && RC_HQ.ready &&
            __npc.mix.length===__npc.list.length && !__gate().LN && !__gate().LQ""",polling=500)
        result['drained']=p.evaluate("({npc:__npc.mix.length, hq:RC_HQ, t:performance.now()})")
        result['ktx']=[r['url'] for r in rows.values() if any(k in r['url'] for k in ('fbb04f167c220ab1','176c7e58e13a06eb','a2c81f02a421eb9b'))]
        print('串流',result['drained'],result['ktx'],errors[:4],flush=True)
        assert not result['drained']['hq']['failed'] and not result['drained']['hq']['fallback']
    start=next(iter(rows.values()))['t']
    cutoff=start+result['ready']/1000
    wire=[]
    for r in rows.values():
        if r['t']>cutoff:
            continue
        size=r['size'] if r.get('end',float('inf'))<=cutoff else sum(b for t,b in r['parts'] if t<=cutoff)
        wire.append([r['url'],size,round((r['t']-start)*1000),round((r['end']-start)*1000) if 'end' in r else None])
    result.update(errors=errors,wire=sorted(wire,key=lambda x:-x[1]),total=sum(r[1] for r in wire))
    print(case,{k:v for k,v in result.items() if k not in ('wire','progress')},flush=True)
    (out/(case+'.json')).write_text(json.dumps(result,ensure_ascii=False))
    assert not errors and result['q']==q and not result['hq']['failed']


if __name__=='__main__':
    root=Path(os.getenv('GAME_ROOT',smoke.ROOT))
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Server,directory=str(root))) as srv,sync_playwright() as pw:
        configure(srv,root/'map/index.html')
        if os.getenv('CHECK_MAIL'):
            # 僅讀取模板掛載狀態。保留遊戲實際的播放、排隊與進度邏輯。
            marker=b'await Promise.all(first.map(async s=>'
            assert srv.html.count(marker)==1
            srv.html=srv.html.replace(marker, b'''window.checkEntry199=()=>({
                buildings:first.length, missing:first.filter(s=>!s.tpl).map(s=>s.n)
            });'''+marker)
        if os.getenv('NO_DRAW'):
            srv.html=srv.html.replace(b'let MANUAL=false;',b'let MANUAL=false;renderer.render=()=>{};')
        threading.Thread(target=srv.serve_forever,daemon=True).start()
        for case in sys.argv[2:]:
            with pw.chromium.launch(executable_path=which('chromium'),**software_gl()) as browser:
                run(browser.new_context(viewport=dict(width=1366,height=768)),srv.server_port,case,out)
