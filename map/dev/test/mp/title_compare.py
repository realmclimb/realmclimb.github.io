"""在 map 目錄執行。使用遊戲實景背景裁切，以同一動畫相位比較兩版名牌。"""
from title_perf import old, new, check_output, Path, which, sync_playwright
from base64 import b64encode

def uri(data,mime):
    return 'data:'+mime+';base64,'+b64encode(data).decode()

out=Path('dev/docs/cosmetics')
versions=[(old,check_output(['git','show','f50624e:map/dev/game/titles.mjs'])),
          (new,Path('dev/game/titles.mjs').read_bytes())]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=which('chromium'))
    page=browser.new_page(viewport=dict(width=788,height=464),device_scale_factor=2)
    page.set_content('''<style>
    body{background:#101c28;color:#f8f3e7;font:16px sans-serif;margin:12px;
      display:grid;grid-template-columns:64px 346px 346px;grid-template-rows:36px repeat(3,132px);
      text-align:center;gap:2px;align-items:center}
    section{height:132px;position:relative;isolation:isolate;overflow:hidden}
    section:before{content:"";position:absolute;inset:0;background:var(--scene);filter:var(--light);z-index:-1}
    </style><b>稱號</b><b>改前</b><b>改後</b>''')
    page.evaluate("""async variants=>{
      const items=await Promise.all(variants.map(async ([css,url])=>[css,(await import(url)).titleNode]))
      for(const [tier,id] of [['一般','lamp1'],['稀有','eighth'],['唯一','letter']]){
        document.body.appendChild(document.createElement('b')).textContent=tier
        for(const [css,make] of items){
          const root=document.body.appendChild(document.createElement('section')).attachShadow({mode:'open'})
          root.innerHTML='<style>.mpName{position:absolute;top:72px;left:50%;transform:translateX(-50%);padding:1px 6px;background:#071220ab;border-radius:4px;font:700 14px sans-serif}'+css+'</style><div class="mpName flowTitle">渡口旅人</div>'
          root.querySelector('div').prepend(make(id))
        }
      }
      await document.fonts.ready; await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
      for(const el of document.querySelectorAll("section"))for(const a of el.shadowRoot.getAnimations()){a.pause(); a.currentTime=.30*a.effect.getTiming().duration}
    }""",[[css,uri(js,'text/javascript')] for css,js in versions])
    for key,file,pos,light in [
            ('grass','clarity/farm-extreme-after.webp','0 100%/960px','none'),
            ('stone','clarity/market-extreme-after.webp','100% 100%/960px','none'),
            ('lynx','morning/09-lynx.jpg','76% 68%/760px','brightness(.48) sepia(.25) hue-rotate(169deg)'),
            ('snow','clarity/farm-extreme-after.webp','58% 19%/2950px','brightness(1.32) saturate(.38)')]:
        path=out.parent/file
        bg=uri(path.read_bytes(),'image/'+('jpeg' if file.endswith('jpg') else 'webp'))
        page.evaluate("""([scene,light])=>{
          document.body.style.setProperty('--scene',scene)
          document.body.style.setProperty('--light',light)
        }""",[f'url({bg}) {pos}',light])
        page.wait_for_timeout(180)
        page.screenshot(path=str(out/f'titles-{key}.png'))
    browser.close()
