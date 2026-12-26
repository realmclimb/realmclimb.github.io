import {skillAudio,skillMix,events as soundEvents} from './skill_sound020.mjs'
// v0.20 新技能的施放接線：把規則（skill_rules.mjs）的施放流程接到動作片段、特效、音效與命中。
// 已開放技能見 READY。combat.js 只交出手上有的函式（host），正式版開關沒開就不會載入這個檔。
import { staffSlow } from './staff_slow.mjs'
import {bows,bowTime,archery,remoteArchery} from './skill_bow020.mjs'
import { withStaff } from '../render/fx_staff.mjs'
import * as R from './skill_rules.mjs'
import { createSkill020 as original, SCARS } from '../render/fx_skill020.mjs'

import {layers} from './skill_layers020.mjs'
export {loadLayers} from './skill_layers020.mjs'
function addLayer(fx,T,scene,opts,id){
  const wrap=id==='twWhirl'?layers.withWhirl:id==='twSunder'?layers.withSunder:id==='twFlurry'?layers.withFlurry:id==='gsWave'?layers.withWave:id==='gsLunge'?layers.withLunge:null
  return wrap && !fx.supports(id) ? wrap(fx,T,scene,opts) : fx
}
function createSkill020(T,scene,opts){
  let fx=original(T,scene,opts)
  for(const id of ['twFlurry','gsWave','gsLunge'])fx=addLayer(fx,T,scene,opts,id)
  return withStaff(fx,T,scene,opts)
}
// 原始片段保留 1.45 秒；只在播放器末端複製末格，供混合淡出。
// 0.82 秒落在第 49.2 格。求解檔保留第 50 格給量測插值，播放末尾由 attachClip 補齊。
export function attachCleave(data,src){
  const clips={}
  for(const sex of 'mf'){
    const c=src.clips.GS_CLEAVE[sex],n=1+Math.round(c.dur*src.fps)
    clips[sex]={dur:c.dur,hips:c.hips.slice(0,n*3),rot:c.rot.map(r=>r.slice(0,n*4))}
  }
  return attachClip(data,{...src,clips:{GS_SEVER:clips}},'GS_SEVER')
}
export const attachWave = (data,wave) => attachClip(data,wave,'GS_WAVE')
export function attachClip(data, wave, name) {
  if (wave.fps !== data.fps || wave.parts.join() !== data.parts.join()) throw Error(name+' 骨架版本不合')
  if(wave.motion)(data.motion??={})[name]=wave.motion
  const all = data.clips[name] = {}
  for (const sex of 'mf') {
    const src = wave.clips[name][sex], n = Math.ceil(data.fps * .15)
    const pad = (v,k) => v.concat(...Array(n).fill(v.slice(-k)))
    all[sex] = { ...src, dur:src.dur+n/data.fps, hips:pad(src.hips,3), rot:src.rot.map(r=>pad(r,4)) }
  }
  return data
}
const staff = clip => ({clip,gear:['trial-staff'],root:-.5667,tip:.805})
export function attachLunge(data, lunge) {
  if (lunge.fps !== data.fps || lunge.parts.join() !== data.parts.join()) throw Error('GS_LUNGE 骨架版本不合')
  const all = data.clips.GS_LUNGE = {}
  for (const sex of 'mf') {
    const src = lunge.clips.GS_LUNGE[sex], n = Math.ceil(data.fps * .15)
    const pad = (v,k) => v.concat(...Array(n).fill(v.slice(-k)))
    all[sex] = { ...src, dur:src.dur+n/data.fps, hips:pad(src.hips,3), rot:src.rot.map(r=>pad(r,4)) }
  }
  return data
}
// 動作到齊才登記，未啟用時不佔快捷列。
// 正式動作送達前，用橫掃起手暫代架勢，停住後再揮。原片段不改，反砍對到第 57 格。
const guardReady={clip:'GS_GUARD',gear:['trial-sword'],root:.18,tip:1.4}
// 分包時先登記招式，遠端先放這招才會去要動作包。
export const readyGuard=()=>{READY.gsGuard=guardReady}
export function attachGuard(data,clip){
  if(!clip){
    const GS_GUARD={}
    for(const sex of 'mf'){
      const src=data.clips.GS_SWEEP[sex]
      const pause=(v,k)=>v.slice(0,14*k).concat(...Array(35).fill(v.slice(13*k,14*k)),v.slice(14*k,44*k))
      GS_GUARD[sex]={dur:R.NEW.gsGuard.cast,hips:pause(src.hips,3),rot:src.rot.map(v=>pause(v,4))}
    }
    clip={...data,clips:{GS_GUARD}}
  }
  // 正式片段自己帶著收尾，長度和手臂資料（weapon_tracks）對好了，不能再補停格
  if(clip.clips.GS_GUARD.m.dur>R.NEW.gsGuard.cast+.1)data.clips.GS_GUARD=clip.clips.GS_GUARD
  else attachClip(data,clip,'GS_GUARD')
  readyGuard()
}
export const READY = {
  twWhirl:{clip:'TW_WHIRL',gear:['trial-right','trial-left'],root:.15,tip:.571951,bend:.073873,fade:.035},
  twSunder:{clip:'TW_SUNDER',gear:['trial-right','trial-left'],root:.15,tip:.572,bend:.07387,fade:.04},
  gsSever:{clip:'GS_SEVER',gear:['trial-sword'],root:.18,tip:1.4,fade:.05}, ...bows, iceSpear:staff('ST_ICE'), twBack:{clip:'TW_BACK',gear:['trial-right','trial-left'],root:.15,tip:.63,bend:.085,fade:.035}, gsSky:{clip:"GS_SKY",gear:["trial-sword"],root:.18,tip:1.4}, twFlow: { clip: 'TW_FLOW', gear: ['trial-right', 'trial-left'], root: 0.2, tip: 0.63, bend: 0.085, fade: 0.1 }, chainBolt:staff('ST_CHAIN'), frostBloom:staff('ST_BLOOM'), thunder:staff('ST_THUNDER'), meteor:staff('ST_METEOR'), nova:staff('ST_NOVA'), gsLunge: { clip:'GS_LUNGE', gear:['trial-sword'], root:.18, tip:1.4 }, gsWave: { clip:'GS_WAVE', gear:['trial-sword'], root:.18, tip:1.4 }, twFlurry: { clip: 'TW_FLURRY', gear: ['trial-right','trial-left'], root: .15, tip: .63, bend: .085 }, gsSweep: { clip: 'GS_SWEEP', gear: ['trial-sword'], root: 0.62, tip: 1.4 }, gsCrag: { clip: 'GS_CRAG', gear: ['trial-sword'], root: 0.62, tip: 1.4 }, twCross: { clip: 'TW_CROSS', gear: ['trial-right', 'trial-left'], root: 0.2, tip: 0.63, bend: 0.085 } }
