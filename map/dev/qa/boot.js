// 驗收模式（只放在預覽站的部署裡，正式站的程式沒有這個檔）。
// 用獨立的假角色：localStorage 整個換成加了 qa: 前綴的隔離區，不登入、不連線，碰不到預覽站與雲端的真角色。
(()=>{
  if(location.hostname!=='preview.realmclimb.pages.dev')return
  const q=new URLSearchParams(location.search)
  if(!q.has('qa')){
    if(q.has('go'))return
    addEventListener('DOMContentLoaded',()=>{
      const a=document.createElement("a");const iv=setInterval(()=>{if(document.getElementById("load")?.classList.contains("ing")){a.remove();clearInterval(iv)}},300);a.href='?qa&go&mp=0&nopos';a.textContent='驗收模式：技能武器全開，直接進場'
      a.style.cssText='position:fixed;z-index:2147483000;right:20px;top:20px;padding:13px 20px;border-radius:10px;background:#c8892b;color:#fff;font:700 17px sans-serif;text-decoration:none;box-shadow:0 3px 14px #0008'
      document.body.append(a)
    });return
  }
  let fix=false;for(const [k,v]of[['go',''],['mp','0'],['nopos',''],['weapons','1']])if(q.get(k)!==v){q.set(k,v);fix=true}
  if(fix)history.replaceState(null,'',location.pathname+'?'+q)
  const real=window.localStorage,P='qa:',keys=()=>Object.keys(real).filter(k=>k.startsWith(P)).map(k=>k.slice(P.length))
  const api={getItem:k=>real.getItem(P+k),setItem:(k,v)=>real.setItem(P+k,String(v)),removeItem:k=>real.removeItem(P+k),clear(){for(const k of keys())real.removeItem(P+k)},key:i=>keys()[i]??null,get length(){return keys().length}}
  const box=new Proxy(api,{
    get:(t,k)=>k in t?t[k]:typeof k==='string'?t.getItem(k)??undefined:undefined,
    set:(t,k,v)=>(t.setItem(k,v),true),deleteProperty:(t,k)=>(t.removeItem(k),true),has:(t,k)=>k in t||t.getItem(String(k))!==null,
    ownKeys:()=>keys(),getOwnPropertyDescriptor:(t,k)=>t.getItem(String(k))===null?undefined:{configurable:true,enumerable:true,writable:true,value:t.getItem(k)}})
  Object.defineProperty(window,'localStorage',{configurable:true,get:()=>box})
  if(window.localStorage!==box){document.documentElement.textContent='驗收模式無法隔離存檔，已停止，避免動到真角色。';throw Error('qa storage')}
  window.RC_QA=true
  const CID='qa'
  function seed(){
    const skills=['cleave','dash','quake','flurry','pierce','kick','judge','reap','wall','heal','blade','fire','warcry','blink','missile','enFire','enIce']
    const st={str:40,agi:30,end:35,acc:25,int:40,luk:20},pts=190-Object.values(st).reduce((a,v)=>a+v-5,0)
    api.setItem('rc_cid',CID);api.setItem('rc_name','驗收員')
    if(real.getItem('rc_look'))api.setItem('rc_look',real.getItem('rc_look'))   // 外觀沿用這台電腦上捏好的樣子（只讀）
    for(const k of ['rc_qual','rcMus','rc_ui2','rc_keys'])if(real.getItem(k)!==null)api.setItem(k,real.getItem(k))
    api.setItem('rc_grow',JSON.stringify({lv:20,exp:0,st,pts,kc:{},sk:skills,orb:20}))
    api.setItem('rc_inv_'+CID,JSON.stringify({v:2,gold:99999,inv:{potion:99,qpot:99,tpscroll:99,ore_iron:99,pickaxe:1}}))
    api.setItem('rc_wp',JSON.stringify({cid:CID,ids:['wgate','bell','sbridge','dock','ngate','mailbox','post','light']}))
    api.setItem('rc_hotbar_'+CID,JSON.stringify([...skills.map(id=>({t:'sk',id})),{t:'it',id:'qpot'},{t:'it',id:'potion'},null]))
    api.setItem('seed','1')
  }
  window.__qaReset=()=>{api.clear();location.reload()}
  if(!api.getItem('seed'))seed()
})()
