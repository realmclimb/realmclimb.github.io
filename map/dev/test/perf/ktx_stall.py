"""PC Chromium。沿用 T199 的三張背景圖與本機 HTTP 快取路徑，隔離主執行緒阻塞。"""
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which

from playwright.sync_api import sync_playwright
from quality import software_gl
from startup import Server, configure, smoke

PROBE = """async()=>{
  const {install}=await import('./dev/render/packed.mjs')
  const {modelCache}=await import('./dev/render/model_cache.mjs')
  const {request}=await modelCache(await (await fetch('./dev/render/model_versions.json')).json())
  const manager=new THREE.LoadingManager(), gl=new THREE.WebGLRenderer()
  const log=[],start=performance.now()
  const pack=await install(THREE,gl,{manager},()=>{},async(url,opts)=>{
    const path=String(url).split('/').pop()
    try{
      const r=await request(url,opts)
      log.push([path,Math.round(performance.now()-start),'ok'])
      return r
    }catch(e){
      log.push([path,Math.round(performance.now()-start),e.name])
      throw e
    }
  })
  const files=['FN1n_0.jpg','P15n_0.jpg','P15n_1.jpg']
  const work=files.map(file=>new Promise((resolve,reject)=>{
    const url=pack.url('m/',file)
    manager.getHandler(url).load(url,t=>resolve(!!t.isCompressedTexture),null,reject)
  }))
  await new Promise(ok=>setTimeout(ok,220))
  // 測試專用。模擬 SwiftShader 首次送畫阻塞，讓 20 秒的牆鐘逾時先於回應被處理。
  const end=performance.now()+22000
  while(performance.now()<end){}
  return {compressed:await Promise.all(work),log}
}"""

if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Server, directory=str(smoke.ROOT))) as srv, sync_playwright() as pw:
        configure(srv, smoke.ROOT/'map/index.html')
        srv.html = b'<script src="/vendor/three.min.js"></script>'
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        with pw.chromium.launch(executable_path=which('chromium'), **software_gl()) as browser:
            page = browser.new_page()
            c = page.context.new_cdp_session(page)
            c.send('Network.enable')
            c.send('Network.emulateNetworkConditions', dict(offline=False, latency=80,
                   downloadThroughput=1000000, uploadThroughput=625000))
            page.goto(f'http://127.0.0.1:{srv.server_port}/map/index.html')
            result = page.evaluate(PROBE)
            print(result)
            assert all(result['compressed']) and len(result['log']) == 4
