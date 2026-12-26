// 發布前後只檢查綁定資訊。不可輸出後台回應、環境內容或密鑰。
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export function verify(bindings) {
  if (!Array.isArray(bindings)) throw Error('無法核對 Worker 綁定，請檢查讀取設定的權限。')
  const vars = new Map(bindings.map(b => [b.name,b]))
  const text = name => vars.get(name)?.type === 'plain_text' ? vars.get(name).text : undefined
  const problems = []
  if (text('AUTH_MODE') !== 'required') problems.push('一般文字 AUTH_MODE 必須為 required')
  if (text('SOCIAL_ENABLED') !== '1') problems.push('一般文字 SOCIAL_ENABLED 必須為 1')
  const url = text('SUPABASE_URL')
  if (!url || !URL.canParse(url) || new URL(url).protocol !== 'https:' ||
      ![new URL(url).origin,new URL(url).origin+'/'].includes(url))
    problems.push('一般文字 SUPABASE_URL 必須為 HTTPS 專案根網址')
  if (vars.get('SOCIAL_SERVICE_KEY')?.type !== 'secret_text')
    problems.push('SOCIAL_SERVICE_KEY 必須在 Worker 後台設為 Secret')
  if (problems.length) throw Error(problems.join('，')+'。')
  return vars
}

export function releaseConfig(source, vars) {
  if (!/^keep_vars\s*=\s*true\b/m.test(source)) throw Error('缺少 keep_vars，停止發布。')
  // 即使開啟 keep_vars，檔案裡有同名設定仍會覆蓋遠端。只保留尚未設過的普通預設值。
  let inVars = false
  return source.split('\n').filter(line => {
    if (line.startsWith('[')) inVars = line.trim() === '[vars]'
    if (!inVars) return true
    const name = line.match(/^\s*([A-Z_0-9]+)\s*=/)?.[1]
    if (!name) return true
    if (['AUTH_MODE','SOCIAL_ENABLED','SOCIAL_SERVICE_KEY','SUPABASE_URL'].includes(name))
      throw Error('請移除設定檔中的好友設定，僅能使用後台綁定。')
    return !vars.has(name)
  }).join('\n')
}

export async function publish(source, settings, deploy) {
  const before = verify(await settings())
  await deploy(releaseConfig(source,before))
  try {
    const after = verify(await settings())
    for (const [name,b] of before) {
      if (!['plain_text','json','secret_text'].includes(b.type)) continue
      const a = after.get(name)
      if (a?.type !== b.type || a.text !== b.text || JSON.stringify(a.json) !== JSON.stringify(b.json))
        throw Error('後台變數與發布前不同，請核對部署版本。')
    }
  } catch (e) {
    throw Error('已發布但複查失敗，請保持維護並核對或回退。'+e.message)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {CLOUDFLARE_ACCOUNT_ID:id,CLOUDFLARE_API_TOKEN:token} = process.env
  const source = readFileSync(new URL('wrangler.toml',import.meta.url),'utf8')
  const worker = source.match(/^name\s*=\s*"([a-z0-9-]+)"/m)?.[1]
  async function settings(){
    if (!id || !token || !worker) throw Error('缺少發布所需的後台權限或 Worker 名稱。')
    const url='https://api.cloudflare.com/client/v4/accounts/'+encodeURIComponent(id)+'/workers/scripts/'+worker+'/settings'
    const response=await fetch(url,{headers:{Authorization:'Bearer '+token},redirect:'error',
      signal:AbortSignal.timeout(15000)}).catch(()=>null)
    const body=response?.ok && await response.json().catch(()=>null)
    if(!body?.success)throw Error('讀不到 Worker 設定，請確認服務已存在且發布權限可讀取設定。')
    return body.result?.bindings
  }
  try {
    await publish(source,settings,config=>{
      console.log('發布前好友與登入設定核對通過')
      const name='.release-'+process.pid+'.toml'
      writeFileSync(name,config,{flag:'wx'})
      try {
        execFileSync('wrangler',['deploy','--keep-vars','--config',name],{stdio:'inherit'})
      } finally { unlinkSync(name) }
    })
    console.log('發布後好友與登入設定核對通過')
  } catch(e) {
    console.error('停止流程。'+e.message)
    process.exitCode=1
  }
}
