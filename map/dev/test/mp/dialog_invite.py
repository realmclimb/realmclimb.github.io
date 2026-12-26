"""任務對話開啟時，組隊邀請應可回覆且不推進台詞。只載入正式 UI 模組。"""
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright


def check(browser, url, width, height):
    touch = width == 390 or height == 390
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=touch, is_mobile=touch)
    page.clock.install()
    page.goto(url)
    page.evaluate("""async touch=>{
      document.head.innerHTML='<meta name="viewport" content="width=device-width, initial-scale=1">'
      document.body.innerHTML=''
      document.body.dataset.ui='c'
      document.body.classList.toggle('rc-touch',touch)
      for(const name of ['quest_ui','theme_parchment','adventure']){
        const link=document.createElement('link')
        link.rel='stylesheet'
        link.href=name+'.css'
        await new Promise((ok,fail)=>{link.onload=ok;link.onerror=fail;document.head.append(link)})
      }
      const {mountParty}=await import('./party_ui.mjs')
      const {mountQuestUI}=await import('./quest_ui.mjs')
      const {createQuestEngine}=await import('./quest.mjs')
      const q=window.quest=createQuestEngine(await (await fetch('./quests_act1.json')).json())
      const st=window.team={members:[],incoming:[]}
      const answer=id=>{window.reply=id;st.incoming=[];dispatchEvent(new CustomEvent('rc:party'))}
      window.RC_PARTY={state:()=>st,accept:id=>answer('yes'+id),decline:id=>answer('no'+id)}
      window.invite=()=>{st.incoming=[{peer:'b',name:'同行',size:1}]
        dispatchEvent(new CustomEvent('rc:party',{detail:{type:'invite',name:'同行'}}))}
      mountParty()
      mountQuestUI(q)
    }""", touch)
    press = page.tap if touch else page.click
    for before, choice, expected in [(True, 'dec', 'nob'), (False, 'acc', 'yesb')]:
        if before:
            page.evaluate('invite()')
        page.evaluate("quest.interact('letter')")
        if not before:
            page.evaluate('invite()')
        page.wait_for_selector('dialog[open]', timeout=2500)
        line = page.inner_text('dialog article > small')
        press(f'#rcPartyInv [data-{choice}]', timeout=3000)
        assert page.evaluate('reply') == expected
        assert page.is_visible('dialog') and page.inner_text('dialog article > small') == line
        press('dialog header button')
        assert page.is_visible('body > #rcPartyInv .card') is False
        assert page.locator('body > #rcPartyInv').count() == 1 and not page.is_visible('dialog')
    if touch:
        # 隊伍名單常駐時，教學仍可閱讀。邀請暫時遮住卡片時，不能默默計時完成。
        page.evaluate("""async()=>{
          const hud=document.createElement('div')
          hud.id='cbHud';hud.className='v2';document.body.append(hud)
          team.id='team'
          team.members=[{peer:'a',name:'隊長',leader:true,online:true},{peer:'me',name:'自己',me:true,online:true}]
          localStorage.rc_tut=JSON.stringify({version:1,ready:['risk'],done:['combat','skills']})
          const {mountTutorial}=await import('./tutorial.mjs')
          window.tut=mountTutorial()
          invite()
        }""")
        page.wait_for_selector('link[data-rc-tutorial]', state='attached')
        page.clock.run_for(13000)
        assert page.evaluate("tut.current==='risk'"), '邀請期間不應把隱藏中的教學記為完成'
        press('#rcPartyInv [data-dec]')
        page.wait_for_selector('.rc-tut[data-step=risk]', timeout=2500)
        card = page.locator('.rc-tut').bounding_box()
        team = page.locator('#rcPartyFrame').bounding_box()
        assert card['y'] >= team['y'] + team['height'] or card['x'] + card['width'] <= team['x']
        if width == 390:
            page.evaluate("""()=>{
              const toast=document.createElement('div')
              toast.id='toast';toast.style.position='fixed';toast.textContent='任務完成：草地上的第二串腳印'
              document.body.append(toast)
            }""")
            toast = page.locator('#toast').bounding_box()
            assert toast['y'] + toast['height'] <= card['y'] and toast['x'] >= team['x'] + team['width']
        press('.rc-tut button')
        assert page.evaluate("JSON.parse(localStorage.rc_tut).done.includes('risk')")
    page.close()
    print(width, height, '通過')


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[3]
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=str(root))) as http, sync_playwright() as pw:
        threading.Thread(target=http.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'))
        for size in [(1152, 720), (390, 844), (844, 390)]:
            check(browser, f'http://127.0.0.1:{http.server_port}/dev/game/', *size)
        browser.close()
        http.shutdown()
