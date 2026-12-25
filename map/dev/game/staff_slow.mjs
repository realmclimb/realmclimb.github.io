// 只改自主移動的距離。戰鬥時鐘、轉身、出招位移與外力不乘倍率。
import { fxHit, fxPack, fxRestore, moveMul } from './skill_rules.mjs'

const clock = () => performance.now()/1000
const allowed = m => m?.cb && !m.marsh && !m.boss && !m.cb.boss && m.sp!=='lynx' && m.sp!=='marsh' && m.cb.st!=='dead'
const known = id => id==='iceSpear'||id==='frostBloom'

export const staffSlow = {
  hit(m,id,by,seq){
    if(!allowed(m)||!known(id)||!Number.isSafeInteger(seq)||seq<1)return
    const gen=m.net?.gen||0
    fxHit(m.cb,gen,{id,by,cast:seq,i:0,gen},clock())
  },
  speed(m){
    if(!allowed(m)||!m.cb.skillFx)return 1
    return moveMul(m.cb,clock())
  },
  // d72 已負責逐擊去重。主控只交接兩種效果剩餘時間，不重送出手歷史。
  pack(m){
    if(!allowed(m)||!m.cb.skillFx)return
    const [seq,on]=fxPack(m.cb,clock())
    const rows=on.filter(([id,,left])=>known(id)&&left>0)
    if(rows.length)return [m.net.gen,seq,rows]
  },
  adopt(m,row){
    if(!allowed(m))return
    if(!row){delete m.cb.skillFx;return}
    if(!Array.isArray(row)||row.length!==3||row[0]!==m.net.gen||
      !Number.isSafeInteger(row[1])||row[1]<0||!Array.isArray(row[2])||row[2].length>2)return
    if(!row[2].every(r=>Array.isArray(r)&&r.length===3&&known(r[0])&&
      typeof r[1]==='string'&&r[1].length<=128&&Number.isFinite(r[2])&&r[2]>0))return
    const prev=m.cb.skillFx
    if(prev&&prev.seq>row[1])return
    fxRestore(m.cb,[row[1],row[2],[]],clock())
    // 同一序號的週期快照、網路抖動不能延長效果。
    if(prev?.seq===row[1])for(const [id,e] of Object.entries(m.cb.skillFx.on.slow||{})){
      const old=prev.on.slow?.[id]
      if(old)e.until=Math.min(e.until,old.until)
    }
  }
}
