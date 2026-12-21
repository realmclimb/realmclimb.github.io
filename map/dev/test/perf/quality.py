"""在根目錄執行 python3 map/dev/test/perf/quality.py，依賴同 smoke.py。"""

import os
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which

from detail import PROBE, ROOT, Local, scripts, sync_playwright

RIVER = os.getenv('SITE') == 'river'
READY = """()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
 return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady &&
 RC_HQ.ready&&!__gate().LN&&!__gate().LQ}"""
# r128 的 info.memory 不含實例緩衝及多重取樣的附件。用弱集合去除重複刪除計數。
TRACK = """
const live172=new WeakMap()
for(const proto of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype]){
  for(const kind of ['Buffer','Framebuffer','Renderbuffer','VertexArray']){
    const make=proto['create'+kind],drop=proto['delete'+kind]
    if(!make)continue
    const objects=new WeakSet()
    proto['create'+kind]=function(){
      const o=make.call(this)
      if(o){
        if(!live172.has(this))live172.set(this,{})
        const counts=live172.get(this)
        counts[kind]=(counts[kind]||0)+1
        objects.add(o)
      }
      return o
    }
    proto['delete'+kind]=function(o){
      if(objects.delete(o))live172.get(this)[kind]--
      return drop.call(this,o)
    }
  }
}
window.live172=live172
"""
SAMPLE = """q=>{
 const d=__dbg,r=d.renderer,gl=r.getContext()

 if(d.quality!==q||RC_HQ.failed)throw Error('畫質或高模載入異常')
 d.frame(1,0);gl.finish()
 const rows={}
 for(const [type,group] of Object.entries({...d.s1M,...d.cvM}))
 for(const [key,im] of Object.entries(group)){
   if(!im.isMesh||!im.count)continue
   const m=im.material,t=m.map
   rows[type+key]=[im.count,im.geometry.attributes.position.count,im.castShadow,
     t?.image.width,t?.encoding,!!t?.isCompressedTexture,m.normalMap?.image.width,t?.anisotropy,m.normalMap?.anisotropy,
     t?.format,m.normalMap?.format,im.geometry.index?.count]
 }
 const sh=d.scene.children.find(o=>o.isDirectionalLight).shadow
 const plus=q==='ultra'||q==='extreme'
 const water=d.scene.children.find(o=>o.material?.uniforms?.tW)?.material
 if(!water?.fragmentShader.includes(plus?'for(int o=0;o<6;o++)':'for(int o=0;o<4;o++)')||
    water.uniforms.uQ.value!==['low','mid','high','ultra','extreme'].indexOf(q))throw Error('水面畫質未切換')
 if(window.river172){
   const prog=r.properties.get(water).currentProgram
   const loc=gl.getUniformLocation(prog.program,'uQ')
   if(gl.getUniform(prog.program,loc)!==water.uniforms.uQ.value)throw Error('波紋層數未套用')
   if(!prog.cacheKey.includes(plus?'for(int o=0;o<6;o++)':'for(int o=0;o<4;o++)'))throw Error('水面快取未切換')
 }
 const beams=d.scene.getObjectByName('月環雲隙光')
 const tier=q==='extreme'?2:q==='ultra'?1:0
 if((beams?.visible?beams.material.uniforms.tier.value:0)!==tier)throw Error('月環光未切換')
 if(window.river172&&plus){
   const prog=r.properties.get(water).currentProgram.program
   if(gl.getUniform(prog,gl.getUniformLocation(prog,'mirrorTier'))!==tier)throw Error('倒影未切換')
 }
 if(plus){
   const sb=d.cvM.sb.h
   if(sb.material.map.name!=='SBc_c.jpg'||sb.material.normalMap.name!=='SBc_n.jpg')throw Error('灌木貼圖錯誤')
   const n=sb.geometry.attributes.normal
   for(let i=0;i<n.count;i++){
     const length=n.getX(i)**2+n.getY(i)**2+n.getZ(i)**2
     if(!(length>=126**2&&length<=128**2))throw Error('灌木法線異常 '+i)
   }
 }
 const grass=d.scene.children.find(o=>o.instanceMatrix?.count===(plus?110000:36000))
 const sky=d.scene.getObjectByName('雲帶')
 const cloud=sky.children[0].material.uniforms
 const clouds=[sky.visible,sky.children.length,sky.userData.steps,!!cloud.bufferMap.value]
 const houses=d.scene.children.filter(o=>o.visible&&o.count&&o.name.startsWith('分級實例 '))
   .map(o=>[o.name,o.count,o.geometry.index?.count]).sort()
 const cards=d.scene.children.find(o=>o.name==='遠景樹看板')
 const terrain=d.scene.children.find(o=>r.properties.get(o.material||o).uniforms?.tGr)
 const u=terrain&&r.properties.get(terrain.material).uniforms
 const bounds=Object.fromEntries(Object.entries(d.s1M).map(([key,s])=>{
   const b=plus||q==='high'?s.highBounds:s.bounds
   return [key,[...b.min.toArray(),...b.max.toArray()]]
 }))
 return {rows,bounds,clouds,houses,grass:[grass.count,grass.geometry.attributes.position.count],cards:cards.count,
 terrain:[!!u?.hero79,!!u?.ao79],ratio:r.getPixelRatio(),fog:d.scene.fog.density,shadow:[sh.map.width,sh.camera.right,sh.bias,sh.normalBias],
 memory:[r.info.memory.geometries,r.info.memory.textures,textureMiB(),window.live172.get(gl)],programs:r.info.programs.length,err:gl.getError()}
}"""


