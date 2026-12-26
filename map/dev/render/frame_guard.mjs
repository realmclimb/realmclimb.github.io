// 標題與載入期量 rAF 的實際節拍。取較快且成群的間距，跳過偶發短幀和漏掉的刷新。
// 不可拿遊戲中的平均 FPS 當螢幕上限，否則在 144 Hz 每兩次才畫一幀會被當成 72 Hz。
export function refreshHz(intervals) {
  const samples = intervals.filter(ms=>ms>=1 && ms<=40).sort((a,b)=>a-b)
  if (samples.length<16) return 0
  const step = samples[Math.floor(samples.length*.2)]
  let n=0, sum=0
  for (const ms of samples) {
    if (Math.abs(ms-step)<=Math.max(.25,step*.035)) {
      sum+=ms
      n++
    }
  }
  if (n<Math.max(12,samples.length*.35)) return 0
  const hz=1000*n/sum
  return Math.abs(hz-Math.round(hz))<.15 ? Math.round(hz) : hz
}

export function startRefresh() {
  const probe={hz:0}
  // 標題就記住位置，涵蓋按下開始前已跨螢幕的情況。
  if (globalThis.window?.screen) probe.display=displayWatch(probe,window)
  const times=new Float64Array(48)
  let last=0, count=0, rounds=0
  function sample(t) {
    if (document.hidden) { last=count=0 }
    else {
      if (last && t>last) times[count++]=t-last
      last=t
      if (count===times.length) {
        probe.hz=Math.max(probe.hz,refreshHz(times))
        count=0
        if (++rounds>=3 && (probe.hz || rounds>=6)) return
      }
    }
    requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
  return probe
}

// 同尺寸、同倍率的螢幕之間也能移窗，不一定有 resize。只在進階檔前景遊玩時
// 每 200 ms 查一次位置。位置是重測的理由，不能單憑慢幀調低螢幕上限。
export function displayWatch(probe, win) {
  const times=new Float64Array(24)
  let x=win.screenX, y=win.screenY
  let left=win.screen.availLeft, top=win.screen.availTop
  let width=win.screen.width, height=win.screen.height
  let elapsed=0, settling=false, sampling=false, count=0, first=0, rounds=0
  let fastest=probe.hz, duration=0, originX=left, originY=top
  let follow=0, passive=false

  function tick(ms) {
    elapsed+=ms
    if (elapsed>=200) {
      elapsed=0
      const s=win.screen
      if (win.screenX!==x || win.screenY!==y || s.availLeft!==left || s.availTop!==top ||
          s.width!==width || s.height!==height) {
        x=win.screenX
        y=win.screenY
        left=s.availLeft
        top=s.availTop
        width=s.width
        height=s.height
        fastest=Math.max(fastest,probe.hz)
        passive=false
        follow=0
        settling=true
        sampling=false
        return true
      }
      if (settling) {
        settling=false
        sampling=true
        first=count=rounds=duration=0
      }
    }
    // 部分系統會在視窗停下後才更換同步來源。若初次量到的仍是原值，
    // 一秒後再驗一次；複驗期間繼續計算慢幀，不能延後真正的降級。
    if (follow>0 && (follow-=ms)<=0) {
      sampling=passive=true
      first=count=rounds=duration=0
    }
    if (!sampling) return settling
    duration+=ms
    if (duration>2100) { sampling=false; return !passive }
    times[count++]=ms
    if (count===times.length) {
      count=0
      const hz=refreshHz(times)
      // 連續兩組相符才採用。若過慢或雜訊太多，恢復原門檻，不讓偵測卡住保護。
      if (hz>=50 && first && Math.abs(hz-first)<first*.015) {
        const next=(hz+first)/2
        const reference=next<probe.hz?probe.hz:fastest
        const multiple=Math.round(reference/next)
        // 同一塊面板每兩次或三次才呈現一幀，仍沿用已證實的較高上限。
        const crossed=left!==originX || top!==originY
        const skipped=multiple>=2 && Math.abs(next*multiple-reference)<reference*.012
        // 可見的螢幕原點改變時接受另一塊低刷新面板（例如 120 → 60）。
        // 回到較快螢幕時若只畫出一半幀率，優先保留已知上限。
        if (!passive && Math.abs(next-probe.hz)<=.01*probe.hz) follow=1000
        if (Math.abs(next-probe.hz)>.01*probe.hz) {
          probe.hz=skipped && (!crossed || next>probe.hz) ? reference : next
        }

        originX=left
        originY=top
        fastest=Math.max(fastest,probe.hz)
        sampling=false
      } else if (++rounds>=4) sampling=false
      first=hz
    }
    return !passive
  }
  function pause() {
    elapsed=200
    if (sampling) settling=true
    sampling=false
  }
  return {tick,pause}
}

// 平穩幀率：高更新率螢幕每幾次刷新送一格。取整數倍才會格格等距，不會忽快忽慢。
// 極限守住每秒六十格以上，其餘守住九十格以上；更新率還沒量到就不限制。
export function divisor(q, hz) {
  if (!(hz>0)) return 1
  return Math.max(1, Math.floor(hz/(q==='extreme'?60:90)+.03))
}

export const goal=(tier,hz)=>hz>0 ? Math.min(tier,hz*.95) : tier

// 每秒判斷是否持續吃緊，每五秒另算最慢 1% 的平均幀時間，口徑同 benchmark.mjs。
// 保留最慢的 64 幀，足以涵蓋每秒 1280 幀。不在動畫迴圈建立陣列或排序整段資料。
export function meter(tier, change, probe={hz:0}) {
  const tail = new Float64Array(64)
  let count, elapsed, n, time, slow, good, retry, probing, aligned, lockedSeconds
  let hz=probe.hz, target=goal(tier,hz)
  // 啟動時全程阻塞的保底。只認高度貼齊的常見低上限，不能覆蓋已量到的高更新率。
  let near60, near75
  function clear() {
    count = elapsed = lockedSeconds = 0
    tail.fill(0)
  }
  function pause() {
    clear()
    near60 = near75 = aligned = n = time = slow = good = 0
  }
  function reset() {
    pause()
    retry = 4
    probing = false
  }
  reset()
  function sample(ms) {
    if (!(ms > 0 && Number.isFinite(ms))) return
    if (hz!==probe.hz) {
      hz=probe.hz
      target=goal(tier,hz)
      pause()
    }
    if (!hz) {
      if (Math.abs(ms*60-1000)<10) near60++
      if (Math.abs(ms*75-1000)<10) near75++
    } else if (Math.abs(ms*hz-1000)<=30) aligned++
    let i = 63
    if (ms > tail[i]) {
      while (i && ms > tail[i-1]) {
        tail[i] = tail[i-1]
        --i
      }
      tail[i] = ms
    }
    count++
    elapsed += ms
    n++
    time += ms
    if (time >= 1000 - 1e-6) {
      const rate=n*1000/time
      if (!hz && ((near60>=n*.98 && Math.abs(rate-60)<.3) || (near75>=n*.98 && Math.abs(rate-75)<.375))) {
        probe.hz=near60>near75?60:75
        pause()
        return
      }
      near60=near75=0
      // 少數掉幀不能被其餘貼齊的幀掩蓋，仍要檢查整秒吞吐與下方的最慢 1%。
      const locked=hz>0 && aligned>=n*.95 && rate>=hz*.97
      if (locked) lockedSeconds++
      slow = !locked && rate < target - 1e-6 ? slow+1 : 0
      aligned = n = time = 0
    }
    if (slow < 5 && elapsed < 5000 - 1e-6) return
    const k = Math.min(64, Math.ceil(count / 100))
    let sum = 0
    for (let j = 0; j < k; j++) sum += tail[j]
    const low = 1000*k/sum
    const fps = 1000*count/elapsed
    // 上限低於回升門檻時，以穩定貼齊代替無法達到的 110%，試升失敗仍退避。
    const capped=hz>0 && hz<target*1.10 && lockedSeconds>=4 && fps>=hz*.98
    const headroom=(fps>=target*1.10-1e-6 || capped) && low>=Math.min(60,hz?hz*.95:60)
    clear()
    if (slow >= 5 || low < 50 - 1e-6) {
      good = slow = aligned = n = time = 0
      if (probing) retry = Math.min(24, retry*2)
      probing = false
      change(1)
    } else {
      if (probing && fps >= target && low >= 50) {
        probing = false
        retry = 4
      }
      good = headroom ? good+1 : 0
      if (good >= retry) {
        probing = change(-1)
        good = slow = aligned = n = time = 0
      }
    }
  }
  return { sample, pause, reset }
}

// 只在切檔或顯示器倍率改變時建表，略過硬體上限造成的相同級距。
// 總像素上限：高倍率或 4K 螢幕本來就夠細，超取樣自動縮小，避免第一格就把顯示記憶體吃光。5K 以上的大畫布連一倍都超過，就用低於一倍的倍率畫再放大。
export function scaleFor(tier, dpr, width, height) {
  const want = Math.min(tier.pr, dpr * (tier.ss || 1))
  if (!tier.budget || !width || !height) return want
  return Math.min(want, Math.sqrt(tier.budget / (width * height)))
}
export function levels(q, tiers, dpr, width = 0, height = 0) {
  const high = tiers.high, base = tiers[q]
  const list = [{ cloud:q, mirror:true, glass:true, glow:q==='extreme', ao:q, leaf:q==='extreme', shadow:base.sm, ratio:scaleFor(base,dpr,width,height) }]
  function add(diff) {
    const last = list.at(-1)
    if (Object.keys(diff).some(key=>last[key]!==diff[key])) list.push({...last,...diff})
  }
  // 超取樣最先退一級，畫面內容不變，只是邊緣稍粗。
  if (base.ss>1) {
    add({ratio:Math.min(list[0].ratio,Math.max(dpr,list[0].ratio-dpr*.25))})
    add({ratio:Math.min(list[0].ratio,dpr)})
  }
  // 接著退這一版新加的重效果：遮蔽取樣、葉片投影。
  if (q==='extreme') add({ao:'ultra'})
  add({leaf:false})
  // 4060 Ti 暴雨 74 fps，先讓極限退至超高的 32 步與較小雲緩衝。
  if (q==='extreme') add({cloud:'ultra'})
  else add({cloud:'high'})
  // 先停石板倒影（每點最多走二十二步），水面倒影留到下一級。
  add({glass:false})
  add({mirror:false})
  add({glow:false})
  if (q==='extreme') {
    add({shadow:Math.min(base.sm,tiers.ultra.sm)})
    add({cloud:'high'})
  }
  add({ao:'high'})
  add({shadow:Math.min(base.sm,high.sm)})
  const floor = Math.min(high.pr,dpr,list.at(-1).ratio)
  for (let r=list.at(-1).ratio; r>floor; r-=.25) add({ratio:Math.max(floor,r-.25)})
  return list
}

export function frameGuard(renderer, sun, tiers, initial, probe) {
  const display = probe.display ?? displayWatch(probe,window)
  const menu = document.getElementById('rcSettings')
  const key = 'rc_frame_guard'
  let enabled = true
  try { enabled = localStorage.getItem(key)!=='0' } catch {}
  const label = document.createElement('label')
  label.className = 'rcRow'
  label.textContent = '自動保護（超高、極限）'
  const check = document.createElement('input')
  check.id = 'rcFrameGuard'
  check.type = 'checkbox'
  check.style.flex = 'none'
  check.checked = enabled
  label.append(check)
  // 平穩幀率：預設開。量到螢幕是高更新率時才有作用，六十與七十五赫茲的螢幕照舊每次都畫。
  const smoothKey = 'rc_frame_pace'
  let smooth = true
  try { smooth = localStorage.getItem(smoothKey)!=='0' } catch {}
  const smoothLabel = document.createElement('label')
  smoothLabel.className = 'rcRow'
  smoothLabel.textContent = '平穩幀率（降低顯示卡負擔）'
  const smoothCheck = document.createElement('input')
  smoothCheck.id = 'rcFramePace'
  smoothCheck.type = 'checkbox'
  smoothCheck.style.flex = 'none'
  smoothCheck.checked = smooth
  smoothLabel.append(smoothCheck)
  document.getElementById('rcGpu').after(label,smoothLabel)

  let q, dpr, plan, clock, index, skip, notified = false
  const share = () => smooth ? divisor(q,probe.hz) : 1
  // 保護要拿「實際打算畫幾格」當上限來比，不能拿螢幕更新率。
  const shown = { get hz() { return probe.hz/share() }, set hz(v) { probe.hz=v } }
  let paced = false, moved = false, seen0 = 0, drawn = 0
  // 每次螢幕刷新都呼叫，回傳這次要不要畫。以時間判斷而不是數次數：顯示卡跟不上、刷新本來就慢時，每次都畫。
  function pace(t, active) {
    const ms = t-seen0
    seen0 = t
    paced = true
    // 換螢幕要重新量更新率：平穩幀率和自動保護任一個開著就要量，不能只靠自動保護（高以下沒有保護計時器）。
    if ((smooth || clock && enabled) && active && !menu.open && ms>0 && display.tick(ms)) moved = true
    const n = share()
    if (n>1 && t-drawn < (n-.5)*1000/probe.hz) return false
    drawn = t
    return true
  }
  const api = { tick, pace, select, fit, current:null, status:()=>({ hz:probe.hz, share:share(), enabled, active:!!clock, level:index, last:!!plan&&step(1)<0 }) }
  // 這一級在目前視窗裡實際的樣子：倍率不超過總像素上限
  // keep＝保護最後一次停在螢幕倍率的幾倍。換螢幕時級距表會變，用它守住，超取樣退掉後不會因為來回換螢幕又長回來。
  // rung＝在同一組效果裡退到第幾級倍率，換到級距較少的螢幕時照樣記著。
  let keep = Infinity, rung = 0
  const seen = k => ({ ...plan[k], ratio:Math.min(plan[k].ratio,keep*dpr,scaleFor(tiers[q],Infinity,innerWidth,innerHeight)) })
  const equal = (a,b) => Object.keys(a).every(k=>a[k]===b[k])
  // 往某方向走到下一個看得出差別的級別；沒有就回傳 -1
  function step(direction) {
    const now = seen(index), held = keep
    // 回升時看級距表本身；降級時守住已經退到的倍率，不可以因為換過螢幕，愈降反而愈清楚。
    if (direction<0) keep = Infinity
    try { for (let k=index+direction; k>=0 && k<plan.length; k+=direction) if (!equal(now,seen(k))) return k } finally { keep = held }
    return -1
  }
  function apply() {
    const state = api.current = seen(index)
    const s = sun.shadow
    if (s.mapSize.x!==state.shadow) {
      s.mapSize.set(state.shadow,state.shadow)
      s.map?.dispose()
      s.map = null
    }
    if (renderer.getPixelRatio()!==state.ratio) renderer.setPixelRatio(state.ratio)
    // 排除重建緩衝那一幀，以免把切換成本當作持續低幀。
    skip = true
  }
  function change(direction) {
    const next = step(direction)
    if (next < 0) {
      // 換過螢幕後可能停在同一級、只有倍率被壓著：有餘裕時先把倍率還回來。
      if (direction>0 || keep*dpr >= plan[index].ratio-1e-9) return false
    } else index = next
    keep = direction>0 ? Math.min(keep,plan[index].ratio/dpr) : plan[index].ratio/dpr
    rung = index-same(plan,index)
    apply()
    if (!notified && direction>0) {
      notified = true
      const tip = document.createElement('div')
      tip.id = 'rcFrameNotice'
      tip.setAttribute('role','status')
      tip.style.cssText = 'position:fixed;right:14px;top:clamp(8px,18vh - 82px,70px);box-sizing:border-box;width:min(314px,46vw);padding:10px 14px;color:#fff3d5;background:#251d19eb;border:1px solid #d6af65;border-radius:6px;pointer-events:none;z-index:85;font:15px/1.6 sans-serif'
      tip.append('畫面較吃力，已自動調整部分效果；',document.createElement('br'),'可在選單改用較低畫質')
      // 右上角是時鐘，提示往左讓開，不蓋住時間。
      const dial = document.getElementById('rcClock')?.getBoundingClientRect?.()
      if (dial?.width) tip.style.right = Math.round(innerWidth-dial.left+12)+'px'
      document.body.append(tip)
      setTimeout(()=>tip.remove(),6000)
    }
    return true
  }
  function select(name) {
    q = name
    dpr = devicePixelRatio
    index = rung = 0
    keep = Infinity
    plan = clock = api.current = null
    if (!tiers[q].plus) {
      document.getElementById('rcFrameNotice')?.remove()
      return
    }
    plan = levels(q,tiers,dpr)
    clock = meter(q==='extreme'?75:100,change,shown)
    apply()
  }
  // 換到不同倍率的螢幕：重建倍率表，但已經停掉的效果不可以打開。找同一組效果、退過同樣幾級倍率的那一級。
  const effects = a => ['cloud','mirror','glass','glow','ao','leaf','shadow'].map(k=>a[k]).join()
  function same(list,at) { const e=effects(list[at]); let k=at; while (k>0 && effects(list[k-1])===e) k--; return k }
  function rescale() {
    const mark = effects(plan[index])
    dpr = devicePixelRatio
    plan = levels(q,tiers,dpr)
    let k = plan.findIndex(a=>effects(a)===mark)
    if (k<0) k = 0
    for (let n=0; n<rung && k+1<plan.length && effects(plan[k+1])===mark; n++) k++
    index = k
    clock.pause()
    apply()
  }
  // 視窗大小變了：退檔進度記在不受視窗影響的表上，這裡只重新夾像素上限；放大再縮回也不會跳回已退掉的倍率。
  function fit() {
    if (!plan) return false
    if (devicePixelRatio!==dpr) rescale()
    else apply()
    return true
  }
  function pause() {
    display.pause()
    clock?.pause()
    skip = true
  }
  function tick(ms,active) {
    if (!clock) return
    if (devicePixelRatio!==dpr) rescale()
    if (!enabled) return
    if (!active || menu.open) { if (!skip) pause(); return }
    const shifting = paced ? moved : display.tick(ms)
    moved = false
    if (shifting) {
      if (!skip) clock.pause()
      skip=true
      return
    }
    if (skip) { skip=false; return }
    clock.sample(ms)
  }
  check.onchange = ()=>{
    enabled = check.checked
    try { localStorage.setItem(key,enabled?'1':'0') } catch {}
    document.getElementById('rcFrameNotice')?.remove()
    select(q)
  }
  smoothCheck.onchange = ()=>{
    smooth = smoothCheck.checked
    try { localStorage.setItem(smoothKey,smooth?'1':'0') } catch {}
    drawn = 0
    clock?.reset()
  }
  document.addEventListener('visibilitychange',pause)
  select(initial)
  return api
}
