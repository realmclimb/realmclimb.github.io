// 驗收面板：傳送、時間、天氣、跳任務、補滿、無敵
(()=>{
  if(!window.RC_QA)return
  const PLACES=[['出生點',470,243,25],['艾柏城中心',558,247,30],['艾柏水門',640,560,20],['蘆葦渡',838,636,20],['克雷渡白石拱',708,466,90],['萊特岬觀測台',538,340,90],['梅朵原巡守哨',266,326,270],['梅朵原花叢',118,955,-106],['諾德水道轉角',872,900,140],['界門谷入口土路',866,1003,60],['界門谷首領場',885,985,25],['界門正面',925,1035,0],['艾柏城外草地',566,440,120]]
  const css=document.createElement('style');css.textContent=`#qaBtn{position:fixed;left:176px;top:18px;z-index:2147482000;padding:9px 15px;border:0;border-radius:8px;background:#c8892b;color:#fff;font:700 15px sans-serif;cursor:pointer}
#qaP{position:fixed;left:176px;top:62px;z-index:2147482000;width:380px;max-height:calc(100vh - 250px);overflow:auto;padding:12px;border-radius:10px;border:1px solid #ad9570;background:#101822f2;color:#eee;font:14px/1.5 sans-serif}
#qaP[hidden]{display:none}#qaP h4{margin:10px 0 6px;font-size:14px;color:#ffd678}#qaP h4:first-child{margin-top:0}#qaP .r{display:flex;flex-wrap:wrap;gap:6px}
#qaP button{padding:6px 10px;border:1px solid #ffffff33;border-radius:6px;background:#283544;color:#fff;font:14px sans-serif;cursor:pointer}#qaP button.on{background:#91601d}#qaP select{width:100%;padding:6px;margin-bottom:6px;background:#1c2633;color:#fff;border:1px solid #ffffff33;border-radius:6px;font:14px sans-serif}`
  const btn=document.createElement('button');btn.id='qaBtn';btn.textContent='驗收面板'
  const box=document.createElement('div');box.id='qaP';box.hidden=true
  for(const n of ['pointerdown','mousedown','click','wheel','keydown'])for(const e of [btn,box])e.addEventListener(n,v=>v.stopPropagation())
  btn.onclick=()=>{document.exitPointerLock?.();box.hidden=!box.hidden;btn.blur()}
  const sec=(t,...els)=>{const h=document.createElement('h4');h.textContent=t;const r=document.createElement('div');r.className='r';r.append(...els);box.append(h,r);return r}
  const B=(t,f)=>{const b=document.createElement('button');b.textContent=t;b.onclick=()=>{f(b);b.blur()};return b}
  const go=(X,Y,yaw)=>{const d=window.__dbg;if(!d)return;d.teleport(X,Y);if(yaw!=null){d.cam.yaw=yaw*Math.PI/180;d.P.head=d.cam.yaw}}
  let god=false;const fill=()=>{const c=window.__dbg.CB,d=window.__grow.get().derived;c.hp=d?.maxHp??c.hp;c.mp=d?.maxMp??c.mp;c.st=d?.maxSt??c.st;for(const k in c.skCd)c.skCd[k]=0}
  setInterval(()=>{const c=window.__dbg?.CB;if(god&&c&&!c.dead)fill()},120)
  async function build(){
    const saves=await(await fetch('dev/qa/saves.json')).json()
    sec('傳送到',...PLACES.map(([n,x,y,a])=>B(n,()=>go(x,y,a))))
    sec('時間',B('早上',()=>__gameTime.fix(10)),B('傍晚',()=>__gameTime.fix(18)),B('夜晚',()=>__gameTime.fix(21)),B('恢復正常',()=>__gameTime.fix(null)))
    sec('天氣',...[['晴','clear'],['多雲','cloudy'],['霧','mist'],['雨','rain'],['暴風雨','storm'],['恢復正常','']].map(([n,k])=>B(n,()=>__wx.force(k))))
    sec('戰鬥',B('補滿生命魔力、冷卻歸零',fill),B('無敵：關',b=>{god=!god;b.textContent='無敵：'+(god?'開':'關');b.classList.toggle('on',god);if(!god)fill()}),B('火焰附魔',()=>__enchant.toggle('enFire')),B('冰霜附魔',()=>__enchant.toggle('enIce')))
    const wt=[['單手劍',''],['劍盾','sh'],['雙手劍','gs'],['雙刀','tw'],['弓','bo'],['法杖：基礎','st',0],['法杖：進階','st',1],['法杖：高階','st',2]].map(([n,k,t])=>B(n,b=>{const w=window.__mpHost?.weaponTrial;if(!w)return;w.choose('');if(t!=null)w.staff(t);w.choose(k);for(const e of wt)e.classList.toggle('on',e===b)}))
    sec('武器造型與拿法（招式還是單手劍的）',...wt)
    const s=document.createElement('select');let g=null
    for(const [k,q,t]of saves){if(!g||g.label!==q){g=document.createElement('optgroup');g.label=q;s.append(g)}const o=document.createElement('option');o.value=k;o.textContent=t;g.append(o)}
    s.value=localStorage.getItem('qa_quest')||saves[0][0]
    const r=sec('主線任務（會重新載入）',B('跳到這一步',()=>{const v=saves.find(a=>a[0]===s.value);for(const [k,i]of[['rc_quest_act1_qa',3],['rc_quest_act2_qa',4]])v[i]?localStorage.setItem(k,v[i]):localStorage.removeItem(k);localStorage.setItem('qa_quest',s.value);location.reload()}),B('傳送到任務目標',()=>{const m=window.__quest?.view?.().marker;if(m)go(m.x,m.y+Math.min(m.radius||3,3)*.8)}))
    r.before(s)
    sec('其他',B('重來一個新的驗收角色',()=>__qaReset()),B('離開驗收模式',()=>location.href='/'))
  }
  const t=setInterval(()=>{if(!window.__dbg?.valley&&!window.__ok)return;clearInterval(t);document.head.append(css);document.body.append(btn,box);window.__gameTime?.fix(10);window.__wx?.force('clear');build().catch(e=>{box.textContent='驗收面板載入失敗：'+e.message})},600)
})()