// 音效接點：提示點 → 現有音效事件 [事件, 音量, 音高]。等專用音效做好只改這張表
export const SOUNDS = {
  guardPulse: [['armor',1,.73],['slam',.6,.94]],
  glide: [['dodge', 0.8, 1.18], ['swing', 0.4, 0.8]], flow: [['swing', 1, 1.22], ['swingH', 0.55, 1.2]],
  raise: [['swing', 0.45, 0.72]], swing: [['swingH', 1, 0.82]], impact: [['slam', 1, 0.86], ['fireBoom', 0.62, 0.9]], cut: [['swing', 0.95, 1.12]], sweep: [['swingH', 1, 0.94]], gust: [['swing', 0.6, 0.62]],
}

// 匯出的片段（角色座標）→ 這個身體的片段。骨盆的上一層有自己的縮放與方向，在這裡換算一次
// 僅快取唯讀的局部旋轉，骨盆仍依各自骨架換算。給播放器獨立副本。
const rotations=new WeakMap()
export function clipsOf(T, data, root, hero, sex, only) {
  const bones = {}, out = []
  root.traverse((o) => { if (o.isBone) bones[o.name.replace(/^mixamorig/, '')] = o })
  if (data.parts.some((b) => !bones[b])) return out
  hero.updateMatrixWorld(true)
  const up = new T.Matrix4().copy(hero.matrixWorld).invert().multiply(bones.Hips.parent.matrixWorld), inv = up.clone().invert(), turn = new T.Quaternion(), q = new T.Quaternion(), v = new T.Vector3()
  up.decompose(v, turn, new T.Vector3()); turn.invert()
  for (const [name, all] of Object.entries(data.clips)) {
    if (only && only !== name) continue
    const C = all[sex] || all.m, n = C.hips.length / 3, times = Float32Array.from({ length: n }, (_, i) => i / data.fps), tracks = [], hip = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) v.fromArray(C.hips, 3 * i).multiplyScalar(1e-4).applyMatrix4(inv).toArray(hip, 3 * i)
    tracks.push(new T.VectorKeyframeTrack(bones.Hips.name + '.position', times, hip))
    data.parts.forEach((b, k) => {
      const src=C.rot[k], cached=b!=='Hips' && rotations.get(src)
      if(cached){
        tracks.push(new T.QuaternionKeyframeTrack(bones[b].name + '.quaternion', times, cached.slice()))
        return
      }
      const a = new Float32Array(src.length)
      for(let j=0;j<a.length;j++)a[j]=C.rot[k][j]*1e-4
      for (let i = 0; i < n; i++) { q.fromArray(a, 4 * i).normalize(); if (b === 'Hips') q.premultiply(turn); q.toArray(a, 4 * i) }
      if(b!=='Hips')rotations.set(src,a.slice())
      tracks.push(new T.QuaternionKeyframeTrack(bones[b].name + '.quaternion', times, a))
    })
    const clip = new T.AnimationClip(name, C.dur, tracks)
    if(name==='TW_FLOW') clip.soles=C.soles
    out.push(clip)
  }
  return out
}

/* host：
   T、scene、hero()、root()、sex()、mixer()、acts() 片段表｜P 位置與面向、CB 戰鬥狀態、D() 派生值
   hand() 手上的武器代號｜tier(id) 已學階級（0＝沒學）｜aim(公尺) 自動瞄準後的面向｜enemies() 打得到的｜hit(m, 傷害, 招式資料, 這一擊, 晚點播) 結算；最後一個有給時，火花與亮邊交給它，等劍掃到再播
   stamp(m) 這隻野獸現在的身分（換一隻、被移除就不同），晚點播的效果用來確認對象還在
   can() 現在能不能動作｜draw(id) 刀還沒拔出來就先拔（回 true＝等拔好再放）｜cooldown(秒)｜hold(片段, 秒)｜done() 收招｜say(字) 頭上跳字｜name(招名)
   shake、stop、sfx、rocks、light、height、camera、grade() 畫質 0～4：特效用，見 fx_skill020.mjs */
