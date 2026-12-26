// 只跑本機 HTML 裡最先執行的世代切換，不載入線上登入或遊戲素材。
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright-core')
const html=readFileSync(new URL('../../index.html',import.meta.url),'utf8')
const gate=html.match(/<script id="rcGeneration">[\s\S]*?<\/script>/)[0]
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']})
try{
 const ctx=await browser.newContext()
 const origin='http://127.0.0.1:56679/'
 const seed=['rc_cid','rc_name','rc_inv_a','rc_quest_act1_a','mp_pos','mp_uid','realm.map.past.x','realm.map.switch','dengjie-sb-auth','dengjie-sb-auth-code-verifier','wanshou-profile-v2']
 const keep=['rc_input_v1','rc_mouse_invert','rc_music_volume','rc_qual','wanshou-settings-v2','other']
 await ctx.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:r.request().url()===origin?'<!doctype html>':gate+'<script>window.after=true</script>'}))
 const raw=await ctx.newPage()
 await raw.goto(origin)
 await raw.evaluate(keys=>keys.forEach(k=>localStorage.setItem(k,'old')),[...seed,...keep])
 const fail=await ctx.newPage()
 await fail.addInitScript(()=>{
  const orig=Storage.prototype.removeItem
  let n=0
  Storage.prototype.removeItem=function(k){if(++n===4)throw Error();orig.call(this,k)}
 })
 await fail.goto(origin+'cut',{waitUntil:'commit',timeout:2000}).catch(()=>{})
 await fail.waitForFunction(()=>document.body?.innerText.includes('無法準備'),null,{timeout:3000})
 assert.ok(!await fail.evaluate(()=>window.after))
 await fail.close()
 assert.equal(await raw.evaluate(()=>localStorage.getItem('realm.saveGeneration')),null)
 assert.equal(await raw.evaluate(keys=>keys.filter(k=>localStorage.getItem(k)).length,seed),seed.length-3)
 const page=await ctx.newPage()
 await page.addInitScript(()=>sessionStorage.setItem('realm.map.oauth','old'))
 await page.goto(origin+'new')
 assert.equal(await page.evaluate(()=>window.RC_GENERATION),20)
 assert.equal(await page.evaluate(()=>sessionStorage.getItem('realm.map.oauth')),null)
 assert.ok(await raw.evaluate(keys=>keys.every(k=>!localStorage.getItem(k)),seed))
 assert.ok(await page.evaluate(keys=>keys.every(k=>localStorage.getItem(k)==='old'),keep))
 await page.evaluate(()=>{localStorage.rc_cid='new';localStorage.setItem('realm.map.past.x','new')})
 await raw.evaluate(()=>{localStorage.rc_cid='old';localStorage.setItem('dengjie-sb-auth','old')})
 await page.reload()
 assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('rc_cid'),localStorage['realm.map.past.x'],localStorage.getItem('dengjie-sb-auth'),Object.keys(localStorage).includes('rc_cid')]),['new','new',null,true])
 await page.evaluate(()=>addEventListener('storage',e=>window.changed=e.key))
 const other=await ctx.newPage()
 await other.goto(origin+'two')
 await other.evaluate(()=>localStorage.setItem('realm.map.owner','new'))
 await page.waitForFunction(()=>window.changed==='realm.map.owner')
 console.log('中斷重開、舊資料、偏好設定、新舊分頁隔離、跨頁通知通過')
}finally{await browser.close()}
