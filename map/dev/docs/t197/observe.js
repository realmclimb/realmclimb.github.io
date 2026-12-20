// 只在測試頁掛接。以敵人的實際狀態計時，保留受擊前已累計的追擊秒數。
function observe(m, prev, dt, time) {
  const c = m.cb, d = dist(m)
  if (prev !== 'wind' && c.st === 'wind') {
    const gap = time - last
    if (last >= 0) minGap = Math.min(minGap, gap)
    if (d <= shortMove(c.moves).max) {
      if (last >= 0) nearGap = Math.min(nearGap, gap)
      near++
    }
    if (c.cd > 0) early++
    last = time
    winds++
  }
  if (d > shortMove(c.moves).max || c.st !== 'chase' && c.st !== 'stag' ||
      c.returning || Math.hypot(m.X-x,m.Y-y) > .45) {
    x=m.X; y=m.Y; idle=0
  }
  if (c.st !== 'chase' || c.cd>0 || c.returning || d > shortMove(c.moves).max || c.introT>0) return
  idle+=dt
  longest=Math.max(longest,idle)
  if(idle>=4) {
    if(idle-dt<4) {
      stops.push({t:time,x:m.X,y:m.Y,px:P.X,py:P.Y,h:m.head,d,free:mobFree(m.X,m.Y,m),
        path:chaseClear(m,m.X,m.Y,P.X,P.Y),contact:contactClear(m,m.X,m.Y,P.X,P.Y,d),
        move:chooseMove(m,d,P,true),gap:capGap(m,m.X,m.Y),guard:!!c.guard,
        route:c.route?.points.length,job:!!c.route?.job,flank:!!c.route?.flank,
        aim:c.aimKey,failures:c.failures,lock:c.lockT,search:c.searchT})
    }
    stops[stops.length-1].seconds=idle
  }
}
let x=MOBS[0].X,y=MOBS[0].Y,idle=0,longest=0,winds=0,near=0,last=-1,minGap=999,nearGap=999,early=0
const stops=[]
