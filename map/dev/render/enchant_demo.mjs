// 只由指定預覽站載入。按鈕只換畫面，不授予技能、不寫存檔、不廣播。
export function previewAllowed(host,search){
  return host==='preview.realmclimb.pages.dev' && new URLSearchParams(search).get('enchant')==='demo'
}

export function preview(setEnchant) {
  if (!previewAllowed(location.hostname,location.search)) return
  const bar=document.createElement('div')
  bar.setAttribute('role','group')
  bar.setAttribute('aria-label','附魔試映')
  bar.style.cssText='position:fixed;z-index:99;top:15%;right:12px;padding:7px;border:1px solid #ad9570;background:#101822e8;border-radius:10px;display:flex;gap:5px;pointer-events:auto'
  const buttons=new Map()
  function select(next) {
    setEnchant(next)
    for(const [key,b] of buttons){
      b.setAttribute('aria-pressed',String(key===next))
      b.style.background=key!==next?'#283544':key==='ice'?'#16517c':key==='fire'?'#91381d':'#544835'
    }
  }
  for(const [key,label] of [['fire','點燃'],['ice','結霜'],[null,'解除']]){
    const b=document.createElement('button')
    b.type='button'
    b.textContent=label
    b.style.cssText='border-radius:6px;border:1px solid #ffffff42;color:white;font:600 15px sans-serif;padding:8px;cursor:pointer'
    b.onclick=()=>select(key)
    buttons.set(key,b)
    bar.appendChild(b)
  }
  for(const name of ['pointerdown','mousedown','touchstart','click'])bar.addEventListener(name,e=>e.stopPropagation())
  document.body.appendChild(bar)
  select('fire')
  let shown=false
  bar.style.display='none'
  return {
    step(show){
      if(show===shown)return
      shown=show
      bar.style.display=show?'flex':'none'
    },
    dispose(){bar.remove()},
  }
}