def plane(browser, port):
    # 純色斜面不應在後製出現假凹陷。固定取中線下方 200 點，排除地平線邊界。
    page = browser.new_page()
    page.route('**/probe.html', lambda r: r.fulfill(body='<body></body>', content_type='text/html'))
    page.goto(f'http://127.0.0.1:{port}/probe.html')
    page.add_script_tag(path=next(iter(scripts().values())))
    values = page.evaluate("""async()=>{
      const {finishPass}=await import('/map/dev/render/finish.mjs')
      const T=THREE,s=new T.Scene(),r=new T.WebGLRenderer({antialias:true})
      r.setSize(800,450)
      const camera=new T.PerspectiveCamera(55,800/450,.2,9000)
      camera.position.set(0,2.56,0);camera.rotation.x=-.19
      const ground=new T.Mesh(new T.PlaneGeometry(200,200),new T.MeshBasicMaterial({color:0xb0b0b0}))
      ground.rotation.x=-Math.PI/2;s.add(ground)
      const pass=finishPass(T,r,{uniforms:{}},[]),gl=r.getContext()
      const pixels=new Uint8Array(4*200),out=[]
      for(const tier of ['ultra','extreme']){
        pass.draw(s,camera,tier)
        gl.readPixels(380,0,1,200,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
        const a=pixels.filter((_,i)=>i%4===0)
        out.push([Math.min(...a),Math.max(...a),gl.getError()])
      }
      pass.release()
      return out
    }""")
    page.close()
    print('斜面', values, flush=True)
    assert all(175 <= lo <= hi <= 177 and not err for lo, hi, err in values)


