"""從 map/ 跑 python3 dev/test/perf/t199d.py 輸出目錄 [8 20 50]。"""
from tempfile import TemporaryDirectory
import gzip, hashlib, json, re, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from startup import Server, configure, smoke
from quality import software_gl

class Visit(Server):
    def do_GET(self):
        path=urlsplit(self.path).path
        if path not in self.server.patch:
            return super().do_GET()
        data=gzip.compress(self.server.patch[path])
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','public, max-age=600')
        self.send_header('Content-Encoding','gzip')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def send_header(self,key,value):
        if key=='Cache-Control' and urlsplit(self.path).path=='/map/index.html':
            value='no-store'
        super().send_header(key,value)

def version(server,i):
    if i==0:
        server.patch={}
        server.html=server.original
        return
    hero=Path('c/hero.json').read_bytes()+b' '*i
    versions=json.loads(Path('dev/render/model_versions.json').read_bytes())
    versions['c/hero.json']=hashlib.sha256(hero).hexdigest()[:16]
    doc=json.dumps(versions).encode()
    server.patch={'/map/c/hero.json':hero,'/map/dev/render/model_versions.json':doc}
    server.html=re.sub(rb'model_versions.json\?v=\w+',b'model_versions.json?v='+hashlib.md5(doc).hexdigest()[:10].encode(),server.original)

INIT="""(()=>{
 if(localStorage.mp_pos) {
   localStorage.mp_pos=localStorage.visitHome??localStorage.mp_pos
   localStorage.visitHome=localStorage.mp_pos
 }
 let seed=199
 Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const a=window.visit={hits:0,misses:0,ktx:0,terrain:0,ready:0}
 const match=Cache.prototype.match
 Cache.prototype.match=async function(k,...args){
   const r=await match.call(this,k,...args)
   if(String(k).includes('?v='))a[r?'hits':'misses']++
   return r
 }
 const send=Worker.prototype.postMessage
 Worker.prototype.postMessage=function(x,...args){
   if(x?.buffer && x.target!=null)a.ktx++
   return send.call(this,x,...args)
 }
 const timer=setInterval(()=>{
   if(window.__mpHost&&!__mpHost.ccMode&&localStorage.rc_name&&!window.RC_MODAL&&document.querySelector('#load')===null){
     a.ready=Math.round(performance.now());clearInterval(timer)
   }
 },25)
})()"""

