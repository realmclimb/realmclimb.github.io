/* 必須先於登入、備份復原與創角。舊分頁仍會寫原鍵，所以新角色只讀寫新世代。 */
(()=>{
 if(window.RC_GENERATION===20)return
 const prefix='v020/', marker='realm.saveGeneration'
 const prefs=/^rc_(qual|qauto|qroom|frame_guard|frame_pace|input_v1|mouse_invert|mouse_sensitivity|music_volume|chat_fold|ui2)$/
 const owned=k=>/^(rc_|mp_|realm\.map|dengjie-sb-auth(?:$|-)|wanshou-profile(?:-|$))/.test(k)&&!prefs.test(k)
 // 登入與通知共用；角色、備份和位置只屬於各自的遊戲。
 const field=!document.getElementById('rcGeneration')
 const peer=k=>owned(k)&&!k.startsWith('dengjie-sb-auth')&&field!==k.startsWith('wanshou-profile')
 const name=k=>owned(k)?prefix+k:k
 const visible=k=>k.startsWith(prefix)?(peer(k.slice(prefix.length))?null:k.slice(prefix.length)):owned(k)?null:k
 function install(prop){
  const raw=window[prop],old=raw.getItem(marker)
  if(old!==null&&old!=='20'&&!(Number(old)<20))throw Error()
  // 每次也掃掉舊頁晚寫的資料；標記最後寫，中斷不會碰到新世代的鍵。
  for(const k of Object.keys(raw))if(owned(k))raw.removeItem(k)
  if(old!=='20')raw.setItem(marker,'20')
  const keys=()=>Object.keys(raw).map(visible).filter(k=>k!==null)
  const methods={
   get length(){return keys().length},
   key:i=>keys()[i]??null,
   getItem:k=>peer(String(k))?null:raw.getItem(name(String(k))),
   setItem:(k,v)=>{if(!peer(String(k)))raw.setItem(name(String(k)),v)},
   removeItem:k=>{if(!peer(String(k)))raw.removeItem(name(String(k)))},
   clear:()=>keys().filter(k=>owned(k)&&!k.startsWith('dengjie-sb-auth')).forEach(k=>methods.removeItem(k))
  }
  const scope=new Proxy(Object.create(null),{
   ownKeys:keys,
   getOwnPropertyDescriptor:(_,k)=>methods.getItem(k)===null?undefined:{enumerable:true,configurable:true,value:methods.getItem(k)},
   get:(_,k)=>Object.hasOwn(methods,k)?methods[k]:methods.getItem(k)??undefined,
   set:(_,k,v)=>{methods.setItem(k,v);return true},
   deleteProperty:(_,k)=>{methods.removeItem(k);return true}
  })
  Object.defineProperty(window,prop,{value:scope,configurable:true})
 }
 try{
  install('localStorage');install('sessionStorage')
  addEventListener('storage',e=>{
   if(e.key===null)return
   const k=visible(e.key)
   if(k===null)e.stopImmediatePropagation()
   else if(k!==e.key)Object.defineProperty(e,'key',{value:k})
  },true)
  if(window.BroadcastChannel){
   const Base=window.BroadcastChannel
   window.BroadcastChannel=class extends Base{constructor(k){super(name(k))}}
  }
  window.RC_GENERATION=20
 }catch(error){
  window.stop()
  document.documentElement.innerHTML='<head><meta charset="utf-8"></head><body></body>'
  document.body.textContent='無法準備新版存檔。請確認瀏覽器允許儲存、有足夠空間，再重新整理。'
  throw error
 }
})()