def run(browser, port, start):
    page = browser.new_page(viewport={'width': 480, 'height': 270})
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:180]) if m.type == 'error' else None)
    page.on('request', lambda r: requests.append(r.url) if '/map/m/' in r.url else None)
    files = scripts()
    for src in files:
        page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    page.add_init_script(PROBE + TRACK + """
      let seed169=137
      Math.random=()=>((seed169=Math.imul(seed169,1664525)+1013904223>>>0)/4294967296)
      Date.now=()=>1800000000000
    """)
    page.goto(
        f'http://127.0.0.1:{port}/map/index.html?go&mp=0&q={start}',
        wait_until='domcontentloaded',
        timeout=240000,
    )
    page.wait_for_function(READY, polling=100, timeout=240000)
    page.wait_for_timeout(3500)
    print('進場', start, page.evaluate('[performance.now(),requests().reduce((n,r)=>n+r[3],0)]'), flush=True)
    page.evaluate(
        """river=>{const d=__dbg;d.setTide('mid',true);window.river172=river
    if(river){d.teleport(635,224);d.cam.yaw=d.P.head=70*Math.PI/180;d.cam.pitch=.23}
    else{d.teleport(407,239);d.cam.yaw=d.P.head=-42*Math.PI/180}
    const draw=d.renderer.render;d.renderer.render=()=>{};d.frame(20);d.renderer.render=draw}""",
        RIVER,
    )
    if RIVER:
        # 碼頭的 A47n 等近模分批串流。隊列短暫清空後仍有下一批，
        # 讓 0.2 秒掃描週期跑過去，等連續兩輪無請求再取直接開頁的基準。
        quiet = 0
        for _ in range(40):
            page.wait_for_function(READY, timeout=240000)
            count = len(requests)
            page.evaluate("""()=>{const d=__dbg,r=d.renderer,draw=r.render;r.render=()=>{}
                try{d.frame(16,1/60)}finally{r.render=draw}} """)
            page.wait_for_function(READY, timeout=240000)
            quiet = quiet + 1 if len(requests) == count else 0
            if quiet >= 2:
                break
        else:
            raise AssertionError('河邊近模尚未載完')
    session = page.context.new_cdp_session(page)
    samples = []
    cycle = ['low', 'extreme', 'mid', 'ultra', 'high']
    if RIVER and start == 'high':
        sequence = ['high', 'ultra', 'high', 'extreme'] + ['low', 'mid', 'ultra', 'extreme', 'high'] * 3
    elif start == 'high':
        sequence = [start, 'low', 'high', 'mid', 'low', 'mid', 'high']
        sequence += cycle * int(os.getenv('ROUNDS', '3'))
    else:
        sequence = [start, 'ultra' if start != 'ultra' else 'extreme', 'high', start]
    for i, q in enumerate(sequence):
        if i:
            page.evaluate(
                """q=>{
              const choose=k=>document.querySelector('#qSel [data-q='+k+']').click()
              if(q==='mid'&&__dbg.quality==='low')for(const k of ['high','ultra','low','extreme','mid','high'])choose(k)
              choose(q)
            }""",
                q,
            )
        page.wait_for_function(READY, timeout=240000)
        page.wait_for_function("""q=>{
          const d=__dbg, sky=d.scene.getObjectByName('雲帶')
          if(!sky)return false
          d.frame(1)
          return sky.visible && (q==='ultra'||q==='extreme'?sky.userData.steps>0:sky.userData.steps===0)
        }""", arg=q, timeout=60000)
        for attempt in range(5):
            data = page.evaluate(SAMPLE, q)
            if page.evaluate('!__gate().LN && !__gate().LQ'):
                break
            page.wait_for_function(READY, timeout=240000)
        else:
            raise AssertionError('切換後載入未收斂')
        session.send('HeapProfiler.collectGarbage')
        heap = session.send('Runtime.getHeapUsage')
        metrics = [
            len(requests),
            data.pop('memory'),
            data.pop('programs'),
            round(heap['usedSize'] / 1048576, 2),
            round(heap.get('backingStorageSize', 0) / 1048576, 2),
        ]
        files = [url.split('?')[0] for url in requests if '/m/hqx/' in url]
        assert len(files) == len(set(files)), '重複下載近景模型'
        if not i:
            assert len(files) == (36 if q in ('ultra', 'extreme') else 0), files
        if q in ('ultra', 'extreme'):
            suffix = '_u.bin' if q == 'ultra' else '_x.bin'
            assert sum(f.endswith(suffix) for f in files) == 9
            assert sum(f.endswith('.jpg') for f in files) == 18
        print(start, i, q, metrics, data, errors, flush=True)
        samples.append((q, data, metrics))
    if os.getenv('CLOAK') and start == 'high':
        check_cloak(page)
    page.close()
    return samples, errors