// 兩招用到的模型（map/m）。加新模型時一起加在這裡，測試會查本分支的清單裡有沒有
export const MODELS = ['RK1', 'RK2', 'RK3']
// 所有玩家的特效一起算：畫面上最多四段倒伏的草，剛劈開的優先
export const scarsOf = (from) => { const L = []; for (const f of from) for (const q of f() || []) if (q.k > 0) L.push(q); return L.sort((a, b) => a.t - b.t).slice(0, SCARS) }
// 把一位玩家的草痕掛進名單，回傳「拿掉」的函式：玩家離線時先呼叫它，再 fx.dispose()
export const joinScars = (from, get) => { from.push(get); return () => { const i = from.indexOf(get); if (i >= 0) from.splice(i, 1) } }
function rollEntry(c, action) {
  if (c.id !== 'twFlow' || !action) return
  action.timeScale = 0
  c.fade = Math.min(.15, c.time.at)
  c.entry = c.fade / c.time.k
}
export function createCaster(host, data) {
  const { T, P, CB } = host
  const mix=host.recording && skillMix(host.recording)
  const audio=mix && skillAudio(mix.play,host.shareSound)
  const sound = audio ? undefined : (k, vol = 1, rate = 1) => { for (const [ev, v, r] of SOUNDS[k] || []) host.sfx(ev, v * vol, r * rate) }
  let grade = 1
  let localOptions
  const make = (create) => create(T, host.scene, localOptions={ wardInvalid:()=>host.hand()!=='gs'||CB.hp<=0||CB.dead, wardSolid:host.wardSolid, height: host.height, rocks: host.rocks, light: host.light, night: host.night, body: () => host.root(), tier: (grade = host.grade()), camera: host.camera, sound, shake: host.shake })
  let fx = make(createSkill020)
  let warm = '', serial = 0, live = null, gear = [], owner = null, gdt = 0
  // 只記實際派發的火花，包含中斷當格補播，略過死亡或換代取消的項目。
  let out = null, flying = null
  let rig, currentBow, pending=[]
  // 前一招的飛行物可能在下一招才命中，回送給當初出手的畫質批次。
  const shotFX=new WeakMap(), tails=[]
  function refresh(){
    if(host.grade()===grade)return
    if(fx.live)tails.push(fx)
    else fx.dispose()
    fx=make(createSkill020)
    warm=''
  }
  const point=()=>[P.X,host.hero().position.y,P.Y]
  // 本機與遠端共用同一隻怪的倒數，施放者收刀不會移除仍有效的記號。
  let armor
  function contact(m, grade, id, rear=false) {
    if(rear && live?.id==='twBack'){fx.backHit(live,m);grade|=4}
    if(flying && bows[flying.id]){
      const {hit,batch}=flying, i=flying.id==='bowRain'?flying.i-1:hit.i
      const y=flying.id==='bowRain'?(m.g?.position.y??host.hero().position.y)+.75:
        (m.g?.position.y??m.y??host.hero().position.y)+(m.cb.h||.6)
      shotFX.get(flying)?.hit(hit.cast,[m.X,y,m.Y],{shot:i,elite:staffSlow.elite(m),...(flying.id==='bowBind'?{target:m}:flying.id==='bowTriple'?{dir:flying.dir}:{})})
      if(batch?.rows && m.net && batch.rows.length<16){
        const {time,S}=batch.c
        const when=time.at+(S.delay||0)+(flying.d||0)/(S.shape.speed||1)+(i||0)*time.gap
        batch.rows.push([m.net.id,m.net.gen,grade,Math.round(when*1000),i||0])
      }
      return
    }
    const targetFX=shotFX.get(flying)??fx
    if(id==="gsWave")targetFX.waveContact?.(m)
    if(id) targetFX.staffContact?.(id,m)
    const batch = flying ? flying.batch : out
    if (batch?.rows && m.net && batch.rows.length < 16)
      batch.rows.push([m.net.id, m.net.gen, grade, Math.round((flying ? batch.c.time.at + (batch.c.S.delay || 0) + (flying.d || 0) / (batch.c.S.shape.speed || 1) : batch.c.t) * 1000)])
  }
  function flush() {
    if (!out) return
    const { c, rows } = out
    if(bows[c.id]){
      if(!live){
        // 連射中斷沿用中斷事件，附已離弦數；飛行中的箭仍照常回報命中。
        if(out.cut&&(!out.fired||out.fired<c.S.n))host.visual(c.id,c.cast,2,out.fired||0)
        out.closed=true
        sendArrows(out)
        out=null
      }
      return
    }
    if (rows && !queue.length && (!live || c.hits >= c.S.n)) {
      if (rows.length) host.visual(c.id, c.cast, 1, rows)
      out.rows = null
    }
    if (!live) {
      if (out.cut && !(c.id==='chainBolt' && c.hits)) host.visual(c.id, c.cast, 2, 0)
      out = null
    }
  }
  function sendArrows(batch){
    if(batch?.closed && batch.rows.length && !W.shots.some(q=>q.batch===batch)){
      host.visual(batch.c.id,batch.c.cast,1,batch.rows)
      batch.rows=[]
    }
  }
  const W = {
    me: { get X() { return P.X }, set X(v) { P.X = v }, get Y() { return P.Y }, set Y(v) { P.Y = v }, get head() { return P.head }, set head(v) { P.head = v } },
    place:(x,y)=>host.place?.(x,y)||false,
    shots: [], zones: [], enemies: () => host.enemies(), hit: (m, h) => { if (!flying && live && CB.cast?.r20===live) CB.cast.t = live.t; land(m, h) }, move:(ds,dir,pass)=>host.move?.(ds,dir,pass),
    cue(name, c, d) {
      if(name==='chain')c.hasChain=true
      if(name!=='blink')audio?.(name,c,d)
      if(name==='blink'){
        if(P.X===d[0] && P.Y===d[1])return
        audio?.(name,c,d)
        d={x:P.X,y:P.Y}
        if(out)host.visual(c.id,c.cast,3,[Math.round(P.X*100),Math.round(P.Y*100)])
      }
      if(name==='shot'||name==='mark')shotFX.set(d,bows[c.id]?rig.fx:fx)
      if(bows[c.id]){
        if(name==='shot'||name==='mark'){
          d.first=Math.max(0,c.t-c.time.at-(d.hit?.i||0)*c.time.gap)
          d.batch=out
          if(out){
            out.fired=(d.hit?.i??0)+1
            if(c.S.move||name==='mark')host.visual(c.id,c.cast,3,[Math.round(d.x*100),Math.round(d.y*100)])
            if(c.S.hold)host.visual(c.id,c.cast,3,Math.round(Math.min(c.held,3)*1000))
          }
          pending.push({name,c,d})
          if(name==='mark')out=null
        }
        return
      }
      if (name === 'mark') {
        // 第一格只吃出手之後的餘時。落點固定後不再送中斷，事件仍至多三筆。
        d.first = Math.max(0,c.t-c.time.at)
        d.batch = out
        if(out)host.visual(c.id,c.cast,3,[Math.round(d.x*100),Math.round(d.y*100)])
        out = null
      }
      if (name === 'shot') {
        d.first = Math.max(0,c.t-c.time.at)
        d.batch = out
        out = null // 劍氣可晚於收招命中，收據跟著飛行物
      }
      fx.cue(name, c, d, host.hero().position, host.hero().rotation.y); if (name === 'swing') host.stop(c.id === 'gsCrag' ? 0.07 : 0) },
  }
  // 規則格固定命中名單和倍率。扣血、反應與特效只在劍尖到達或該跳落下時一起執行。
  const queue = [], turn = x => (x % (2*Math.PI) + 2*Math.PI) % (2*Math.PI)
  let blade = null, spun = 0, since = -1
  const known = m => host.stamp ? host.stamp(m) : host.enemies().includes(m)
  function land(m, h) {
    const damage = h.x * R.UNIT * R.tierK(h.tier) * (h.id==='twBack'&&h.back?1+R.NEW.twBack.back:1)
    if (h.id !== 'gsSweep' && h.id !== 'chainBolt') return host.hit(m, damage, R.NEW[h.id], h, null)
    if (!queue.length) { spun = 0; since = -1 }
    const q = { m, h, damage, root:host.root(), id:known(m) }
    if (h.id === 'chainBolt') {
      h.jump = queue.length
      q.after = h.jump * .05
      queue.push(q)
    } else {
      q.rel = turn(Math.atan2(m.X-P.X, P.Y-m.Y) - (blade ?? host.hero().rotation.y))
      if (q.rel > 3.6) q.rel -= 2*Math.PI // 判定前已經掃過，最早在判定當格結算
      queue.push(q)
      queue.sort((a,b) => a.rel-b.rel)
    }
  }
  function playHits(dt, tip) {
    if (tip) {
      const p = host.hero().position, az = Math.atan2(tip.x-p.x, tip.z-p.z)
      if (blade !== null && queue.length) {
        const d = turn(az-blade)
        if (d < 4) spun += d
      }
      blade = az
    } else blade = null
    if (!queue.length) return
    since = since < 0 ? 0 : since + dt
    while (queue.length) {
      const q = queue[0], {m,h} = q
      if (!q.id || q.root !== host.root() || known(m) !== q.id || m.cb.st === 'dead' || m.cb.hp <= 0) {
        queue.shift()
        continue
      }
      // 已出手才有名單。中斷、收招或武器消失時，補齊尚未落下的有效命中。
      if (live && (q.after != null ? since + 1e-6 < q.after : tip && spun + 1e-6 < q.rel)) break
      queue.shift()
      // 保留戰鬥端的橫掃斬光與接觸聲，但不再把回饋分派到另一格。
      host.hit(m, q.damage, R.NEW[h.id], h, emit => { if (!fx.gone) emit() })
    }
  }
  const ready = (id) => !!READY[id]
  function clip(id) {
    const acts = host.acts(), name = READY[id].clip
    // 剛進場就換武器時，那把的動作包還在下載：先當作沒準備好，每格再看一次，不可以丟例外停掉主迴圈
    if (!acts[name] && !(data.parts && data.clips?.[name])) return ''
    if (!acts[name]) for (const c of clipsOf(T, data, host.root(), host.hero(), host.sex(),name)) { const a = host.mixer().clipAction(c); a.setLoop(T.LoopOnce); a.clampWhenFinished = true; acts[c.name] = a }
    return acts[name] ? name : ''
  }
  function cast(id) {
    const S = R.NEW[id], tier = host.tier(id)
    if (!host.can() || CB.cast) return false
    if (!tier) return host.say('尚未學會'), false
    const need = R.lacks(id, host.hand()); if (need) return host.say(need), false
    if ((CB.skCd[id] || 0) > 0) return host.say('冷卻中'), false
    if (CB.gcd > 0) return false
    if (CB.mp < S.mp) return host.say('魔力不足'), false
    if (host.draw(id)) return true
    if(!data.clips[READY[id].clip]){data.request?.(S.wp).catch(()=>{});return false}
    const name = clip(id); if (!name) return false
    if(!bows[id])refresh()
    fx=addLayer(fx,T,host.scene,localOptions,id)
    const rolling=CB.dodge?.kind==="roll"
    Object.assign(CB, { atk: null, dodge: null, charge: null, guard: false, queued: null, visYaw: 0, hop: 0 })
    P.head = host.aim(S.blink?.range || S.shape.len || S.shape.range || S.shape.dist || 5.5); CB.mp -= S.mp; CB.skCd[id] = host.cooldown(R.cdOf(id, tier),id); CB.gcd = R.GCD; CB.engagedT = 6
    const c = (live = R.startCast(id, { tier, d: host.D(), me: W.me, target: CB.target, cast: ++serial }))
    CB.cast = { id, S: { cast: c.time.cast, at: c.time.at, clip: name, fb: name }, T: tier, t: 0, x0: P.X, y0: P.Y, dir: P.head, hitN: 0, done: false, r20: c }
    audio?.("cast",c)
    if(rolling)rollEntry(c,host.acts().Dodge_Forward)
    gear = []; host.root().traverse((o) => { const i = READY[id].gear.indexOf(o.name); if (i >= 0) gear[i] = o })
    const speed=Math.round(c.time.k*1000)
    const preview=id==='gsSky' && c.target?.cb?.hp>0 && Math.hypot(c.target.X-P.X,c.target.Y-P.Y)<=S.shape.dist+(c.target.cb.body??.6)
    out = host.visual?.(id,c.cast,0,preview?[speed,Math.round(c.target.X*100),Math.round(c.target.Y*100)]:speed) ? { c, rows: [] } : null
    if(bows[id]){
      rig??=archery(host)
      rig.prepare()
      currentBow=c
      rig.fx.start(id,c.cast,point())
    }
    owner = host.root(); host.name(S.name); host.hold(name,c.entry||0,c.fade||READY[id].fade); return true
  }
  // 戰鬥那一步：推進規則、把片段停在該播的秒數
  function advanceShots(dt) {
    for(let j=W.zones.length-1;j>=0;j--){
      const z=W.zones[j]
      flying=z
      let pending
      try { pending=R.stepZone(z,z.first ?? dt,W) } finally { flying=null }
      z.first=null
      if(pending)continue
      W.zones.splice(j,1)
      if(z.batch?.rows.length)host.visual(z.id,z.hit.cast,1,z.batch.rows)
    }
    for (let j=W.shots.length-1;j>=0;j--) {
      const q=W.shots[j]
      flying=q
      try { R.stepShot(q,q.first ?? dt,W) } finally { flying=null }
      q.first=null
      if (!q.over) continue
      W.shots.splice(j,1)
      if(bows[q.id])sendArrows(q.batch)
      else if (q.batch?.rows.length) host.visual(q.id,q.hit.cast,1,q.batch.rows)
    }
  }
  function step(dt) {
    const Q = CB.cast, c = Q.r20
    if (R.lacks(c.id, host.hand())) { CB.cast = null; host.done(); return { lock: false, anim: true } } // 施放中換了武器：這一招就斷，late() 會收掉還沒揮出去的光
    const before=c.hits
    R.stepCast(c, dt, W)
    if(c.id==='chainBolt'&&c.hits>before&&!c.hasChain)audio?.('miss',c)
    if(c.id==='gsSky')Q.t=c.t; advanceShots(0); Q.t = c.t; if (!c.over) host.hold(Q.S.clip,bows[c.id]?bowTime(c):Math.max(c.entry||0,R.clipTime(c)),c.fade||READY[c.id].fade)
    if(c.id==='twWhirl'){
      // 動作檔原地轉四圈，升降走既有的角色高度（連線封包也帶 CB.hop）。
      const [up,down]=c.S.air, u=(R.clipTime(c)-up)/(down-up)
      CB.hop=R.flying(c) ? 3.6*u*(1-u) : 0
    }
    if (c.over) { CB.cast = null; live = null; host.done() }
    return { lock: true, anim: true }
  }
  // 畫面那一步：武器已經跟著手擺好之後才取樣，刀光才會貼在刀上
  const a = new T.Vector3(), b = new T.Vector3(), blades = [{ root: new T.Vector3(), tip: new T.Vector3() }, { root: new T.Vector3(), tip: new T.Vector3() }]
  // 正式客戶端先更新骨架，再在 cbUpdate 內推進飛箭。取姿勢仍在 late，
  // 飛箭筆觸則等當格 stepShot 和命中收據完成，一格只畫一次。
  let drawAfterShots=false, bowPose=null, iceDt=null
  function drawBow(){
    rig.fx.update(gdt,bowPose)
    rig.drain(gdt)
    drawAfterShots=false
    bowPose=null
  }
  function late(beforeShots) {
    if(host.grade()>=3&&layers.sunderMarks&&typeof document!=='undefined'){
      for(const m of host.mobs?.()??host.enemies()){
        if(!m?.cb?.skillFx?.on.sunder)continue
        const left=staffSlow.left(m.cb)
        if(left>0){
          armor??=layers.sunderMarks(T,host.scene,host.camera,host.stamp)
          armor.hit(m,left,0)
        }
      }
    }
    if(armor&&(host.grade()<3||!armor.update(0,staffSlow.left))){armor.dispose();armor=null}
    if(grade!==host.grade()){fx.clearSunder?.();fx.clearWhirl?.()}
    if(live?.id==='twWhirl' && (CB.cast?.r20!==live || owner!==host.root()))CB.hop=0
    if (live && (CB.cast?.r20 !== live || owner !== host.root())) { if (out) out.cut = true; audio?.('cancel',live); R.interrupt(live); if(!bows[live.id])fx.interrupt();else if(!live.hits)rig.fx.interrupt(live.cast); live = null }
    if(rig){
      const c=currentBow
      if(c&&owner!==host.root()){rig.dispose();rig=null;currentBow=null;pending=[]}
      else {
        const pose=c&&rig.pose(host.root(),point(),data.motion[READY[c.id].clip],bowTime(c),gdt)
        for(const e of pending)rig.fx[e.name](e.c.cast,e.d,pose,e.c.target)
        pending.length=0
        if(c&&c!==live){rig.hide();currentBow=null}
        bowPose=currentBow?pose:null
        drawAfterShots=beforeShots && W.shots.some(q=>bows[q.id])
        if(!drawAfterShots)drawBow()
      }
    }
    for(let i=tails.length-1;i>=0;i--){
      const old=tails[i]
      old.update(gdt,blades,host.hero().position,host.hero().rotation.y)
      if(!old.live){old.dispose();tails.splice(i,1)}
    }
    if (!live && !fx.live) refresh() // 畫質變了：沒在放招時就換好。等到施放才換，石塊會來不及載
    const hand = host.hand()
    // 每格最多預備一招，仍允許在模型剛出現的當格直接施放。
    if (!live && host.root() && host.acts()) {
      const next=Object.keys(READY).find(id=>R.NEW[id].wp===hand&&!host.acts()[READY[id].clip])
      if(next)clip(next)
    }
    if(hand==='tw' && layers.withFlurry){fx=addLayer(fx,T,host.scene,localOptions,'twFlurry');fx.primeBack()}
    if(hand==='gs' && layers.withWave)for(const id of ['gsWave','gsLunge'])fx=addLayer(fx,T,host.scene,localOptions,id)
    if(!live && hand==='st' && layers.lavaRock && warm!=='st'){warm=hand;fx.primeStaff()}
    if (hand !== warm && (hand === 'gs' || (hand === 'tw' && !warm))) { warm = hand; fx.warm(hand === 'gs') } // 先拿雙刀、後來才換雙手劍，石塊也要補載
    if (!fx.live) { if (queue.length || blade !== null) playHits(gdt, null); return }
    const G = live && READY[live.id]
    if(live?.id==='twSunder' && (!gear[0]?.parent || !gear[1]?.parent))fx.clearSunder?.()
    if(live?.id==='twWhirl' && (!gear[0]?.parent || !gear[1]?.parent))fx.clearWhirl?.()
    gear.forEach((o, i) => { if (!G || !o?.parent) return; o.updateWorldMatrix(true, false); const x = G.bend ? (i ? -G.bend : G.bend) : 0; a.set(0, 0, G.root).applyMatrix4(o.matrixWorld); blades[i].root.copy(a); blades[i].tip.copy(b.set(x, 0, G.tip).applyMatrix4(o.matrixWorld)) })
    playHits(gdt, live?.id === 'gsSweep' && gear[0]?.parent ? blades[0].tip : null); // 與弓箭相同，正式客戶端的飛行格要等 stepShot 結算後才繪製。
    if(beforeShots && W.shots.some(q=>q.id==='iceSpear'))iceDt=gdt
    else fx.update(gdt, blades, host.hero().position, host.hero().rotation.y)
    gdt=0
  }
  // 接在 hurtHero 成功擋下時。呼叫端傳入減傷後傷害及同一擊的識別碼。
  function guardHit(dmg,fromAngle,event){
    const c=live
    if(!c||c.id!=='gsGuard'||CB.cast?.r20!==c)return false
    const repeat=event!=null&&c.blocked.has(event)
    if(!R.guardHit(c,dmg,fromAngle,P.head,event))return false
    if(!repeat){
      const n=c.blocks=Math.min(255,(c.blocks||0)+1)
      if(!c.t)W.cue('start',c)
      const angle=Math.round(Math.atan2(Math.sin(P.head-fromAngle),Math.cos(P.head-fromAngle))*1000)
      const pulse=angle?[n,angle]:n
      audio?.('block',c)
      fx.cue('guardPulse',c,pulse,host.hero().position,host.hero().rotation.y)
      if(out)host.visual(c.id,c.cast,4,pulse)
    }
    return true
  }
  return { guardHit, audio, mix, slow:staffSlow, ready, cast, step, evades:move=>!!live&&R.evades(live,move??{}), release(){if(live?.S.hold)R.release(live)}, get bow(){return rig}, late(beforeShots=false) { late(beforeShots); flush() }, clip, contact,
    receive: receiver(host, data, undefined, mix), get fx() { return fx },
    refit(create) { fx.dispose(); fx = make(create) }, // 特效工作台換新版本用
    tick(dt) { gdt = dt; advanceShots(dt); if(drawAfterShots)drawBow()
      if(iceDt!==null){fx.update(iceDt,blades,host.hero().position,host.hero().rotation.y);iceDt=null}
    }, get live() { return live } }
}

