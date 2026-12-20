"""同一頁面和動畫相位，保留 30 人單測原尺寸，加入背景和距離供核對。"""
from title_perf import prepare, sync_playwright, which, Path, b64encode
out=Path('dev/docs/cosmetics')
scene=b64encode(Path('dev/docs/clarity/farm-extreme-after.webp').read_bytes()).decode()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=which('chromium'),args=['--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport=dict(width=1200,height=800))
    for version in ['approved','limited']:
        count=prepare(page,version)
        page.evaluate("""([scene,count])=>{
          document.body.style.cssText='background:linear-gradient(#07142655,#07142666),url(data:image/webp;base64,'+scene+') center/cover;padding:80px 42px 0;margin:0;box-sizing:border-box'
          document.querySelectorAll('.mpName').forEach((d,i)=>{
            d.lastChild.data='渡口旅人 · '+(i+1)+' m'
            d.style.textShadow='0 1px 3px black,0 0 2px black'
          })
          const header=document.body.appendChild(document.createElement('div'))
          header.style.cssText='position:absolute;inset:0 0 auto;background:#0a1729e8;padding:22px 48px;color:white;font:700 22px sans-serif;letter-spacing:1px'
          header.textContent=(count===30?'調整前':'調整後')+'　／　30 人近景　·　'+count+' 人播放流光'
          for(const a of document.getAnimations()){
            a.pause()
            a.currentTime=.30*a.effect.getTiming().duration
          }
        }""",[scene,count])
        page.wait_for_timeout(350)
        page.screenshot(path=str(out/f'grid-{version}.png'))
        # 靜態和流光名牌的字體、顏色、外光和描邊必須相同。
        ink=page.evaluate("""()=>Array.from(document.querySelectorAll('.rcTitleInk'),el=>{
          const s=getComputedStyle(el)
          return [s.fontSize,s.color,s.filter,el.textContent]
        })""")
        if version=='approved':
            reference=ink
        else:
            assert ink==reference and len(ink)==30
            assert page.evaluate("document.querySelectorAll('.flowTitle').length")==6
            page.emulate_media(reduced_motion='reduce')
            assert page.evaluate("document.getAnimations().length")==0
    browser.close()