def check_cloak(page):
    # 第一次姿勢檔損壞，先走膠囊備援。下一次同步應恢復修正，不能重穿或留下兩件。
    page.route('**/m/wolf_*.dat?*', lambda r: r.fulfill(body=b'broken'), times=1)
    page.evaluate("""()=>{const i=__inv.INV;i.gain(600,[['pelt_wolf',4],['pelt_deer',2]])
        if(!i.makeCloak('cloak_wolf'))throw Error('披肩製作失敗')
    }""")
    page.wait_for_function('()=>!!__dbg.heroRoot?.userData.cloak?.retryAt', polling=100, timeout=120000)
    page.wait_for_function('()=>!!__dbg.heroRoot?.userData.cloak?.fit', polling=250, timeout=120000)
    assert page.evaluate("""()=>{
      let n=0
      __dbg.heroRoot.traverse(o=>{if(o.name==='cloak_wolf')n++})
      return n
    }""") == 1
    for i, q in enumerate(['low', 'mid', 'high', 'ultra', 'extreme', 'low', 'high']):
        page.set_viewport_size({'width': 465 + 9 * i, 'height': 268 + 3 * i})
        page.evaluate("q=>document.querySelector('#qSel [data-q='+q+']').click()", q)
        page.wait_for_function(READY, timeout=240000)
        modes = ['A', 'D', 'C'] if i in [0, 4] else ['C']
        for mode in modes:
            v = page.evaluate(
                """async mode=>{
              const d=__dbg,r=d.renderer,g=r.getContext(),cl=d.heroRoot.userData.cloak
              if(await d.lookSet(mode)!==mode)throw Error('光色切換失敗')
              const hooks=d.scene.userData.pre
              const attr=cl.mesh.geometry.attributes.mantle
              const prev=attr.version
              const getSize=r.getDrawingBufferSize, sizes=[]
              r.getDrawingBufferSize=function(v){sizes.push(v);return getSize.call(r,v)}
              try{d.frame(1,1/30)}finally{r.getDrawingBufferSize=getSize}
              const w=g.drawingBufferWidth,h=g.drawingBufferHeight
              const inv=sizes.filter(v=>Math.abs(v.x*w-1)<1e-5&&Math.abs(v.y*h-1)<1e-5)
              const s=r.properties.get(cl.mesh.material).currentProgram?.program
              const loc=s&&g.getUniformLocation(s,'lookInvSize')
              const actual=loc&&Array.from(g.getUniform(s,loc))
              return [d.quality,mode,hooks.map(h=>h.name),attr.version-prev,w,h,inv.length,actual,g.getError(),!!s&&g.getAttribLocation(s,'mantle')>=0]
            }""",
                mode,
            )
            print('hook', v, flush=True)
            assert (
                v[0] == q
                and v[2].count('render') == 1
                and v[2].count('sizeHook') == v[6] == int(mode != 'A')
                and v[3] == 1
                and not v[8]
                and v[9]
            ), v
            if mode == 'D':
                assert v[7] and all(abs(x * y - 1) < 1e-5 for x, y in zip(v[7], v[4:6])), v


def software_gl():
    if os.getenv('AUDIT_MESA'):
        return dict(
            env=dict(os.environ, EGL_PLATFORM='surfaceless', LIBGL_ALWAYS_SOFTWARE='1'),
            args=[
                '--use-gl=angle',
                '--use-angle=gl-egl',
                '--ignore-gpu-blocklist',
                '--disable-software-rasterizer',
                '--enable-gpu',
            ],
        )
    return dict(args=['--enable-unsafe-swiftshader', '--js-flags=--expose-gc'])


if __name__ == '__main__':
    with ThreadingHTTPServer(
        ('127.0.0.1', 0), partial(Local, directory=str(ROOT))
    ) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(
            executable_path=which('chromium'),
            **software_gl(),
        )
        plane(browser, server.server_port)
        runs = [
            run(browser, server.server_port, q)
            for q in os.getenv('START', 'high low mid ultra extreme').split()
        ]
        direct = {samples[0][0]: samples[0][1] for samples, _ in runs}
        for samples, errors in runs:
            assert not errors, errors
            for q, data, metrics in samples:
                assert not data['err'] and data['rows']
                assert all(row[4] == 3001 for row in data['rows'].values() if row[3])
                assert data['clouds'] == [True, 1, dict(ultra=32, extreme=56).get(q, 0), q in ('ultra', 'extreme')]
                if not RIVER and q in ('high', 'ultra', 'extreme'):
                    assert 'sbh' in data['rows'] and 'oakq' in data['rows']
                    assert data['rows']['sbh'][-1] == 3 * dict(high=44156, ultra=77270, extreme=176618)[q]
                assert data['shadow'][1] == dict(low=32, mid=55, high=55, ultra=72, extreme=108)[q]
                assert (
                    data['fog'] == dict(low=0.005, mid=0.00325, high=0.00376, ultra=0.00325, extreme=0.0028)[q]
                )
                if q in direct:
                    assert data == direct[q], (q, data, direct[q])
            if len(samples) >= 14:
                for (_, _, a), (_, _, b) in zip(samples[-10:-5], samples[-5:]):
                    # 請求、GPU 物件與著色程式逐項相等。另容許少量測試紀錄和 JIT 差異。
                    assert a[:3] == b[:3], (a, b)
                    assert b[3] <= a[3] + 2 and b[4] <= a[4] + 2, (a, b)