// 遠端只取動作時間與刀光，不呼叫規則的 stepCast。位置、面向、武器沿用角色插值。
const uint = (x, max) => Number.isSafeInteger(x) && x >= 0 && x <= max
export function receiver(host, data, now = () => performance.now(), mix) {
  const { T } = host
  const bowClips=new WeakMap(),actionsByMixer=new WeakMap()
  // 資源歸角色持有；不共用發射位置、時間或命中資料。
  function prepare(r) {
    const tier=host.grade()
    let pool=r.skillPool
    if(pool && pool.root===r.root && pool.mix===r.mix && pool.tier===tier)return pool
    pool?.dispose()
    // 新進視野就收到施放時，只掛本招的額外特效。基底和法杖批次仍由每個角色各自持有。
    const opts={wardSolid:host.wardSolid,height:host.height,camera:host.camera,light:host.light,night:host.night,body:()=>r.root,tier,who:r.peer}
    let fx=withStaff(original(T,host.scene,opts),T,host.scene,opts)
    function ensure(id){
      return fx=addLayer(fx,T,host.scene,opts,id)
    }
    // r128 沒有為共用骨頭的後續軌道增加 referenceCount。逐招 uncacheAction
    // 會連正在播的普通動作一起拆掉。每個 mixer 每招只建一次，與骨架一起回收。
    let actions=actionsByMixer.get(r.mix)
    if(!actions)actionsByMixer.set(r.mix,actions=new Map())
    return r.skillPool={
      root:r.root,mix:r.mix,tier,get fx(){return fx},ensure,
      action(name){
        if(!actions.has(name)){
          const [clip]=clipsOf(T,data,r.root,r.g,r.sex,name)
          if(clip)actions.set(name,r.mix.clipAction(clip))
        }
        return actions.get(name)
      },
      // 姿勢封包可能比起手事件先到。讓一般播放路徑直接使用同一個骨架動作。
      sampledAction(name){
        if (name==='TW_WHIRL'||name==='TW_CROSS'||name==='TW_FLURRY') return this.action(name)
      },
      pending(){return Object.keys(READY).find(id=>R.NEW[id].wp===r.armIn&&!actions.has(READY[id].clip))},
      dispose(){fx.dispose();for(const a of actions.values())a.stop();if(r.skillPool===this)r.skillPool=null}
    }
  }
  const loading=new WeakMap()
  function receive(r, e, mobs) {
    if (!r?.mix || !r.root || e.length !== 6) return
    let [, , id, serial, phase, arg] = e
    if (typeof id !== 'string' || !Object.hasOwn(READY, id) || !uint(serial, 1e9) || !serial) return
    const at = now(), old = r.show20
    if (phase !== 0) {
      const q=loading.get(r)
      if(q && q.serial===serial && q.id===id && q.more.length<(id==='gsGuard'?12:3))q.more.push([phase,arg,at])
      if (old?.serial === serial && old.id === id) old.read(phase, arg, at)
      return
    }
    const S = R.NEW[id], G = READY[id]
    let preview
    if(id==='gsSky'&&Array.isArray(arg)){
      if(arg.length!==3||!arg.every(Number.isSafeInteger))return
      const X=arg[1]/100,Y=arg[2]/100
      if(Math.hypot(X-r.x,Y-r.y)>S.shape.dist+3)return
      preview={X,Y,cb:{hp:1}}
      arg=arg[0]
    }
    if (serial <= (r.lastCast20 || 0) || at < r.nextCast20 || !uint(arg, 2000) || arg < 250 || r.armIn !== S.wp) return
    if(mix&&['bowTriple','gsGuard','twFlurry','chainBolt'].includes(id))
      globalThis.RC_AUDIO?.prepare?.(...new Set([...Object.values(soundEvents[id]).flat(),'beastHit','block/weapon']))
    r.nextCast20 = at + 750 // 共用冷卻一秒，留給網路抖動
    r.lastCast20 = serial
    loading.delete(r)
    if(!data.clips[G.clip] && data.request){
      const q={serial,id,more:[],root:r.root}
      loading.set(r,q)
      data.request(S.wp).then(()=>{
        if(loading.get(r)!==q || !r.mix || !r.root || r.root!==q.root || r.armIn!==S.wp || r.lastCast20!==serial || now()-at>750)return
        if(!data.clips[G.clip] || q.more.some(([phase,x])=>phase===2&&x===0))return
        startRemote(r,id,G,S,serial,at,preview,arg,mobs)
        if(r.show20?.serial===serial)for(const args of q.more)r.show20.read(...args)
      }).catch(e=>console.warn('遠端技能準備失敗',e)).finally(()=>{if(loading.get(r)===q)loading.delete(r)})
      return
    }
    startRemote(r,id,G,S,serial,at,preview,arg,mobs)
  }
  function startRemote(r,id,G,S,serial,at,preview,arg,mobs){
    const old=r.show20
    const sound=beat=>mix?.sync(r,serial,beat,host.P)
    if(bows[id]){
      let cache=bowClips.get(r.root)
      if(!cache)bowClips.set(r.root,cache=new Map())
      if(!cache.has(G.clip))cache.set(G.clip,clipsOf(T,data,r.root,r.g,r.sex,G.clip)[0])
      const clip=cache.get(G.clip)
      if(clip)r.show20=remoteArchery(host,r,clip,data.motion[G.clip],serial,id,at,arg/1000,mobs,old,sound)
      return
    }
    if(old?.rig)old.dispose()
    old?.retire?.()
    const pool=prepare(r),fx=pool.ensure(id),act=pool.action(G.clip)
    // 舊版每次遠端起手都建立獨立亂數序列。本機仍連續取樣。
    fx.restartRandom()
    if(pool.warmed && pool.warmed<=4){fx.reset();pool.warmed=0}
    if(!act)return
    const clip=act.getClip(),time=R.timing(id,{atkSpeed:1000/arg,castMul:arg/1000})
    const c={id,S,time,t:0,over:false}
    const blades = G.gear.map(() => ({ root: new T.Vector3(), tip: new T.Vector3() }))
    let pulses=0,shown=0,nextBlock=0
    const blocks=id==='gsGuard'?new Map():null
    let full = false, started = false, cut = false, swings = 0, rows = null, index = 0, gap = 0
    const chain=S.shape.t==="chain"
    if(preview)c.target=preview
    let mark=null, marked=false
    const expiry=Math.max(time.cast,time.at+(S.delay||0)+(S.shape.t==='shot'?S.shape.range/S.shape.speed:0))
    const near = m => m?.g && Math.hypot(m.X-r.x, m.Y-r.y) <= (chain ? S.shape.range+S.shape.jumps*S.shape.hop+8 : id === 'gsLunge' ? S.move.dist+S.shape.w+2 : id === 'gsWave' ? S.shape.range+S.shape.w+2 : id === 'gsCrag'||id==='twFlow' ? 7 : S.wp==='st' ? (S.shape.range||S.shape.dist||0)+(S.shape.r||0)+2 : 5)
    const track = ['twFlurry','twWhirl','twCross'].includes(id) ? G.clip : null
    let sampled = false
    r.show20 = {
      id, serial, fx, track, posing: false,
      covers: m => near(m) && (rows ? rows.some(q => q[0] === m.net.id && q[1] === m.net.gen) : !c.over),
      read(phase, value, stamp) {
        if (cut || stamp - at > expiry * 1000 + 500) return
        if(phase===4 && blocks){
          const pair=Array.isArray(value),n=pair?value[0]:value
          if(!uint(n,255)||n<=shown||blocks.has(n))return
          if(pair&&(value.length!==2||!Number.isInteger(value[1])||Math.abs(value[1])>1250))return
          pulses=Math.max(pulses,n)
          blocks.set(n,value)
          return
        }
        if(phase===3 && !mark && id==='twBack'){
          if(!Array.isArray(value)||value.length!==2||!value.every(Number.isSafeInteger))return
          const x=value[0]/100,y=value[1]/100
          if(Math.hypot(x-r.x,y-r.y)<=S.blink.range+8)mark={x,y}
          return
        }
        if(phase===3 && !mark && S.shape.t==='spot'){
          if(!Array.isArray(value)||value.length!==2||!value.every(Number.isSafeInteger))return
          const x=value[0]/100,y=value[1]/100
          if(!(Math.hypot(x-r.x,y-r.y)<=S.shape.dist+2))return
          mark={x,y}
          return
        }
        if (phase === 2 && (!mark||id==='twBack') && value === 0) { cut = true; fx.interrupt(); return }
        if (phase !== 1 || rows || !Array.isArray(value) || !value.length || value.length > 16) return
        if(chain && value.length>S.shape.jumps+1)return
        const counts = new Map()
        let last = Math.floor((time.at+(S.delay||0)) * 1000) - 2
        for (const q of value) {
          if (!Array.isArray(q) || q.length !== 4) return
          const [n, gen, grade, ms] = q
          if (!uint(n, 199) || !uint(gen, 1e9) || !uint(grade, id==='twBack'?7:3) || !uint(ms, expiry * 1000 + 120) || ms < last) return
          counts.set(n, (counts.get(n) || 0) + 1)
          if (counts.get(n) > S.n) return
          last = ms
        }
        rows = value
      },
      pose(rt) {
        let t = (rt - at) / 1000
        this.released = false
        if (cut || t > (S.slow ? expiry + S.slow.dur : time.cast + 1.6) || r.armIn !== S.wp || r.anim.n === 'Death_A') return false
        if (t < 0) return true
        // 起手訊息與姿勢樣本可能先後互換。收到同一招後跟隨 scrub 的片段秒數，
        // 保留停格；直到換片才交回一般動畫，以免舊姿勢在收招後再次接管。
        if (track && !c.over) {
          const a = r.anim
          if (a.n === track && a.ts === 0) {
            sampled = true
            const seconds = a.drawAt === rt ? a.shown : a.t
            t = Math.max(c.t, Math.min(time.cast - 1e-6, seconds * time.k))
          } else if (sampled) t = time.cast
        }
        c.t = t
        if (!started) {
          if (t >= time.cast) return false
          started = this.posing = true
          if (/^(Dodge_Forward|MH_ROLL)$/.test(r.cur?.getClip?.().name)) rollEntry(c,r.cur)
          if (!sampled || r.cur !== act) {
            r.cur?.fadeOut(c.fade || G.fade || .05)
            act.reset().setLoop(T.LoopOnce, 1).fadeIn(c.fade||G.fade||.05).play()
          }
          act.timeScale = 0
          r.cur = act
          fx.cue('start', c, null, r.g.position, r.f)
          if(blocks)sound('raise')
        }
        if(pulses>shown && t<time.at && t>=nextBlock){
          for(const n of [...blocks.keys()].sort((a,b)=>a-b)){
            fx.cue('guardPulse',c,blocks.get(n),r.g.position,r.f)
            sound('block'+n)
            shown=n
            blocks.delete(n)
            // 同包的連擋分開畫，保留金屬聲的最短間隔。
            if(mix){nextBlock=t+.06;break}
          }
        }
        if(id!=='twBack' && mark && !marked && t>=time.at){
          marked=true
          fx.cue('mark',c,mark,r.g.position,r.f)
        }
        if(id==='twBack' && mark && !marked && t>=S.blink.at*time.k && t<time.at){
          marked=true
          fx.cue('blink',c,mark,r.g.position,r.f)
        }
        if (this.posing) {
          act.time = Math.min(clip.duration, Math.max(c.entry||0,R.clipTime(c)))
          if (S.charge && !full && t>=S.charge) {
            full=true
            fx.cue('full',c,null,r.g.position,r.f)
          }
          if (S.shape.t==='shot' && !swings && t>=time.at) fx.cue('shot',c,null,r.g.position,r.f)
          while (swings < S.n && t >= time.at + time.gap * swings){
            if(id==='twFlurry')sound('slash'+swings)
            if(blocks)sound('counter')
            if(chain)sound('miss')
            fx.cue('swing', c, swings++, r.g.position, r.f)
          }
          if (t >= time.cast) {
            fx.cue('end', c, null, r.g.position, r.f)
            c.over = this.released = true
            this.posing = false
          }
        }
        return true
      },
      draw(dt) {
        if (!started || cut) return
        if(id==='twSunder' && pool.tier!==host.grade())fx.clearSunder?.()
        if(id==='twWhirl' && pool.tier!==host.grade())fx.clearWhirl?.()
        const held = []
        for (let i = 0; i < blades.length; i++) {
          const o = r.root.getObjectByName(G.gear[i])
          if (!o) break
          o.updateWorldMatrix(true, false)
          const b = blades[i]
          b.root.set(0, 0, G.root).applyMatrix4(o.matrixWorld)
          b.tip.set((i ? -1 : 1) * (G.bend || 0), 0, G.tip).applyMatrix4(o.matrixWorld)
          held.push(b)
        }
        // 從實際回報重建連線，缺代、斷鏈或離開跳距時捨棄其後的段落。
        if(chain && rows && !marked && c.t>=time.at && c.t*1000>=rows[0][3]){
          marked=true
          const path=[]
          let x=r.x,y=r.y
          for(const [n,gen] of rows){
            const m=mobs[n]
            if(!near(m)||m.net?.gen!==gen||Math.hypot(x-m.X,y-m.Y)>(path.length?S.shape.hop:S.shape.range)+2)break
            path.push(m);x=m.X;y=m.Y
          }
          rows=rows.slice(0,path.length)
          if(path.length)sound('bolt')
          if(path.length)fx.cue('chain',c,path,r.g.position,r.f)
        }
        while (rows && (!chain||marked) && index < rows.length && c.t >= gap && c.t * 1000 >= rows[index][3]) {
          const [n, gen, grade, ms] = rows[index++], m = mobs[n]
          if (m?.net?.gen !== gen || !near(m)) continue
          if(id==="gsWave")fx.waveContact?.(m)
          fx.staffContact?.(id,m,ms/1000)
          if(id==='twBack' && grade>=4)fx.backHit(c,m)
          fx.strike(host.hitPoint(m, m.X-r.x, m.Y-r.y), Math.atan2(r.y-m.Y, r.x-m.X), grade&3)
          if(chain)sound('jump'+(index-1))
          if (chain) gap=(index===1?c.t:gap)+.05-1e-8
        }
        fx.update(dt, held, r.g.position, r.f)
      },
      retire() {
        if(r.show20!==this)return
        if(r.cur===act){act.stop();r.cur=null}
        fx.reset()
      },
      dispose(){if(r.show20===this){this.retire();pool.dispose()}},
    }
  }
  receive.prepare=r=>{
    if(!r.root||!r.mix||r.show20||!['gs','tw','st'].includes(r.armIn))return false
    if(data.request && !data.clips[{st:'ST_NOVA',gs:'GS_CRAG',tw:'TW_FLOW'}[r.armIn]])return false
    const pool=prepare(r),id=pool.pending()
    if(id){pool.action(READY[id].clip);return true}
    // 遠端只有當前武器可信，不猜副手。切換時只補本武器。
    if(pool.hand!==r.armIn){pool.hand=r.armIn;pool.warmed=0}
    if(!pool.warmed){
      if(r.armIn==='tw')pool.ensure('twFlurry').warm(false)
      if(r.armIn==='gs'){pool.ensure('gsWave');pool.ensure('gsLunge').warm(true)}
      if(r.armIn==='st')pool.fx.primeStaff()
      pool.warmed=1
    }
    if(pool.warmed<=4){
      pool.fx.update(1/60,[],r.g.position,r.f)
      pool.warmed++
      return true
    }
    return false
  }
  return receive
}