def measure(ctx,srv,speed,case,p=None):
    reload=p is not None
    p=p or ctx.new_page()
    p.set_default_timeout(300000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    c=ctx.new_cdp_session(p)
    c.send('Network.enable')
    c.send('Network.emulateNetworkConditions',dict(offline=False,latency={8:80,20:60,50:40,0:0}[speed],
            downloadThroughput=speed*125000 or -1,uploadThroughput=625000))
    rows={}
    def start(e):
        if e['request']['url'].startswith('http'):
            rows[e['requestId']]=dict(url=e['request']['url'].split('/map/')[-1],start=e['timestamp'],cached=False,parts=[])
    def change(e,**fields):
        if e['requestId'] in rows:rows[e['requestId']].update(fields)
    def chunk(e):
        if e['requestId'] in rows and e['encodedDataLength']:
            rows[e['requestId']]['parts'].append((e['timestamp'],e['encodedDataLength']))
    c.on('Network.requestWillBeSent',start)
    c.on('Network.requestServedFromCache',lambda e:change(e,cached=True))
    c.on('Network.responseReceived',lambda e:change(e,disk=e['response'].get('fromDiskCache',False)))
    c.on('Network.dataReceived',chunk)
    c.on('Network.loadingFinished',lambda e:change(e,end=e['timestamp'],size=e['encodedDataLength']))
    if reload:p.reload(wait_until='domcontentloaded')
    else:p.goto(f'http://127.0.0.1:{srv.server_port}/map/index.html?mp=0&q=high',wait_until='domcontentloaded')
    p.click('#bStart')
    if case=='new':
        p.click('#ccRail button:last-child')   # 名字在最後一頁
        p.fill('#ccName','艾柏旅人')
        p.click('#ccNext')
        p.click('#ccGo')
    p.wait_for_function('visit.ready>0',polling=50)
    p.wait_for_function('!!visit.terrainHash')
    result=p.evaluate('({...visit,hq:{...RC_HQ},q:__dbg.quality,x:__dbg.P.X,y:__dbg.P.Y})')
    assert not result['hq']['fallback']
    assert result['terrainHash']==getattr(srv,'terrainHash',result['terrainHash'])
    srv.terrainHash=result['terrainHash']
    p.keyboard.down('w')
    p.wait_for_function('([x,y])=>Math.hypot(__dbg.P.X-x,__dbg.P.Y-y)>.05',arg=[result['x'],result['y']],timeout=30000)
    p.keyboard.up('w')
    if case in ('new','prime'):
        p.wait_for_function('__dbg.sceneryReady&&__dbg.creaturesReady&&RC_HQ.ready&&!__gate().LN&&!__gate().LQ',polling=300)
        p.wait_for_timeout(1200)
    c.detach()
    cutoff=next(iter(rows.values()))['start']+result['ready']/1000
    wire={}
    http=0
    for r in rows.values():
        if r['start']>cutoff:continue
        if r['cached'] or r.get('disk'):http+=1;continue
        n=r['size'] if r.get('end',1e15)<=cutoff else sum(b for t,b in r['parts'] if t<=cutoff)
        if n:wire[r['url']]=wire.get(r['url'],0)+n
    result.update(case=case,speed=speed,http=http,bytes=sum(wire.values()),wire=wire,errors=errors)
    print(case,speed,{k:v for k,v in result.items() if k not in ['wire','hq','terrainHash']},sorted(wire.items(),key=lambda r:-r[1])[:4],flush=True)
    assert not errors and result['q']=='high' and not result['hq']['failed']
    if speed:
        assert result['misses']==int(case=='update'), wire
        if case=='update':
            assert any(k.startswith('c/hero.json?v=') for k in wire)
            assert any(k.startswith('dev/render/model_versions.json?v=') for k in wire)
    return p,result

if __name__=='__main__':
    dest=Path(sys.argv[1]);dest.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Visit,directory=str(smoke.ROOT))) as srv,sync_playwright() as pw:
        configure(srv,smoke.ROOT/'map/index.html')
        srv.original=srv.html.replace(b'let MANUAL=false;',b'let MANUAL=false;renderer.render=()=>{};').replace(
          b'buildTerrain();',b'{const t=performance.now();buildTerrain();visit.terrain=performance.now()-t}')
        srv.original=srv.original.replace(b'g.computeVertexNormals();', b'''
          g.computeVertexNormals();
          Promise.all([G,RG,SL,AW,AW2,colNat,colZone,pos,idx,g.attributes.normal.array].map(a=>
            crypto.subtle.digest('SHA-256',a).then(b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join(''))
          )).then(h=>visit.terrainHash=h)
        ''',1)
        threading.Thread(target=srv.serve_forever,daemon=True).start()
        with TemporaryDirectory() as profile, pw.chromium.launch_persistent_context(
                profile,executable_path=which('chromium'),viewport=dict(width=1366,height=768),**software_gl()) as ctx:
            ctx.add_init_script(INIT)
            version(srv,0)
            for case in ['new','prime']:
                p,result=measure(ctx,srv,0,case)
                p.close()
            speeds=list(map(int,sys.argv[2:] or [8,20,50]))
            for i,speed in enumerate(speeds,1):
                p=None
                for case in ['reopen','reload','update']:
                    if case=='update':version(srv,i)
                    p,result=measure(ctx,srv,speed,case,p)
                    (dest/f'{case}-{speed}.json').write_text(json.dumps(result,indent=2))
                    if case=='update' and i==len(speeds):
                        print('Derived cache bytes',p.evaluate('''async()=>{
                            const sizes={}
                            for(const k of await caches.keys()) if(k.startsWith('rc-derived:')){
                                const c=await caches.open(k)
                                let total=0
                                for(const req of await c.keys()) total+=(await (await c.match(req)).blob()).size
                                sizes[k]=total
                            }
                            return sizes
                        }'''))
                    if case!='reopen':
                        p.close()
                        p=None
