"""由 save_test.py 在 FAKE_SAVEV=1 時執行。兩個瀏覽器環境共用登入，分開儲存。"""
import json


def progress_cases(browser, port, light, st, wait, cloud_of, check):
    x, y = browser.new_context(), browser.new_context()
    try:
        x.add_init_script("""if(!localStorage['v020/rc_cid']) for(const [k,v] of Object.entries({
          rc_cid:'active',rc_name:'甲',rc_hotbar_old:'舊角色',rc_seen_old:'舊地圖',
          rc_inv_old:'舊背包',rc_quest_act1_old:'舊任務',rc_party:'不應同步',
          rc_inv_active:'{"v":1,"gold":1000,"inv":{}}',
          rc_grow:'{"lv":2,"st":{},"sk":[],"orb":1}',
          rc_qual:'mid',rc_tut:'{"version":1,"ready":["risk"],"done":["move"]}',
          rc_quest_act1_active:'{"version":1,"quest":"01","step":0,"flags":{},"count":0,"completed":[]}'
        })) localStorage.setItem(k==="rc_qual"?k:"v020/"+k,v)""")
        a = light(x, port, '角色甲')
        uid = st(a)['uid']
        remote = lambda: cloud_of(uid)['map1']['ls']
        check(not any(k.endswith('_old') or k.startswith('rc_party') for k in remote()),
              '上傳排除舊角色與組隊資料')
        check(a.evaluate("""async()=>{
          const {createInventory}=await import('../../game/inventory.mjs')
          const inv=createInventory({key:'rc_inv_active'})
          if(inv.P.style!=='plain'||inv.P.swords.length||inv.P.bag||inv.P.lastDeath)return false
          if(inv.died(260,220)!==30)return false
          return RCMP.save()
        }"""), '舊背包補預設，倒下掉 30 金')
        session = a.evaluate("localStorage.getItem('fake-sb-session')")
        y.add_init_script("localStorage.setItem('fake-sb-session'," + json.dumps(session) + ")")
        b = light(y, port, '角色乙')
        check(b.evaluate("""async()=>{
          const {createInventory}=await import('../../game/inventory.mjs')
          const inv=window.inv=createInventory({key:'rc_inv_active'})
          const {mountTutorial}=await import('../../game/tutorial.mjs')
          const tut=mountTutorial()
          tut.tideHint()
          tut.destroy()
          return inv.inGrace() && inv.P.bag.gold===30 && inv.P.gold===970 &&
            localStorage.rc_qual==='mid' && JSON.parse(localStorage.rc_tut).ready.includes('risk') &&
            JSON.parse(localStorage.rc_quest_act1_active).quest==='01'
        }"""), '新裝置還原錢袋、保護期、畫質、任務，教學重存保留 risk')
        # 兩端在同一基準上分別變更；先送學技能，讓買劍碰到 RPC 的版本拒絕。
        assert a.evaluate("""()=>{
          localStorage.rc_grow='{"lv":2,"st":{},"sk":["cleave"],"orb":0}'
          localStorage.rc_hotbar_active='[{"t":"sk","id":"cleave"}]'
          return RCMP.save()
        }""")
        assert b.evaluate("inv.buySword('steel') && inv.equipSword('steel')")
        b.evaluate("__save.now()")
        wait(b, "document.querySelector('#mpAsk')?.textContent.includes('已合併')")
        data = remote()
        bag = json.loads(data['rc_inv_active'])
        check(bag['gold'] == 910 and bag['style'] == 'steel' and bag['swords'] == ['steel']
              and bag['bag']['gold'] == 30 and json.loads(data['rc_grow'])['orb'] == 0
              and json.loads(data['rc_hotbar_active'])[0]['id'] == 'cleave',
              '兩台同版分別學技能與買劍，RPC 拒絕後合併，金幣只扣一次')
        b.click('#mpAsk button')
        wait(b, "window.RCMP?.saver.S.ready && !!localStorage.rc_hotbar_active")
        check(b.evaluate("""async()=>{
          const {createInventory}=await import('../../game/inventory.mjs')
          const inv=createInventory({key:'rc_inv_active'})
          return inv.P.style==='steel' && inv.inGrace() && inv.P.gold===910 &&
            JSON.parse(localStorage.rc_hotbar_active)[0].id==='cleave'
        }"""), '整合後重開保留已學技能按鍵列、劍款、金幣和倒下保護')
        a.reload(wait_until='domcontentloaded')
        wait(a, """()=>window.RCMP?.saver.S.ready && JSON.parse(localStorage.rc_inv_active).style==='steel'""")
        # 兩邊都消費同一份錢，禁止把背包拆開合併。
        assert a.evaluate("""async()=>{
          const {createInventory}=await import('../../game/inventory.mjs')
          const inv=createInventory({key:'rc_inv_active'})
          return inv.buySword('copper') && RCMP.save()
        }""")
        b.evaluate("""async()=>{
          const {createInventory}=await import('../../game/inventory.mjs')
          const inv=createInventory({key:'rc_inv_active'})
          inv.bagCheck(260,220)
          __save.now()
        }""")
        wait(b, "document.querySelector('#mpAsk')?.textContent.includes('無法安全合併')")
        bag = json.loads(remote()['rc_inv_active'])
        check(bag['gold'] == 790 and bag['bag']['gold'] == 30 and 'copper' in bag['swords'],
              '兩邊同改背包暫停，雲端沒有重複領取錢袋')
        # 在沒有存檔器的頁面改本機設定，等另一台送出新任務才重新啟動，走開機分歧路徑。
        b.click('#mpAsk button')
        wait(b, "()=>window.RCMP?.saver.S.ready && JSON.parse(localStorage.rc_inv_active).gold===790")
        url = b.url
        b.goto(url.split('/dev/test/')[0] + '/dev/game/tutorial.mjs')
        b.evaluate("localStorage.rc_qual='low'")
        assert a.evaluate("""()=>{
          const q=JSON.parse(localStorage.rc_quest_act1_active)
          q.step=1
          localStorage.rc_quest_act1_active=JSON.stringify(q)
          return RCMP.save()
        }""")
        b.goto(url, wait_until='domcontentloaded')
        wait(b, "document.querySelector('#mpAsk')?.textContent.includes('已合併')")
        check(remote()['rc_qual'] == 'low' and json.loads(remote()['rc_quest_act1_active'])['step'] == 1,
              '離線畫質變更與另一台的任務推進在重開時合併')
    finally:
        x.close()
        y.close()
