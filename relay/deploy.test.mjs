import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {publish} from './deploy.mjs'
const config=readFileSync(new URL('wrangler.toml',import.meta.url),'utf8')
const vars=[
  {name:'AUTH_MODE',type:'plain_text',text:'required'},
  {name:'SOCIAL_ENABLED',type:'plain_text',text:'1'},
  {name:'SUPABASE_URL',type:'plain_text',text:'https://example.invalid'},
  {name:'SOCIAL_SERVICE_KEY',type:'secret_text'},
  {name:'MAX_PEERS',type:'plain_text',text:'18'}
]
for(const v of vars.slice(0,4)){
  test('缺少 '+v.name+' 時停止',async()=>{
    await assert.rejects(publish(config,()=>vars.filter(b=>b!==v),()=>assert.fail()),new RegExp(v.name))
  })
}
test('停用、格式錯誤、明文密鑰、設定讀取失敗都不能發布',async()=>{
  for(const [i,value] of [[0,'off'],[1,'0'],[2,'http://example.invalid'],[3,undefined]]){
    const invalid=vars.with(i,{name:vars[i].name,type:'plain_text',text:value})
    await assert.rejects(publish(config,()=>invalid,()=>assert.fail()),new RegExp(vars[i].name))
  }
  await assert.rejects(publish(config,()=>null,()=>assert.fail()),/無法核對/)
  await assert.rejects(publish(config+'\nAUTH_MODE = "off"',()=>vars,()=>assert.fail()),/移除/)
})
test('後台同名變數優先，不把後台值寫進設定檔，前後各核對一次',async()=>{
  let calls=0,ran=0
  await publish(config,()=>{calls++;return vars},s=>{
    ran++
    assert.doesNotMatch(s,/^(AUTH_MODE|SOCIAL_ENABLED|SUPABASE_URL|SOCIAL_SERVICE_KEY|MAX_PEERS)\s*=/m)
    assert.ok(!s.includes('example.invalid'))
    assert.match(s,/^keep_vars = true/m)
    assert.match(s,/^RATE_PER_SEC = /m)
  })
  assert.equal(calls,2)
  assert.equal(ran,1)
})
test('發布後遺失設定或變數被覆蓋要明示回退',async()=>{
  for(const after of [vars.slice(1),vars.slice(0,-1),vars.with(4,{...vars[4],text:'24'})]){
    let done=false
    await assert.rejects(publish(config,()=>done?after:vars,()=>{done=true}),/已發布但複查失敗/)
    assert.ok(done)
  }
})
