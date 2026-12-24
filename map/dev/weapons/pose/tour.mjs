// 給 tour.py 用：在真的遊戲裡把一套武器的每種狀態都打一遍（站、走、跑、停、三連擊、重擊、格擋、受擊、翻滾、跳躍、旋身、劍技、拔收），
// 每格記下武器程式收到的東西（改手臂之前的身體、片段、時間）與玩家最後看到的骨架與武器，供 verify.py 查穿插、replay.mjs 離線重算。
export function tour(d, h, only) {
  const T = window.THREE, W = h.weaponTrial, C = d.CB, real = W.tick, bones = [], rows = [], tags = [], inv = new T.Matrix4(), m = new T.Matrix4(), one = new T.Matrix4()
  d.heroRoot.traverse((o) => o.isBone && bones.push(o))
  const names = ['Idle'], put = (l, o) => { m.multiplyMatrices(inv, o.matrixWorld); l.push(...m.elements) }
  let on = false, tag = '', got = null, lead = [] // lead＝開錄前 40 格，離線重算時先熱身，交接才會和遊戲一樣
  W.tick = (...a) => {
    { d.hero.updateMatrixWorld(true); inv.copy(d.hero.matrixWorld).invert(); got = { base: [], meta: [a[2], a[3], a[5]?.time ?? 0, a[5]?.getClip().duration ?? 1, a[5]?.timeScale ?? 1], n: a[4] }; for (const b of bones) put(got.base, b) }
    real(...a)
  }
  const gear = () => { const l = []; d.heroRoot.traverse((o) => o.name.startsWith('trial-') && l.push(o)); return l }
  let G = gear().map((o) => o.name.slice(6))
  const step = () => {
    got = null; d.frame(1, 1 / 60)
    if (!got) return
    d.hero.updateMatrixWorld(true); inv.copy(d.hero.matrixWorld).invert()
    const r = [...got.base], list = gear(); for (const b of bones) put(r, b)
    for (const o of list) put(r, o)
    r.push(...d.hero.matrixWorld.elements, ...got.meta, ...list.map((o) => +o.visible)); const row = Float32Array.from(r)
    if (!on) { lead.push([row, got.n]); if (lead.length > 40) lead.shift(); return }
    lead.forEach(([x, n], i) => { rows.push(x); tags.push([i ? '~' : '~~', n]) }); lead = []; rows.push(row); tags.push([tag, got.n])
  }
  const run = (n) => { for (let i = 0; i < n; i++) step() }, rec = (name, n) => { tag = name; on = true; run(n); on = false }
  const until = (f, n = 300) => { while (!f() && n--) step(); return !!f() }
  const fill = () => { const s = window.__grow.get().derived; C.hp = s.maxHp; C.mp = s.maxMp; C.st = s.maxSt; C.tired = false; C.gcd = 0; for (const k of Object.keys(C.cds || {})) C.cds[k] = 0 }
  const go = (o = {}) => { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) d.keys[k] = !!o[k] }, W_ = { KeyW: 1 }, R_ = { KeyW: 1, ShiftLeft: 1 }
  const free = () => { go(); until(() => !C.atk && !C.cast && !C.dodge && !C.hurt && !C.charge && !C.guard && !(C.stun > 0), 300); C.cwin = C.dashWin = 0; C.combo = 0; C.comboT = 0; run(30); fill() }
  const home = () => { d.teleport(250, 385); run(4) }, press = (k) => d.cbPress(k), hit = (heavy) => { C.iframe = 0; C.dodgeI = 0; window.FILMHIT(heavy) }
  const ready = () => { free(); if (C.blade.p < 1) { press('atk'); until(() => C.blade.p === 1); free() } }
  const PLAN = {
    收起: () => { go(); until(() => !C.blade.p && !C.atk && C.engagedT <= 0, 1800); run(40); rec('背著站', 70); go(W_); rec('背著走', 80); go(R_); rec('背著跑', 80); go(); rec('背著停', 40); free(); window.FILMJUMP(); rec('背著跳', 70) },
    拔出: () => { press('atk'); rec('拔出第一刀', 80); free(); C.engagedT = 0; until(() => C.blade.p === 0, 900); go(R_); run(50); press('atk'); rec('跑著拔', 90); free() },
    平時: () => { ready(); rec('架勢', 80); go(W_); rec('走', 90); go(R_); rec('走轉跑', 90); go(W_); rec('跑轉走', 50); go(); rec('走停', 40); go(R_); rec('起跑', 70); go(); rec('急停', 50) },
    後側: () => { ready(); go({ KeyS: 1 }); rec('後退', 90); go({ KeyA: 1 }); rec('左移', 60); go({ KeyD: 1 }); rec('右移', 60); go(); rec('側停', 30) },
    三連: () => { ready(); for (let r = 0; r < 2; r++) { for (let i = 0; i < 3; i++) { press('atk'); tag = '第' + (i + 1) + '刀'; on = true; until(() => C.atk?.code === i, 40); for (let k = 0; k < 60 && C.atk?.code === i; k++) { step(); if (i < 2 && C.atk?.t > 0.15) press('atk') } on = false } rec('三連收', 60); free() } },
    單刀: () => { ready(); press('atk'); rec('一刀收回', 80); free(); press('atk'); run(26); press('atk'); rec('二刀收回', 80); free() },
    重擊: () => { ready(); press('heavy'); rec('重擊', 34); press('heavyUp'); rec('重擊', 80); free(); press('heavy'); rec('蓄滿', 150); press('heavyUp'); rec('蓄滿放', 90); free() },
    格擋: () => { ready(); press('block'); rec('格擋', 50); hit(false); rec('格擋受擊', 40); hit(false); rec('格擋受擊', 24); go(W_); rec('格擋走', 60); go(); rec('格擋停', 20); press('unblock'); rec('放下格擋', 40); free(); go(R_); run(50); press('block'); rec('跑著格擋', 60); press('unblock'); go(); free() },
    受擊: () => { ready(); hit(false); rec('輕受擊', 60); free(); hit(true); rec('重受擊', 80); free(); go(R_); run(50); hit(false); rec('跑著受擊', 60); free(); press('atk'); run(14); hit(true); rec('出刀受擊', 80); free() },
    翻滾: () => { ready(); for (const [k, n] of [['KeyW', '前滾'], ['KeyS', '後撤'], ['KeyA', '左閃'], ['KeyD', '右閃']]) { go({ [k]: 1 }); run(4); press('dodge'); go(); rec(n, 70); free() } go(R_); run(50); press('dodge'); rec('跑著滾', 90); go(); free(); press('atk'); run(18); go(W_); press('dodge'); go(); rec('出刀接滾', 80); free() },
    跳躍: () => { home(); ready(); window.FILMJUMP(); rec('原地跳', 75); go(R_); run(50); window.FILMJUMP(); rec('跑跳', 90); go(); free() },
    變招: () => { home(); ready(); go(R_); run(60); press('atk'); rec('跑攻', 80); free(); for (const [k, c, n] of [['b', 10, '旋身'], ['a2', 8, '踢擊'], ['dodge', 9, '翻身斬'], ['back', 14, '後撤刺']]) { window.FILMATK(k, c); rec(n, 80); free() } go(R_); run(50); window.FILMATK('b', 10); rec('跑著旋身', 80); go(); free(); press('atk'); run(24); window.FILMATK('b', 10); rec('一刀接旋身', 80); free() },
    劍技: () => { home(); for (const k of ['cleave', 'dash', 'quake', 'flurry', 'pierce', 'kick', 'judge', 'reap', 'wall', 'blade', 'fire', 'heal', 'warcry', 'blink']) { ready(); window.FILMSK(k); rec('技' + k, 100); free(); home() } },
    鎖定: () => { // 鎖住一隻野獸才有側移、側閃與後跳
      const near = (o) => { free(); go(); if (!until(() => window.FILMLOCK(true), 300)) throw Error('沒有野獸可鎖'); run(20); window.FILMLOCK(true); if (o) go(o) }
      ready(); for (const [k, n] of [['KeyS', '鎖定後退'], ['KeyA', '鎖定左移'], ['KeyD', '鎖定右移'], ['KeyW', '鎖定前進']]) { near({ [k]: 1 }); C.engagedT = 3; rec(n, 70) }
      for (const [k, n] of [['KeyA', '左閃步'], ['KeyD', '右閃步'], ['KeyW', '前閃步'], ['', '後跳']]) { near(k && { [k]: 1 }); run(3); C.engagedT = 3; press('dodge'); go(); rec(n, 60) }
      window.FILMLOCK(false); free(); home()
    },
    收回: () => { ready(); go(); C.engagedT = 0; tag = '收回'; on = true; until(() => C.blade.p === 0, 1200); run(30); on = false; ready(); go(R_); C.engagedT = 0; tag = '跑著收'; on = true; until(() => C.blade.p === 0, 1200); run(30); on = false; go() },
  }
  const bad = []; if (only !== 'list') { home(); fill() }
  if (only === 'list') { W.tick = real; return Object.keys(PLAN) }
  for (const [k, f] of Object.entries(PLAN)) if (only.includes(k)) { G = gear().map((o) => o.name.slice(6)); fill(); try { f() } catch (e) { bad.push(k + ' ' + e.message); on = false } }
  W.tick = real; void one; void names
  if (!rows.length) return { bad, tags: [], bytes: 0 }
  const per = rows[0].length, buf = new Float32Array(per * rows.length); rows.forEach((r, i) => buf.set(r, i * per))
  const u8 = new Uint8Array(buf.buffer); window.TOUR = u8
  return { bones: bones.map((b) => b.name), parents: bones.map((b) => b.parent.name), gear: G, per, tags, bad, bytes: u8.length }
}
// 分段傳回，免得一次的字串太大
export function chunk(at, n) { let s = ''; const u = window.TOUR.subarray(at, at + n); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s) }
