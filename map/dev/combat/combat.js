// ===== COMBAT BEGIN =====
// 12-13 戰鬥手感 v2：規則與數值一律照遊戲本體（night/game 的 js/core.js、js/game.js），這裡只做「看起來、聽起來、手感」。
//   照搬的設定：MOVESET['1h']（輕三連、蓄力重劈、輕接重的踢擊／迴旋斬、衝刺躍斬、翻滾後翻身斬、後撤後突進刺）、COMBO_WIN、CHARGE、
//   DODGES（翻滾／後撤步）、GUARD（單手：減傷 80%、精準格擋 0.2 秒、破防 0.9 秒）、PERFECT、COUNTER、FEEL（命中停頓／震動等級）、
//   MON.wolf 與 MOVES.wolf_*（撲咬／啃咬／飛撲）、AI（出招間隔、狼群輪流）。動作片段名也用遊戲的名字。
//   製作紀錄：專案文件「戰鬥手感製作紀錄（12-13）」
// 鍵盤與滑鼠在 dev/game/input.mjs 綁定。跳躍與閃避各自獨立。
const at=(name,clip,dur,hit,dmg,range,arc,step,cost,fx,o)=>Object.assign({name,clip,dur,hit,dmg,range,arc,step,cost,fx},o);
const M1H={
 light:[at('斜斬','1H_Melee_Attack_Slice_Diagonal',.38,.15,12,3.0,1.15,2.4,0,'l'),at('橫斬','1H_Melee_Attack_Slice_Horizontal',.38,.15,12,3.0,1.15,2.4,3,'r'),at('直劈','1H_Melee_Attack_Chop',.52,.22,22,3.5,1.05,5.5,7,'h')],   /* 12-18 製作人：輕三連體力 7/7/11 → 0/3/7 */
 heavy:at('蓄力重劈','1H_Melee_Attack_Chop',.56,.22,[22,46],3.8,1.1,6,[6,10],'h',{heavy:1,full:.9}),   /* 12-18 體力 12～20 → 6～10 */
 a2:at('踢擊','Unarmed_Melee_Attack_Kick',.46,.2,9,2.8,.9,3,4,'p',{stag:8,push:9}),   /* 12-18 體力 9→4 */
 b:at('迴旋斬','1H_Melee_Attack_Slice_Horizontal',.6,.26,27,3.6,3.2,1.5,7,'s',{spin:-1,heavy:1}),   /* 12-18 體力 14→7 */
 sprint:at('躍斬','1H_Melee_Attack_Chop',.62,.32,24,3.6,1.05,0,6,'h',{lunge:5,hop:.9,heavy:1}),   /* 12-18 體力 12→6 */
 dodge:at('翻身斬','1H_Melee_Attack_Slice_Horizontal',.34,.12,15,3.3,1.35,3,4,'r',{crit:2.5}),   /* 12-18 體力 8→4 */
 back:at('突進刺','1H_Melee_Attack_Stab',.5,.24,20,3.9,.6,0,5,'t',{lunge:5.5})};   /* 12-18 體力 10→5 */
// 12-14 主角 Meshy 動作（共同決議 2、5）：輕三連、蓄力重劈、踢擊改用 Meshy 片段（c/hero_meshy.json）。只在創角男性身體載到片段時生效，?oldmh 關閉。
//   三連擊候選：?hc=A（預設，三連擊原片切三段）、B（武器連擊2切三段）、C（右斬＋左斬＋蓄力上斬），給製作人在遊戲裡比較。
//   時間（命中／可接下一招／結束）照共同決議第 5 條：斜斬 0.22／0.39／0.44、橫斬 0.20／0.38／0.42、直劈 0.30／—／0.64、蓄力重劈放開後 0.24／—／0.66。
const MHSET={A:{c:['MH_A1','MH_A2','MH_A3'],fx:['l','r','r']},B:{c:['MH_B1','MH_B2','MH_B3'],fx:['h','r','h']},C:{c:['MH_C1','MH_C2','MH_C3'],fx:['r','l','h']}};
const MHT=[[.22,.39,.44],[.20,.38,.42],[.30,0,.64]];
let MH0=null;const mh0=()=>MH0||(MH0=[...M1H.light,M1H.heavy,M1H.a2,M1H.b,M1H.sprint,M1H.dodge,M1H.back,CMOVE].map(A=>({A,o:{clip:A.clip,fx:A.fx,hit:A.hit,dur:A.dur,chain:A.chain,hop:A.hop}})));
function mhApply(){if(!heroActs.MH_A1){if(M1H.mh){for(const r of mh0())Object.assign(r.A,r.o);M1H.mh=null}return}if(M1H.mh)return;mh0();   /* 換成沒有 Meshy 片段的身體（女性、舊測試身體）時還原 */
 const q=(location.search.match(/[?&]hc=([ABC])/)||[])[1]||'A',S=MHSET[q];
 M1H.light.forEach((A,i)=>{A.clip=S.c[i];A.fx=S.fx[i];A.hit=MHT[i][0];A.chain=MHT[i][1];A.dur=MHT[i][2];HCLIP[S.c[i]]=[.22,.2,.3][i]});
 Object.assign(M1H.heavy,{clip:'MH_HV',hit:.24,dur:.66});HCLIP.MH_HV=.6;M1H.a2.clip='MH_KICK';HCLIP.MH_KICK=.39;
 M1H.sprint.clip='MH_JUMP';M1H.sprint.hop=0;HCLIP.MH_JUMP=.45;   /* 片段自己會跳，遊戲的 hop 拿掉避免跳兩次 */
 M1H.b.clip='MH_SPIN';HCLIP.MH_SPIN=.35;M1H.dodge.clip='MH_TURN';HCLIP.MH_TURN=.2;M1H.back.clip=CMOVE.clip='MH_THRUST';HCLIP.MH_THRUST=.3;M1H.mh=q;console.log('hero meshy',q)}
const CMOVE=Object.assign({},M1H.back,{name:'反擊',stag:7,cost:0,cmove:1,lunge:5.5,heavy:1});   /* 12-18 體力 5→0 */
const COMBO_WIN=.6,CHARGE={hold:.24,min:.3,max:2.6,move:.45},SPRINT={atk:.3},COUNTER={win:1.2};
/* 12-18 製作人：翻滾 24→12、快閃 14→7、後撤步 12→6 */
const DODGES={roll:{name:'翻滾',clip:'Dodge_Forward',dur:.56,dist:4.34,iframe:.38,cost:12,win:.35},step:{name:'快閃',clip:'Dodge_Left',dur:.3,dist:3.6,iframe:.2,cost:7,win:.45},back:{name:'後撤步',clip:'Dodge_Backward',dur:.36,dist:4.4,iframe:.16,cost:6,win:.45}};
const LOCK={range:24,lose:32,arc:1.15,next:14};
const MAGNET=1.3;   // 自動貼近上限（公尺）
const PERFECT={st:22,counter:3,mul:1.5,slow:.16,mp:6};
const GUARD={cut:.8,st:0,arc:1.25,parry:.2,move:.4,stun:.9,heavyCut:.45};   /* 12-18 製作人：格擋擋下攻擊不扣體力（原本扣傷害 ×0.9）。重擊照舊破防 */
const OLD_FX=new URLSearchParams(location.search).has('oldfx');
const FEEL={armor:{stop:.035,rc:.5,fl:.5,sh:.12,kick:.05},light:{stop:.05,rc:.45,fl:.62,sh:.16,kick:.1},heavy:{stop:.1,rc:.85,fl:.85,sh:.38,kick:.24},
 crush:{stop:.14,rc:1.1,fl:1,sh:.5,kick:.34},brk:{stop:.16,rc:1.25,fl:1,sh:.55,kick:.4},parry:{stop:.13,rc:1.5,fl:.75,sh:.32,kick:.2},block:{stop:.05,rc:.4,fl:0,sh:.25,kick:.14}};
// 命中停頓以秒計。同格多目標只取最大值，不累加。
if(!OLD_FX){
 Object.assign(FEEL.light,{stop:.053,sh:.18,fl:.68});
 Object.assign(FEEL.heavy,{stop:.098,sh:.36,fl:.94});
 Object.assign(FEEL.crush,{stop:.136,sh:.5,fl:1.05});
}
Object.assign(FEEL,{
 skill:{stop:.085,rc:.92,fl:.84,sh:.33,kick:.21},
 crit:{stop:.145,rc:1.28,fl:1.1,sh:.54,kick:.34},
 kill:{stop:.17,rc:1.46,fl:1.16,sh:.58,kick:.38}
});
const AI={cd:[.35,.5],far:8,rush:1.3,big:.22,packGap:.5};
const D={maxHp:100,maxSt:100,maxMp:50,crit:.05};
// 12-15 試玩版成長：等級、經驗、能力點數、倒下扣經驗、打怪經驗全部照遊戲本體 js/core.js（expNeed、derive、monStats、deathExp、LV_CAP），
//   升級 +10 能力點數（同 game.js），D 的生命／體力／魔力上限、傷害倍率、防禦倍率由 derive 算。存在 localStorage rc_grow（多人存檔會一起存）
const GROW={lv:1,exp:0,st:{str:5,agi:5,acc:5,int:5,luk:5,end:5},pts:0,kc:{},core:null,home:[470,243],sk:[],orb:1,rcpt:[]};   /* rcpt：12-21 委託、支線的經驗入帳收據（最近 30 張） */   /* 12-16 晚 製作人：技能用天賦球自己學 → sk＝已學會的技能、orb＝手上的天賦球（新角色先給 1 顆學第一招） */
const GMON={capy:['porc',0],deer:['deer',0],wolf:['wolf',0],boar:['boar',0],lynx:['tiger',1],ibex:['boar',0],croc:['croc',0],marsh:['croc',1]};   /* 12-22 沼背獸（鱷魚變體，主線 09 首領）照菁英公式：原本漏列，打贏沒有經驗也沒有天賦球 */   /* 12-21 岩羊借野豬算經驗（本體 MON.ibex 基準 Lv16，monStats('ibex',2) 會算出負數）：Lv2＝11 */
// 12-15 裝備加成（照本體 game.js 的 M6：武器階級與獸飾、披肩，由 dev/game/inventory.mjs 照 js/arsenal.js 的 mods 算好寫進來）：dmg 造成的傷害倍率｜heavy 重擊倍率｜crit 暴擊率加值｜act 攻擊與閃避耗體力倍率｜dr 減傷
const GEAR=window.RC_GEAR||(window.RC_GEAR={dmg:1,heavy:1,crit:0,act:1,dr:0});
const actCost=d=>(d.stCost||1)*GEAR.act;   // 攻擊與閃避的體力倍率：能力（力量超過耐力支撐會變貴）×獸飾（鹿角飾 0.9）。能力值面板用；出招與閃避照原本的先後順序乘，改順序會讓體力差一個最小位數、剛好少閃一次；奔跑只看 stCost
// 12-15 回復道具（照本體 POTION／MEAT）：dur 秒內回 heal 比例的生命；brk＝挨打中斷（獸肉）。由背包的「使用」呼叫 window.__heal
const HOT={r:0,t:0,brk:false};
// 12-15 喝藥／進食是一個動作（照本體 game.js useItem＋drinkDone，Astra 審查 #100）：use 秒內站著不能出手，被打中、倒下就中斷、道具不扣；做完才扣道具、開始回復與冷卻（done 由背包給）
const DRINK={t:0,u:0,frac:0,dur:0,brk:false,done:null};
function drinkStop(msg){if(DRINK.u<=0)return;DRINK.u=0;DRINK.done=null;RCA?.stop?.('potion',.12);if(msg)toast(msg)}   /* 12-19 治療藥水聲改成開始喝就播，被打斷就收掉 */
window.__heal=(frac,dur,brk,use,done)=>{if(CB.dead)return false;
 /* 12-16 晚 速效藥水（use＝0）：攻擊、閃避、挨打中也能喝，立刻生效 */ if(!(use>0)){if(done&&done()===false)return false;if(dur<=.1){CB.hp=Math.min(D.maxHp,CB.hp+D.maxHp*frac);dmgNum(headPos(2.3),'+'+Math.round(D.maxHp*frac),'heal');return true}HOT.r=D.maxHp*frac/dur;HOT.t=dur;HOT.brk=!!brk;return true}
 if(CB.dodge||CB.atk||CB.cast||CB.stun>0||CB.hurt||DRINK.u>0)return false;
 if(!(use>0)){if(done&&done()===false)return false;HOT.r=D.maxHp*frac/dur;HOT.t=dur;HOT.brk=!!brk;return true}
 DRINK.t=0;DRINK.u=use;DRINK.frac=frac;DRINK.dur=dur;DRINK.brk=!!brk;DRINK.done=done||null;CB.charge=null;CB.guard=false;CB.queued=null;return true};
const SPELLS_ID=new Set(['fire','missile','nova']);   // 地圖物種 → 遊戲 MON 種類、是否菁英
// 存好後發 rc:grow（mp/save.js 依原因分級上傳雲端：level 立即、alloc 合併 1 秒內、exp／kill／death 合併 2～3 秒內）
/* 12-21 Astra 複審 #318 P1 一：存檔拆成「只寫 rc_grow」growWrite 與「通知雲端上傳」growEvent；growSave＝兩者依序（行為不變） */
/* 0.17 Astra 審查 7：回版相容——讀檔時不認識的欄位原樣留在 GROW.xtra，寫回時一起帶上（已知欄位以這一版為準）；技能 ID 不認識也照留。
   審查 11：讀到損壞的存檔（GROW.bad）就不再覆寫 rc_grow，原始資料保留給回報與人工修復。
   審查 4：lrn＝〈千羽迴信〉學習交易的「準備中」紀錄（v2Learn），讀檔時 v2LearnFix 依背包收據補完或回復。 */
function growWrite(){if(window.RCMP?.writable===false||GROW.bad)return false;try{localStorage.setItem('rc_grow',JSON.stringify({...GROW.xtra,lv:GROW.lv,exp:GROW.exp,st:GROW.st,pts:GROW.pts,kc:GROW.kc,sk:GROW.sk,orb:GROW.orb,...(GROW.orbR?{orbR:GROW.orbR}:{}),...(GROW.rcpt.length?{rcpt:GROW.rcpt}:{}),...(GROW.lrn?{lrn:GROW.lrn}:{})}))}catch(e){return false}return true}
function growEvent(w){try{window.dispatchEvent(new CustomEvent('rc:grow',{detail:{why:w||'exp',lv:GROW.lv}}))}catch(e){}}
function growSave(w){if(!growWrite())return false;growEvent(w);return true}
// 加成只進入運算與預覽，不寫回基礎配點。
let wearBonus={str:0,agi:0,end:0,int:0,luk:0,acc:0};
function growStats(){return GROW.core?GROW.core.effective(GROW.st,wearBonus):{...GROW.st}}
function growApply(){const C=GROW.core;if(!C)return;const d=C.derive(growStats(),GROW.lv,GROW.st);const k=CB.hp/(D.maxHp||1);
 D.maxHp=d.maxHp;D.maxSt=d.maxSt;D.maxMp=d.maxMp;D.crit=d.crit;D.cooldownCut=d.cooldownCut;D.dmgMul=d.dmgMul;D.defMul=d.defMul;D.spellMul=d.spellMul;D.throwMul=d.throwMul;D.speedMul=d.speedMul;D.atkSpeed=d.atkSpeed;D.stCost=d.stCost;D.miss=d.miss;D.castMul=d.castMul;if(d.v2)D.v2=d.v2;CB.hp=Math.min(D.maxHp,Math.max(1,k*D.maxHp));CB.mp=Math.min(CB.mp,D.maxMp);growHud()}
/* 12-16 製作人：升等經驗需求與怪物數值調成 1.5～2 倍 → 試玩版取 1.75 倍（本體 core.js 不動，地圖這邊乘） */
/* 12-18 製作人：升級所需經驗再 ×1.5 → 1.75×1.5＝2.625；擊殺經驗 ×1.25（DEMO_KILL_K，同隊分享也一樣） */
const DEMO_EXP_K=2.625,DEMO_KILL_K=1.25,needOf=lv=>Math.round(GROW.core.expNeed(lv)*DEMO_EXP_K);
function growNeed(){return GROW.core?needOf(GROW.lv):1}
/* 12-21 Astra 複審 #318 P1 一：經驗拆兩段——growCalc 純計算（不改任何狀態）、growFx 套用效果（重算上限、回滿、音效、升級提示、rc:level、得球通知、技能列、飄字）。
   一般經驗來源 growExp 照舊：算→改→效果→存；只有 growExpOnce 走「先算、先存、確認存成功才放效果與雲端上傳」 */
function growCalc(n){const C=GROW.core;let lv=GROW.lv,exp=GROW.exp,pts=GROW.pts,up=0;const add=Math.round(n);if(!C||!(n>0)||lv>=C.LV_CAP)return null;exp+=add;
 while(lv<C.LV_CAP&&exp>=needOf(lv)){exp-=needOf(lv);lv++;pts+=10;up++}return{lv,exp,pts,orb:GROW.orb+up,up,add}}
function growFx(r,why){const up=r.up;
 if(up){growApply();CB.hp=D.maxHp;CB.st=D.maxSt;CB.mp=D.maxMp;rca('levelup',1)||sfx('perfect',.8);toast('升級！Lv.'+GROW.lv+'（能力點數 +'+(10*up)+'，'+(gameInput?.label('char')==='—'||'ontouchstart' in window?'點經驗條':('按 '+(gameInput?.label('char')||'Alt+S')))+' 分配）');window.dispatchEvent(new CustomEvent('rc:level',{detail:{lv:GROW.lv}}));orbToast(up,Date.now());skPageSet(CB.skPage||0)}
 dmgNum(headPos(2.4),(why==='share'?'隊友擊倒　':'')+'+'+r.add+' 經驗','heal')}
function growExp(n,why){const r=growCalc(n);if(!r)return;GROW.lv=r.lv;GROW.exp=r.exp;GROW.pts=r.pts;GROW.orb=r.orb;growFx(r,why);growSave(r.up?'level':'exp');growHud()}
// 12-18 T182 稽核：交回信時升級、天賦球、任務完成報酬三則同時跳出。天賦球提醒改成等任務完成提示、對話和排隊中的訊息都退下再出（最多等 20 秒）。
function orbToast(up,t0){setTimeout(()=>{const busy=window.RC_MODAL||toastQ.length||document.querySelector('.rcq-toast:not([hidden])');if(busy&&Date.now()-t0<20000)return orbToast(up,t0);toast('獲得天賦球 ×'+up+'，'+skillOpenHint()+'學習技能')},1400)}
function growKill(m){const c=m.cb,C=GROW.core,rc=claimId(m),paid=rc?claimDue(m,rc):false;window.dispatchEvent(new CustomEvent('rc:kill',{detail:{sp:m.sp,lv:c.lv,elite:!!c.elite,x:m.net?.deathX??m.X,y:m.net?.deathY??m.Y,claim:rc,paid}}));if(!C)return;
 const g=GMON[m.sp];if(!g)return;if(rc)return claimRun();try{const k=m.sp,n=GROW.kc[k]||0;GROW.kc[k]=n+1;const x=C.killExp(C.monStats(g[0],c.lv||1,!!g[1]).exp,c.lv||1,GROW.lv,n,!!g[1])*DEMO_KILL_K;if(x>0)growExp(x,'kill');else growSave('kill')}catch(e){}if(SV2)v2Orbs(m)}
/* 12-22 Astra B18-1、第七串：任務首領（主線 04 夜鉤猞、09 沼背獸）任務沒往下走時可以再打，但每場遭遇只結算一次。
   m.claim＝任務遭遇識別（boss: 開頭，收據永久保留），加上角色編號就是收據。金幣素材走背包那一份，見 loot.mjs。
   擊倒當下先算好經驗、擲好天賦球，寫進「原角色」帳本的待領 due（在通知任務之前），再入帳：經驗、天賦球、擊殺數、收據同一筆寫進 rc_grow，
   帳本改已確認時一併清掉待領。寫不進去每 5 秒再試；重新整理後讀檔自動補。
   每次入帳前核對：記憶體這份成長是誰的（growOwner）、目前角色、這個分頁能不能寫；角色不符就停，待領留給原角色下次讀檔。
   舊存檔只有擊殺數、沒有收據：沼背獸只當過任務首領，kc 有數字＝經驗戰利品都領過，不再給；
   夜鉤猞的擊殺數分不出是任務還是常駐野外那隻，視為沒領過，任務還停在那一場的話最多再給一次，之後永久記住。
   常駐野外的夜鉤猞沒有 m.claim，照一般野獸每次都給，不看也不寫這裡。 */
function growCid(){try{return localStorage.getItem('rc_cid')||''}catch(e){return''}}
function growOwner(){return GROW.cid||(GROW.cid=growCid())}
function claimId(m){return m.claim?m.claim+':'+growOwner():''}
const CLAIM={mem:{},t:0};
function dueKeep(cid,rc,q){const L=ledgerRead(cid);L.due=L.due||{inv:{},xp:{}};L.due.xp[rc]=q;if(ledgerWrite(L,cid)&&ledgerRead(cid).due?.xp[rc])return;
 CLAIM.mem[rc]=q;dueBackup(cid,d=>{d.xp[rc]=q})}   /* 帳本寫不進去：退到同分頁的 sessionStorage，重新整理還在 */
function dueBackup(cid,f){const z={inv:{},xp:{}};try{const k='rc_due_'+cid,d={...z,...JSON.parse(sessionStorage.getItem(k)||'null')};if(f){f(d);if(Object.keys(d.inv).length+Object.keys(d.xp).length)sessionStorage.setItem(k,JSON.stringify(d));else sessionStorage.removeItem(k)}return d}catch(e){return z}}
function dueAll(cid){const a={...dueBackup(cid).xp,...CLAIM.mem,...(ledgerRead(cid).due?.xp||{})};for(const rc in a)if(!rc.endsWith(':'+cid))delete a[rc];return a}
function dueClear(cid,rc){delete CLAIM.mem[rc];const L=ledgerRead(cid);if(L.due?.xp[rc]){delete L.due.xp[rc];ledgerWrite(L,cid)}if(dueBackup(cid).xp[rc])dueBackup(cid,d=>{delete d.xp[rc]})}
function claimPaid(cid,rc){return GROW.rcpt.includes(rc)||ledgerRead(cid).xp.includes(rc)}
// 擊倒當下記待領；回傳 true＝舊存檔已經領過
function claimDue(m,rc){const C=GROW.core,g=GMON[m.sp],cid=growOwner(),sp=m.sp,lv=m.cb.lv||1,n=GROW.kc[sp]||0;if(!C||!g||GROW.bad||claimPaid(cid,rc)||dueAll(cid)[rc])return false;
 if(sp==='marsh'&&n>0)return true;
 const x=Math.round(C.killExp(C.monStats(g[0],lv,!!g[1]).exp,lv,GROW.lv,n,!!g[1])*DEMO_KILL_K),o=SV2?SV2.rollOrbs(!!(g[1]||m.cb.elite),SV2.luckMul(growStats().luk)):{basic:0,rare:0};
 dueKeep(cid,rc,{sp,x,orb:o.basic,orbR:o.rare});return false}
function claimRun(){clearTimeout(CLAIM.t);const cid=growOwner();if(!cid||GROW.bad)return;let wait=false;
 for(const[rc,q]of Object.entries(dueAll(cid))){if(growCid()!==cid)return;
  const r=growExpOnce(q.x,'kill',rc,q);if(!r.ok){wait=true;continue}
  dueClear(cid,rc);if(!r.already)orbGot(q.orb,q.orbR)}
 if(wait)CLAIM.t=setTimeout(claimRun,5000)}
// 12-17 製作人選 C3-B：同隊隊友擊倒、自己沒出傷但在 40 m 內 → 只分全額經驗（不發 rc:kill，所以沒有掉落、不算任務擊殺、不佔首殺加成）
function growShare(m){
 const C=GROW.core,g=GMON[m.sp],lv=m.cb.lv||1
 if(!C||!g)return
 // 普通野獸的首殺加成屬於個人。未出傷不增加擊殺數，也不能反覆領首殺。
 const x=C.killExp(C.monStats(g[0],lv,!!g[1]).exp,lv,GROW.lv,Math.max(1,GROW.kc[m.sp]||0),!!g[1])*DEMO_KILL_K
 if(x>0)growExp(x,'share')
}
function growLvDeal(c){const C=GROW.core;return C&&C.lvDeal?C.lvDeal((c.lv||1)-GROW.lv):1}
function growLvHurt(c){const C=GROW.core;return C&&C.lvHurt&&c?C.lvHurt((c.lv||1)-GROW.lv):1}
function growDeath(){const C=GROW.core;if(!C||GROW.lv>=C.LV_CAP)return 0;const l=Math.min(GROW.exp,C.deathExp(GROW.lv));GROW.exp-=l;growSave('death');growHud();return l}
function growHud(){const e=document.getElementById('lv');if(e)e.textContent='Lv.'+GROW.lv;const v=document.getElementById('vLv');if(v)v.textContent=GROW.lv;const b=document.getElementById('xpI');if(b)b.style.width=(100*GROW.exp/growNeed()).toFixed(1)+'%';const t=document.getElementById('xpT');if(t)t.textContent='Lv.'+GROW.lv+'　'+GROW.exp+' / '+growNeed()}
const GROW_KEYS=['lv','exp','st','pts','kc','sk','orb','orbR','rcpt','lrn'],GROW_ST=['str','agi','acc','int','luk','end'],GROW_PTS=10;   // 每升一級 +10 能力點數（growCalc）
// 審查 11：存檔檢查。整數、等級 1～上限、六項能力齊全且 ≥5、點數守恆（已投點數＋未分配＝(等級−1)×10）。回傳異常原因，正常回 ''
function growCheck(j,cap){const int=(v,lo)=>Number.isInteger(v)&&v>=lo;
 if(!j||typeof j!=='object'||Array.isArray(j))return'格式';if(!j.st||typeof j.st!=='object'||Array.isArray(j.st))return'能力';
 if(!int(j.lv,1)||j.lv>cap)return'等級';if(!int(j.exp,0))return'經驗';if(!int(j.pts,0))return'點數';
 const ks=Object.keys(j.st);if(ks.length!==6||!GROW_ST.every(k=>int(j.st[k],5)))return'六項能力';
 if(GROW_ST.reduce((a,k)=>a+j.st[k]-5,0)+j.pts!==(j.lv-1)*GROW_PTS)return'點數守恆';
 if(j.sk!==undefined&&!(Array.isArray(j.sk)&&j.sk.every(k=>typeof k==='string')))return'技能';
 if(j.sk!==undefined&&!int(j.orb,0))return'天賦球';if(j.orbR!==undefined&&!int(j.orbR,0))return'稀有天賦球';
 if(j.kc!==undefined&&!(j.kc&&typeof j.kc==='object'&&!Array.isArray(j.kc)&&Object.values(j.kc).every(v=>int(v,0))))return'擊殺數';
 if(j.lrn!==undefined&&!(j.lrn&&typeof j.lrn.id==='string'&&typeof j.lrn.item==='string'&&typeof j.lrn.r==='string'))return'學習紀錄';
 return''}
function growLoad(){GROW.bad='';GROW.cid=growCid();GROW.xtra={};GROW.lrn=null;
 let j;try{const raw=localStorage.getItem('rc_grow');
  if(raw===null)return;   // 只有缺鍵才是新角色；已存的 JSON null 仍須檢查格式
  j=JSON.parse(raw)
 }catch(e){j=undefined}
 const bad=j===undefined?'無法解析':growCheck(j,GROW.core?.LV_CAP||20);
 if(bad){GROW.bad=bad;console.warn('rc_grow 存檔異常（'+bad+'），保留原始資料、停止覆寫');setTimeout(()=>toast('角色成長存檔異常（'+bad+'），已暫停存檔以保留原始資料。請到選單「回報問題」告訴我們。'),4000)}
 if(!j||typeof j!=='object'||!j.st||typeof j.st!=='object')return;
 for(const k in j)if(!GROW_KEYS.includes(k))GROW.xtra[k]=j[k];
 try{GROW.lv=Math.max(1,j.lv|0);GROW.exp=Math.max(0,j.exp|0);GROW.pts=Math.max(0,j.pts|0);if(j.kc&&typeof j.kc==='object')for(const k in j.kc)GROW.kc[k]=Math.max(0,j.kc[k]|0);for(const k in GROW.st)GROW.st[k]=Math.max(5,(j.st[k]|0)||5);if(Array.isArray(j.sk)){GROW.sk=j.sk.filter(k=>typeof k==='string');GROW.orb=Math.max(0,j.orb|0)}else{GROW.sk=[];GROW.orb=GROW.lv}GROW.rcpt=Array.isArray(j.rcpt)?rcptKeep(j.rcpt.filter(r=>typeof r==='string'),30):[];if(j.orbR>0)GROW.orbR=j.orbR|0;if(!bad&&j.lrn)GROW.lrn={id:j.lrn.id,item:j.lrn.item,r:j.lrn.r};ledgerFix('xp',GROW.rcpt)}catch(e){}}   /* 舊存檔沒有 sk：給和等級一樣多的天賦球，自己學 */
/* 審查 6：配點先確認寫入，成功才更新派生值；寫不進去就還原（呼叫端保留待配並提示重試） */
function growAlloc(k,n){if(!(k in GROW.st)||!Number.isInteger(n)||n<1||n>GROW.pts)return false;GROW.st[k]+=n;GROW.pts-=n;if(!growSave('alloc')){GROW.st[k]-=n;GROW.pts+=n;return false}growApply();return true}
(rcRules.V2_RELEASE?import('./dev/game/stats_v2.mjs'):import('./dev/game/act_stats.mjs')).then(async m=>{await accountReady;hbLoad();GROW.core=m;growLoad();growApply();SV2=m.V2_ON===true?m:null;if(SV2)v2Setup();v2LearnFix();setTimeout(claimRun,3000);   /* 0.17：正式規則由發行版本決定（stats_v2_table.mjs 的 V2_RELEASE，和怪物表同一個決定），不看網址參數 */
try{skPageSet(CB.skPage||0)}catch(e){}setTimeout(firstSkillHint,9000);   /* 12-16 讀檔後依等級重畫技能列的鎖 */   /* 12-15 T47：Google 登入回跳時先等帳號就緒（雲端進度讀回）再載入成長，避免讀到舊訪客的 rc_grow */
CB.hp=D.maxHp;CB.mp=D.maxMp;CB.st=D.maxSt}).catch(e=>console.log('core.js 載入失敗，成長系統停用',e&&e.message));
/* ===== 12-21 新數值系統 v2 掛鉤（0.17 起正式規則；公式與數值在 dev/game/stats_v2.mjs、stats_v2_table.mjs） =====
   SV2 在 stats_v2.mjs 載入後才有值。SV2 為 null 時（模組還沒載好或 V2_RELEASE 關掉），下面每個函式都回傳舊制寫死的值（mobDef、1.6 倍暴擊、D.defMul、閃避時間不加）。 */
let SV2=null;
const v2Def=(c,id,ignore=0)=>SV2?SV2.dealRatio(v2TargetArmor(c,ignore),D.v2,SV2.kindOf(id)):mobDef(c);
function v2TargetArmor(c,ignore=0){
 // 先套目標破甲，再算本擊無視。角色穿防仍由 remain 套一次。
 if(!c||(!c.skillFx&&!ignore))return c
 const armor=globalThis.__cast20?.slow?.armor(c)??c.armor??0
 return {armor:armor*(1-ignore)}
}   // 怪物防禦：剩餘傷害比例
const v2CritK=()=>SV2?D.v2.critDmg:1.6;   // 暴擊傷害倍率
const v2CritP=p=>SV2?SV2.critChance(p):p;   // 暴擊率上限 75%（含裝備與招式倍率）
const v2Stun=c=>!!(SV2&&c.pz&&c.pz.stun>0);   // 僵直條破綻 D 秒內（規範 G／IU）可暴擊的命中必暴；普通打斷不開這個窗口
const v2Hurt=m=>SV2&&m&&m.cb?SV2.hurtRatio(m.cb,D.v2)*SV2.senbaGuard(SEN):(D.defMul||1);   // 怪物打玩家：攻勢 vs 耐力；〈千羽迴信〉環繞中再 −20%
const v2Dodge=()=>SV2?D.v2.dodgeAdd:0;   // 敏捷：完美閃避判定加時
// 僵直條（第一幕規範 G／IU，規則在 dev/game/stagger.mjs）。f＝原始招式力 F；倍率 M 用已分配升級點的實投 P、T（D.v2，growApply 重算）。
// 失手不會走到這裡；致死刀直接清狀態（不破條）；非致死命中即使 F＝0 也重置停打時間。
// 多人：只有掌握這隻怪物的主控（單人或房主）判定，跟隨端（m.net.follow）不累積。滿條回傳 true＝已讓野獸進入破綻，呼叫端跳過當刀其餘一般打斷
function v2Poise(m,f,res){const c=m.cb;if(!SV2||m.net?.follow)return false;if(res==='kill'){c.pz=null;return false}
 const s=c.pz||(c.pz=SV2.poiseNew(m.sp));if(!s)return false;
 return v2Push(m,s,SV2.poiseGain(f,SV2.staggerMul(m.sp,D.v2.P,D.v2.T),s),f)}
// 所有入口（普攻、技能、〈千羽迴信〉中心爆裂）共用同一次滿條判定與同一個 D：先讀打斷前的怪物狀態（原有 stag 剩餘、wind、strike、免疫），
// 破條時 stun＝D、只呼叫一次怪物僵直，必暴窗口與白金閃爍都用這一段 D。rawF＝原始招式力（固定比例事件傳 0，沒有重擊打斷下限）
function v2Push(m,s,g,rawF){const dur=SV2.poiseImpact(m.cb,s,g,rawF);
 if(!dur)return false;mobStagger(m,dur);return true}
// ---- 僵直條畫面（規範 G／IU 第 4 節）：貼在目標血條下方，沿用血條的定位、寬度與可見性；只消費戰鬥狀態 c.pz，沒有數字、刻度、預覽或第二條 ----
// 外觀、補間、淡出、遲滯都在 stagger.mjs 的 barStep（可單元測試），這裡只把結果寫進 DOM（值有變才寫）。
// 減少動態：跟隨系統「減少動態效果」設定（遊戲內還沒有這個選項）——保留白金滿條與裂紋，停止閃爍、兩端擴散與呼吸明暗。
let SB=null;const V2SB_CLS=['v2sb','v2sb','v2sb a','v2sb x','v2sb r','v2sb r q'];
function v2BarMake(){const B=SV2.G.bar,C=B.colors,q='#cbTgt .v2sb',st=document.createElement('style');
 st.textContent=q+'{position:relative;height:'+B.heightPx+'px;margin-top:'+B.gapPx+'px;border-radius:2px;background:'+C.track+';box-shadow:0 0 0 1px '+C.outline+';opacity:0}'+
  q+' i{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:2px;background:'+C.normal+'}'+q+'.a i{background:'+C.near+'}'+q+'.r i{background:'+C.recovery+'}'+
  q+'.x{background:'+C.break+';box-shadow:none}'+q+'.x i{background:'+C.break+';border-radius:0}'+
  q+'.x i:before,'+q+'.x i:after{content:"";position:absolute;top:0;border:solid transparent;border-width:'+B.heightPx/2+'px 0}'+
  q+'.x i:before{left:-5px;border-right:5px solid '+C.break+'}'+q+'.x i:after{right:-5px;border-left:5px solid '+C.break+'}'+
  q+' u,'+q+' s,'+q+' b,'+q+' em{position:absolute;display:none;pointer-events:none}'+
  q+'.r u{display:block;left:0;top:0;right:0;bottom:0;border-radius:2px;background:'+C.recovery+';opacity:.3}'+
  q+'.r:after{content:"";position:absolute;left:0;top:0;right:0;bottom:0;border-radius:2px;background:repeating-linear-gradient(120deg,rgba(16,33,41,.5) 0 1.4px,transparent 1.4px 4.4px)}'+
  q+'.a b{display:block;top:50%;width:6px;height:6px;border:solid '+C.near+';border-width:2px 2px 0 0}'+
  q+'.a b.l{left:1px;transform:translateY(-50%) rotate(45deg)}'+q+'.a b.r{right:1px;transform:translateY(-50%) rotate(-135deg)}'+
  q+'.a b.l:after{content:"";position:absolute;left:-4px;top:2px;width:3px;height:3px;border:solid #613F18;border-width:1.5px 1.5px 0 0}'+
  q+'.q b{display:block;top:50%;width:5px;height:5px;background:'+C.near+';box-shadow:0 0 0 1px '+C.outline+'}'+
  q+'.q b.l{left:-3px;transform:translateY(-50%) rotate(45deg)}'+q+'.q b.r{right:-3px;transform:translateY(-50%) rotate(45deg)}'+
  q+'.x s{display:block;left:50%;top:-2px;width:6px;height:11px;margin-left:-3px}'+
  q+'.x em{display:block;top:50%;width:5px;height:5px;border:solid '+C.break+';border-width:0 0 2px 2px;animation:.14s ease-out both}'+
  q+'.x em.l{left:-12px;transform:translateY(-50%) rotate(45deg);animation-name:v2sbL}'+q+'.x em.r{right:-12px;transform:translateY(-50%) rotate(-135deg);animation-name:v2sbR}'+
  q+'.x.rm em{display:none}@keyframes v2sbL{from{left:-6px;opacity:.4}}@keyframes v2sbR{from{right:-6px;opacity:.4}}';
 document.head.appendChild(st);const e=document.createElement('div');e.className='v2sb';e.setAttribute('aria-hidden','true');
 e.innerHTML='<u></u><i></i><s><svg viewBox="0 0 6 11" width="6" height="11"><path d="M4.5 0 .8 4.6 5 5.4 1 11" fill="none" stroke="#182A32" stroke-width="1.4"/></svg></s><b class="l"></b><b class="r"></b><em class="l"></em><em class="r"></em>';
 tgE.appendChild(e);SB={e,f:e.querySelector('i'),u:SV2.barUi(),c:null,cls:'',w:-1,o:-1,l:-1,rm:window.matchMedia?matchMedia('(prefers-reduced-motion: reduce)'):null}}
function v2Bar(c,dt){if(!SB)v2BarMake();const u=SB.u,s=c.pz||null,still=!!SB.rm?.matches;
 if(SB.c!==c){SB.c=c;SV2.barReset(u,s)}else SV2.barStep(u,s,dt||0,still);   // 換目標：直接讀新目標狀態、取消舊補間（不清掉舊怪物的戰鬥狀態）
 const cls=V2SB_CLS[u.m]+(still&&u.m===3?' rm':'');if(cls!==SB.cls){SB.cls=cls;SB.e.className=cls}
 const w=Math.round(u.w*1000)/10;if(w!==SB.w){SB.w=w;SB.f.style.width=w+'%'}
 const o=Math.round(u.o*100)/100;if(o!==SB.o){SB.o=o;SB.e.style.opacity=o}
 const l=Math.round(u.lit*100)/100;if(l!==SB.l){SB.l=l;SB.e.style.filter=l<1?'brightness('+l+')':''}}
// 死亡、失去目標或不可見：目標欄整個收起（閃爍跟著停），下次出現時重新讀狀態
function v2BarOff(){if(SB)SB.c=null}
function v2TargetVisible(m){
 return !m.hide&&m.g?.visible&&(!m.net?.follow||m.net.seen)
}
// 天賦球掉落（擊殺者才有，rc:kill 同一時機）。先存檔，存不進去就整筆還原
function v2Orbs(m){const g=GMON[m.sp];if(!SV2||!g)return;const r=SV2.rollOrbs(!!(g[1]||m.cb.elite),SV2.luckMul(growStats().luk));if(!r.basic&&!r.rare)return;
 GROW.orb+=r.basic;GROW.orbR=(GROW.orbR||0)+r.rare;if(!growSave('kill')){GROW.orb-=r.basic;GROW.orbR-=r.rare;return}
 orbGot(r.basic,r.rare)}
function orbGot(a,b){if(a||b)toast('獲得'+(a?'天賦球 ×1':'')+(a&&b?'、':'')+(b?'稀有天賦球 ×1':''))}
// ---- 〈千羽迴信〉（規則在 dev/game/senba.mjs）。紙鶴與信封共用一批紙面 ----
let SEN=null,SW=null,CRANE=null,LETTER_PEERS=null;
const SEN_VIEW={grade:()=>Math.max(0,['low','mid','high','ultra','extreme'].indexOf(QN)),camera:()=>camera,height:(x,z)=>walkTop(x+600,550-z,P.y+.4)};
function v2Setup(){const id=SV2.SENBA_ID;
 LETTER_PEERS=SV2.peerLetters(THREE,scene,SV2.V2.senba,()=>window.RCMP?.remotes,undefined,SEN_VIEW);
 window.__peerLetter=LETTER_PEERS.read;SK[id]=SV2.SENBA_SKILL;SK_FX[id]=S=>S.desc;
 SW={lock:null,enemies:()=>cbEnemies().filter(m=>!townShield(m)),alive:m=>!!(m&&m.cb&&m.cb.st!=='dead'),dist:m=>Math.hypot(m.X-P.X,m.Y-P.Y)-bodyR(m),distTo:(a,b)=>Math.hypot(a.X-b.X,a.Y-b.Y),
  damage:m=>SV2.craneDamage(D.v2,v2TargetArmor(m.cb),growLvDeal(m.cb)),launch:k=>{CRANE.launch(k,hero.position);rca('arrow/fly',.52);
   window.__mobSync?.visual?.(id,SEN.seq,1+k.i,SV2.flightPacket(k,k.m.net?0:MOBS.indexOf(k.m))) },
  submit:(seq,k,d)=>townBlock(k.m)||window.__mobSync?.crane?.(seq,k,d),
  hit:(m,d)=>v2SenbaHit(m,d,false),burst:(m,vs,d)=>{for(const v of vs)if(!v.net)v2SenbaHit(v,d,true);v2SenbaRing(m.X,m.Y)},
  poise:(m,f)=>{const c=m.cb;if(townShield(m)||m.net?.follow||!c||c.st==='dead')return;const s=c.pz||(c.pz=SV2.poiseNew(m.sp));if(s)v2Push(m,s,SV2.poiseFixed(f,s),0)}};   // 中心爆裂：g＝0.4×C×h，不乘 M
 // 測試開關（預覽站 ?senba=learn）：只在試玩隔離副本裡直接學會，不扣天賦球、不寫正式存檔；正式網域無效
 if(window.RC_SENBA_LEARN===true&&window.RC_BAL_TRIAL===true&&skLocked(id)){GROW.sk.push(id);const e=HB.indexOf(null);if(e>=0)hbSet(e,{t:'sk',id});else hbRender();toast('測試：已直接學會「千羽迴信」（只在這次試玩有效）')}}
// 學習：只認〈千羽迴信〉專屬天賦球（隱藏任務獎勵），普通天賦球不能代替；唯讀、試穿、示範視窗一律不能學（skillReadOnly）。
// 審查 4：學習與扣球是一筆可恢復的交易，共用收據編號 r——
//   1 準備：rc_grow 記 lrn（還沒學會）；2 扣球：背包存檔扣一顆並帶收據 r（背包帳本，見 inventory.mjs trade）；3 確認：學會、清 lrn。
//   任何一步中斷，讀檔時 v2LearnFix 看背包有沒有收據 r：有＝球已扣，補完學習；沒有＝回復成沒學。所以只會是「未學＋一球」或「已學＋零球」。
function canLearnOrb(k){const I=window.__inv?.INV,item=SK[k]?.orbItem;
 return !!(item&&SV2&&!skillReadOnly()&&GROW.core&&!GROW.bad&&!GROW.lrn&&skLocked(k)&&I&&(k==='thousand_cranes'||skLvOk(k))&&I.count(item)>0)}
function v2Learn(k){if(!canLearnOrb(k))return false;
 const I=window.__inv.INV,item=SK[k].orbItem;
 const L={id:k,item,r:'learn:'+k+':'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)};
 GROW.lrn=L;if(!growSave('learn')){GROW.lrn=null;toast('存檔失敗，請稍後再學習');return false}
 if(!I.trade({remove:[[item,1]],receipt:L.r}).ok){GROW.lrn=null;growSave('learn');toast('存檔失敗，請稍後再學習（天賦球沒有扣）');return false}
 GROW.sk.push(k);GROW.lrn=null;if(!growSave('learn'))toast('學會了，但存檔暫時失敗；重新整理後會自動補存');   /* 確認寫不進去時，存檔仍是「準備中＋收據」，讀檔會補完 */
 return true}
// 讀檔、背包就緒時各呼叫一次：處理上一次中斷的學習交易
function v2LearnFix(){const L=GROW.lrn,I=window.__inv?.INV;if(!L||!I||!GROW.core||GROW.bad||window.RCMP?.writable===false)return false;
 if(I.hasReceipt?.(L.r)){if(!GROW.sk.includes(L.id))GROW.sk.push(L.id)}   // 球已扣：補完學習
 GROW.lrn=null;growSave('learn');if(!skw.hidden)skwRender();hbRender();return true}   // 沒扣：回復成沒學（球還在）
function v2SenbaCast(c,pose){
 if(!CRANE)CRANE=SV2.letterFlock(THREE,scene,SV2.V2.senba,SEN_VIEW);
 const u=c.t/c.S.cast;
 if(heroActs.SENBA_OPEN)hHold('SENBA_OPEN',u*.5);else pose(c.S.fb,c.S.at);
 if(!c.done&&c.t>=c.S.at){c.done=true;SEN=SV2.senbaStart();window.__mobSync?.visual?.(c.id,SEN.seq,0,SV2.letterStart());rca('talent')||sfx('perfect',.5);RCA?.letter?.(SEN.seq,(...a)=>window.__mobSync?.sound?.(...a))}
}
// 紙鶴命中：不擲暴擊、不打斷、不停頓（照規格）；命中會中止僵直條回落
function v2SenbaHit(m,d,big){const c=m.cb;if(m.net||!c||c.st==='dead'||townBlock(m))return;c.hp-=d;c.agg=true;v2SenbaFx(m,d,big);
 if(c.hp<=0){v2Poise(m,0,'kill');mobDie(m,Math.atan2(m.X-P.X,m.Y-P.Y));return}v2Poise(m,0,'hit')}
// 共享野獸只在收到主控確認後顯示傷害。私有夜鉤猞仍由施放端判定波及。
function v2SenbaRing(x,y){ringFx(E(x,y,gridH(x,y)+.1),3,0xf3e7b0,true);CB.shake=Math.max(CB.shake,.3*.12);rca('heroSlam',.6)}
function v2SenbaBurst(x,y){const C=SV2.V2.senba;v2SenbaRing(x,y);
 for(const v of cbEnemies())if(!v.net&&Math.hypot(v.X-x,v.Y-y)<=C.burstR)v2SenbaHit(v,C.burstDmg,true)}
function markPlate(m){CB.plateHit=m;CB.plateGen=m.net?.gen||0;CB.plateT=3}
function v2SenbaFx(m,d,big){const c=m.cb;markPlate(m);CB.engagedT=6;if(!c.timid)CB.fightT=2.5;if(!lockOk(CB.target))CB.target=m;
 const dx=m.X-P.X,dy=m.Y-P.Y,hp=hitPoint(m,dx,dy);burst(hp,big?14:5,0xf3e7b0,big?5:3,big?.35:.22);dmgNum(hp.clone().add(new THREE.Vector3(0,.5,0)),String(d),big?'hv':'');if(!big)rca('hit/magic',.45);}
function v2SenbaStep(dt){
 LETTER_PEERS?.step(dt);
 if(!CRANE)return;
 const c=CB.cast;
 if(SEN){
   if(CB.dead){SEN.active=false;window.__mobSync?.visual?.(SV2.SENBA_ID,SEN.seq,-1,0)}
   if(SEN.active&&window.__mobSync?.visual)SV2.guideLetters(SEN,SW,window.__mobSync.visual)
   SW.lock=lockOk(CB.lock)?CB.lock:null;SV2.senbaStep(SEN,dt,SW)
 }
 CRANE.frame(hero.position,hero.rotation.y,SEN,!CB.dead&&c?.S?.senba&&!c.done?(c.t/c.S.at-1)*.25:null,hero);
 if(SEN&&!SEN.active)SEN=null
}
// 給任務系統、介面用（任務給經驗：__grow.exp(n)）
/* 12-21 Astra 複審 #318：委託、支線的經驗入帳收據（跟背包收據同一張交易編號）。只加這個入口，其他經驗來源不變。
   P1 一：先算、先存、確認存成功才放升級效果（提示、音效、得球通知、回滿、rc:level）與雲端上傳；存檔失敗什麼效果都沒有，狀態原封不動。
   P1 二（第四輪）：收據另外記在獨立帳本 rc_ledger_<角色>（正式站舊版不碰；格式同 dev/game/ledger.mjs），每張分「準備中」prep 與「已確認」。
   入帳過了沒＝rc_grow 收據 ∪ 帳本已確認；只有準備中＝沒發過。順序：帳本記準備中 → rc_grow 寫經驗＋收據（讀回確認）→ 帳本改已確認 → 效果；
   rc_grow 失敗：還原、拿掉準備中；改已確認失敗：rc_grow 也寫回發獎前、拿掉準備中（整筆當沒發，之後補發）。讀檔時「準備中但 rc_grow 已有收據」改成已確認。
   已入帳過回 {ok,already}；分頁不能寫、核心還沒載好或存檔失敗回 {ok:false}，之後重開補領 */
// cid 不給＝目前角色；任務首領的待領一律指名原角色。收據照順序留最近 n 張，任務首領（boss:）的永久保留
function ledgerKey(cid){let c=cid||'';if(!c)try{c=localStorage.getItem('rc_cid')||''}catch(e){}return c?'rc_ledger_'+c:''}
function rcptKeep(a,n){return a.filter((r,i)=>r.startsWith('boss:')||i>=a.length-n)}
function ledgerDue(d){const o=q=>!!q&&typeof q==='object'&&!Array.isArray(q),z={inv:{},xp:{}};for(const k of['inv','xp'])if(o(d?.due?.[k]))for(const[r,q]of Object.entries(d.due[k]))if(r.startsWith('boss:')&&o(q))z[k][r]=q;return Object.keys(z.inv).length+Object.keys(z.xp).length?{due:z}:{}}
function ledgerRead(cid){const k=ledgerKey(cid),f=a=>Array.isArray(a)?rcptKeep(a.filter(r=>typeof r==='string'),60):[],z={inv:[],xp:[],prep:{inv:[],xp:[]}};if(!k)return z;try{const d=JSON.parse(localStorage.getItem(k)||'null');return{inv:f(d?.inv),xp:f(d?.xp),prep:{inv:f(d?.prep?.inv),xp:f(d?.prep?.xp)},...ledgerDue(d)}}catch(e){return z}}
function ledgerWrite(L,cid){const k=ledgerKey(cid);if(!k||window.RCMP?.writable===false)return false;try{localStorage.setItem(k,JSON.stringify({inv:L.inv,xp:L.xp,prep:L.prep,...ledgerDue(L)}));return true}catch(e){return false}}
function ledgerPrep(kind,rc){if(!rc)return false;const L=ledgerRead();if(L[kind].includes(rc))return true;if(!L.prep[kind].includes(rc))L.prep[kind]=rcptKeep([...L.prep[kind],rc],60);return ledgerWrite(L)&&ledgerRead().prep[kind].includes(rc)}
function ledgerConfirm(kind,rc){if(!rc)return false;const L=ledgerRead();L.prep[kind]=L.prep[kind].filter(r=>r!==rc);if(!L[kind].includes(rc))L[kind]=rcptKeep([...L[kind],rc],60);if(L.due)delete L.due[kind][rc];if(!ledgerWrite(L))return false;const B=ledgerRead();return B[kind].includes(rc)&&!B.prep[kind].includes(rc)}
function ledgerDrop(kind,rc){if(!rc)return false;const L=ledgerRead();if(!L.prep[kind].includes(rc))return true;L.prep[kind]=L.prep[kind].filter(r=>r!==rc);return ledgerWrite(L)}
function ledgerFix(kind,main){const L=ledgerRead(),done=L.prep[kind].filter(r=>main.includes(r));if(!done.length)return 0;L.prep[kind]=L.prep[kind].filter(r=>!done.includes(r));L[kind]=rcptKeep([...L[kind],...done.filter(r=>!L[kind].includes(r))],60);if(L.due)for(const r of done)delete L.due[kind][r];return ledgerWrite(L)?done.length:0}
function growPaid(rc){ledgerFix('xp',GROW.rcpt);return GROW.rcpt.includes(rc)||ledgerRead().xp.includes(rc)}
// q＝任務首領待領內容：天賦球、擊殺數跟經驗、收據同一筆寫入，失敗一起還原
function growExpOnce(n,why,rc,q){if(!rc)return{ok:false};if(growPaid(rc))return{ok:true,already:true};const C=GROW.core;if(!C||window.RCMP?.writable===false)return{ok:false};
 const r=growCalc(n),snap={lv:GROW.lv,exp:GROW.exp,pts:GROW.pts,orb:GROW.orb,rcpt:GROW.rcpt.slice()};let k0;if(q)snap.orbR=GROW.orbR;const undo=()=>{Object.assign(GROW,snap);if(q){if(k0===undefined)delete GROW.kc[q.sp];else GROW.kc[q.sp]=k0}};
 if(!ledgerPrep('xp',rc))return{ok:false};
 if(r){GROW.lv=r.lv;GROW.exp=r.exp;GROW.pts=r.pts;GROW.orb=r.orb}GROW.rcpt=rcptKeep([...GROW.rcpt,rc],30);if(q){k0=GROW.kc[q.sp];GROW.kc[q.sp]=(k0||0)+1;GROW.orb+=q.orb|0;if(q.orbR>0)GROW.orbR=(GROW.orbR||0)+(q.orbR|0)}
 let saved=growWrite();if(saved)try{saved=(JSON.parse(localStorage.getItem('rc_grow')||'null')?.rcpt||[]).includes(rc)}catch(e){saved=false}
 if(!saved){undo();ledgerDrop('xp',rc);return{ok:false}}
 if(!ledgerConfirm('xp',rc)){undo();growWrite();ledgerDrop('xp',rc);return{ok:false}}
 if(r){growFx(r,why);growHud()}growEvent(r&&r.up?'level':'exp');return{ok:true}}
window.__grow={expOnce:growExpOnce,get:()=>({lv:GROW.lv,exp:GROW.exp,need:growNeed(),st:{...GROW.st},effective:growStats(),cosmeticBonus:{...wearBonus},pts:GROW.pts,derived:GROW.core?GROW.core.derive(growStats(),GROW.lv,GROW.st):null}),exp:(n,why)=>growExp(n,why),alloc:growAlloc,stats:()=>GROW.core&&GROW.core.STATS,learnFix:()=>v2LearnFix(),bad:()=>GROW.bad||''};      // 遊戲 Lv.1 基礎值附近（實際由能力值算）；這裡只當測試
// 片段裡「劍經過正前方」的秒數（遊戲把它對到招式的 hit）
const HCLIP={'1H_Melee_Attack_Slice_Diagonal':.175,'1H_Melee_Attack_Slice_Horizontal':.172,'1H_Melee_Attack_Chop':.235,'1H_Melee_Attack_Stab':.215,'Unarmed_Melee_Attack_Kick':.42};
let heroHandSword=null;const val=(v,k)=>Array.isArray(v)?v[0]+(v[1]-v[0])*k:v;
const CB={mode:false,hp:D.maxHp,st:D.maxSt,mp:D.maxMp,atk:null,dodge:null,charge:null,guard:false,guardHeld:false,guardT:0,combo:0,comboT:0,lightN:0,queued:null,
 dashWin:0,dashKind:'',cwin:0,counter:0,iframe:0,dodgeI:0,stun:0,stDelay:0,kx:0,ky:0,sprintT:0,hs:0,shake:0,kick:new THREE.Vector3(),engagedT:0,fightT:0,target:null,
 hurt:null,dead:false,deadT:0,sword:null,swTip:new THREE.Vector3(),swBase:new THREE.Vector3(),visYaw:0,hop:0,log:[],hurtCount:0,stats:{perfect:0,parry:0,blocked:0,broken:0,hits:0}};
// ---------- 聲音（WebAudio 合成，不用音檔） ----------
let ACX=null;const sfxOn=()=>!document.hidden&&(!document.getElementById('bSfx')||document.getElementById('bSfx').classList.contains('on'));
function acx(){if(!ACX){try{ACX=new (window.AudioContext||window.webkitAudioContext)()}catch(e){}}if(ACX&&!document.hidden&&ACX.state==='suspended')ACX.resume();return ACX}
/* 12-18 製作人：用 Google 登入回到遊戲後沒有背景音樂，要手動關開音樂才有。音訊在沒有點擊過的頁面建立時會被瀏覽器暫停，之後每次點擊或按鍵都順手恢復（只恢復，不改音樂開關） */
for(const ev of ['pointerdown','keydown'])addEventListener(ev,()=>{if(ACX&&!document.hidden&&ACX.state!=='running'&&ACX.state!=='closed')ACX.resume().catch(()=>{})},true);
let NOISE=null;function noiseBuf(a){if(NOISE)return NOISE;const b=a.createBuffer(1,a.sampleRate*.6,a.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;return NOISE=b}
/* 12-16 真的錄音（萬獸原野音效庫，dev/game/audio.mjs）：對得到的就播錄音，沒有才用下面的合成音；區域音樂與戰鬥音樂也在那邊 */
const SFX_EV={swing:'swing',swingH:'swing/strong',hit:'hit',slam:'heroSlam',fireBoom:'ground-slam',armor:'block/weapon',hitL:'hit',hitH:'hit/strong',hurt:'heroHit',dodge:'dodge/roll',roll:'heroRoll',perfect:'perfect',parry:'parry',block:'heroBlock',perfectDodge:'heroPerfect',break:'heroGuardBreak',growl:'growl',ding:'heroReady',down:'kill'};
/* 12-16 高畫質模型背景下載進度（Astra T79 的 rc:hq-progress）：載入畫面還在就寫在進度訊息下方；進遊戲後在右下角小字顯示，下載完自動消失 */
{const hq=document.createElement('div');hq.id='rcHQ';document.body.appendChild(hq);addEventListener('rc:hq-progress',e=>{const d=e.detail||{};if(!d.total)return;const t='高畫質模型 '+(d.done||0)+' / '+d.total+(d.failed?'（'+d.failed+' 個改用一般模型）':'');const L=document.getElementById('load'),m=document.getElementById('lmsg');
 if(L&&!L.classList.contains('out')&&m){let s=document.getElementById('lmsgHQ');if(!s){s=document.createElement('small');s.id='lmsgHQ';s.style.cssText='display:block;opacity:.8;font-size:12px;margin-top:4px';m.insertAdjacentElement('afterend',s)}s.textContent=t}   /* Astra 審 #145：#lmsg 會被 loadOut／msg 整段改寫，進度字放在它後面的獨立節點 */
 hq.textContent=t;hq.classList.toggle('on',!d.ready&&(d.done||0)<d.total)})}
import('./dev/game/chat_ui.mjs').then(m=>m.mountChat({
 blocked:code=>!gameInput||CCMODE||window.RC_MODAL||mmBig||!chP.hidden||gameInput.action(code)||document.querySelector('#rcPanel:not([hidden])'),
 sync:()=>pointer?.sync()
})).catch(()=>{});   /* 12-16 聊天（Enter 開輸入框） */
// 12-17 菁英戰曲：夜鉤猞已交戰（agg）、還活著、45 m 內（同 tpHunted 的距離）→ 換成 elite（audio.mjs 會一直播到脫戰，不會因夜鉤猞倒下就切回）
// 12-17 23:10 製作人：「不小心揮劍到就會被判定成戰鬥，進而播放戰鬥音樂」。
// 配樂的交戰判定改成「真的打起來」，不再用 engagedT（揮空劍、翻滾、鎖定都會設 engagedT）：
//   一、2.5 秒內打中怪，或被怪攻擊（含格擋、閃避掉的）（12-18 由 4 秒縮短：追擊中的怪另有第二條判定，不需要長緩衝）；
//   二、附近 30 m 有怪正在追或攻擊（受驚逃跑的野鹿不算、回巢中的不算）。
// fightCalm＝已收劍且沒有交戰 → 戰鬥曲不等 2 秒直接淡回區域曲（製作人：「收劍了就應該停止戰鬥音樂」）。
function fightNow(){
 if(CB.dead)return false
 // 收劍只略過計時，仍在追擊的敵人不算脫戰。
 if(CB.fightT>0&&!(CB.blade.p===0&&CB.blade.dir<=0))return true
 return pursuedNear(30)
}
function pursuedNear(r){
 for(const m of MOBS)if(chasingHero(m,r))return true
 return false
}
function chasingTarget(m){
 const n=m.net
 if(!n)return true
 if(!n.follow)return !!n.focus&&!n.focus.remote
 // 跟隨端不傳目標座標，和傳送的追擊檢查共用近身範圍。
 return n.mine>0||Math.hypot(m.X-P.X,m.Y-P.Y)<12
}
function chasingHero(m,r){
 const c=m.cb
 return c&&!m.hide&&m.g.visible&&c.hp>0&&c.agg&&!c.returning&&!shy(c)&&!(c.introT>0)&&
  c.st!=='dead'&&c.st!=='roam'&&c.st!=='idle'&&chasingTarget(m)&&Math.hypot(m.X-P.X,m.Y-P.Y)<r
}
function fightCalm(){return !fightNow()&&CB.blade.p===0&&CB.blade.dir<=0}
function eliteFight(){
 if(CB.dead)return false
 for(const m of MOBS)if((m.sp==='lynx'||m.sp==='marsh')&&chasingHero(m,45))return true   /* 12-21 第二幕：主線 09 任務首領沼背獸也算菁英戰（曲目由 RC_QBOSS 換成暴雨首領曲） */
 return false
}
// 12-17 萊特岬地點曲：信號柱 (585,352) 28 m 內進入、40 m 外才離開（留緩衝，邊界走動不會來回切；北門 33.5 m、主線 03 石碑 40 m 都不會觸發進入）。只看主角座標，不建物件。
let laiteIn=false;
function laiteOnly(){const d=Math.hypot(P.X-585,P.Y-352);laiteIn=laiteIn?d<40:d<28;return laiteIn?'laite':null}
/* 12-18 第二幕：艾柏水門地點曲。水門牆從 (604,592) 到 (700,592)，量主角到這段牆的距離：30 m 內換曲、42 m 外換回（同萊特岬留緩衝，不會在邊界來回切）。
   萊特岬和水門相距 240 m 以上，不會同時成立；萊特岬先判斷。 */
let gateIn=false;
function gateSpot(){const x=Math.max(604,Math.min(700,P.X)),d=Math.hypot(P.X-x,P.Y-592);gateIn=gateIn?d<42:d<30;return gateIn?'gate':null}
function laiteSpot(){return globalThis.RC_QSPOT?.()||laiteOnly()||gateSpot()}   /* 12-21 第二幕：06 潛入、08 比對的任務曲優先於地點曲（act2.mjs spot()） */
// 房間區名只會回傳陸地分區，不能直接拿它判斷過橋。配樂依艾柏河實際河寬沿用上岸前的曲子。
function musicZone(){
 const {X,Y}=P,river=RIV[0];
 if(riverCells.get(Math.floor(X/riverCell)*1000+Math.floor(Y/riverCell))?.includes(river)){
  const n=near(river.P,X,Y),w=L(river.P[n.i][3],river.P[n.i+1][3],n.t);
  if(n.d<w/2+1.5)return river.n
 }
 return window.__rcZone
}
let RCA=null;const audioReady=import('./dev/game/audio.mjs').then(m=>{RCA=m.createAudio({ctx:acx,sfxOn,musicOn:()=>{try{return localStorage.getItem('rcMus')!=='0'}catch(e){return true}},combat:fightNow,calm:fightCalm,zone:musicZone,elite:eliteFight,pursued:()=>!CB.dead&&pursuedNear(45),spot:laiteSpot,night:()=>!!window.__gameTime?.night,bossTrack:()=>window.RC_QBOSS?.()||null,pos:()=>P,riverDist,weather:()=>window.RC_WEATHER,shelter:()=>{const fx=window.RC_WEATHERFX;return fx?.ready&&fx.shelter?fx.shelter(P.X,P.Y,P.y+1.6):0}});window.RC_AUDIO=RCA;return RCA.init()}).catch(()=>{});
// 等第一首真的起播再交接，包括下載重試期間。
function fadeTitleMusic(seconds){
 clearInterval(titleTimer)
 const active=[titleAudio,titleNext].filter(a=>a&&!a.paused).map(a=>[a,a.volume])
 if(!active.length)return
 const start=performance.now()
 titleTimer=setInterval(()=>{
  const t=Math.min(1,(performance.now()-start)/(seconds*1000))
  for(const [a,v] of active)a.volume=v*Math.cos(t*Math.PI/2)
  if(t>=1)pauseTitle()
 },40)
}
{const iv=setInterval(()=>{const L=document.getElementById('load');if(!RCA||!RCA.ready||L&&!L.classList.contains('out')||document.body.classList.contains('ccm'))return;clearInterval(iv);window.RC_INGAME_MUSIC=true;RCA.startMusic(fadeTitleMusic)},1000)}
/* 12-16 製作人：「音樂音效沒問題，未接入的也都先接入」→ 音效庫裡有、原本沒接的全部接上：野獸吼叫（依物種）、升級、任務接受／完成、撿東西、買賣、施法、治療、開關介面、按鈕、腳步（依地面）。
   rca(事件)＝直接播音效庫的錄音，播不出來（還沒載好、關音效、事件不存在）回傳 false，呼叫端可再退回合成音。 */
function rca(ev,v=1,r=1){return !!(RCA&&RCA.ready&&RCA.play(ev,v,r))}
const CRY_T={};
// 野獸發現主角（開打）時叫一聲：灰狼嚎、野豬哼、夜鉤猞低吼；roar＝夜鉤猞對峙結束撲上來前的咆哮。同一種野獸 3 秒內只叫一次（狼群一起衝過來不會疊成一團）
function mobCry(m,roar){const d=Math.hypot(P.X-m.X,P.Y-m.Y);if(d>=40)return;const sp=(GMON[m.sp]||[m.sp])[0],now=performance.now();if(!roar&&now-(CRY_T[sp]??-Infinity)<3000)return;CRY_T[sp]=now;const v=1-d/40;if(!rca('growl/'+sp+(roar?'/roar':''),v))sfx('growl',.45*v)}
// 出招預備：野豬、夜鉤猞用短的錄音；灰狼的錄音只有長嚎，預備時仍用合成的低吼
function mobWind(m){
 const v=1-Math.hypot(P.X-m.X,P.Y-m.Y)/40
 if(v<=0)return
 const sp=(GMON[m.sp]||[m.sp])[0]
 if(sp==='wolf'&&rca('wolfBite',v))return
 if(sp==='boar'&&rca('growl/boar',.5*v))return
 if(sp==='tiger'&&rca('growl/tiger',.55*v))return
 sfx('growl',.45*v)
}
/* 12-18 製作人用 ElevenLabs 做的野獸叫聲：受傷（灰狼、野豬、野鹿、夜鉤猞）、倒下（灰狼、野豬、夜鉤猞）、野鹿受驚逃跑。
   cues 裡的 voice/種類/物種；沒有的組合 rca 回傳 false 就不出聲（不退回合成音）。同一隻受傷叫聲 0.65 秒內只叫一次，連砍才不會吵成一團；
   野鹿受驚同一種 1.2 秒內只叫一次（整群一起跑時只聽到一兩聲）。距離 45 m 外不播，越遠越小聲。 */
const VOICE_T=new WeakMap(),FLEE_T={};
/* 12-21 岩羊的經驗借野豬算（GMON），叫聲不能跟著變成野豬：暫代用野鹿的受傷、受驚聲（沒有倒下聲就不出聲），等岩羊自己的音效 */
const VOICE_SP={capy:'deer',ibex:'deer'};
function mobVoice(m,kind){const d=Math.hypot(P.X-m.X,P.Y-m.Y);if(d>=45)return;const sp=VOICE_SP[m.sp]||(GMON[m.sp]||[m.sp])[0],now=performance.now();
 if(kind==='hurt'){if(now-(VOICE_T.get(m)??-Infinity)<650)return;VOICE_T.set(m,now)}
 if(kind==='flee'){if(now-(FLEE_T[sp]??-Infinity)<1200)return;FLEE_T[sp]=now}
 rca('voice/'+kind+'/'+sp,1-d/45)}
// 12-18 河邊流水的距離：每 0.4 秒以主角為圓心、每 4 m 一圈往外找水面（水面比地面高 0.3 m 以上），找到就是距離，36 m 內都沒有就算很遠
const RIVD={t:-Infinity,d:Infinity};
function riverDist(){const now=performance.now();if(now-RIVD.t<400)return RIVD.d;RIVD.t=now;let best=Infinity;
 for(let r=0;r<=36&&best===Infinity;r+=4){const n=r?Math.max(8,Math.round(r*1.2)):1;for(let i=0;i<n;i++){const a=i/n*6.2832,x=P.X+Math.cos(a)*r,y=P.Y+Math.sin(a)*r;if(waterAt(x,y)>gridH(x,y)+.3){best=r;break}}}
 return RIVD.d=best}
// 12-18 主角受傷的人聲：女角用製作人 ElevenLabs 第二版四段；男角暫用音效庫原本的男聲（之後再換 ElevenLabs 版）。0.8 秒內只叫一次
let HERO_OUCH=-Infinity;
function heroOuch(){const now=performance.now();if(now-HERO_OUCH<800)return;HERO_OUCH=now;if(CCH?.api?.S?.sex==='f')rca('voice/hurt/f',.8);else rca('voice/hurt/m',.8)||rca('ouch/m',.8)}
const CAST_SFX={fire:'cast/fire',blink:'cast/blink',missile:'cast',nova:'boom/magic'};
// 腳步：每走約 1.3 m 一步，依地面換聲音（城內石板、橋與碼頭木板、淺水、其他草地）；跳躍、游泳、瞬移時不響
const STP={d:0,x:null,y:null};
// 12-16 製作人：橋上、碼頭走路沒腳步聲 → 原本只看「比地形高 0.25 m」，貼近地面的橋頭、碼頭、棧道都判斷成草地。改成找腳下那塊板面（deck 登記時記木板或石板）
function deckSurf(X,Y,y){if(y<gridH(X,Y)+.04)return null;for(const w of WALK){if(!w.sf)continue;const dx=X-w.x,dy=Y-w.y,u=dx*w.c+dy*w.s,v=-dx*w.s+dy*w.c;if(Math.abs(u)>w.hl+.05||Math.abs(v)>w.hw)continue;const top=w.ta===undefined?w.top:L(w.ta,w.tb,(u+w.hl)/(2*w.hl));if(Math.abs(top-y)<.3)return w.sf}return null}
// 12-17：有主角落腳偵測（hero_contact）時，腳步聲跟著實際落地（左右腳各一聲、跑步較響）；沒有時才退回每 1.3 m 一聲
STP.feet=0;
function stepFoot(f){if(!RCA||!RCA.ready||document.body.classList.contains('ccm')||!P.onG||P.swim)return;STP.feet=performance.now();stepPlay(sprintOn()?.4:.3)}
function sprintOn(){return !!(gameInput&&gameInput.isDown('sprint'))}
function stepSfx(){if(!RCA||!RCA.ready||document.body.classList.contains('ccm'))return;const x=P.X,y=P.Y;if(STP.x===null){STP.x=x;STP.y=y;return}const dd=Math.hypot(x-STP.x,y-STP.y);STP.x=x;STP.y=y;if(dd>2.5||!P.onG||P.swim){STP.d=0;return}STP.d+=dd;if(performance.now()-STP.feet<1200){STP.d=0;return}if(STP.d<1.3)return;STP.d=0;stepPlay(.32)}
function stepPlay(vol){const x=P.X,y=P.Y;
 const g=gridH(x,y),w=waterAt(x,y);let k='step/grass';const ds=deckSurf(x,y,P.y);if(ds)k='step/'+ds;else if(w>g&&w>P.y-.02)k='step/water';else if(P.y>g+.25)k='step/plank';else if((window.__rcZone||'')==='艾柏城')k='step/stone';else if(ROUTES.ring&&near(ROUTES.ring.P,x,y).d<=ROUTES.ring.w/2)k='step/gravel';   /* 12-16：只有艾柏城算石板；艾柏環道是路線（ROUTES.ring）不是區域，照路寬判斷碎石（Astra T114） */rca(k,vol)}
// 面板實際切換才響。點按開關時用面板自己的起音，不再疊一次通用點擊。
let panelSeq=0
function panelSound(open,kind){
 if(CB.dead||document.body.classList.contains('ccm'))return
 panelSeq++;if(kind==='bag'&&rca(open?'bagOpen':'bagClose'))return;rca(open?'panelOpen':'panelClose')
}
document.addEventListener('click',e=>{
 const b=e.target.closest?.('button');if(!b||b.disabled)return
 const seq=panelSeq
 setTimeout(()=>{if(seq===panelSeq)rca('click',.4)},0)
},true)
// 12-17 組隊音效：收到邀請＝豎琴；有人入隊（自己接受邀請入隊、或隊伍人數變多）＝木琴。進遊戲 20 秒內重新連回原本的隊伍不響
const ptSnd={n:0,id:'',quietUntil:performance.now()+20000}
// 角色載入或創角確認才算進場，標題與創角畫面的時間不抵扣靜音期。
addEventListener('rc:player',()=>{ptSnd.quietUntil=performance.now()+20000})
addEventListener('rc:party',e=>{
 const t=e.detail?.type
 if(t==='invite'){rca('partyInvite');return}
 if(t!=='change')return
 const s=window.RC_PARTY?.state?.(),id=s?.id||'',n=id?s.members.length:0
 if(n>1&&(n>ptSnd.n||id!==ptSnd.id)&&performance.now()>=ptSnd.quietUntil)rca('partyJoin')
 ptSnd.n=n;ptSnd.id=id
})
function sfx(kind,vol=1,rate=1){if(!sfxOn())return;if(RCA&&RCA.ready&&SFX_EV[kind]&&RCA.play(SFX_EV[kind],vol,rate))return;const a=acx();if(!a)return;const t0=a.currentTime,out=a.createGain();out.gain.value=.55*vol;out.connect(RCA?.effectsOutput?.(a)??a.destination);
 const nz=(dur,f0,f1,q,g0,type='bandpass')=>{const s=a.createBufferSource();s.buffer=noiseBuf(a);const f=a.createBiquadFilter();f.type=type;f.Q.value=q;f.frequency.setValueAtTime(f0,t0);f.frequency.exponentialRampToValueAtTime(f1,t0+dur);
  const g=a.createGain();g.gain.setValueAtTime(0.0001,t0);g.gain.exponentialRampToValueAtTime(g0,t0+.012);g.gain.exponentialRampToValueAtTime(.0001,t0+dur);s.connect(f);f.connect(g);g.connect(out);s.start(t0);s.stop(t0+dur+.02)};
 const tone=(dur,f0,f1,g0,type='sine',dl=0)=>{const o=a.createOscillator();o.type=type;o.frequency.setValueAtTime(f0,t0+dl);o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t0+dl+dur);
  const g=a.createGain();g.gain.setValueAtTime(.0001,t0+dl);g.gain.exponentialRampToValueAtTime(g0,t0+dl+.006);g.gain.exponentialRampToValueAtTime(.0001,t0+dl+dur);o.connect(g);g.connect(out);o.start(t0+dl);o.stop(t0+dl+dur+.02)};
 if(kind==='swing'){nz(.16,2600,500,1.2,.5)}
 else if(kind==='swingH'){nz(.26,1800,260,1,.7);tone(.2,160,70,.15,'triangle')}
 else if(kind==='hit'){nz(.11,1400,500,.8,.9,'lowpass');tone(.13,150,55,.8);nz(.05,4000,2500,2,.25)}
 else if(kind==='hitH'){nz(.2,1100,300,.7,1,'lowpass');tone(.24,120,38,1);tone(.12,420,180,.25,'square')}
 else if(kind==='block'){tone(.28,1850,1700,.22,'triangle');tone(.22,2760,2600,.14);tone(.18,4100,3900,.08);nz(.05,5000,3000,3,.3)}
 else if(kind==='parry'){tone(.5,2200,2050,.3,'triangle');tone(.45,3300,3100,.18);tone(.4,1100,1000,.2);nz(.08,6000,3000,3,.45)}
 else if(kind==='dodge'||kind==='roll'){nz(.22,900,300,1.5,.35)}
 else if(kind==='hurt'){nz(.14,900,300,.8,.8,'lowpass');tone(.16,220,90,.5,'sawtooth')}
 else if(kind==='growl'){nz(.5,220,140,4,.35,'bandpass');tone(.45,95,80,.18,'sawtooth')}
 else if(kind==='bite'){nz(.08,2500,900,2,.6);tone(.07,300,120,.3,'square')}
 else if(kind==='armor'){nz(.09,900,400,1.2,.7,'lowpass');tone(.1,260,180,.35,'square')}
 else if(kind==='perfect'||kind==='perfectDodge'){tone(.45,1320,1560,.22);tone(.4,1980,2340,.14,'sine',.05);nz(.25,3000,8000,2,.2,'highpass')}
 else if(kind==='ding'){tone(.35,1760,1760,.22);tone(.3,2640,2640,.1)}
 else if(kind==='break'){tone(.3,180,60,.7,'sawtooth');nz(.25,1200,200,.7,.8,'lowpass')}
 else if(kind==='down'){tone(.6,90,40,.6);nz(.4,600,150,.7,.4,'lowpass')}}
// ---------- 劍（程式做的示意劍：菱形斷面劍身、護手、握把、劍首；之後換建模） ----------
function makeSword(){const g=new THREE.Group();
 const bl=new THREE.BufferGeometry(),L0=.11,L1=.82,W0=.032,T=.009,tipL=.09;const P=[],I=[];
 // 斷面：左刃、前脊、右刃、後脊（菱形），從 L0 到 L1-tipL 等寬略收，最後收成尖
 const sec=(y,w,t)=>[[-w,y,0],[0,y,t],[w,y,0],[0,y,-t]];const rows=[sec(L0,W0,T),sec((L0+L1-tipL)/2,W0*.92,T*.95),sec(L1-tipL,W0*.8,T*.85)];
 rows.forEach(r=>r.forEach(p=>P.push(...p)));P.push(0,L1,0);const tip=P.length/3-1;
 for(let r=0;r<2;r++)for(let k=0;k<4;k++){const a=r*4+k,b=r*4+(k+1)%4,c=a+4,d=b+4;I.push(a,b,d,a,d,c)}
 for(let k=0;k<4;k++)I.push(8+k,8+(k+1)%4,tip);
 bl.setAttribute('position',new THREE.Float32BufferAttribute(P,3));bl.setIndex(I);const nb=bl.toNonIndexed();nb.computeVertexNormals();
 const steel=new THREE.MeshPhongMaterial({color:0xc9d3dc,specular:0xffffff,shininess:90,emissive:0x1a2430});
 const blade=new THREE.Mesh(nb,steel);g.add(blade);
 const brass=new THREE.MeshPhongMaterial({color:0xb08a3e,specular:0xffe2a0,shininess:60});const lea=new THREE.MeshLambertMaterial({color:0x4a2f1e});
 const guard=new THREE.Mesh(new THREE.BoxGeometry(.2,.028,.04),brass);guard.position.y=.1;g.add(guard);
 for(const s of[-1,1]){const k=new THREE.Mesh(new THREE.SphereGeometry(.021,8,6),brass);k.position.set(s*.1,.1,0);g.add(k)}
 const grip=new THREE.Mesh(new THREE.CylinderGeometry(.019,.021,.17,10),lea);grip.position.y=0;g.add(grip);
 const pom=new THREE.Mesh(new THREE.SphereGeometry(.03,10,8),brass);pom.position.y=-.095;g.add(pom);
 g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.frustumCulled=false}});g.userData.tipY=L1;g.userData.baseY=L0+.02;return g}
// 12-13 單手劍換成建模（m/SW1.json，美術第一件）：先放程式示意劍，模型載好就換掉，以後換主角也直接套用
//   模型座標：劍長沿 y（劍首 -0.951、護手 -0.408～-0.308、握把 -0.75～-0.41、劍尖 0.951），寬沿 x、厚沿 z，跟示意劍同方向
//   縮放 0.497 → 全長約 0.95 m（同示意劍）；握把中心對到掌心（示意劍的 y=0）
// 12-17 青鋼劍改用自己的模型（m/SW2.json，製作人 Meshy 12-17）：款式有 model 就換整把模型、不染色；沒有就用 SW1 依款式染色
//   SW2 量測：劍首 -0.958、握把 -0.82～-0.42、護手 -0.42～-0.30、劍尖 0.951，寬沿 x、厚沿 z，和 SW1 同方向、同長
//   SW3（赤銅）量測：劍首 -0.951、握把 -0.78～-0.43、護手 -0.43～-0.28、劍尖 0.951
const SWDEF={SW1:{f:'m/SW1.json',K:.497,G:-.58,tip:.951,base:-.308},SW2:{f:'m/SW2.json',K:.497,G:-.62,tip:.951,base:-.30},SW3:{f:'m/SW3.json',K:.497,G:-.60,tip:.951,base:-.28}};const SWP={};
function swLoad(n){const D=SWDEF[n]||SWDEF.SW1;return SWP[n]||(SWP[n]=loadGLB(D.f).then(gl=>{let m=null;gl.scene.traverse(o=>{if(o.isMesh&&!m)m=o});if(!m)throw new Error(n+' no mesh');
 m.name=n;m.material.roughness=.5;m.material.metalness=0;m.material.metalnessMap=null;return m}).catch(e=>{console.log(n+' fail',e.message);return null}))}
function sw1Load(){return swLoad('SW1')}
const swStyle=()=>window.__inv?.INV?.weaponStyle?.()||{tint:window.__inv?.INV?.weaponTint?.()??0xffffff};
// 依款式做一把掛在握點群組裡的劍（模型的位置是整數壓縮過的，解壓用的縮放、位移在節點上：要乘上去，不能蓋掉）
function swMake(m,st){const D=SWDEF[m.name]||SWDEF.SW1,c=m.clone();c.scale.copy(m.scale).multiplyScalar(D.K);c.position.copy(m.position).multiplyScalar(D.K);c.position.y-=D.G*D.K;c.castShadow=true;c.frustumCulled=false;
 c.material=m.material.clone();c.material.color.setHex(m.name==='SW1'?(st.tint??0xffffff):0xffffff);c.rotateY(Math.PI/2);   /* 12-15 製作人：劍鋒要朝前。實測揮砍最快的幾格，刃的寬向和劍尖速度夾角約 80°（劍面在前），繞劍身轉 90° */
 c.userData.tipY=(D.tip-D.G)*D.K;c.userData.baseY=(D.base-D.G)*D.K+.02;return c}
// 遠端與自己共用載入中的 Promise。沒有新封包時也要在載好後換劍。
async function swordMeshFor(st){
 const m=await swLoad(st?.model||'SW1')||await sw1Load()
 return m?swMake(m,st||{}):null
}
function sw1Apply(g,style=swStyle()){
 const gen=g.userData.swGen=(g.userData.swGen||0)+1
 swordMeshFor(style).then(c=>{
  if(!c||!g.parent||gen!==g.userData.swGen)return
  // 真劍由 swMake 複製獨立材質，換下時釋放，不動共用的貼圖與幾何。
  for(const old of g.children)if(old.userData.tipY)old.material.dispose()
  while(g.children.length)g.remove(g.children[0])
  g.add(c);g.userData.tipY=c.userData.tipY;g.userData.baseY=c.userData.baseY;CB.bem0=null
 })
}
// T82：獨立取樣上半身，保留原本走跑、轉向和混合器時間。遠端也用同一套掛點。
const DRAW_GRIP=24/54,DRAW_TIME=.46,SHEATHE_TIME=.69,STOW_DELAY=4;
// 12-17 穿狼皮肩披時背劍整把往外移（Spine2 本地 −z＝背後），劍身不穿進毛皮。精靈長直髮的掛點本來就在頭髮外，不動。
const CLOAK_OUT=.045;
function swordRig(root,sw,draw,sheathe,look){
 const hand=sw.parent,back=root.getObjectByName('mixamorigSpine2');
 if(!hand||!back)return null;
 window.F1?.setRack?.(back,sw);
 const V=THREE.Vector3,Q=THREE.Quaternion,grip=sw.position.clone(),held=sw.quaternion.clone();
 const baseRest=new V(-.165,.097,-.135),axis=new V(0,1,0),q=new Q(),inv=new Q(),v=new V(),tip=new V();
 // 背架沿肩胛到腰，刃面平貼背部。握住後才轉回出劍方向。
 const flat=new Q().setFromAxisAngle(axis,Math.PI/2),roll=new Q(),identity=new Q();
 const across=new V(.738,-.675,.02).normalize(),baseRack=new Q().setFromUnitVectors(axis,across).multiply(flat);
 // 肩胛擺動時讓出手肘掃過的空間，沿混合器權重過渡。握住前回到同一掛點。
 const walkSlot=new V(-.12,.085,-.137),walkRack=new Q().setFromUnitVectors(axis,new V(.808,-.59,-.025).normalize()).multiply(flat);
 const runSlot=new V(-.125,.087,-.146),runRack=new Q().setFromUnitVectors(axis,new V(.808,-.59,-.21).normalize()).multiply(flat);
 const weightOf=a=>a?.isRunning()?a.getEffectiveWeight():0;
 // 只有精靈長直髮沿髮束外緣掛劍，冠編長髮用一般貼背掛點，握柄、背掛和拔劍起點共用同一組偏移。造型切換不必重建骨架。
 const longRest=new V(),longRack=new Q();
 let rest=baseRest,rack=baseRack,rackZ=-.24;
 // 原片拿的是箭。短暫調整右上臂、前臂，使握柄中心對上不同身形的背架。
 const goal=new V(),end=new V(),pivot=new V(),target=new V(),current=new V(),jointQ=new Q();
 function reach(p){
  const k=SS(.27,.43,p)*(1-SS(.73,.87,p));if(!k||tracks.length!==4)return;
  hand.updateWorldMatrix(true,false);
  end.copy(grip).applyMatrix4(hand.matrixWorld);
  goal.copy(rest).lerp(v.set(-.31,.21,-.305),SS(.46,.64,p)).lerp(v.set(-.44,.22,-.13),SS(.64,.79,p));
  goal.applyMatrix4(back.matrixWorld).sub(end).multiplyScalar(k).add(end);
  for(let i=0;i<8;i++){
   const joint=i%2?hand.parent.parent:hand.parent;
   joint.getWorldPosition(pivot);
   current.subVectors(end,pivot).normalize();target.subVectors(goal,pivot).normalize();
   q.setFromUnitVectors(current,target);
   end.sub(pivot).applyQuaternion(q).add(pivot);
   joint.parent.getWorldQuaternion(jointQ);
   q.multiply(jointQ).premultiply(jointQ.invert());
   joint.quaternion.premultiply(q)
  }
 }
 const tracks=[];
 if(draw&&sheathe)for(const track of draw.tracks){
  const bone=root.getObjectByName(track.name.split('.')[0]),reverse=sheathe.tracks.find(t=>t.name===track.name);
  if(bone&&reverse)tracks.push({bone,base:new Q(),a:track.createInterpolant(),b:reverse.createInterpolant()})
 }
 const way=[new V(),new V(.2,-.8,-.55).normalize(),new V(-.52,-.83,-.32).normalize(),new V()],len=[0,0,0],aim=new Q(),path=new Q(),whole=new Q(),turnTo=new Q();let half=null,twist=0,known=false;
 const settled=new Q(),off=new Q();   // 拿穩時劍相對胸口的樣子
 // 人的手肘不反折：彎度用緩和的下限收住，手離背架差幾公分沒關係，劍跟著手走
 const chain=[hand.parent?.parent?.parent,hand.parent?.parent,hand.parent,hand].filter(Boolean),shown=chain.map(o=>o.quaternion.clone());let lagging=false,fresh=true;
 function elbow(){
  const fore=hand.parent,z=(look||CCH?.api?.S)?.sex==='f'?.364:.6,x=Math.sqrt(1-z*z);
  v.copy(axis).applyQuaternion(fore.quaternion);const bend=Math.atan2(-z*v.x+x*v.z,v.y),low=.33;
  if(bend<low&&bend>-1.2)fore.quaternion.premultiply(q.setFromAxisAngle(v.set(x,0,z),low-.26+.26*Math.exp((bend-low)/.26)-bend))
 }
 // 換手只有八格：每個關節一格最多轉 33 度，差的下一格補上。dt 沒給（遠端玩家）就不限
 function ease(dt,on){
  const most=dt>0&&!fresh&&(on||lagging)?.576*Math.min(3,dt*60):Infinity;fresh=!(dt>0);lagging=false;
  chain.forEach((o,i)=>{const a=shown[i].angleTo(o.quaternion);if(a>most){if(!on&&!posed)held0.push([o,o.quaternion.clone()]);o.quaternion.slerpQuaternions(shown[i],q.copy(o.quaternion),most/a);lagging=true}shown[i].copy(o.quaternion)})
 }
 const held0=[];
 let posed=false;
 function restore(){
  for(const[o,x]of held0.splice(0))o.quaternion.copy(x);
  if(!posed)return;
  for(let i=0;i<tracks.length;i++)tracks[i].bone.quaternion.copy(tracks[i].base);
  posed=false
 }
 function pose(p,reverse,dt=0){
  const style=look||CCH?.api?.S,long=style?.sex==='f'&&style.hair===8;
  if(long){
   rackZ=-.09;
   rest=longRest.set(-.168,.08,-.37-Math.max(0,(style.head||1)-1)*.32);
   rack=longRack.setFromUnitVectors(axis,v.set(.67,-.71,rackZ).normalize())
  }else{rest=baseRest;rack=baseRack;rackZ=-.24}
  if(p>0&&p<1){
   const weight=SS(0,.23,p)*(1-SS(.76,1,p));
   for(let i=0;i<tracks.length;i++){
    const t=tracks[i];t.base.copy(t.bone.quaternion);
    q.fromArray(reverse?t.b.evaluate((1-p)*sheathe.duration):t.a.evaluate(p*draw.duration)).normalize();
    t.bone.quaternion.slerp(q,weight)
   }
   reach(p);if(tracks.length===4)elbow();posed=true
  }
  ease(dt,p>0&&p<1);
  sw.userData.hairWeight=1-SS(.2,DRAW_GRIP,p);
  if(p<DRAW_GRIP||p>=1)half=null;
  if(p<DRAW_GRIP){
   if(sw.parent!==back)back.add(sw);
   sw.position.copy(rest);sw.quaternion.copy(rack);
   if(!long&&root===heroRoot){
    const carry=1-SS(0,.27,p),walk=carry*(weightOf(heroActs.MH_WALK)+weightOf(heroActs.Walking_Backwards)),run=carry*weightOf(heroActs.MH_RUN);
    if(walk){sw.position.lerp(walkSlot,walk);sw.quaternion.slerp(walkRack,walk)}
    if(run){sw.position.lerp(runSlot,run);sw.quaternion.slerp(runRack,run)}
   }
   if(!long&&root.userData.cloak)sw.position.z-=CLOAK_OUT;
   return
  }
  if(sw.parent!==hand)hand.add(sw);
  sw.position.copy(grip);sw.quaternion.copy(held);
  if(p>=1){hand.getWorldQuaternion(q);back.getWorldQuaternion(settled).invert().multiply(q).multiply(held);known=true;return}
  // 握住後沿固定的外側弧線抽出：先離背、劍尖繞過右側，再往前回到手上。整條路攤平均勻轉，滾轉也分攤，任何一格都不會忽然翻面。
  hand.getWorldQuaternion(inv).invert();back.getWorldQuaternion(q).premultiply(inv);   // q：胸口座標 → 手座標
  // 一握住就把劍柄帶進掌心。拖久了，轉腕那幾格柄還在手腕外面，會切進前臂三公分
  v.copy(rest);if(!long&&root.userData.cloak)v.z-=CLOAK_OUT;back.localToWorld(v);hand.worldToLocal(v);
  sw.position.lerpVectors(v,grip,SS(DRAW_GRIP,.54,p));
  aim.copy(q).invert().multiply(held);if(!known)settled.copy(aim);off.copy(aim).multiply(jointQ.copy(settled).invert());
  if(off.w<0)off.set(-off.x,-off.y,-off.z,-off.w);aim.copy(settled);
  const u=Math.min(1,Math.max(0,(p-.47)/.53)),k=.5*u+.5*u*u*(3-2*u);
  way[0].copy(axis).applyQuaternion(rack);way[3].copy(axis).applyQuaternion(aim);   // 手還在甩，不追著它跑：走向拿穩的樣子，最後才併到手上
  let all=0;for(let i=0;i<3;i++)all+=len[i]=way[i].angleTo(way[i+1]);
  const goneBy=k*all;path.copy(rack);
  for(let i=0,at=0;i<3;i++){turnTo.setFromUnitVectors(way[i],way[i+1]);const f=len[i]>1e-5?Math.min(1,Math.max(0,(goneBy-at)/len[i])):1;   // 走到第幾段
   whole.copy(i?whole:rack);if(f>0)path.copy(jointQ.identity().slerp(turnTo,f)).multiply(whole);whole.premultiply(turnTo);at+=len[i]}
  // 滾轉差多少：兩刃一樣，差半圈不必轉。半圈數在握住那格定下，之後接著上一格算，不會中途換邊
  jointQ.copy(whole).invert().multiply(aim);const raw=2*Math.atan2(jointQ.y,jointQ.w),PI=Math.PI;
  if(half===null){half=Math.round(raw/PI);twist=raw-half*PI}else{const d=raw-half*PI-twist;twist+=d-2*PI*Math.round(d/(2*PI))}
  path.multiply(jointQ.setFromAxisAngle(axis,k*twist+half*PI));
  sw.quaternion.copy(q).multiply(jointQ.identity().slerp(off,SS(.45,1,u))).multiply(path)
 }
 return {restore,pose}
}
const bladeState=CB.blade={rig:null,p:0,dir:0,idle:0,request:'',released:false,show:null};   // show：換手中畫面上的姿勢進度，沒在換是 null
function bladeInit(root,sw){
 const b=bladeState;
 b.rig?.restore();
 b.rig=swordRig(root,sw,heroActs.MH_DRAW?.getClip(),heroActs.MH_SHEATHE?.getClip());
 b.p=CB.engagedT>0||CB.atk||CB.guard||CB.cast||!heroActs.MH_DRAW?1:0;
 b.drawCue='';b.idle=b.dir=0;b.request='';b.rig?.pose(b.p,false)
}
/* 12-23 主武器、副武器：WS 是規則模組，LO 是裝了哪兩把（index.html 的 invInit 建好後放進來），SWP2 是換手的時間。沒載到就永遠是單手劍 */
let WS=null,LO=null,SWP2=null,swapBuf=0,swapWant='',swapAt='';   // 預約的換手兩種：swapBuf＝出招、施法中先按了，剩幾秒；swapWant＝模型還沒備妥的那一把。swapAt＝按下時裝的兩把
const handKind=()=>LO?LO.kind():'sw',swapping=()=>!!SWP2?.on,nextKind=()=>swapping()&&!SWP2.done?LO.other():handKind();   // nextKind：換到一半時按的技能，照換完那把判斷
function weaponReady(ws,lo){WS=ws;LO=lo;SWP2=ws.createSwap(()=>{mineHold(false);LO.toggle()});hbRender()}   // 剛敲完礦、鎬還在手上：收下去的是鎬，拿出來的是武器
function handChange(){hbInv()?.handChanged();hbRender();swapPaint();window.__save?.now('hotbar')}
// 出招只能在收招後段換。蓄力、施法、受擊、翻滾、倒下、攀繩、游泳、敲礦、對話、過場、開著視窗都不行
const canSwapNow=()=>canAct()&&!CB.charge&&!CB.dodge&&(!CB.atk||WS.recovering(CB.atk))&&!window.__mine?.MN?.on&&!QUI?.busy&&!(CINE.t<CINE.dur);
const armWaits=k=>typeof weaponTrial!=='undefined'&&!!weaponTrial?.waits(k==='sw'?'':k,true);
// 記住了、還在等：切換鈕的圖示閃，不出文字（12-24 製作人定案）
const swapMark=()=>swapEl?.classList.toggle('wait',!!swapWant);
// 預約的換手一起作廢。開任何視窗的當下就取消（畫面卡的時候，開了又關可能在同一格裡，等每格檢查會漏掉）
function swapDrop(){swapBuf=0;swapWant='';swapMark()}
{let v=window.RC_MODAL;Object.defineProperty(window,'RC_MODAL',{configurable:true,enumerable:true,get:()=>v,set(x){v=x;if(x)swapDrop()}})}
const swapPair=()=>LO.kind()+'/'+LO.other();
// 被打斷、離開原本的狀況、改了裝備：不能過一陣子自己換
const swapLost=()=>CB.hurt||CB.stun>0||CB.dead||P.climb||P.swim||window.RC_MODAL||QUI?.busy||CINE.t<CINE.dur||window.__mine?.MN?.on||swapPair()!==swapAt;
function swapWeapon(){if(!LO||swapping()||CB.dead||window.RC_MODAL)return;
 if(!LO.other()){dmgNum(headPos(),'還沒裝備副武器','warn');return}
 if(window.__mine?.MN?.on){dmgNum(headPos(),'敲礦中不能換武器','warn');return}
 if(!canSwapNow()){if(CB.atk||CB.cast||CB.dodge){swapBuf=.35;swapAt=swapPair()}return}   // 出招、施法、翻滾中早按了一點：一結束就換
 // 另一把的模型還沒備妥：先拿著原本這把，不收下去；記住這次按鍵，備妥立刻換，不必再按一次
 const o=LO.other();if(armWaits(o)){swapWant=o;swapAt=swapPair();swapBuf=0;swapMark();return}
 swapBuf=0;swapWant='';CB.queued=null;if(CB.atk)endAttack();if(CB.guard){CB.guard=false;afterAction()}
 const b=bladeState,inHand=b.p>=DRAW_GRIP||b.dir>0;b.request='';b.released=false;b.dir=0;b.idle=0;
 if(SWP2.start(inHand,b.p)&&inHand)rca('swordSheathe')}
/* 開著技能窗或背包就是在排快捷列：不用關掉，直接翻到另一套來設定 */
const barEditing=()=>!!window.RC_MODAL&&(!skw.hidden||!!document.querySelector('#rcPanel.bag:not([hidden])'));
function swapEdit(){if(!LO?.other()||swapping())return;if(inCombat())return toast('脫離交戰後才能設定另一套');LO.toggle();rca('swordSheathe');skwRender()}
const handTag=()=>(LO.on?'副武器・':'主武器・')+WS.KINDS[handKind()].name;
function stepSwap(dt){
 if((swapBuf>0||swapWant)&&swapLost())swapDrop();
 if(swapWant&&!swapping()&&!armWaits(swapWant)&&canSwapNow())swapWeapon();
 swapMark();
 if(swapBuf>0){swapBuf-=dt;if(!swapping()&&canSwapNow())swapWeapon()}
 if(!swapping())return false;
 const b=bladeState,bad=CB.dead||CB.hurt||CB.stun>0||CB.dodge||P.climb||P.swim;
 if(bad){b.p=SWP2.stop();b.show=null;b.request='';return false}
 const at=handKind(),s=SWP2.step(dt);b.p=s.p;const now=handKind(),arm=now==='sw'?null:weaponTrial;b.show=s.end?null:SWP2.look(arm?.grab?.(now)??DRAW_GRIP,[LO.other(),now],arm?arm.pace?.(now):WS.swordPace);if(now!==at)rca(b.p>0?'swordDraw':'swordSheathe');
 if(!s.end)return true;
 if(b.p===1)bladeGo();   // 換的時候按過的攻擊或技能，現在出手。收在背上的走原本的拔武器
 return b.p===1}
function waitBlade(request){
 const b=bladeState;
 if(swapping()){if(!b.request){b.request=request;b.released=false}return true}
 if(!b.rig||b.p===1||!heroActs.MH_DRAW)return false;
 if(window.RC_MODAL||P.climb||P.swim)return true;
 if(!b.request){b.request=request;b.released=false}
 b.dir=1;b.idle=0;return true
}
function cancelBlade(){
 const b=bladeState;
 b.request='';b.released=false;b.dir=0;b.p=b.p>=DRAW_GRIP?1:0
}
// 拔到一半翻滾，落地後會自動續拔。同一次拿取只響一次，格擋瞬間拔劍也走這裡。
function bladeDrawSound(b){
 const cue=CB.sword?.userData.pick?'pickHandle':'swordDraw';
 if(b.drawCue!==cue){rca(cue);b.drawCue=cue}
}
function bladeGo(){const b=bladeState,cmd=b.request;b.request='';
 if(!cmd||!b.p)return;
 if(cmd==='atk')tryAttack();
 else if(cmd==='heavy'){tryHeavy();if(b.released&&CB.charge)CB.charge.held=false}
 else {trySkill(cmd);if(cmd==='bowCharge'&&b.released)window.__cast20?.release()}
}
function stepBlade(dt){
 const b=bladeState;
 if(LO&&stepSwap(dt))return;
 if(!b.rig||!heroActs.MH_DRAW)return;
 if(CB.dead||CB.hurt||CB.stun>0||CB.dodge){cancelBlade();return}
 if(window.RC_MODAL||P.climb||P.swim){cancelBlade();return}
 // 格擋沿用原本即時防禦與精準窗，避免拔劍延誤反應。
 if(CB.guardHeld||CB.guard||CB.atk||CB.cast||CB.charge){if(b.p===0)bladeDrawSound(b);cancelBlade();b.idle=0;b.p=1;b.drawCue='';return}
 if(b.request||CB.lock||CB.engagedT>0){b.idle=0;if(b.p<1)b.dir=1}
 else if(b.p===1&&(b.idle+=dt)>=STOW_DELAY)b.dir=-1;
 if(!b.dir){b.drawCue='';return}
 if(b.dir>0&&b.p===0)bladeDrawSound(b);
 else if(b.dir<0&&b.p===1)rca(CB.sword?.userData.pick?'pickHandle':'swordSheathe');
 b.p=CL(b.p+dt*b.dir/(b.dir>0?DRAW_TIME:SHEATHE_TIME),0,1);
 if(b.p>0&&b.p<1)return;
 b.drawCue='';b.dir=0;b.idle=0;
 bladeGo()
}
function cbHeroReady(root){mhApply();let h=null;root.traverse(o=>{if(o.isBone&&/RightHand$/.test(o.name)&&!h)h=o});if(!h){console.log('combat: no hand');return}
 if(CB.sword&&CB.sword.parent)CB.sword.parent.remove(CB.sword);   /* 12-14 Astra T9：切換外觀回到快取身體時舊劍還掛在手上，先拿掉再掛新的 */
 const sw=makeSword();sw.rotation.set(Math.PI/2,0,0);root.updateMatrixWorld(true);const ws=h.getWorldScale(new THREE.Vector3()),hs=hero.getWorldScale(new THREE.Vector3());
 // 劍在世界的長度固定（全長約 0.92 m，比照動作實驗室），手骨縮放抵消掉；握把中心在掌心前 0.08 m
 sw.scale.set(hs.x/ws.x,hs.y/ws.y,hs.z/ws.z);sw.position.set(0,.08*hs.y/ws.y,.02*hs.z/ws.z);if(typeof HANDC!=='undefined'&&HANDC){const qi=HANDC.clone().invert();sw.quaternion.premultiply(qi);sw.position.applyQuaternion(qi)}   /* 12-14 創角身體手骨方向不同：反轉回原本設計的劍角度 */CB.handWS=ws.x;h.add(sw);CB.sword=sw;heroHandSword=h;bladeInit(root,sw);sw1Apply(sw)}
// ---------- 拖影（劍身外側的軌跡；每格取樣一次，用 Catmull-Rom 曲線補成平滑弧線；0.16 秒內淡出，命中停頓時凍住） ----------
const TRMAX=72,TRSUB=5;const trG=new THREE.BufferGeometry();trG.setAttribute('position',new THREE.BufferAttribute(new Float32Array(TRMAX*2*3),3));trG.setAttribute('a',new THREE.BufferAttribute(new Float32Array(TRMAX*2),1));
{const I=[];for(let i=0;i<TRMAX-1;i++){const a=i*2,b=a+1,c=a+2,d=a+3;I.push(a,c,b,b,c,d)}trG.setIndex(I)}
const trM=new THREE.ShaderMaterial({uniforms:{uC:{value:new THREE.Color(0xdff6ff)}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
 vertexShader:'attribute float a;varying float va;void main(){va=a;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'uniform vec3 uC;varying float va;void main(){gl_FragColor=vec4(uC,va*.8);}'});
const trail=new THREE.Mesh(trG,trM);trail.frustumCulled=false;trail.visible=false;trail.renderOrder=5;scene.add(trail);const TRS=[],TRL=.16;
const cr=(p0,p1,p2,p3,u,o)=>{const u2=u*u,u3=u2*u;return o.set(0,0,0).addScaledVector(p0,-.5*u3+u2-.5*u).addScaledVector(p1,1.5*u3-2.5*u2+1).addScaledVector(p2,-1.5*u3+2*u2+.5*u).addScaledVector(p3,.5*u3-.5*u2)};
const _b=new THREE.Vector3(),_t=new THREE.Vector3();
const TRPOOL=[];
function trailPush(on,col,gdt){for(const q of TRS)q.a+=gdt;while(TRS.length&&TRS[TRS.length-1].a>TRL)TRPOOL.push(TRS.pop());
 if(on&&CB.sword){const s=CB.weaponFX||CB.sword;s.updateMatrixWorld(true);CB.swTip.set(0,s.userData.tipY+.03,0).applyMatrix4(s.matrixWorld);CB.swBase.set(0,s.userData.baseY+(s.userData.tipY-s.userData.baseY)*.42,0).applyMatrix4(s.matrixWorld);
  const q0=TRS[0];if(!q0||q0.t.distanceToSquared(CB.swTip)>1e-6){const q=TRPOOL.pop()||{b:new THREE.Vector3(),t:new THREE.Vector3(),a:0};q.b.copy(CB.swBase);q.t.copy(CB.swTip);q.a=0;TRS.unshift(q)}   /* 12-14 Codex #12：樣本物件重複使用，不每格新建 */trM.uniforms.uC.value.setHex(col||0xdff6ff)}
 const n=TRS.length;if(n<2){trail.visible=false;return}trail.visible=true;const p=trG.attributes.position.array,al=trG.attributes.a.array;let k=0;
 for(let i=0;i<n-1&&k<TRMAX;i++){const A=TRS[Math.max(0,i-1)],B=TRS[i],C=TRS[i+1],D=TRS[Math.min(n-1,i+2)];
  for(let j=0;j<TRSUB&&k<TRMAX;j++){const u=j/TRSUB;cr(A.b,B.b,C.b,D.b,u,_b);cr(A.t,B.t,C.t,D.t,u,_t);const age=B.a+(C.a-B.a)*u,f=Math.pow(Math.max(0,1-age/TRL),1.4);
   p[k*6]=_b.x;p[k*6+1]=_b.y;p[k*6+2]=_b.z;p[k*6+3]=_t.x;p[k*6+4]=_t.y;p[k*6+5]=_t.z;al[k*2]=f*.04;al[k*2+1]=f;k++}}
 if(k<TRMAX){const Z=TRS[n-1];p[k*6]=Z.b.x;p[k*6+1]=Z.b.y;p[k*6+2]=Z.b.z;p[k*6+3]=Z.t.x;p[k*6+4]=Z.t.y;p[k*6+5]=Z.t.z;al[k*2]=0;al[k*2+1]=0;k++}
 trG.setDrawRange(0,(k-1)*6);trG.attributes.position.needsUpdate=true;trG.attributes.a.needsUpdate=true}
// ---------- 火花、衝擊環、地面提示 ----------
const SPN=160;const spG=new THREE.BufferGeometry();spG.setAttribute('position',new THREE.BufferAttribute(new Float32Array(SPN*3),3));spG.setAttribute('a',new THREE.BufferAttribute(new Float32Array(SPN),1));spG.setAttribute('c',new THREE.BufferAttribute(new Float32Array(SPN*3),3));
const spM=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{uS:{value:1}},
 vertexShader:'attribute float a;attribute vec3 c;varying float va;varying vec3 vc;uniform float uS;void main(){va=a;vc=c;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=uS*(.025+.05*a)/(-mv.z);gl_Position=projectionMatrix*mv;}',
 fragmentShader:'varying float va;varying vec3 vc;void main(){if(va<=0.)discard;vec2 d=gl_PointCoord-.5;float r=length(d);if(r>.5)discard;gl_FragColor=vec4(vc*(1.-r*1.6)*1.6,va*(1.-r*2.));}'});
const sparks=new THREE.Points(spG,spM);sparks.frustumCulled=false;sparks.renderOrder=6;scene.add(sparks);const SP=[];for(let i=0;i<SPN;i++)SP.push({l:0,L:1,p:new THREE.Vector3(),v:new THREE.Vector3(),c:new THREE.Color()});
function burst(pos,n,col,spd=6,life=.28,up=1.5){let k=0;for(const s of SP){if(s.l>0)continue;s.l=s.L=life*(.6+Math.random()*.6);s.p.copy(pos);s.v.set(Math.random()-.5,Math.random()*.6-.1+up*.2,Math.random()-.5).normalize().multiplyScalar(spd*(.4+Math.random()*.8));s.c.setHex(col);if(++k>=n)break}}
function gather(c,n,col,r){let k=0;for(const s of SP){if(s.l>0)continue;const d=new THREE.Vector3(Math.random()-.5,Math.random()-.3,Math.random()-.5).normalize();s.l=s.L=.24;s.p.copy(c).addScaledVector(d,r);s.v.copy(d).multiplyScalar(-r/.2);s.v.y+=9*.12;s.c.setHex(col);if(++k>=n)break}}
function stepSparks(dt){const p=spG.attributes.position.array,a=spG.attributes.a.array,c=spG.attributes.c.array;let i=0;for(const s of SP){if(s.l>0){s.l-=dt;s.v.y-=9*dt;s.v.multiplyScalar(Math.exp(-dt*4));s.p.addScaledVector(s.v,dt)}
  p[i*3]=s.p.x;p[i*3+1]=s.p.y;p[i*3+2]=s.p.z;a[i]=Math.max(0,s.l/s.L);c[i*3]=s.c.r;c[i*3+1]=s.c.g;c[i*3+2]=s.c.b;i++}spG.attributes.position.needsUpdate=spG.attributes.a.needsUpdate=spG.attributes.c.needsUpdate=true;spM.uniforms.uS.value=renderer.domElement.height/2}
// 命中閃光：面向鏡頭的星形閃光（0.12 秒放大淡出）
const flashTex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');const r=g.createRadialGradient(64,64,0,64,64,64);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.25,'rgba(255,240,200,.8)');r.addColorStop(1,'rgba(255,200,120,0)');g.fillStyle=r;g.fillRect(0,0,128,128);
 g.globalCompositeOperation='lighter';g.fillStyle='rgba(255,255,255,.9)';for(let k=0;k<4;k++){g.save();g.translate(64,64);g.rotate(k*Math.PI/4);g.beginPath();g.moveTo(-64,0);g.lineTo(0,-5);g.lineTo(64,0);g.lineTo(0,5);g.fill();g.restore()}return new THREE.CanvasTexture(c)})();
const FL=[];for(let i=0;i<6;i++){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:flashTex,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,color:0xffffff}));s.visible=false;s.renderOrder=7;scene.add(s);FL.push({s,t:1,L:.12,sz:1})}
function flash(pos,sz,col,L=.12){const f=FL.find(q=>q.t>=q.L)||FL[0];f.t=0;f.L=L;f.sz=sz;f.s.position.copy(pos);f.s.material.color.setHex(col);f.s.visible=true;f.s.material.rotation=Math.random()*3}
function stepFlash(dt){for(const f of FL){if(f.t>=f.L){f.s.visible=false;continue}f.t+=dt;const u=Math.min(1,f.t/f.L);f.s.scale.setScalar(f.sz*(.7+.6*u));f.s.material.opacity=.85*(1-u*u)}}
// 地面提示（敵人出招範圍）：扇形或長方形，預備期間由內往外填滿，出手瞬間變亮
const telMat=()=>new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms:{uF:{value:0},uA:{value:0}},polygonOffset:true,polygonOffsetFactor:-4,
 vertexShader:'varying vec2 vu;void main(){vu=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'uniform float uF,uA;varying vec2 vu;void main(){float edge=smoothstep(.0,.06,vu.x)*smoothstep(1.,.94,vu.x)*smoothstep(.0,.04,vu.y)*smoothstep(1.,.96,vu.y);float fill=step(vu.y,uF);vec3 c=mix(vec3(1.,.35,.15),vec3(1.,.85,.4),uA);float a=(.16+.32*fill+.5*(1.-edge))*(.55+.45*uA);gl_FragColor=vec4(c,a*.85);}'});
function makeTel(kind,len,wid){let g;if(kind==='rect'){g=new THREE.PlaneGeometry(wid,len,1,1);g.rotateX(Math.PI/2);g.translate(0,.06,len/2)}
 else{const seg=24,P=[],U=[],I=[];const a0=-wid/2*Math.PI/180,a1=wid/2*Math.PI/180;for(let r=0;r<=1;r++)for(let k=0;k<=seg;k++){const a=a0+(a1-a0)*k/seg,rr=r?len:.3;P.push(Math.sin(a)*rr,.06,Math.cos(a)*rr);U.push(k/seg,r)}
  for(let k=0;k<seg;k++){const a=k,b=k+1,c=seg+1+k,d=c+1;I.push(a,c,b,b,c,d)}g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(U,2));g.setIndex(I)}
 const m=new THREE.Mesh(g,telMat());m.renderOrder=3;m.visible=false;m.userData.tel=1;scene.add(m);return m}
// ---------- 傷害數字、血條 ----------
// T68：數字節點與世界座標重用，先畫較早出現的字。新命中往兩側排，鏡頭移動時再避讓。
const dmgLayer=document.createElement('div');dmgLayer.id='dmgL';document.body.appendChild(dmgLayer);
const hitStyle=document.createElement('style');
hitStyle.textContent=`
#dmgL .dn{font-weight:900;font-variant-numeric:tabular-nums;paint-order:stroke fill;-webkit-text-stroke:4px #1a0d10;text-shadow:0 3px 2px #150810,0 4px 7px #100815da}
#dmgL .dn.num{font-family:Arial,sans-serif;font-size:32px;color:#fffdf3}
#dmgL .dn.num.hv{font-size:39px;color:#ffaf51}
#dmgL .dn.num.big{font-size:46px;color:#ffed54;-webkit-text-stroke-width:6px}
#dmgL .dn.num.hurt{font-size:37px;color:#ff6059;-webkit-text-stroke-color:#300815}
#dmgL .dn.num.blk{font-size:28px;color:#bdeaff}
#dmgL .dn.peer{filter:opacity(.85)}
#dmgL .danger{position:absolute;left:0;top:0;width:26px;height:26px;box-sizing:border-box;border-radius:5px;background:#bd1c14;border:2px solid #ffe19b;box-shadow:0 0 0 2px #300d0b,2px 2px 6px #210606a8}
#dmgL .danger b{display:block;text-align:center;transform:rotate(-45deg);font:900 23px/22px Arial,sans-serif;color:#fff8da;text-shadow:0 1px 2px #42140a}
`;
document.head.appendChild(hitStyle);
const DN=[],numV=new THREE.Vector3();
for(let i=0;i<48;i++){
 const e=document.createElement('div');e.hidden=true;dmgLayer.appendChild(e);
 DN.push({e,p:new THREE.Vector3(),t:0,L:0,x:0,y:0,w:0,h:0,dx:0,draw:false,peer:false})
}
// 只在新手引導框顯示或尺寸改變時讀取版面，避免每格強迫瀏覽器重新排版。
let numFirst=0,numLive=0,guideEl=null,guideRect=null,alertCount=0;
const alertX=new Float32Array(48),alertY=new Float32Array(48);
function measureGuide(){guideRect=guideEl&&!guideEl.hidden?guideEl.getBoundingClientRect():null}
const guideWatch=typeof ResizeObserver==='function'?new ResizeObserver(measureGuide):null;
addEventListener('resize',measureGuide);
function safeTop(x,w){
 return guideRect&&guideRect.height&&x+w>guideRect.left&&x-w<guideRect.right?guideRect.bottom+6:4
}
function dmgNum(pos,txt,cls,peer=false){
 // 12-16 製作人：「Lv.4 學會」這類警訊會亂飄 → 主角自己的警訊只在頭頂出一個：同一句還在顯示就不再生新的，換句話就沿用同一格重播；位置每格跟著頭頂走。
 if(cls==='warn'&&!peer&&Math.hypot(pos.x-hero.position.x,pos.z-hero.position.z)<.6){
  for(let j=0;j<numLive;j++){const w=DN[(numFirst+j)%DN.length];if(w.warnSelf&&w.t<w.L){if(w.e.textContent===txt&&w.t<.55)return;w.e.textContent=txt;w.t=0;w.w=w.h*txt.length+8;return}}
 }
 const numeric=!cls||cls==='hv'||cls==='big'||cls==='hurt'||cls==='arm'||cls==='blk';
 let lane=0;
 for(let j=0;j<numLive;j++){
  const prev=DN[(numFirst+j)%DN.length];
  if(prev.t<prev.L&&prev.p.distanceToSquared(pos)<5)lane++
 }
 if(numLive===DN.length){numFirst=(numFirst+1)%DN.length;numLive--}
 const d=DN[(numFirst+numLive++)%DN.length];
 d.e.className='dn '+(numeric?'num ':'')+(cls||'')+(peer?' peer':'');d.e.textContent=txt;
 d.p.copy(pos);d.t=0;d.L=numeric?(cls==='big'?1.18:1.02):/^loot/.test(cls||'')?1.9:.8;d.peer=peer;d.self=!peer&&Math.hypot(pos.x-hero.position.x,pos.z-hero.position.z)<.18;   /* 12-15 loot＝擊殺直接入袋的「＋3 金幣　＋獸肉」：停留久一點 */
 d.h=numeric?(cls==='big'?46:cls==='hv'||cls==='hurt'?39:32):24;
 d.w=d.h*(numeric?.6:1)*txt.length+8;
 d.dx=lane?(lane%2?-1:1)*(48+14*(lane%4)):0
 d.warnSelf=cls==='warn'&&!peer&&Math.hypot(pos.x-hero.position.x,pos.z-hero.position.z)<.6;if(d.warnSelf){d.dx=0;d.L=1.1}
}
function stepNums(dt){
 if(!guideEl&&window.__tut){
  guideEl=document.querySelector('.rc-tut');
  if(guideEl){measureGuide();guideWatch?.observe(guideEl)}
 }
 alertCount=0;
 if(!OLD_FX)stepAlerts();
 for(let i=0;i<numLive;i++){
  const d=DN[(numFirst+i)%DN.length],e=d.e;
  d.draw=false;d.t+=dt;
  if(d.t>=d.L){if(!e.hidden)e.hidden=true;continue}
  if(d.warnSelf)d.p.copy(hero.position).y+=2.25;
  numV.copy(d.p).project(camera);
  // 第一人稱的自身受擊點可能在鏡頭後，近身數字移入視野後仍走共用避讓與排版。
  const outside=!Number.isFinite(numV.x+numV.y+numV.z)||Math.abs(numV.z)>1||Math.abs(numV.x)>1.1||Math.abs(numV.y)>1.1;
  if(first&&(d.self||d.p.distanceToSquared(camera.position)<16)){
   if(d.self||outside)numV.set(.16,-.02,0);
   else numV.y=CL(numV.y,-.36,.36)
  }else if(outside){e.hidden=true;continue}
  const u=d.t/d.L,scale=(d.peer?.88:1)*(u<.07?.76+u*8:u<.20?1.32-(u-.07)*2.46:1);
  const hw=d.w*.62,hh=d.h*.61+4;
  const anchor=(numV.x*.5+.5)*innerWidth,dir=d.dx<0?-1:1;
  let x=CL(anchor+d.dx,hw,innerWidth-hw);
  let y=Math.max(safeTop(x,hw)+hh,(.5-numV.y*.5)*innerHeight-18-83*u*(2-u));
  // 同一波連擊優先往兩側排，靠近畫面邊緣再換列。保留已讓出的空間，不在舊字淡出時跳回。
  for(let pass=0;pass<6;pass++){
   let next=x;
   for(let j=0;j<alertCount;j++){
    if(Math.abs(x-alertX[j])<hw+25&&Math.abs(y-alertY[j])<hh+25)next=alertX[j]+dir*(hw+26)
   }
   for(let j=0;j<i;j++){
    const a=DN[(numFirst+j)%DN.length];
    if(!a.draw||Math.abs(y-a.y)>hh+a.h*.61+4)continue;
    const gap=hw+a.w*.62;
    if(Math.abs(x-a.x)<gap)next=a.x+dir*(gap+1)
   }
   if(next===x)break;
   if(next<hw||next>innerWidth-hw||Math.abs(next-anchor)>245){y+=2*hh;x=CL(anchor,hw,innerWidth-hw)}
   else x=next
  }
  if(Math.abs(x-anchor)>Math.abs(d.dx))d.dx=x-anchor;
  d.draw=true;d.x=x;d.y=y;
  if(e.hidden)e.hidden=false;
  e.style.transform=`translate3d(${x}px,${y}px,0) translate(-50%,-50%) scale(${scale})`;
  e.style.opacity=u>.68?(1-u)/.32:1
 }
 while(numLive&&DN[numFirst].t>=DN[numFirst].L){numFirst=(numFirst+1)%DN.length;numLive--}
}
// 線型衝撞從出手起即可能接觸。定點命中的旋身、爪擊、落地則接續計入 M.at。
function stepAlerts(){
 for(let i=0;i<MOBS.length;i++){
  const m=MOBS[i],c=m.cb;
  if(!c||!c.alert)continue;
  const e=c.alert,wind=c.st==='wind',T=(wind||c.st==='strike')&&c.tel[c.mv];
  if(!T||!T.visible||m.hide){if(!e.hidden)e.hidden=true;continue}
  const left=(wind?c.wind:0)+(c.moves[c.mv].at||0)-c.t;
  const flash=left>0&&left<.15?Math.sin(Math.PI*left/.15):0;
  T.material.uniforms.pulse.value=flash;
  if(!wind||!m.g.visible||Math.hypot(m.X-P.X,m.Y-P.Y)>32){if(!e.hidden)e.hidden=true;continue}
  numV.set(m.X-600,m.y+2.25,550-m.Y).project(camera);
  if(Math.abs(numV.z)>1||Math.abs(numV.x)>1||Math.abs(numV.y)>1){e.hidden=true;continue}
  if(e.hidden)e.hidden=false;
  const x=(numV.x*.5+.5)*innerWidth,y=Math.max(safeTop(x,23)+21,(.5-numV.y*.5)*innerHeight);
  if(alertCount<alertX.length){alertX[alertCount]=x;alertY[alertCount++]=y}
  e.style.transform=`translate3d(${x}px,${y}px,0) translate(-50%,-50%) rotate(45deg) scale(${1+.24*flash})`
 }
}
// ---------- 地面範圍提示：line 長方形、cone 扇形、leap 落點圓 ----------
// T41：只讀攻擊資料。方格貼合腳下行走面，著色器用公尺裁出判定邊界。
// 直線兩側的斜紋是膠囊碰撞時才會觸發的外緣；白線跑滿表示前搖結束。
// 12-19 拍片用：宣傳片鏡頭（__dbg.shot.clean）隱藏地面預警與鎖定環，玩家不會觸發
function filmHide(){lockRing.visible=false;scene.traverse(o=>{if(o.userData.tel)o.visible=false})}
window.__filmHide=filmHide
function warningMesh(C,M){
 const line=M.shape==='line',cone=M.shape==='cone',r=(M.r||0)+(cone||M.shape==='circle'?C.body*.5:0)+.35-(M.mouth||0);
 const width=line?M.w+0.7+2*C.body:2*r,depth=line?M.dash+C.body+.9:2*r;
 const g=new THREE.PlaneGeometry(width,depth,line?6:12,line?24:12);
 g.rotateX(-Math.PI/2);
 if(line)g.translate(0,0,depth/2-.4*C.body);
 const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
  uniforms:{uF:{value:0},uA:{value:0},pulse:{value:0},shape:{value:M.mouth?3:line?0:cone?1:2},radius:{value:line?M.w*.5+.35:r},
    arc:{value:cone?M.arc+.12:0},endZ:{value:depth},startZ:{value:line?-.4*C.body:0},extra:{value:0}},
  vertexShader:`varying vec2 v;void main(){v=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 v;uniform float uF,uA,pulse,shape,radius,arc,startZ,endZ,extra;
   void main(){
    float d=length(v),edge=radius-d,t=d/radius,hatch=0.,mark=0.;
    if(shape<.5){
     float side=radius-abs(v.x),cap=min(v.y-startZ,endZ-v.y);
     if(cap<0.||side < -extra)discard;
     hatch=step(side,0.);
     edge=min(abs(side),cap);t=(v.y-startZ)/(endZ-startZ);
     mark=1.-smoothstep(.015,.08,abs(fract((v.y+abs(v.x)*.65)*.63)-.5));
    }else if(shape>2.5){
     // 嘴尖為頂點，兩側直線到同一段圓弧。沒有身體中心的保底圓。
     edge=min(edge,v.y*sin(arc)-abs(v.x)*cos(arc));
    }else if(shape<1.5){
     float a=atan(abs(v.x),v.y+.00001);
     edge=min(edge,max(.9-d,(arc-a)*d));
    }
    if(edge<0.)discard;
    // 深色邊線壓住亮地面，米白內緣在暗草地上仍能辨識。保留衝撞兩側的斜紋緩衝區。
    float ink=1.-smoothstep(.045,.075,edge);
    float rim=1.-smoothstep(.13,.18,edge);
    float front=1.-smoothstep(.007,.026,abs(t-uF));
    float fill=1.-smoothstep(uF-.015,uF+.015,t);
    vec3 col=mix(vec3(.77,.025,.055),vec3(1.,.30,.025),uF);
    col=mix(col,vec3(1.,.79,.33),.42*mark+.5*pulse);
    col=mix(col,vec3(1.,.96,.73),max(front,rim));
    col=mix(col,vec3(.27,.035,.045),ink);
    float opacity=.32+.22*uF+.20*fill+.21*pulse+.09*mark;
    opacity=mix(opacity,1.,max(front,rim));
    if(hatch>.5)opacity*=.12+.62*step(.5,fract((v.x+v.y)*2.4));
    gl_FragColor=vec4(col,min(1.,opacity)*(1.-.28*uA*(1.-pulse)));
   }`});
 const mesh=new THREE.Mesh(g,mat);
 mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=3;
 mesh.userData.warn={pl:[],wk:[],range:Math.max(width,depth),next:-1,heading:0};
 mesh.userData.tel=1;scene.add(mesh);return mesh
}
function fitWarning(m,T,M){
 const c=m.cb,w=T.userData.warn,U=T.material.uniforms,leap=M.shape==='leap';
 const a=leap?0:m.head+(M.dir||0),s=Math.sin(a),co=Math.cos(a);
 const X=leap?c.lx:M.mouth?m.X+s*M.mouth:m.X,Y=leap?c.ly:M.mouth?m.Y+co*M.mouth:m.Y;
 const h=leap?mobSupport(X,Y,m):m.y,croc=m.sp==='croc'||m.sp==='capy';
 if(M.shape==='line'){
  // 以現有掃掠預測可通過的距離；最後一格再核對，絕不回寫攻擊位置。
  if(c.t===0||c.t>=c.wind||c.t>=w.next||Math.abs(a-w.heading)>.12){
   const reach=mobReach(X,Y,a,M.dash,m);
   U.endZ.value=(reach+.25>M.dash?M.dash:reach)+c.body*.6+.9;
   w.next=c.t+.12;w.heading=a
  }
  U.extra.value=m.sp==='capy'?0:c.capW||0
 }
 if(w.x===X&&w.y===Y&&w.a===a&&w.h===h&&(!croc||w.tide===tide))return;
 if(croc)w.tide=tide;
 w.x=X;w.y=Y;w.a=a;w.h=h;
 walkNear(X,Y,w.range,w);
 const data=T.geometry.attributes.position,p=data.array;
 for(let i=0;i<p.length;i+=3){
  const x=X-co*p[i]+s*p[i+2],y=Y+s*p[i]+co*p[i+2];
  let top=walkTop(x,y,h+.6,w)
  if(croc){
   // 水面頂點不隨法線波動。與原地面同留 6.5 cm，逐點取高，跨岸不切整張平面。
   // 河面網格在高潮時延伸至乾岸，可能超出 waterAt 的 1.5 m 遊戲判定帶。
   let water=waterAt(x,y)
   if(water< -1e8&&m.crocRiver){
    const path=m.crocRiver.P,n=near(path,x,y,waterNear),a=path[n.i],b=path[n.i+1]
    if(n.d<L(a[3],b[3],n.t)/2+5){const z=L(a[2],b[2],n.t);water=z+TIDE[tide]*tf(z)}
   }
   if(water>top)top=water
  }
  p[i+1]=top-h+.065
 }
 data.needsUpdate=true;
 T.position.set(X-600,h,550-Y);T.rotation.y=Math.PI-a
}
function makeTel2(shape,len,wid){let g;
 if(shape==='line'){g=new THREE.PlaneGeometry(wid,len,1,1);g.rotateX(Math.PI/2);g.translate(0,.06,len/2)}
 else if(shape==='leap'){const seg=40,P=[],U=[],I=[];for(let r=0;r<=1;r++)for(let k=0;k<=seg;k++){const a=k/seg*Math.PI*2,rr=r?len:.05;P.push(Math.sin(a)*rr,.06,Math.cos(a)*rr);U.push(k/seg,r)}
  for(let k=0;k<seg;k++){const a=k,b=k+1,c=seg+1+k,d=c+1;I.push(a,c,b,b,c,d)}g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(U,2));g.setIndex(I)}
 else return makeTel('arc',len,wid);
 const m=new THREE.Mesh(g,telMat());m.renderOrder=3;m.visible=false;m.userData.tel=1;scene.add(m);return m}
const WHIFF={rec:.3,skid:.75};
// ---------- 敵人設定（照遊戲 MON.wolf、MOVES.wolf_*） ----------
const MOBCB={
 // 普通鱷魚。出生時依各自等級套 monStats 和 MOB_K，這裡的基準是 Lv8。
 // 個體出生時由 monStats 取等級值，招式共用 capy_motion。
 capy:{name:'潮背水豚',lv:6,hp:200,dmg:16,speed:5.5,aggro:5,orbit:3,pace:.6,body:.85,moves:{},
  idle:'capy_idle',walk:'capy_walk',run:'capy_walk',trot:'capy_walk',hitL:'light',hitH:'heavy',death:['dead','dead'],fall:.68},
 croc:{name:'鱷魚',lv:8,hp:395,dmg:30,hostile:1,speed:1.16,aggro:8,orbit:3,pace:1.1,body:1.32,h:.42,mass:1.2,
  moves:{croc_lunge:{name:'衝咬',clip:'croc_lunge',shape:'line',wind:.8,strike:.35,recover:.9,dash:4,w:1.6,min:2.8,max:5,dmg:1,wrec:0},
   croc_snap:{name:'岸上咬',clip:'croc_snap',shape:'cone',mouth:1.67,wind:.5,strike:.2,recover:.7,r:3,arc:.8,at:.1,dmg:1,min:0,max:3}},
  idle:'croc_idle',walk:'croc_walk',run:'croc_walk',trot:'croc_walk',hitL:'light',hitH:'heavy',death:['dead','dead'],fall:.68},
 wolf:{name:'灰狼',lv:4,hostile:1,hp:166,dmg:25,speed:6.6,aggro:14,orbit:4.6,body:.92,   /* 12-14 body 照遊戲算法乘體型：MON.wolf.body .8 × size 1.15 */
 h:.5,mass:1,
 moves:{wolf_bite:{name:'撲咬',clip:'wolf_bite',shape:'line',wind:.6,strike:.34,recover:.75,dash:7.4,w:1.6,min:2.4,max:6.2,dmg:1,off:.15},
  wolf_snap:{name:'啃咬',clip:'wolf_snap',shape:'cone',wind:.42,strike:.18,recover:.55,dash:.6,r:2.8,arc:.8,at:.06,dmg:.7,min:0,max:2.6,off:.1},
  wolf_leap:{name:'飛撲',clip:'wolf_leap',shape:'leap',wind:.8,strike:.5,recover:.9,r:2.3,min:6,max:10,dmg:1.25,at:.5,cd:4,heavy:1,off:.15}},
 idle:'wolf_idle',walk:'wolf_walk',run:'wolf_gallop',trot:'wolf_trot',hitL:'wolf_hit1',hitH:'wolf_hitHeavy',death:['wolf_deathL','wolf_deathR']},
 // 野豬（遊戲 MON.boar：中立、pace 0.75 出招比較慢；MOVES.boar_*）
 boar:{name:'野豬',lv:3,hp:280,dmg:23,speed:5.4,aggro:11,orbit:5.2,pace:.75,body:.935,   /* 12-14 body .85 × size 1.1（照遊戲） */
 h:.55,mass:1.2,
 moves:{boar_charge:{name:'衝撞',clip:'boar_charge',shape:'line',wind:.78,strike:.6,recover:1.05,dash:11,w:1.9,min:3.4,max:10.5,dmg:1,heavy:1,off:.2},
  boar_spin:{name:'甩牙旋身',clip:'boar_spin',shape:'circle',wind:.5,strike:.3,recover:.6,r:3.0,at:.14,dmg:.8,min:0,max:3.0,off:.2},
  boar_kick:{name:'後蹬',clip:'boar_kick',shape:'cone',wind:.4,strike:.2,recover:.5,r:3.1,arc:.8,dir:Math.PI,at:.08,dmg:.75,min:0,max:3.2,behind:1,track:0,off:.2}},
 idle:'boar_idle',walk:'boar_walk',run:'boar_trot',trot:'boar_walk',hitL:'boar_hit1',hitH:'boar_hitHeavy',hitHoff:.2,death:['boar_deathL','boar_deathR'],runTs:1.6},
 // 12-15 菁英夜鉤猞（主線 04，薩洛坡舊信號柱 Lv.5）。設計文件只寫「虎變體」與招牌招，沒有數值 → 照遊戲 monStats('tiger',5,菁英)：
 //   生命 340×0.87×4＝1183、傷害 38×0.87×1.3＝43、速度 7.7、aggro 18、orbit 7.5、pace 1.3。招式先用猛虎的低撲、飛撲（Astra T14 撲擊模組）；
 //   爪擊、招牌「側向長撲→落空前腳陷地」等 Astra 離線動作做好再加。body 依地圖模型大小（體長 1.35 m，比照灰狼比例）
 /* 12-15 晚 製作人要我們判斷難度：Astra T56 三次實走都倒下兩次；生命是前段三隻灰狼合計的 4.15 倍、比本體同級菁英悍豬多 22%。
    決定只把任務版生命 1183 → 592（＝340×0.87×2），傷害、速度、招式時序、狂暴規則不動，全域菁英倍率不動。 */
 /* 12-16 製作人：「夜鉤猞數值調成 3～4 倍，目前太簡單」「怪物數值 1.5～2 倍」「夜鉤猞應是灰狼的 1.5～2 倍大」。
    決定：灰狼、野豬生命與傷害 ×1.75；夜鉤猞生命 592 → 2072（×3.5），傷害 43 → 86（×2：照 ×3.5 會是 150，Lv5 主角生命約 184，兩下倒地、幾乎沒有失誤空間）；
    體型改成灰狼約 1.55 倍（地圖體長 1.35 → 4.4 m），身體膠囊、招式距離跟著放大；出場改成在玩家正前方現身、先對峙 2.4 秒才進攻（不再從背後突襲）。 */
 lynx:{name:'夜鉤猞',lv:5,elite:1,hostile:1,hp:2072,dmg:86,speed:7.7,aggro:22,orbit:9.5,pace:1.3,body:1.45,
 h:.9,mass:2.2,
 moves:{tiger_lunge:{name:'低撲',clip:'tiger_lunge',shape:'line',wind:.5,strike:.3,recover:.55,dash:8.5,w:2.6,min:4,max:7.6,dmg:.85,wrec:.1},
  tiger_pounce:{name:'飛撲',clip:'tiger_pounce',shape:'leap',wind:.62,strike:.45,recover:.6,r:4,min:6.5,max:13.5,at:.45,dmg:1,heavy:1,cd:2.5,wrec:.1},
  tiger_swipe:{name:'爪擊',clip:'tiger_swipe',shape:'cone',wind:.42,strike:.2,recover:.45,r:5.2,arc:1.05,at:.1,min:0,max:4.9,dmg:.7}},   /* 12-15 照 core.js MOVES.tiger_swipe；招牌陷地 lynx_miss 片段已有，招式數值待製作人確認，先不放 */
 idle:'lynx_idle',walk:'lynx_walk',run:'lynx_walk',trot:'lynx_walk',hitL:'L_hitL',hitH:'L_hitH',hitHoff:0,death:['L_leopard_dead','L_leopard_dead'],runTs:1.6},
 // 本體 MON.deer 基準 Lv.1，body 乘 size。實驗室片段前 0.2 秒為靜止姿勢。
 deer:{name:'野鹿',lv:1,timid:true,hp:80,dmg:9,speed:9.4,aggro:10,orbit:6,body:.9,h:.55,mass:1,
  moves:{deer_kick:{name:'後蹬',clip:'deer_kick',shape:'cone',wind:.36,strike:.2,recover:.45,r:2.9,arc:.75,dir:Math.PI,at:.08,min:0,max:2.8,dmg:1,behind:1,track:0,off:.2},
   deer_charge:{name:'角頂',clip:'deer_charge',shape:'line',wind:.55,strike:.4,recover:.6,dash:7,w:1.6,min:0,max:8,dmg:1.2,off:.2}},
  idle:'D_fawn_idle02',walk:'D_fawn_walk02',trot:'deer_trot',run:'D_horse_Sprint',
  hitL:'deer_hit1',hitH:'deer_hitHeavy',death:['deer_deathL','deer_deathR']},
 // 12-21 岩羊（野外群居草食）：平常成群吃草走動；被打的那隻用連頂、下坡衝撞反擊，同群其他隻受驚逃開（herd，見 cbMob 與 deerFlee 說明）。
 //   數值照數值分支（claude-stats-req cbe4b8c monster_table.md）：Lv2、生命 180、攻擊 15、防禦 ÷1.25——表內寫乘 MOB_K 之前的 90／12。
 //   定位：同等級擊殺時間與承傷都比野鹿多、比野豬少。擊殺經驗借野豬算（GMON），掉落在 dev/game/loot.mjs 的 LOOT。
 ibex:{name:'岩羊',lv:2,hp:90,dmg:12,
  herd:true,speed:8.2,aggro:13,orbit:6,body:.6,h:.5,mass:1,fall:.9,   /* 速度、感知、體型照舊表 MON08.ibex（size 1.1 × body .55） */
  // 招式照舊 MOVES.ibex_ram／ibex_butt（js/beastai08b.js）；實驗室片段已在烤製時伸縮成這裡的預備／出招／收招秒數（dev/animation/ibex.mjs SEG）
  moves:{ibex_butt:{name:'連頂',clip:'ibex_butt1',shape:'cone',wind:.5,strike:.25,recover:.5,r:2.3,arc:.75,at:.1,dmg:.7,min:0,max:2.6,off:0},
   ibex_ram:{name:'下坡衝撞',clip:'ibex_ram',shape:'line',wind:.8,strike:.5,recover:1.1,dash:9,w:2,min:4,max:11,dmg:1.1,heavy:1,cd:5,off:.2}},
  // 動作對照表（片段在 c/ibex.json、c/ibex_combat.json，由 dev/animation/ibex_bake.mjs 烤好、貼好地）。新片段烤進去後只改這裡。
  //   12-21 製作人補的 Meshy 動作：待機 fawn_idle、走 fawn_walk02、小跑 horse_Canter、逃跑 horse_Sprint、警戒 cattle_alert；
  //   受擊、頂角、衝撞用 12-02 動作實驗室片段（輕受擊）；重受擊與僵直用製作人補的豹畏縮（ibex_cower，見 MOB_CLIP）。
  //   死亡：12-23 用 Blender 重做倒地（animation/blender/fall.py），終點就是 cattle_dead 這個躺姿。cattle_dead 本身是「已經躺平」的靜止姿勢（1.67 秒內最高點一直 0.73 m，沒有倒下的過程），直接接會從站著瞬間變躺著，
  //   所以先用實驗室會倒下的 ibex_deathL／ibex_deathR（約 0.9 秒著地＝fall）；I_cattle_dead 留在 c/ibex.json，Astra 可以接在倒地後面。
  //   低頭嗅聞：ibex_graze（fawn_idle01 修成低到腿前就停，12-22），由地圖的 beginPause 播
  idle:'I_fawn_idle',walk:'I_fawn_walk02',trot:'I_horse_Canter',run:'I_horse_Sprint',alert:'I_cattle_alert',
  hitL:'ibex_hit1',hitH:'ibex_hit1',death:['ibex_deathL','ibex_deathR']}};
/* 12-18 製作人：所有生物生命 ×2、防禦 ×1.25、攻擊 ×1.25（掉落金幣 ×1.5 在 loot.mjs、擊殺經驗 ×1.25 在 growKill）。
   上面表內數值維持 12-16 的版本，這裡一次乘上去；防禦＝主角打到牠的傷害 ÷1.25（見 mobDef）。
   灰狼 166→332、野豬 280→560、夜鉤猞 2072→4144、野鹿 80→160；傷害 25→31、23→29、86→108、9→11。 */
const MOB_K={hp:2,def:1.25,atk:1.25};
/* 12-18 18:40 製作人選 B：Lv1 打野豬要約 45 刀、被撞 5 下就倒，太難。野豬是中立、最早會打的生物，退回 12-16 的數值（生命 280、衝撞 23、沒有額外防禦），不套今天的倍率；灰狼、夜鉤猞維持 */
const MOB_K_SKIP=new Set(['boar']);
for(const k in MOBCB){const C=MOBCB[k];if(MOB_K_SKIP.has(k)){C.def=1;continue}C.hp=Math.round(C.hp*MOB_K.hp);C.dmg=Math.round(C.dmg*MOB_K.atk);C.def=MOB_K.def}
const mobDef=c=>1/(c&&c.def||1);
/* 12-21 岩羊群：gait3＝走／小跑／奔跑三段、片段已離線貼地（野鹿、岩羊）；shy＝這一刻在逃（野鹿，或受驚逃開的岩羊 c.flee） */
const gait3=c=>!!c&&(c.timid||c.herd),shy=c=>!!c&&(c.timid||c.flee);
/* 12-18 製作人：加強灰狼群的聯合攻擊與出招頻率。
   原本一次只有一隻野獸拿到出手名額，要等牠整個收招完才換下一隻，再隔 0.5 秒。
   灰狼改成：出手一結束、進入收招就把名額交出去（隔 0.2 秒），下一隻可以趁前一隻收招時撲上來，形成接力圍攻；
   收招完到下一次出招的間隔也縮短（pace 1.35）。野豬、夜鉤猞、野鹿照舊。 */
const WOLF_PACK={gap:.2,pace:1.35};
MOBCB.wolf.pace=WOLF_PACK.pace;
/* 12-22 製作人：「初始那隻落單的狼會追到城內，應該設定追擊超過出發點幾公尺就要停止」。追擊距離全部集中在這張表（公尺，以出生點為圓心）。
   超過就放棄、跑回去；離家剩一半距離才恢復警戒，回到家才補滿血（任務野獸不補）。
   town：城牆中心線 [x0,y0,x1,y1]，野獸一律進不去；目標在城內時，到牆外就停下低吼、折返。 */
const LEASH={beast:30,pack:35,elite:45,over:4,wake:.5,run:.8,warn:.45,gate:1.2,town:[[490,172,632,320]]};
// 同一窩兩隻以上算群
function leashR(m){if(m.cb.elite)return LEASH.elite;for(const o of MOBS)if(o!==m&&o.sp==='wolf'&&m.sp==='wolf'&&o.hx===m.hx&&o.hy===m.hy)return LEASH.pack;return LEASH.beast}
// 離城牆多遠（負的＝在城內）
function townGap(x,y){let g=1e9;for(const[a,b,c,d]of LEASH.town){const u=Math.max(a-x,x-c),v=Math.max(b-y,y-d);g=Math.min(g,u>0&&v>0?Math.hypot(u,v):Math.max(u,v))}return g}
// 12-22 第九串：站在城牆內不能打城外的野獸（牠進不來也不會還手）。看出手的人在哪裡，飛行物發射當下在城內也算
const townShield=(m,from=false,X=P.X,Y=P.Y)=>(from||townGap(X,Y)<0)&&townGap(m.X,m.Y)>=0;
let townNote=-1e9;
function townBlock(m,from){if(!townShield(m,from))return false;const now=performance.now();if(now-townNote>4000){townNote=now;dmgNum(hitPoint(m,m.X-P.X,m.Y-P.Y),'城內無法攻擊','warn')}return true}
// 身體中心要留在牆外多遠：牆厚一半＋頭到中心的長度
const townPad=m=>1.3+(m.cb.capW?m.cb.capF+m.cb.capW:1.6);
// 回程走到離家多近才算到家；還要跑多遠才重新理人（在城門口折返的一路跑到家，不然出生點離城近的會原地反覆低吼）
const homeR=m=>m.cb.leash?Math.min(.8*(5+m.rad),leashR(m)*LEASH.wake-1):.8*(5+m.rad)
const leashed=m=>!!m.cb.leash&&Math.hypot(m.X-m.hx,m.Y-m.hy)>(m.cb.gated?homeR(m):leashR(m)*LEASH.wake)
// ---------- 小工具 ----------
const ang=a=>Math.atan2(Math.sin(a),Math.cos(a));
const headPos=(h=2.1)=>hero.position.clone().add(new THREE.Vector3(0,h,0));
// 自動驗收保留獨立的虛擬按鍵，實際操控只讀動作狀態。
let gameInput=null
const actionDown=id=>!window.RC_MODAL&&!window.__a1Hold&&(gameInput?.isDown(id)||!!keys[id])   /* 12-15 任務對話開著時不移動、不出招；__a1Hold＝主線 04 救人演出中 */
function moveDir(){let f=0,r=0;if(actionDown('forward'))f+=1;if(actionDown('back'))f-=1;if(actionDown('right'))r+=1;if(actionDown('left'))r-=1;f-=jv.y;r+=jv.x;
 const l=Math.hypot(f,r);if(l<.2)return null;f/=l;r/=l;const fx=Math.sin(cam.yaw),fy=Math.cos(cam.yaw),rx=Math.cos(cam.yaw),ry=-Math.sin(cam.yaw);return Math.atan2(fx*f+rx*r,fy*f+ry*r)}
const RUN_ST=2,JUMP_ST=5,ST_REGEN=11;   /* 12-16 體力：奔跑／跳躍消耗、恢復速度（見 cbMove）。12-18 製作人：奔跑每秒 6→2、跳躍 10→5，恢復規則不變 */
const sprinting=()=>actionDown('sprint')&&!CB.tired;
// 12-14 Codex #2：主角一格位移很長時（突進、翻滾、擊退、技能衝刺），切成 0.2 m 小步逐步檢查，撞到就停在最後安全位置（原本只檢查終點，薄牆會被跳過）
function tryMoveSwept(nx,ny){if(HFREE.go?.back)return false;const dx=nx-P.X,dy=ny-P.Y,d=Math.hypot(dx,dy);if(d<=.2)return tryMove(nx,ny);const n=Math.ceil(d/.2);const sx=dx/n,sy=dy/n;for(let i=0;i<n;i++)if(!tryMove(P.X+sx,P.Y+sy))return false;return true}
function cbEnemies(){return MOBS.filter(m=>m.cb&&m.cb.st!=='dead'&&m.g.visible)}
const bodyR=m=>m.cb?m.cb.body:.6;
/* 12-15 主角貼近、突進改量到生物身體表面（膠囊）：地圖體型放大後頭在中心前 1.3～1.7 m，用圓心 −body 會貼進野豬頭裡 */
const tgSurf=(m,dd)=>m.cb&&m.cb.capW?Math.max(0,capGap(m,m.X,m.Y,P)+HERO_R):dd-bodyR(m);
function nearest(maxD){let b=null,bd=maxD;for(const m of cbEnemies()){const d=Math.hypot(m.X-P.X,m.Y-P.Y);if(d<bd){bd=d;b=m}}return b}
function pickTarget(maxD=6,cone=1.4){return nearest(maxD)}
// 自動瞄準（遊戲 aimAngle）：輸入方向（沒有就面向）前方 1.15 弧度內最近的敵人
function aimAt(maxD){if(lockOk(CB.lock)){CB.target=CB.lock;return Math.atan2(CB.lock.X-P.X,CB.lock.Y-P.Y)}const d0=moveDir(),base=d0!==null?d0:P.head;let best=null,bs=1e9;
 for(const m of cbEnemies()){const dx=m.X-P.X,dy=m.Y-P.Y,d=Math.hypot(dx,dy)-bodyR(m);if(d>maxD)continue;const da=Math.abs(ang(Math.atan2(dx,dy)-base));const s=da<1.15?da*9+d*.25:d<3?30+d:1e8;if(s<bs){bs=s;best=m}}
 if(best)CB.target=best;return best?Math.atan2(best.X-P.X,best.Y-P.Y):base}
// ---------- 鎖定（遊戲 LOCK：Tab／滑鼠中鍵 鎖定或解除、R 換目標；鎖定中面向目標、閃避變成快閃一小步） ----------
const lockOk=v=>!!v&&!!v.cb&&v.cb.st!=='dead'&&v.g.visible;
function lockPick(excl){const base=cam.yaw;let best=null,bs=1e9;for(const m of cbEnemies()){if(m===excl)continue;const dx=m.X-P.X,dy=m.Y-P.Y,d=Math.hypot(dx,dy);if(d>LOCK.range)continue;const a=Math.abs(ang(Math.atan2(dx,dy)-base));const sc=a<LOCK.arc?a*9+d*.25:d<10?30+d:1e8;if(sc<bs){bs=sc;best=m}}return best}
function lockToggle(){if(CB.lock){CB.lock=null;sfx('dodge',.3);return}const t=lockPick(null);if(t){CB.lock=t;CB.target=t;CB.engagedT=Math.max(CB.engagedT,3);sfx('ding',.35)}}
function lockNext(){if(!CB.lock)return lockToggle();let best=null,bd=1e9;for(const m of cbEnemies()){if(m===CB.lock)continue;const d=Math.hypot(m.X-P.X,m.Y-P.Y);if(d<LOCK.range&&d<bd){bd=d;best=m}}if(best){CB.lock=best;CB.target=best;sfx('ding',.3)}}
function updLock(){const v=CB.lock;if(!v)return;if(lockOk(v)&&Math.hypot(v.X-P.X,v.Y-P.Y)<=LOCK.lose)return;let best=null,bd=LOCK.next;if(v.cb&&v.cb.st==='dead')for(const o of cbEnemies()){const d=Math.hypot(o.X-P.X,o.Y-P.Y);if(d<bd){bd=d;best=o}}CB.lock=best;if(!best)sfx('dodge',.3)}
const lockRing=new THREE.Mesh(new THREE.RingGeometry(.9,1.05,40,1,0,Math.PI*1.6),new THREE.MeshBasicMaterial({color:0xff7a50,transparent:true,opacity:.8,depthWrite:false,side:THREE.DoubleSide}));lockRing.rotation.x=-Math.PI/2;lockRing.renderOrder=4;lockRing.visible=false;scene.add(lockRing);
function stepLockFx(dt){const v=CB.lock;lockRing.visible=!!v;if(!v)return;lockRing.position.set(v.g.position.x,gridH(v.X,v.Y)+.08,v.g.position.z);lockRing.rotation.z+=dt*2.2;lockRing.scale.setScalar(bodyR(v)*1.25+.1*Math.sin(performance.now()/160))}
// 鎖定中移動：面向目標，依方向用前進／後退／左右側跑整身片段
function lockMove(v){
 const md=moveDir();
 if(v<=.1||md===null){heroPlay('Sword_Idle');return}
 const rel=ang(md-P.head),ar=Math.abs(rel);
 if(ar<.8)heroPlay(heroActs.MH_WALK?'MH_WALK':'Running_A',heroActs.MH_WALK?v/stepRate('MH_WALK',WALK_RATE):.85);
 else if(ar>2.35)heroPlay('Walking_Backwards',v/stepRate('Walking_Backwards',BACK_RATE));
 else heroPlay(rel<0?'Running_Strafe_Left':'Running_Strafe_Right',v/SIDE_RATE)
}
// ---------- 主角動作（招式時間對齊：片段裡劍經過正前方的那一格＝招式的 hit） ----------
// ---------- 戰鬥中邊擋邊走、邊蓄邊走：上半身用格擋／蓄力姿勢，下半身用走路方向的片段（原本是整個人滑著走） ----------
const LOWER=/(Hips|UpLeg|Leg|Foot|ToeBase)\./;let SPL=null,SPLM=null;/* 12-13 換主角模型（創角角色）後要重建：記住是哪個 mixer 建的 */
function splitInit(){if((SPL&&SPLM===heroMix&&SPL.hc===M1H.heavy.clip)||!heroMix||!heroActs.Sword_Block)return;   /* 12-14 蓄力上半身用重劈的同一個片段（Meshy 或舊），換片段就重建（Codex PR#12） */const mk=(src,name,low)=>{const a=heroActs[src];if(!a)return null;const c=a.getClip();const tr=c.tracks.filter(t=>LOWER.test(t.name)===low);return heroMix.clipAction(new THREE.AnimationClip(name,c.duration,tr))};
 SPLM=heroMix;SPL={U_Block:mk('Sword_Block','U_Block',false),U_Chop:mk(M1H.heavy.clip,'U_Chop',false),hc:M1H.heavy.clip,L_Stand:mk('Sword_Block','L_Stand',true),L_f:mk(heroActs.MH_WALK?'MH_WALK':'Running_A','L_f',true),L_b:mk('Walking_Backwards','L_b',true),L_l:mk('Running_Strafe_Left','L_l',true),L_r:mk('Running_Strafe_Right','L_r',true),cur:null,leg:null}}
function splitOff(fd=.1){if(!SPL||!SPL.cur)return;for(const k in SPL){const a=SPL[k];if(a&&a.isScheduled&&a.isScheduled())a.fadeOut(fd)}SPL.cur=null;SPL.leg=null}   /* 12-14 Codex 任務 7 重現：蓄力時上半身用 timeScale 0 定格，isRunning() 會是 false，原本不會被淡出，放開後上半身一直殘留蓄力姿勢；改用 isScheduled() */
function splitPose(upper,time,fd=.1){splitInit();if(!SPL)return;if(SPL.cur!==upper){const prev=heroActs[heroCur];if(prev)prev.fadeOut(fd);if(SPL.cur&&SPL[SPL.cur])SPL[SPL.cur].fadeOut(fd);const a=SPL[upper];a.reset();a.setLoop(THREE.LoopRepeat);a.fadeIn(fd).play();SPL.cur=upper;heroCur='__split'}
 const a=SPL[upper];if(time!==undefined){a.timeScale=0;a.time=time}else a.timeScale=1;
 const md=moveDir();let leg='L_Stand',ts=1;if(md!==null){const rel=ang(md-P.head),ar=Math.abs(rel);leg=ar<.8?'L_f':ar>2.35?'L_b':rel<0?'L_l':'L_r';ts=leg==='L_f'&&!heroActs.MH_WALK?.42:1}
 if(SPL.leg!==leg){if(SPL.leg&&SPL[SPL.leg])SPL[SPL.leg].fadeOut(.15);const l=SPL[leg];l.reset();l.setLoop(THREE.LoopRepeat);l.fadeIn(.15).play();SPL.leg=leg}SPL[leg].timeScale=ts}
// 分層動作在位移解算後才知道實際步速；遇牆停腳，保持上身格擋或蓄力。
function splitSpeed(v){
 if(!SPL||!SPL.cur||!SPL.leg||SPL.leg==='L_Stand')return;
 const leg=SPL.leg;if(leg==='L_f'&&!heroActs.MH_WALK)return;
 SPL[leg].timeScale=v/(leg==='L_f'?stepRate('MH_WALK',WALK_RATE):leg==='L_b'?stepRate('Walking_Backwards',BACK_RATE):SIDE_RATE)
}
function hPlay(n,fd=.08,ts=1,loop=false){if(!heroMix||!heroActs[n])return null;splitOff(fd);const a=heroActs[n];const prev=heroActs[heroCur];if(prev&&prev!==a)prev.fadeOut(fd);
 a.reset();a.setLoop(loop?THREE.LoopRepeat:THREE.LoopOnce);a.clampWhenFinished=!loop;a.timeScale=ts;a.fadeIn(fd).play();heroCur=n;return a}
const heroPlayCB=(n,fd,ts,once)=>hPlay(n,fd,ts,!once);
function hHold(n,time,fd=.06){const a=heroActs[n];if(!a)return;if(heroCur!==n||(SPL&&SPL.cur))hPlay(n,fd,0);a.timeScale=0;a.time=Math.max(0,Math.min(time,a.getClip().duration-1e-3))}
// 以 SW1 劍尖掃過正前方的片段秒數對齊，僅重映射姿勢，不動判定、蓄力與接刀時鐘。
let STRIKE=null;import('./dev/game/strike_times.mjs').then(m=>STRIKE=m).catch(e=>console.warn('判定時間表沒載到，照原本的',e));   /* 判定比接觸姿勢晚多久：只改 dev/game/strike_times.mjs */
const BLADE_AT={MH_A1:.188,MH_A2:.26,MH_A3:.336,MH_HV:.657};
function atkClipT(A,t,dur,hit,c0=0){const imp=BLADE_AT[A.clip]||HCLIP[A.clip]||hit,cd=heroActs[A.clip]?heroActs[A.clip].getClip().duration:dur;if(t<=hit)return c0+t/hit*(imp-c0);return imp+Math.min(1,(t-hit)/(dur-hit))*(cd-imp)*.8}
// 最近 300 筆保留原陣列順序，受擊計數獨立累加，長時間測試不受淘汰影響。
function cbLog(entry){
 if(CB.log.length>=300)CB.log.shift();
 CB.log.push(entry);
 if(entry[0]==='hurt')CB.hurtCount++
}
function showMove(n){dmgNum(headPos(2.5),n,'mv')}
// ---------- 玩家操作 ----------
const canAct=(cancelDodge=false)=>!window.RC_MODAL&&!window.__a1Hold&&!CB.dead&&CB.stun<=0&&!CB.hurt&&(!CB.cast||(cancelDodge===true&&CB.cast.r20?.S.cancel==='dodge'))&&!P.climb&&!P.swim&&DRINK.u<=0;
function startAttack(A,code,k=1){const cost=val(A.cost,k)*(D.stCost||1)*GEAR.act;if(CB.st<cost){dmgNum(headPos(),'體力不足','warn');return false}
 const L0=A.lunge||0;P.head=aimAt(5.5+L0);let lunge=L0;const tg=CB.target&&CB.target.cb&&CB.target.cb.st!=='dead'?CB.target:null;
 if(L0&&tg){const dd=Math.hypot(tg.X-P.X,tg.Y-P.Y);if(dd<L0+A.range+2)lunge=CL(tgSurf(tg,dd)-Math.min(2.1,A.range*.58),.3,L0)}
 // 12-13 製作人選 A：目標在判定距離內、但劍其實碰不到時，出招到命中之間自動往前貼近（最多 1.3 m），畫面上真的砍到；判定距離不變
 else if(!L0&&tg){const dd=Math.hypot(tg.X-P.X,tg.Y-P.Y),b=bodyR(tg),sf=tgSurf(tg,dd),reach=A.fx==='p'?.95:1.25;if(dd<=A.range+b&&sf>reach)lunge=Math.min(MAGNET,sf-reach)}
 CB.atk={A,code,k,t:0,dur:A.dur,hit:A.hit,strike:A.hit+(STRIKE?.strikeDelay(A.clip,handKind(),CCH?.api?.S?.sex)||0),dmg:val(A.dmg,k),done:false,lunge,lx:Math.sin(P.head),ly:Math.cos(P.head)};
 if(code<3||A===M1H.heavy)startSkillFX(CB.atk);
 CB.queued=null;CB.st-=cost;if(cost>0)CB.stDelay=.7;CB.sprintT=0;CB.guard=false;CB.charge=null;
 CB.kx+=Math.sin(P.head)*A.step;CB.ky+=Math.cos(P.head)*A.step;CB.engagedT=6;CB.swingSnd=false;if(A.lunge)sfx('dodge',.6);
 hHold(A.clip,0,code>0&&code<3?.08:.07);   /* 12-15 Astra T21：連段下一刀淡入 0.04 秒太短，接刀瞬間右臂角速度 3,300°/s；改 0.08 秒（命中時鐘不變） */
 if(code>=8||A.cmove)showMove(A.name);cbLog(['atk',A.name,+(performance.now()/1000).toFixed(2)]);return true}
function tryAttack(){if(!canAct()||CB.charge)return;
 if(CB.dodge){CB.queued='L';return}
 if(CB.atk){if(CB.atk.t>.1)CB.queued='L';return}
 if(waitBlade('atk'))return;
 if(CB.cwin>0){CB.cwin=0;CB.dashWin=0;startAttack(CMOVE,14,1);return}
 if(CB.dashWin>0){const back=CB.dashKind==='back';CB.dashWin=0;startAttack(back?M1H.back:M1H.dodge,back?14:9,1);return}
 if(sprinting()&&CB.sprintT>=SPRINT.atk){startAttack(M1H.sprint,12,1);return}
 const c=CB.comboT>0?CB.combo%M1H.light.length:0;startAttack(M1H.light[c],c,1)}
function tryHeavy(){if(!canAct()||CB.charge)return;
 if(CB.dodge||CB.atk){CB.queued='H';return}
 if(waitBlade('heavy'))return;
 if(CB.comboT>0&&CB.lightN>0){const b=CB.lightN>=2;CB.comboT=0;CB.combo=0;CB.lightN=0;startAttack(b?M1H.b:M1H.a2,b?11:10,1);return}
 if(CB.guard||CB.st<=4){if(CB.st<=4)dmgNum(headPos(),'體力不足','warn');return}
 CB.dashWin=0;CB.charge={t:0,k:0,full:M1H.heavy.full,ding:false,held:true};CB.engagedT=6}
/* 12-22 蓄力姿勢隨時間往後拉滿（原本停在同一格，全身靜止）。先快後慢，拉滿時停在片段一半，和放開後的起點是同一格 */
const chargeT=k=>HCLIP[M1H.heavy.clip]*(.12+.38*(1-(1-k)*(1-k)));
function releaseHeavy(){const c=CB.charge;if(!c)return;CB.charge=null;startAttack(M1H.heavy,8,c.k);if(CB.atk){CB.atk.c0=chargeT(c.k);hHold(M1H.heavy.clip,CB.atk.c0)}}   /* 放開時從蓄力停的那一格接著劈。12-22 當格就擺到那一格，原本先露出片段第 0 格，手會跳 28 公分 */
function tryDodge(){/* 喝藥中可以閃避：先暫時放開（canAct 看 DRINK），真的閃出去才中斷喝藥；體力不足等沒閃成就恢復原狀（Astra 複審 #100） */
 const dr=(DRINK.u>0&&!window.RC_MODAL&&!CB.dead&&CB.stun<=0&&!CB.hurt)?DRINK.u:0;if(dr)DRINK.u=0;
 if(!canAct(true)||CB.dodge){if(dr)DRINK.u=dr;return}const d=moveDir();let kind,dir,G;
 if(d===null){kind='back';dir=P.head+Math.PI}else if(!lockOk(CB.lock)){kind='roll';dir=d}
 else{const f=Math.atan2(CB.lock.X-P.X,CB.lock.Y-P.Y);P.head=f;const rel=ang(d-f),ar=Math.abs(rel);kind=ar>2.35?'back':ar<.8?'fwd':rel<0?'left':'right';dir=kind==='back'?f+Math.PI:d}
 G=kind==='back'?DODGES.back:kind==='roll'?DODGES.roll:Object.assign({},DODGES.step,{clip:{left:'Dodge_Left',right:'Dodge_Right',fwd:'Dodge_Forward'}[kind]});if(CB.st<G.cost*(D.stCost||1)*GEAR.act){if(dr)DRINK.u=dr;dmgNum(headPos(),'體力不足','warn');return}
 // 閃避確定能出手才取消亂舞，後續清理由施放器的中斷流程處理。
 if(CB.cast)CB.cast=null;
 if(dr){DRINK.done=null;RCA?.stop?.('potion',.12);toast('閃避中斷了回復（道具沒有用掉）')}cancelBlade();CB.dodge={t:0,kind,dir,G};CB.atk=null;CB.visYaw=0;CB.hop=0;CB.queued=null;CB.charge=null;CB.guard=false;if(kind==='roll')P.head=dir;
 CB.st-=G.cost*(D.stCost||1)*GEAR.act;CB.stDelay=.8;CB.dodgeI=G.iframe+v2Dodge();CB.dashWin=0;CB.sprintT=0;CB.engagedT=Math.max(CB.engagedT,3);
 const cl=heroActs[G.clip];hPlay(G.clip,.05,cl?cl.getClip().duration/G.dur*(kind==='roll'?1:.85):1);sfx(kind==='roll'?'roll':'dodge');   /* 12-19 翻滾改用製作人 ElevenLabs 新音效；快閃、後跳仍是布料聲 */
 burst(hero.position.clone().add(new THREE.Vector3(0,.2,0)),kind==='roll'?12:7,0x8a7a55,2.2,.5,.6)}
function endAttack(){const a=CB.atk;CB.atk=null;CB.visYaw=0;CB.hop=0;
 if(a.code<3){CB.combo=a.code+1;CB.lightN++;CB.comboT=COMBO_WIN}else{CB.combo=0;CB.lightN=0;CB.comboT=0}
 const q=CB.queued;CB.queued=null;if(q==='L'){tryAttack();if(CB.atk)return}else if(q==='H'){tryHeavy();if(CB.atk||CB.charge)return}
 afterAction()}
function afterAction(){if(CB.guardHeld&&canAct()&&!swapping()&&(!WS||WS.canBlock(handKind()))){CB.guard=true;CB.guardT=0;splitPose('U_Block',undefined,.1);return}hPlay(CB.engagedT>0?'Sword_Idle':'Idle',.15,1,true)}
function cbPress(k){if(CB.dead)return;acx();
 if(k==='atk')tryAttack();else if(k==='heavy')tryHeavy();else if(k==='heavyUp'){if(bladeState.request==='heavy')bladeState.released=true;if(CB.charge)CB.charge.held=false}
 else if(k==='dodge')tryDodge();else if(k==='block')CB.guardHeld=true;else if(k==='unblock')CB.guardHeld=false}
const inCombat=()=>CB.mode||CB.engagedT>0||!!nearest(8);
// 鍵盤與滑鼠共用輸入事件，觸控按鈕與既有測試仍可直接呼叫 cbPress。
function bindCombatControls(input){
 let pending=0,held=false
 input.onPress('attack',()=>{
  // 按下當格就開始伸手，等待原有點擊／蓄力判斷時不額外延遲。
  if(canAct()&&!CB.dodge&&!CB.atk&&!CB.guard&&bladeState.p===0)bladeState.dir=1
  pending=setTimeout(()=>{pending=0;held=true;cbPress('heavy')},CHARGE.hold*1000)
 })
 input.onRelease('attack',(_,cancel)=>{
  if(pending){clearTimeout(pending);pending=0;if(!cancel)cbPress('atk')}
  if(held){held=false;if(!input.isDown('heavy'))cbPress('heavyUp')}
 })
 input.onPress('heavy',()=>cbPress('heavy'))
 input.onRelease('heavy',()=>{if(!held)cbPress('heavyUp')})
 input.onPress('guard',()=>cbPress('block'))
 input.onRelease('guard',()=>cbPress('unblock'))
 input.onPress('dodge',()=>{
  cbPress('dodge')
  if(CB.dodge&&pending){clearTimeout(pending);pending=0}
 })
 input.onPress('lock',()=>{if(inCombat())lockToggle()})
 input.onPress('swap',swapWeapon)
 input.onPress('nextTarget',()=>{if(inCombat()&&CB.lock)lockNext()})
 // 12-16 晚 製作人：1～8 是「快捷列」，放什麼由玩家自己決定（技能、回復道具、傳送卷軸）
 for(let i=0;i<20;i++){
  input.onPress('skill'+(i+1),()=>hbUse(i))
  input.onRelease('skill'+(i+1),()=>{if(HB[i]?.id==='bowCharge')releaseArrow()})
 }   // 12-20：上排 F1～F12 是 skill9～20（HB[8～19]）
 // 探索時若在蓄力開始前就拖曳鏡頭，取消待判定的點按。
 return ()=>{if(pending&&!inCombat()){clearTimeout(pending);pending=0}}
}
// ---------- 每格（遊戲時間）：回傳 {lock 不能自由走, anim 動作由戰鬥決定, mul 移動速度倍率, face 不轉向移動方向} ----------
// 等當格碰撞與速度求完才扣體力，避免撞牆空耗或鬆鍵後補扣。
function runStamina(dt,running){
 /* 12-16 製作人：「體力恢復太快，快到消耗沒意義」「跳躍與奔跑要消耗體力」。
    恢復 27 → 11／秒（滿條約 10 秒）、停止消耗後 1 秒才開始回；奔跑每秒 6（滿條約可跑 16 秒）、跳躍每次 10；耗盡進入「喘氣」，回到 30% 才能再跑 */
 if(running){CB.st-=RUN_ST*(D.stCost||1)*dt;CB.stDelay=Math.max(CB.stDelay,1);if(CB.st<=0){CB.st=0;CB.tired=true;dmgNum(headPos(),'喘不過氣','warn')}}

 else if(CB.stDelay<=0&&!CB.guard)CB.st=Math.min(D.maxSt,CB.st+ST_REGEN*dt);
 if(CB.tired&&CB.st>=D.maxSt*.3)CB.tired=false
}
function cbMove(dt){if(!heroMix)return null;
 for(const k of['iframe','dodgeI','comboT','dashWin','counter','stun','stDelay','cwin','blkT'])CB[k]=Math.max(0,(CB[k]||0)-dt);for(const k in CB.gcdOf)CB.gcdOf[k]=Math.max(0,CB.gcdOf[k]-dt);for(const k in CB.skCd)CB.skCd[k]=Math.max(0,CB.skCd[k]-dt);
 CB.engagedT=Math.max(0,CB.engagedT-dt);CB.fightT=Math.max(0,(CB.fightT||0)-dt);CB.flash=Math.max(0,(CB.flash||0)-dt*4);
 CB.mp=Math.min(D.maxMp,CB.mp+D.maxMp/75*dt);if(DRINK.u>0){if(CB.dead)drinkStop('');else{DRINK.t+=dt;if(DRINK.t>=DRINK.u){const f=DRINK.done;DRINK.u=0;DRINK.done=null;if(!f||f()!==false){HOT.r=D.maxHp*DRINK.frac/DRINK.dur;HOT.t=DRINK.dur;HOT.brk=DRINK.brk}}}}if(HOT.t>0){const u=Math.min(dt,HOT.t);HOT.t-=u;if(!CB.dead)CB.hp=Math.min(D.maxHp,CB.hp+HOT.r*u)}if(CB.engagedT<=0&&!CB.dead&&CB.hp<D.maxHp)CB.hp=Math.min(D.maxHp,CB.hp+6*dt);
 if(Math.abs(CB.kx)+Math.abs(CB.ky)>.02){tryMoveSwept(P.X+CB.kx*dt,P.Y+CB.ky*dt);const f=Math.exp(-9*dt);CB.kx*=f;CB.ky*=f}else CB.kx=CB.ky=0;
 if(sprinting()&&!CB.atk&&!CB.guard)CB.sprintT+=dt;else if(!sprinting())CB.sprintT=0;
 stepBlade(dt);
 if(CB.dead){
  CB.deadT+=dt;
  // 原片尾段髖部會再次升高。停在第二次落地，讓玩家看完倒地再選擇重生。
  const fall=heroActs.Death_A;
  if(fall&&fall===heroActs.MH_DEAD&&fall.time+dt>=2.6)hHold('Death_A',2.6);
  if(CB.deadT>=CB.reviveAt&&!reviveBox.open)showRevive();
  return deathPose
 }
 if(CB.stun>0)return{lock:true,anim:true};
 if(CB.hurt){CB.hurt.t+=dt;if(CB.hurt.t<CB.hurt.lock)return{lock:true,anim:true};CB.hurt=null;afterAction()}
 if(CB.cast)return stepCast(dt);
 if(CB.atk)return stepAtk(dt);
 if(CB.dodge)return stepDodge(dt);
 if(CB.charge){const c=CB.charge;c.t+=dt;c.k=Math.min(1,c.t/c.full);if(c.k>=1&&!c.ding){c.ding=true;sfx('ding');flash(headPos(1.2),.7,0xffe08a,.18);ringFx(hero.position.clone().add(new THREE.Vector3(0,.08,0)),2,0xffe08a,true)}
  c.g=(c.g||0)+dt;if(c.g>.05&&CB.sword){c.g=0;const src=CB.weaponFX||CB.sword;src.updateMatrixWorld(true);const mid=new THREE.Vector3(0,CB.weaponFX?src.userData.tipY*.62:.5,0).applyMatrix4(src.matrixWorld);gather(mid,c.k>=1?3:1+Math.round(c.k*2),c.k>=1?0xffe08a:0xfff4d8,.7+.3*c.k)}
  if(!c.held||c.t>=CHARGE.max){releaseHeavy();return{lock:true,anim:true}}
  splitPose('U_Chop',chargeT(c.k),.1);const tg=nearest(8);if(tg)P.head+=ang(Math.atan2(tg.X-P.X,tg.Y-P.Y)-P.head)*Math.min(1,dt*8);
  return{lock:false,anim:true,mul:CHARGE.move,face:!!tg}}
 updLock();
 if(CB.guardHeld&&canAct()&&!swapping()&&(!WS||WS.canBlock(handKind()))){if(!CB.guard){CB.guard=true;CB.guardT=0}CB.guardT+=dt;
  if(CB.blkT<=0)splitPose('U_Block',undefined,.08);
  const tg=nearest(8);if(tg)P.head+=ang(Math.atan2(tg.X-P.X,tg.Y-P.Y)-P.head)*Math.min(1,dt*10);return{lock:false,anim:true,mul:GUARD.move,face:true}}
 else if(CB.guard){CB.guard=false;afterAction()}
 if(lockOk(CB.lock)&&!sprinting()&&canAct()){P.head+=ang(Math.atan2(CB.lock.X-P.X,CB.lock.Y-P.Y)-P.head)*Math.min(1,dt*12);return{lock:false,anim:true,face:true,locked:true}}
 return null}
function stepAtk(dt){const a=CB.atk,A=a.A;const tp=a.t;a.t+=dt*(D.atkSpeed||1);   /* 敏捷的攻擊速度（遊戲 D.atkSpeed，同 game.js 以 atkSpeed 縮短出招） */const t=a.t;
 if(a.lunge>0&&tp<a.hit){const e=u=>1-(1-u)*(1-u),u0=Math.max(0,(tp)/a.hit),u1=Math.min(1,t/a.hit),s=(e(u1)-e(u0))*a.lunge;tryMoveSwept(P.X+a.lx*s,P.Y+a.ly*s)}
 const tg=CB.target;if(t<a.hit*.7&&tg&&tg.cb&&tg.cb.st!=='dead'){P.head+=CL(ang(Math.atan2(tg.X-P.X,tg.Y-P.Y)-P.head),-dt*8,dt*8)}
 CB.hop=A.hop?A.hop*Math.sin(Math.PI*Math.min(1,t/a.hit)):0;
 CB.visYaw=A.spin?A.spin*2*Math.PI*SS(0,a.hit+(a.dur-a.hit)*.35,t):0;
 // 跨過命中點的第一格仍顯示接觸姿勢，將跨出的零頭攤回收招。
 if(a.strike<=a.hit&&tp<a.hit&&t>=a.hit&&BLADE_AT[A.clip])a.poseOver=t-a.hit;   // 判定另外往後移的招不停這一格，劍一路加速到判定
 const poseT=a.poseOver&&t<a.dur?a.hit+(t-a.hit-a.poseOver)*(a.dur-a.hit)/(a.dur-a.hit-a.poseOver):t;
 hHold(A.clip,atkClipT(A,poseT,a.dur,a.hit,a.c0||0));
 if(!a.fx&&!a.wave&&t>=a.strike-.035&&A.fx!=='p'&&A.fx!=='s'){a.wave=true;const fx=Math.sin(P.head),fy=Math.cos(P.head),roll={l:-.75,r:.12,h:Math.PI/2,t:0}[A.fx]||0,heavy=A.heavy||CB.counter>0;
  if(A.fx==='t')spear(P.X+fx*.6,P.Y+fy*.6,P.y+1.0,P.head,A.range,heavy?0xffd27a:0xe8f4ff,1);else cresc(P.X+fx*.35,P.Y+fy*.35,P.y+(A.fx==='h'?.9:1.0),P.head,roll,A.range*.62,heavy?0xffd27a:0xdff0ff,.16,heavy?.85:.6,true)}
 if(!CB.swingSnd&&t>a.strike-.06){CB.swingSnd=true;sfx(A.heavy||A.fx==='h'||A.fx==='s'?'swingH':A.fx==='p'?'dodge':'swing')}
 if(!a.done&&t>=a.strike){a.done=true;meleeHit(a)}
 if(t>=a.dur||(A.chain&&a.done&&CB.queued==='L'&&t>=A.chain))endAttack();   /* 12-14 共同決議 5：輕攻擊在 chain 秒就能接下一刀 */
 return{lock:true,anim:true}}
// T67：按 MH_ROLL 蹬地、騰空翻身、落腳分配行程。三次插值在接點維持相同速度。
function rollSegment(t,a,b,va,vb){return a+(b-a)*t*t*(3-2*t)+t*(1-t)*((1-t)*va-t*vb)}
function rollTravel(u){
 if(u<.275)return rollSegment(u/.275,0,.145,.72*.275,.47*.275);
 if(u<.85)return rollSegment((u-.275)/.575,.145,.84,.47*.575,1.24*.575);
 if(u<.95)return rollSegment((u-.85)/.1,.84,.964,1.24*.1,1.2*.1);
 return rollSegment((u-.95)/.05,.964,1,1.2*.05,0)
}
function stepDodge(dt){const d=CB.dodge,G=d.G,e=d.kind==='roll'&&heroActs.MH_ROLL?rollTravel:u=>1-Math.pow(1-u,2.2);if(d.t<G.dur*.7&&Math.random()<.35)dust(E(P.X,P.Y,gridH(P.X,P.Y)+.12),1,.25,.9,.45,0xb0a080,1,.4);const u0=Math.min(1,d.t/G.dur);d.t+=dt;const u1=Math.min(1,d.t/G.dur);const s=(e(u1)-e(u0))*G.dist;
 tryMoveSwept(P.X+Math.sin(d.dir)*s,P.Y+Math.cos(d.dir)*s);
 if(d.t>=G.dur){CB.dodge=null;CB.dashWin=G.win;CB.dashKind=d.kind;const q=CB.queued;CB.queued=null;if(q==='L')tryAttack();else if(q==='H')tryHeavy();if(!CB.atk&&!CB.charge)afterAction()}
 return{lock:true,anim:true}}
// ---------- 命中（照遊戲 inCone、gradeOf、FEEL） ----------
function meleeHit(a){const A=a.A;let n=0;
 for(const m of cbEnemies()){const dx=m.X-P.X,dy=m.Y-P.Y,d=Math.hypot(dx,dy),b=bodyR(m);if(d>A.range+b)continue;
  if(!(d<=1+b||A.arc>=3||Math.abs(ang(P.head-Math.atan2(dx,dy)))<=A.arc))continue;n++;hitMob(m,a,dx,dy)}
 if(n&&CB.counter>0)CB.counter=0;cbLog(['hit',A.name,n])}
const _hp=new THREE.Vector3();
function hitPoint(m,dx,dy){const l=Math.hypot(dx,dy)||1,c=m.cb;return _hp.set(m.g.position.x-dx/l*bodyR(m)*.6,m.g.position.y+(c.h||.6),m.g.position.z+dy/l*bodyR(m)*.6).clone()}
// 跟隨端送出原招與必暴兩個候選值，主控才知道本刀是否落在破綻。命中特效立即播放，跳字等主控確認。
function hitMob(m,a,dx,dy){if(townBlock(m))return;const A=a.A,c=m.cb;if(Math.random()<(D.miss||0)){dmgNum(hitPoint(m,dx,dy),'失手','warn');return}const counter=CB.counter>0,crit=counter||(!m.net?.follow&&v2Stun(c))||Math.random()<v2CritP((D.crit+GEAR.crit)*(A.crit||1));
 const acting=c.st==='wind'||c.st==='strike';const power=a.dmg*(D.dmgMul||1)*GEAR.dmg*(a.code===8||a.code===10||a.code===11?GEAR.heavy:1)*growLvDeal(c)*v2Def(c),boost=counter?PERFECT.mul:1,war=CB.buff&&CB.buff.warcry>0?(CB.buff.wcMul||SK.warcry.mul):1;
 const dmg=Math.max(1,Math.round(power*(crit?v2CritK():1)*boost*war));const big=!!A.heavy||a.code===8||dmg>=c.max*AI.big;
 if(!m.net?.follow){c.hp-=dmg;c.agg=true}CB.engagedT=6;if(!c.timid)CB.fightT=2.5;CB.target=m;markPlate(m);CB.stats.hits++;let G=FEEL.light,res='hit';
 if(c.hp<=0){G=big||crit?FEEL.crush:FEEL.heavy;res='kill'}
 else if(acting){if(c.st==='wind'&&big){G=FEEL.brk;res='brk'}else{G=FEEL.armor;res='armor'}}
 else G=crit||(a.code===8&&a.k>=1)?FEEL.crush:big?FEEL.heavy:FEEL.light;
 if(crit&&res!=='brk'&&res!=='armor')G=FEEL.crush;
 const l=Math.hypot(dx,dy)||1,ux=dx/l,uy=dy/l,hp=hitPoint(m,dx,dy);
 if(A.push&&!m.net?.follow){c.vx+=ux*A.push*.6;c.vy+=uy*A.push*.6}
 impact(m,G,ux,uy,res,crit,false,false,A.fx==='p'?0:A.heavy?2:1);
 const grade=G===FEEL.crush||G===FEEL.brk?3:G===FEEL.heavy?2:res==='armor'?0:1;
 if(skillFX){
  // 火花貼著朝向玩家的體表，避免藏進軀幹。跳字仍用原本的 hp。
  const reach=Math.min(l,Math.max(.25,l-1.18*bodyR(m),tgSurf(m,l)-.03));
  skillFX.feedback('hit',_hp.set(P.X-600+ux*reach,m.y+(c.h||.6)+.28,550-P.Y-uy*reach),grade)
 }
 else{burst(hp,[6,12,20,30][grade],[0xb8c8d8,0xfff0d0,0xffd27a,0xffc14a][grade],[4,6,8,10][grade],[.2,.26,.32,.38][grade]);
 flash(hp,[.45,.75,1.0,1.35][grade],[0xd8e8ff,0xfff6e8,0xffe0a0,0xffd070][grade],[.08,.1,.13,.16][grade]);if(grade>=2)ringFx(hp,grade);}
 if(!(SV2&&m.net?.follow))dmgNum(hp.clone().add(new THREE.Vector3(0,.5,0)),String(dmg),crit?'big':grade>=2?'hv':res==='armor'?'arm':'');
 if(m.net?.hit(dmg,grade,res==='armor'?0:res==='brk'?-(A.stag?A.stag/10:.4):A.stag?A.stag/10:big?.4:.18,(A.push||0)*.6,ux,uy,crit,enchVisual(A.fx==='p'?0:A.heavy?2:1),
  SV2?SV2.attackForce(a.code,a.k):undefined,D.v2?.P,D.v2?.T,Math.max(1,Math.round(power*v2CritK()*boost*war))))return;
 if(SV2&&v2Poise(m,SV2.attackForce(a.code,a.k),res))return;
 if(res==='kill'){mobDie(m,Math.atan2(dx,dy));return}
 if(res==='brk'){mobStagger(m,A.stag?A.stag/10:.4);dmgNum(hp.clone().add(new THREE.Vector3(0,1,0)),'打斷','stag');return}
 if(res==='armor')return;
 if(c.immune<=0&&!(c.timid&&c.st==='chase'&&!big))mobStagger(m,A.stag?A.stag/10:big?.4:.18)}
// 回饋和傷害共用命中事件。霸體優先，技能多段及遠程小彈保留短停頓。
function impact(m,G,x,y,res,crit,skill,ownSound=false,bladeHit=0){
 const armor=res==='armor',kill=res==='kill',strong=G!==FEEL.light;
 const profile=armor?G:kill?FEEL.kill:res==='brk'?G:crit?FEEL.crit:skill&&strong?FEEL.skill:G;
 feelHit(m,OLD_FX&&crit&&!armor?FEEL.crush:OLD_FX?G:profile,x,y,armor);
 const l=Math.hypot(m.X-P.X,m.Y-P.Y),r=Math.min(l,Math.max(.25,l-1.18*bodyR(m),tgSurf(m,l)-.03));
 contactFX?.emit(_hp.set(P.X-600+x*r,m.y+(m.cb.h||.6)+.28,550-P.Y-y*r),.52+.68*profile.rc,armor,kill||crit,camera);
 if(bladeHit)hitEnchantFX(CB,m,_hp,bladeHit===2);
 if(!armor&&!kill)mobVoice(m,'hurt')   /* 12-18 野獸受傷叫聲（製作人 ElevenLabs） */
 if(ownSound)return; // 突進斬整段只播一次專屬命中聲，逐隻保留停頓與接觸特效
 if(armor||!rca('beastHit',kill?1.05:strong||crit?1:.9,kill?.9:crit?1.08:skill?1.04:strong?.95:1))sfx(armor?'armor':strong||crit||kill?'hitH':'hit',armor?.55:1,kill?.8:crit?1.16:skill?1.06:strong?.92:1)   /* 12-17 野獸受擊改用製作人選的 ElevenLabs 斬擊（兩版輪流） */
}
function feelHit(m,G,ux,uy,armored,ks=1){
 const len=Math.hypot(ux,uy)||1;ux/=len;uy/=len;
 CB.hs=Math.max(CB.hs,G.stop);if(G.rc>=1)punch(G.rc*1.8);
 if(G.sh*.15>=CB.shake){CB.shake=G.sh*.15;shakeAge=0}
 camKick(ux*ks,uy*ks,G.kick);
 if(!m||!m.cb)return;
 const c=m.cb;
 if(G.fl){c.flash=Math.max(c.flash,G.fl);c.ftone=armored?1:G.rc>=1?2:0;c.rimSide?.set(-ux,.24,uy);mobFlash(m,0)}
 // 在停頓首格立刻壓入，再用臨界阻尼回正。位移只加在顯示層。
 const k=G.rc*(armored?.4:1)/Math.sqrt(c.mass||1);
 c.rcP=Math.max(c.rcP,k*.76);c.rcV=k*9;c.rcX=ux;c.rcY=uy
 // 給畫面層的受力反應（dev/animation/flinch.mjs）認第幾下、多大力，不影響戰鬥。
 // 還沒被畫出來的幾下照方向加總（同向更重、對向互相抵消），總量封頂在 flinch；畫過之後從零重算
 if(c.hitSeen===c.hitN)c.hitX=c.hitY=0
 const d=Math.hypot(ux,uy)||1   // 格擋那幾處給的是距離，不是單位方向
 c.hitX=(c.hitX||0)+ux/d*k;c.hitY=(c.hitY||0)+uy/d*k;c.hitN=(c.hitN||0)+1;c.hitK=k
}
const recoilAxis=new THREE.Vector3(),recoilQ=new THREE.Quaternion();
function recoilPose(m,c){
 const k=c.rcP,dx=c.rcX*k*.19,dy=c.rcY*k*.19;
 // 位置和頸骨分開記：只還原這一格真的動過的。原本一律還原頸骨，近處沒動頸骨也被換回很久以前的姿勢
 // 近處由受力反應推軀幹、腳留在原地；整隻平移只留給遠處和沒有那一層的
 if(m.jolt===undefined&&mobFree(m.X+dx,m.Y+dy,m)){
  c.basePos.copy(m.g.position);c.posed=true;
  m.g.position.x+=dx;m.g.position.z-=dy
 }
 // 將世界座標的衝擊軸轉到頸骨父節點，側擊與正擊的仰頭方向不同。
 const n=c.neck;if(!n||m.jolt!==undefined)return;
 c.baseQ.copy(n.quaternion);c.bent=true;
 n.parent.getWorldQuaternion(recoilQ).invert();
 recoilAxis.set(-c.rcY,0,-c.rcX).applyQuaternion(recoilQ);
 n.quaternion.premultiply(recoilQ.setFromAxisAngle(recoilAxis,k*.26))
}
function camKick(ux,uy,k){const v=E(P.X+ux,P.Y+uy,0).sub(E(P.X,P.Y,0)).multiplyScalar(k*.9);if(v.length()>CB.kick.length())CB.kick.copy(v)}
// 衝擊環（重擊以上）
const RINGS=[];{const g=new THREE.RingGeometry(.86,1,40);for(let i=0;i<4;i++){const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0xffe0a0,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide}));m.visible=false;m.renderOrder=6;scene.add(m);RINGS.push({m,t:1,L:.25,r:1})}}
function ringFx(p,grade,col,flat){const R=RINGS.find(q=>q.t>=q.L)||RINGS[0];R.t=0;R.L=grade>=3?.3:.22;R.r=grade>=3?1.8:1.2;R.m.position.copy(p);R.m.material.color.setHex(col||(grade>=3?0xffd070:0xfff0c0));R.flat=!!flat;R.m.visible=true}
function stepRings(dt){for(const R of RINGS){if(R.t>=R.L){R.m.visible=false;continue}R.t+=dt;const u=Math.min(1,R.t/R.L),s=R.r*(.2+.8*(1-(1-u)*(1-u)));R.m.scale.set(s,s,s);R.m.material.opacity=(1-u)*.8;
 if(R.flat)R.m.rotation.set(-Math.PI/2,0,0);else R.m.quaternion.copy(camera.quaternion)}}
// ---------- 玩家被打（照遊戲 hurtMe） ----------
function hurtHero(raw,m,heavy,move){if(CB.dead||window.RC_SAFE||window.__a1Hold)return'none';CB.fightT=2.5;
 if(CB.dodgeI>0){perfectDodge(m);return'dodged'}
 if(CB.iframe>0||window.__cast20?.evades(move))return'immune';
 let dmg=raw,kb=9,res='hit';const wall=CB.buff&&CB.buff.wall>0;const fa=Math.atan2(m.X-P.X,m.Y-P.Y);const bp=hero.position.clone().add(new THREE.Vector3(Math.sin(fa)*.55,1.1,-Math.cos(fa)*.55));
 // 鐵壁先於一般格擋。成功只記實際會承受的傷害，不開無敵，讓同格其他攻擊各自判定。
 const counter=CB.cast?.r20;
 if(counter?.id==='gsGuard'&&window.__cast20){
  const event=m.net?'n:'+m.net.id+':'+m.net.gen+':'+m.net.attack:m.cb?.atkN;
  const cut=wall?1-(CB.buff.wallCut||SK.wall.cut):1;
  const saved=Math.max(1,Math.round(raw*cut*v2Hurt(m)*(1-GEAR.dr)*growLvHurt(m.cb)));
  const before=counter.blocks;
  if(window.__cast20.guardHit(saved,fa,event)){
   if(counter.blocks!==before){CB.stats.blocked++;cbLog(['hurt','blocked',0])}
   return'blocked'
  }
 }
 if(CB.guard&&Math.abs(ang(P.head-fa))<=GUARD.arc){const need=raw*GUARD.st;
  if(CB.guardT<=GUARD.parry){parry(m,bp);return'parried'}
  if((heavy||CB.st<need)&&!wall){dmg*=heavy?1-GUARD.heavyCut:1-GUARD.cut*CL(CB.st/need,0,1);CB.st=0;CB.stDelay=1.4;CB.stun=GUARD.stun;CB.guard=false;res='broken';kb=5;CB.stats.broken++;
   dmgNum(headPos(2.4),'破防','hurt');sfx('break');burst(bp,14,0xffb080,6,.3);flash(bp,.8,0xffc090,.12)}
  else{dmg*=1-GUARD.cut;if(need>0){CB.st-=need;CB.stDelay=.9}kb=2.5;res='blocked';CB.stats.blocked++;feelHit(m,FEEL.block,Math.sin(fa),Math.cos(fa),false,-1);
   contactFX?.emit(bp,.86,true,false,camera);if(skillFX)skillFX.feedback('block',bp);else{burst(bp,12,0xfff1c8,6,.26);flash(bp,.6,0xffffff,.09);}sfx('block');hPlay('Sword_BlockHit',.03,1,false);CB.blkT=.3}}
 if(wall){dmg*=1-(CB.buff.wallCut||SK.wall.cut);kb=0}dmg=Math.max(1,Math.round(dmg*v2Hurt(m)*(1-GEAR.dr)*growLvHurt(m&&m.cb)));CB.hp=Math.max(0,CB.hp-dmg);if(HOT.brk)HOT.t=0;drinkStop('被打中，回復道具沒有用掉');CB.flash=res==='blocked'?.4:1;CB.engagedT=6;
 const dx=P.X-m.X,dy=P.Y-m.Y,l=Math.hypot(dx,dy)||1;CB.kx+=dx/l*kb;CB.ky+=dy/l*kb;CB.shake=Math.max(CB.shake,(res==='blocked'?.25:.5)*.12);
 if(res!=='blocked'){cancelBlade();CB.hs=Math.max(CB.hs,res==='broken'?.09:.06);camKick(dx/l,dy/l,res==='broken'?.34:.26);CB.cwin=0;CB.atk=null;CB.cast=null;CB.trailOn=false;CB.visYaw=0;CB.hop=0;CB.queued=null;CB.charge=null;CB.dodge=null;CB.iframe=.45;
  if(res==='hit'){CB.hurt={t:0,lock:heavy?.62:.3};hPlay(heavy?'Hit_Heavy':'Hit_Light',.03,1,false)}else hPlay('Hit_Heavy',.03,1,false);
  if(skillFX)skillFX.feedback('hurt',bp,1,hero.position);else{burst(headPos(1.2),12,0xff5a40,4,.45);vignette(res==='broken'||heavy?.9:.6,'200,30,20')}sfx('hurt');heroOuch()}else CB.iframe=.15;
 dmgNum(headPos(1.9),'-'+dmg,res==='blocked'?'blk':'hurt');cbLog(['hurt',res,dmg]);
 if(CB.hp<=0)heroDie();return res}
// 12-22 防身練習（dev/game/practice.mjs）：只送事件，不影響戰鬥。atk＝這隻野獸的第幾次攻擊（多人同步的野獸用同步的攻擊編號）
let atkSeq=0;   // 攻擊編號全場遞增，野獸重生後也不會重複
function practiceHit(kind,m){if(m?.cb)dispatchEvent(new CustomEvent('rc:perfect',{detail:{kind,mob:m,atk:m.net?m.net.gen+':'+m.net.attack:m.cb.atkN||0}}))}
function perfectDodge(m){CB.dodgeI=Math.max(CB.dodgeI,.12);CB.counter=PERFECT.counter;CB.st=Math.min(D.maxSt,CB.st+PERFECT.st);CB.mp=Math.min(D.maxMp,CB.mp+PERFECT.mp);CB.stats.perfect++;CB.hs=Math.max(CB.hs,PERFECT.slow);
 dmgNum(headPos(2.5),'完美閃避','pf');vignette(.7,'150,210,255');const p=hero.position.clone().add(new THREE.Vector3(0,.08,0));ringFx(p,3,0x9fdcff,true);burst(headPos(1.2),16,0x9fdcff,4,.4);sfx('perfectDodge');RCA?.focus?.();CB.cwin=COUNTER.win;   /* 12-19 A3：心跳聲＋其他聲音短暫變悶 */cbLog(['perfect']);practiceHit('dodge',m)}
function parry(m,bp){CB.counter=PERFECT.counter;CB.st=Math.min(D.maxSt,CB.st+12);CB.mp=Math.min(D.maxMp,CB.mp+PERFECT.mp);CB.iframe=.3;CB.stats.parry++;CB.hs=Math.max(CB.hs,.1);CB.shake=Math.max(CB.shake,.25*.12);
 dmgNum(headPos(2.5),'精準格擋','pf');vignette(.55,'255,225,150');punch(1.6);contactFX?.emit(bp,1.4,true,true,camera);if(skillFX)skillFX.feedback('parry',bp);else{ringFx(bp,3,0xffe9a8);burst(bp,22,0xffe9a8,7,.35);flash(bp,1.0,0xfff2c0,.14);}sfx('block');sfx('perfectDodge');RCA?.focus?.();   /* 12-19 製作人：時機成功只用 A3 一種聲音 → 精準格擋＝格擋聲（A2）＋心跳（A3），不另做 A4 */
 feelHit(m,FEEL.parry,m.X-P.X,m.Y-P.Y,false);if(m.net?.follow)m.net.parry();else if(m.cb){mobStagger(m,m.cb.elite?.7:1.3)}CB.cwin=COUNTER.win;hPlay('Sword_BlockHit',.03,1,false);CB.blkT=.3;cbLog(['parry']);practiceHit('parry',m)}
const deathPose={lock:true,anim:true};
const reviveBox=document.createElement('dialog');
reviveBox.id='rcRevive';
reviveBox.setAttribute('aria-label','角色倒下');
reviveBox.style.cssText='margin:auto auto 15vh;padding:16px 36px;text-align:center;color:#fff4d9;background:#0b1926ed;border:1px solid #bca87f;border-radius:12px;font:inherit';
reviveBox.innerHTML='<div style="letter-spacing:.2em;font-size:20px">你倒下了</div><div class="info" style="margin-top:10px;font-size:14px;line-height:1.7;text-align:left;color:#e8dcc0"></div><button type="button" autofocus style="font:inherit;margin-top:12px;padding:8px 24px;color:#251b0d;background:#edbc60;border:0;border-radius:6px;cursor:pointer"></button>';
reviveBox.oncancel=e=>e.preventDefault();
document.body.append(reviveBox);
function showRevive(){
 const button=reviveBox.querySelector('button');
 /* 12-17 T119 A10：倒下框直接列這次的代價、錢袋在哪、多久要撿、保護期，不用等重生後的浮字 */
 const I=CB.deathInfo,info=reviveBox.querySelector('.info'),L=[];
 if(I&&!window.RC_DEV){if(I.grace)L.push('仍在倒下後的 5 分鐘保護期內，這次不扣經驗，也不掉落金幣。');
  else{L.push(I.lost?'失去 '+I.lost+' 經驗。':'這次沒有扣經驗。');L.push(I.gold?'掉落 '+I.gold+' 金。錢袋已標在大地圖和小地圖上，請在 15 分鐘內回到原地撿回。':'這次沒有掉落金幣。');L.push('從這次倒下起算，5 分鐘內再倒下不會重複扣除。')}}
 info.innerHTML=L.map(t=>'・'+t).join('<br>');info.hidden=!L.length;
 button.textContent=window.RC_DEV?'在附近重生':'返回'+(CB.reviveSpot?.name||'西門外')+'重生';
 button.onclick=reviveHero;
 reviveBox.showModal()
}
function reviveHero(){
 if(!CB.dead||!reviveBox.open)return;
 reviveBox.close();
 CB.dead=false;CB.hp=D.maxHp;CB.st=D.maxSt;CB.guard=CB.guardHeld=false;
 if(window.RC_DEV){teleport(P.X-6,P.Y-6);toast('倒下了：在附近重新站起來（測試模式不扣經驗和金幣）')}
 else{const q=CB.reviveSpot;teleport(q?q.x:GROW.home[0],q?q.y:GROW.home[1]);if(q){cam.yaw=P.head=Math.atan2(q.look[0]-q.x,q.look[1]-q.y);window.__reviveTip?.()}toast(CB.deathMsg||'倒下了：已在西門外重生')}   /* 12-22 打任務夜鉤猞倒下：在附近的安全點重生（index.html 的 __reviveSpot） */
 hPlay('Idle',.2,1,true);
 if(CB.returnFirst&&!first)toggleView(true);
 window.RC_MODAL=CB.modalAtDeath&&!!window.RC_MODAL;CB.modalAtDeath=false;gameInput?.reset();pointer?.sync()
}
function heroDie(){
 if(CB.dead)return;
 CB.hp=0;CB.dead=true;CB.deadT=0;CB.atk=CB.dodge=CB.charge=CB.hurt=CB.cast=CB.queued=CB.lock=null;
 CB.guard=CB.guardHeld=false;CB.visYaw=CB.hop=HOT.t=0;P.climb=null;cancelBlade();
 CB.modalAtDeath=!!window.RC_MODAL;window.RC_MODAL=true;gameInput?.reset();pointer?.sync();
 if(mmBig)toggleMm();
 CB.returnFirst=first;if(first)toggleView(true);
 const fall=hPlay('Death_A',.08,1,false);
 CB.reviveAt=Math.max(3.6,(fall?.getClip().duration||0)+.6);
 rca('heroDown');heroDeathSettle()
}
// 12-15 倒下結算（Astra 審查 #100）：倒下當下就結算一次（照本體 game.js die），不等 3.6 秒復活；倒地中重整也不會漏扣。
//   經驗與金幣用同一個保護判定：復活後 5 分鐘內再倒，兩者都不扣（保護期的時間記在背包存檔 lastDeath）。復活時只傳送、顯示結果。
function heroDeathSettle(){CB.deathMsg='';CB.reviveSpot=window.__reviveSpot?.()||null;if(window.RC_DEV)return;const inv=window.__inv&&window.__inv.INV,grace=!!(inv&&inv.inGrace&&inv.inGrace());
 const before=inv?.P.gold||0,lost=grace?0:growDeath();window.dispatchEvent(new CustomEvent('rc:death',{detail:{x:P.X,y:P.Y,grace}}));
 const gold=Math.max(0,before-(inv?.P.gold||0));CB.deathInfo={lost,gold,grace};
 CB.deathMsg='倒下了：已在'+(CB.reviveSpot?.name||'西門外')+'重生'+(gold?'。錢袋 '+gold+' 金留在原地（地圖上有標記，請在 15 分鐘內撿回）':'')+(grace?'（5 分鐘內再次倒下，不重複扣除）':lost?'（失去 '+lost+' 經驗）':'');if(window.__save&&window.__save.now)window.__save.now('death')}
// ---------- 敵人 AI（照遊戲：預備→出招→收招、狼群輪流出手、撲空踉蹌、狂暴） ----------
let PACK=null,PACK_T=0,PACK_NEXT=null,PACK_WAIT=0;
let packTurn=0
// 只預選本機現在有招可出的追兵。只有持續轉向目標才保留優先，
// 遇阻下一幀開放競爭。最慢轉半圈（π/7 秒）就交還，遠端另有各自的名額。
function packPick(){
 const prev=PACK_NEXT
 PACK_NEXT=null
 if(PACK||PACK_T>0||prev&&!prev.cb?.aiming)return
 let w=-1
 for(const m of MOBS){
  const c=m.cb
  if(!c||m.hide||shy(c)||c.st!=='chase'||!c.agg||c.hp<=0||c.returning||c.introT>0||
   m.net&&(m.net.follow||!m.net.focus||m.net.focus.remote))continue
  const wait=c.waitT||0
  if(wait<=w||c.cd>0||c.searchT>.5||c.jam>.25||c.guard)continue
  const d=Math.hypot(m.X-P.X,m.Y-P.Y)
  if(d>35||!chooseMove(m,d,P,true))continue
  if(!chaseClear(m,m.X,m.Y,P.X,P.Y)){
   const short=shortMove(c.moves)
   if(!short||d>short.max||!contactClear(m,m.X,m.Y,P.X,P.Y,d))continue
  }
  w=wait;PACK_NEXT=m;PACK_WAIT=wait
 }
}
// 用挑選時的等待秒數比較，不讓陣列前面的野獸多算一幀。
function packReady(m,focus){
 if(focus?.remote)return !focus.pack&&!(focus.next>performance.now())
 // 自己剛交回的名額按戰鬥步計時。其他野獸接手後仍使用共用冷卻。
 return !PACK&&(m.cb.bossTurn===packTurn?m.cb.bossGap<=0:PACK_T<=0)&&(!PACK_NEXT||PACK_NEXT===m||PACK_WAIT-(m.cb.waitT||0)<1.5)
}
// 12-22 只和片段對時有關、不影響戰鬥的數字。放在數值表外面，數值指紋測試才看得出戰鬥數值有沒有被動到。
//   fall＝軀幹著地秒數（揚塵）、fallOff＝遠景倒地片段跳過站著的那段、hitHlen＝重受擊片段長度（預設 1.8）
const MOB_CLIP={wolf:{fall:.52},boar:{fall:.52},deer:{fall:.52,hitH:'deer_cower',hitHlen:2},ibex:{fall:.52,hitH:'ibex_cower',hitHlen:2}};
function mobInit(m){const C=MOBCB[m.sp];if(!C||m.cb)return;m.cb={...C,...MOB_CLIP[m.sp],st:'roam',t:0,hp:C.hp,max:C.hp,flash:0,ftone:0,vx:0,vy:0,cd:.5+Math.random()*.5,mcd:{},immune:0,neck:m.g.getObjectByName("neck_01")||m.g.getObjectByName("neck1"),baseQ:new THREE.Quaternion(),basePos:new THREE.Vector3(),posed:false,bent:false,rcV:0,rcP:0,rcX:0,rcY:0};
 if(m.capySpawn){
  const {lv,hp,dmg}=m.capySpawn
  m.cb.lv=lv;m.cb.hp=m.cb.max=Math.round(hp*MOB_K.hp);m.cb.dmg=Math.round(dmg*MOB_K.atk)
 }
 if(m.sp==='croc'){
  m.wade=SW_OUT // 以玩家能恢復攻擊與閃避的退泳水深為界
  if(m.crocStats){
   const {lv,hp,dmg}=m.crocStats
   m.cb.lv=lv;m.cb.hp=m.cb.max=Math.round(hp*MOB_K.hp);m.cb.dmg=Math.round(dmg*MOB_K.atk)
  }
 }
 if(C.timid){
  // Meshy 載入失敗時仍有舊片段，戰鬥與後續物種不受影響。
  for(const key of ['idle','walk','run'])if(!m.acts[C[key]])m.cb[key]=key==='run'?C.trot:'deer_'+key
  m.cb.cd=0;m.cb.anim=m.cb.idle
  m.cover=!!WOLFMOD
 }
 if(C.herd){m.cb.anim=m.cb.idle;m.cb.flee=false;m.cb.hpSeen=C.hp;m.cover=!!WOLFMOD}
 const mats=new Set();m.g.traverse(o=>{if(o.isMesh){o.material=Array.isArray(o.material)?o.material.map(x=>x.clone()):o.material.clone();(Array.isArray(o.material)?o.material:[o.material]).forEach(x=>mats.add(x))}});
 m.cb.mats=[...mats].filter(x=>x.emissive);m.cb.em0=m.cb.mats.map(x=>x.emissive.clone());installMobRim(m.cb);if(m.marsh){m.cover=!!WOLFMOD;m.wade=.95}   /* 12-23 沼背獸沒有 rig，岩石檢查整段被跳過，會直接走進石頭。wade＝走得進多深的水：牠是水裡來的，棧道下的小溪最深八十公分，跟別的野獸一樣只准五十公分，人站到對岸牠就只能乾瞪眼 */
 if(!OLD_FX){
  const e=document.createElement('div');e.className='danger';e.innerHTML='<b>!</b>';e.hidden=true;
  dmgLayer.appendChild(e);m.cb.alert=e
 }
 m.cb.tel={};for(const k in C.moves){const M=C.moves[k];m.cb.tel[k]=(!OLD_FX||m.sp==='croc'||m.sp==='capy')?warningMesh(C,M):M.shape==='line'?makeTel2('line',M.dash+C.body,M.w):M.shape==='leap'||M.shape==='circle'?makeTel2('leap',M.r+(M.shape==='circle'?C.body*.5:0)):makeTel('arc',M.r+C.body*.5,M.arc*2*180/Math.PI)}}
// off：片段開頭的準備時間（動作實驗室烤的招式片段，預備是從 0.1–0.2 秒才開始），從那裡開始播才會跟招式時間對上
function mobAnim(m,name,fd=.12,once=false,ts=1,off=0){
 if(m.capy){m.cb.anim=name;return}
 if(m.croc){m.cb.anim=name;return} // 由 mobPose 取樣，不讓舊播放器重寫骨架
 // 主控交棒時，同一次啃咬可能從出手收到較早的前搖。近景骨架用 la 的物件身分判定重播。
 // 相同世代、同一招且仍在出手或收招才沿用，不改同步計時、預警、命中或新一招的播放。
 const bite=once&&name==='wolf_snap'&&m.net
 if(bite&&bite.follow&&(m.cb.st==='strike'||m.cb.st==='recover')&&m.la?.n===name&&m.la.gen===bite.gen&&m.la.attack===bite.attack)return
 const la={n:name,once,ts,off}
 if(bite){la.gen=bite.gen;la.attack=bite.attack}
 const a=m.acts[name];if(!a){m.cb.anim=name;m.la=la;return}   /* 12-15 舊播放器沒有這段（夜鉤猞只有 Meshy 片段）：仍記下 m.la，近景播放器照名字播 */
 // 12-22 內建的淡出一律從滿權重起算：前一次換手還沒混完又換動作，快淡掉的那段會彈回滿的，蹄子單格跳 30 公分。改從當下的權重接著混
 const from=(o,x,y)=>o._scheduleFading?o._scheduleFading(fd,x,y):y?o.fadeIn(fd):o.fadeOut(fd)
 for(const k in m.acts){const o=m.acts[k];if(o!==a&&(o.isRunning()||m.marsh&&o.isScheduled()||gait3(m.cb)&&o.paused&&o.enabled))from(o,o._scheduleFading?o.getEffectiveWeight():1,0)}
 const w0=fd&&a._scheduleFading&&a.isRunning()?a.getEffectiveWeight():0
 a.reset();a.time=off;a.setLoop(once?THREE.LoopOnce:THREE.LoopRepeat);a.clampWhenFinished=once;a.timeScale=ts;from(a,w0,1);a.play();m.cb.anim=name;m.la=la}   /* 12-14 m.la：給灰狼新播放器知道現在該播哪個單次動作 */
function hideTel(m){for(const k in m.cb.tel)m.cb.tel[k].visible=false}
// 異地玩家各自有一輪出手機會，遠處的野獸不占用本機劇情戰的攻擊名額。
function takePack(m,a){motion?.pack.start(m);if(m.cb)m.cb.waitT=0;
 if(a?.remote){a.pack=m;m.net.packBy=a}
 else {PACK=m;packTurn++}
}
// 12-18 灰狼接力圍攻：收招一開始就交出出手名額（WOLF_PACK，定義在 MOBCB 下面）
function packHandoff(m){const a=m.net?.packBy;
 if(a){if(a.pack===m){a.pack=null;a.next=performance.now()+WOLF_PACK.gap*1000}m.net.packBy=null}
 if(PACK===m){PACK=null;PACK_T=WOLF_PACK.gap}}
function freePack(m){
 if(m.cb){m.cb.searchT=0;m.cb.guard=false;m.cb.jam=0;m.cb.route=null;m.cb.aimKey=null}
 const a=m.net?.packBy;
 if(a){if(a.pack===m){a.pack=null;a.next=performance.now()+AI.packGap*1000}m.net.packBy=null}
 if(PACK===m){PACK=null;PACK_T=AI.packGap;if(m.sp==='lynx'||m.marsh){m.cb.bossTurn=packTurn;m.cb.bossGap=AI.packGap}}}
// 同群只傳一次驚嚇。遠端命中可能讓鹿從遊走直接進入硬直，略過感知幀。
function alertDeer(m){
 for(const o of MOBS)if(o!==m&&o.sp===m.sp&&o.hx===m.hx&&o.hy===m.hy&&o.cb?.st==='roam'&&!o.net?.follow)
  o.cb.startled=true
}
function mobStagger(m,dur){const c=m.cb;if(c.st==='dead')return;if(gait3(c)&&c.st==='roam')alertDeer(m);c.lift=0;c.lp=0;m.v1=0;c.st='stag';c.t=0;c.stagD=dur;c.immune=dur+.9;c.show=null;hideTel(m);freePack(m);mobAnim(m,dur>=.35?c.hitH:c.hitL,gait3(c)?.1:.05,true,dur>=.35?Math.max(.8,(c.hitHlen||1.8)/(dur+.4)):1.4,dur>=.35?(c.hitHoff||0):0)}
// 最後一隻倒下即清交戰計時，只留曲目切換本身的緩衝。遠端戰鬥不清本機計時。
function lastFoe(m){
 if(shy(m.cb)||m.net&&CB.target!==m&&!chasingTarget(m))return false
 for(const o of MOBS)if(o!==m&&chasingHero(o,30))return false
 return true
}
function mobDie(m,dir){mobVoice(m,'die');if(lastFoe(m))CB.fightT=0;const c=m.cb,k=m.net?m.net.credit():1;if(k===1)growKill(m);else if(k===2)growShare(m);c.lift=0;c.lp=0;m.v1=0;c.st='dead';c.t=0;c.hp=0;c.pz=null;globalThis.__cast20?.slow?.clear(c);hideTel(m);freePack(m);mobAnim(m,c.death[Math.random()<.5?0:1],.06,true,1,c.fallOff||0);const v=1-Math.hypot(m.X-P.X,m.Y-P.Y)/30;if(v>0)rca('beastDown',.9*v)||sfx('down',.6*v)}
const FTONE=[[.95,.9,.85],[.35,.45,.6],[1,.75,.35]];   // 12-14 Codex #12：色調常數不每格新建
// 只在迎擊側的輪廓加亮。沿用原材質的貼圖、蒙皮與光照，不加第二層網格。
function installMobRim(c){
 c.rim=new THREE.Vector3()
 c.rimSide=new THREE.Vector3()
 for(const mt of c.mats){
  const before=mt.onBeforeCompile,key=mt.customProgramCacheKey()
  mt.customProgramCacheKey=()=>key+'|mobRim'
  mt.onBeforeCompile=function(shader,renderer){
   before.call(this,shader,renderer)
   shader.uniforms.mobRim={value:c.rim}
   shader.uniforms.mobSide={value:c.rimSide}
   shader.fragmentShader='uniform vec3 mobRim,mobSide;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
    float edge=1.-abs(dot(normal,normalize(vViewPosition)));
    float side=dot(normal,mat3(viewMatrix)*mobSide);
    totalEmissiveRadiance+=mobRim*edge*edge*smoothstep(.02,.68,side);`)
  }
 }
}
// 12-23 所有野獸都只亮迎擊側的輪廓，身上再帶一點點暖色。原本整隻刷成白色，像剪影，看不出毛色和受力（社群負評影片 0:08）。
function mobFlash(m,dt){
 const c=m.cb,tone=FTONE[c.ftone===1?1:c.ftone===2?2:0]
 c.flash=Math.max(0,c.flash-dt*7)
 if(!m.marsh){const k=c.flash*.028;for(let i=0;i<c.mats.length;i++){const mt=c.mats[i],o=c.em0[i];mt.emissive.setRGB(o.r+tone[0]*k,o.g+tone[1]*k*.8,o.b+tone[2]*k*.6)}}
 c.rim.set(...tone).multiplyScalar((m.marsh?.48:1.15)*c.flash)
}
// ---------- 野獸碰撞（12-14 依 Codex 審查 #1 #4 #5 重做） ----------
// 野獸的身體是沿頭尾方向的長條：用身體中線上 5 個點檢查（中心、前後各兩點），每點再由 blocked 自帶的 PR 0.35 m 膨脹，等於一條粗 0.7 m 的膠囊。
//   原本只檢查中心一點（等於主角大小），放大後的狼頭尾會穿進牆、樹、NPC。
// 野獸之間不走 blocked（那裡用的是主角對野獸的距離），改用身體膠囊 bodyGap（12-15 body-col，原本是兩隻半徑和 mobSepR），分開（mobSep）和移動檢查用同一個標準，才不會互相卡死。
// 站立高度：檢查和擺放都用 walkTop（從目前腳底高度算可以踏上的面），平台、台階和畫面一致。
const NOPTS=[0];NOPTS.f=NOPTS.b=0;
function mobHalf(m){return Math.max(0,(m.spec.len||1)*.4-.35)}   // 頭尾檢查點到中心的距離（身長 40%，扣掉 PR 膨脹）
/* 12-23 製作人：物件不能穿模。原本頭尾一律各算身長的四成，但模型的原點在髖部：灰狼鼻尖在前方 2.0 公尺、檢查只到 1.15，夜鉤猞 2.5 對 1.76，頭整顆插進牆和樹裡。
   改成量到的前後長度各自算（尾巴是軟的不算）。前端用骨架量測的膠囊，跟主角碰撞同一套。還沒量到之前先用舊的。 */
const REAR={wolf:.8,boar:1.12,deer:.95,ibex:.85,lynx:1.8,marsh:.62},SNOUT={marsh:.22},BODYPTS={};   // SNOUT＝嘴比骨頭長出去的部分
function mobFront(m){const c=m?.cb,S=c&&c.capW?c:null;return S?Math.max(.1,S.capF+S.capW-PR-.06+(SNOUT[m.sp]||0)):mobHalf(m)}
function mobRear(m){const r=REAR[m?.sp];return m?.cb?.capW&&r?r-PR:mobHalf(m)}
// 身體中線的檢查點：中心、兩端，中間每隔三十公分補一點（每點外擴 PR，連成一條）
function mobPts(m){
 const f=mobFront(m),b=mobRear(m),key=m.sp||'',o=BODYPTS[key]
 if(o&&o.f===f&&o.b===b)return o
 const l=[0,f,-b]
 for(let k=1,n=Math.ceil(f/.33);k<n;k++)l.push(f*k/n)
 for(let k=1,n=Math.ceil(b/.33);k<n;k++)l.push(-b*k/n)
 l.f=f;l.b=b;return BODYPTS[key]=l
}
/* 野獸身上的一點碰不碰得到東西。blocked 是照主角寫的：高度只查 1.55 公尺、60 公分以下的東西都當成踏得上去。
   夜鉤猞的頭在 2.7 公尺，會頂進高腳屋的地板；木箱、矮牆則是頭和肚子直接穿過去 → 高的多查一層；離那一點的地面超過 35 公分、又高過腳底的東西就算擋住。中心點照舊（要能踏上橋和台階）。 */
const TALL={lynx:1.1};
function bodyHit(m,X,Y,z,mid){
 if(blocked(X,Y,z,true)||!mid&&m&&!m.hop&&!(m.cb?.vaultT>0)&&lowHit(X,Y,z))return true
 const up=TALL[m?.sp]
 return !!up&&blocked(X,Y,z+up,true)
}
function lowHit(X,Y,z){
 const a=COLS.get(Math.floor(X/CELL)*1000+Math.floor(Y/CELL))
 if(!a)return false
 const y=Math.min(z,Math.max(gridH(X,Y)-.25,z-.5))
 for(const c of a){
  if(c.tree)continue
  const dx=X-c.x,dy=Y-c.y
  if(c.mesh){
   if(dx*dx+dy*dy>(c.r+PR)**2)continue
   if(mcolBlocks(c,X,Y,y))return true
   for(const [ox,oy] of MCOFF)if(mcolBlocks(c,X+ox,Y+oy,y))return true
  }else if(c.top>y+STEP&&!(c.bot!==undefined&&z+1.7<c.bot)&&
   (c.circle?Math.hypot(dx,dy)<c.r+PR:Math.abs(dx*c.c+dy*c.s)<c.hl+PR&&Math.abs(-dx*c.s+dy*c.c)<c.hw+PR))return true
 }
 return false
}
// 箱子、長凳、花台的頂面：野獸不踩上去（身體比它長，上去了一定穿過另一頭）
function onProp(X,Y,z){
 const a=COLS.get(Math.floor(X/CELL)*1000+Math.floor(Y/CELL)),g=gridH(X,Y)
 if(a)for(const c of a)if(c.mesh&&c.r<1.8&&c.sy*c.ky<1.4&&Math.abs(mcolTop(c,X,Y,z,g)-z)<.02)return true
 return false
}
// 正站在（或正跨下）橋、台階、箱子：低矮物先不擋，整隻離開了才恢復
function hopCheck(m){
 const up=m.y-gridH(m.X,m.Y)>.3
 m.hop=true;m.low=up?99:lowHits(m,m.X,m.Y,m.head,mobSupport(m.X,m.Y,m));m.hop=m.low>0
}
// 身體有幾點壓在低矮物上
function lowHits(m,X,Y,h,z){
 const fx=Math.sin(h),fy=Math.cos(h),pts=mobPts(m)
 let n=0
 for(let i=1;i<pts.length;i++){const x=X+fx*pts[i],y=Y+fy*pts[i];if(lowHit(x,y,z)&&!blocked(x,y,z,true))n++}
 return n
}
function mobSupport(x,y,m,cur,near){return walkTop(x,y,cur!==undefined?cur:(m&&m.y!==undefined?m.y:gridH(x,y))+.05,near)}
// 鹿群逃跑時會同時搜尋多條路。一次確認整個足跡
// 沒有行人與靜態碰撞候選，就不用逐一查中線與兩側的 15 個取樣點。
// 只略過 blocked(...,true)，植被、坡度、板面與其他生物仍要檢查。
const mapBlocked=blocked
function clearMobArea(x,y,r){
 if(blocked!==mapBlocked)return false
 const i1=Math.floor((x+r)/CELL),j1=Math.floor((y+r)/CELL)
 for(let i=Math.floor((x-r)/CELL);i<=i1;i++)for(let j=Math.floor((y-r)/CELL);j<=j1;j++){
   const cells=COLS.get(i*1000+j)
   if(cells)for(const c of cells){
    if(!c.tree&&!c.circle)return false
    if(Math.abs(c.x-x)<=r+c.r+PR&&Math.abs(c.y-y)<=r+c.r+PR)return false
   }
  }
 for(const w of WALKERS)if(Math.abs(w.X-x)<=r+.45+PR&&Math.abs(w.Y-y)<=r+.45+PR)return false
 return true
}
// T168：地被可步行，仍擋直撲、衝撞。岩石在移動、轉向、尋路和出招都算實體。
function wildCover(x,y,fx,fy,half,w){
 const test=WOLFMOD.R.brushBlocked
 return test(CVG,CVS,x,y,fx,fy,half,w)||test(rockGrid,CVS,x,y,fx,fy,half,w)
}
function mobWidth(m){return m?.sp==='lynx'?.82:m?.sp==='marsh'?.68:m?.sp==='boar'?.52:m?.sp==='wolf'?.47:.42}
function wildBlock(m,x,y,fx,fy,g,clear=false){
 if(!m?.rig&&!m?.cover)return false
 const w=mobWidth(m),pts=mobPts(m),half=(pts.f+pts.b)/2,mid=(pts.f-pts.b)/2
 if(WOLFMOD.R.brushBlocked(rockGrid,CVS,x+fx*mid,y+fy*mid,fx,fy,half,w))return true
 if(clear)return false
 const u=fy*(w-PR),v=-fx*(w-PR)
 for(let i=0;i<pts.length;i++){
  const t=pts[i],a=x+fx*t,b=y+fy*t
  if(bodyHit(m,a+u,b+v,g,!i)||bodyHit(m,a-u,b-v,g,!i))return true
 }
 return false
}
let mateless=false;   // 只查地形、不查同伴（detour 用來分辨是誰擋路）
function crocDeep(x,y){
 return waterAt(x,y)-gridH(x,y)>=SW_OUT
}
function crocNoFight(m,A){
 return (!A.remote&&P.swim)||crocDeep(A.X,A.Y)||crocDeep(m.X,m.Y)
}
// 水豚衝撞只掃實際走過的長方形。同步與本機都從上格位置掃到鼻端，不額外放寬側緣。
function capySweepHit(m,M,A,x,y){
 const s=Math.sin(m.head),co=Math.cos(m.head),dx=A.X-m.X,dy=A.Y-m.Y
 const z=s*dx+co*dy,span=Math.max(0,(m.X-x)*s+(m.Y-y)*co)
 return z>-.4*m.cb.body-span&&z<.6*m.cb.body+.9&&Math.abs(co*dx-s*dy)<M.w*.5+.35
}
// 水豚群沿用正式判定。開發佈景尚無戰鬥數值，預覽只顯示警示，不寫入 m.cb。
function capyWorld(moves){
 function view(a){
  if(a.m.cb)return a.m
  if(!a.preview)a.preview=Object.assign(Object.create(a.m),{cb:{body:.85,moves,tel:{}}})
  return a.preview
 }
 return {
  free(m,x,y,h,plan,destination){
   const saved=mateless
   try{
    mateless=plan
    const top=mobSupport(x,y,m)
    if(!mobFree(x,y,m,h,destination?top:undefined))return false
    return top-gridH(x,y)>.12||waterAt(x,y)>top||slopeAt(x,y)<.75
   }finally{mateless=saved}
  },
  depth(m,x,y){return waterAt(x,y)-mobSupport(x,y,m)},
  warn(a){
   const m=view(a),c=m.cb,M=c.moves[a.mv],T=c.tel[a.mv]??=warningMesh(c,M)
   if(a.m.cb&&a.t===0&&a.phase==='wind'){
    if(m.net)m.net.attack++
    c.atkN=++atkSeq;c.hitDone=false
   }
   c.mv=a.mv;c.st=a.st;c.t=a.t;c.wind=M.wind
   T.visible=true
   if(a.phase==='wind')fitWarning(m,T,M)
   const u=T.material.uniforms
   if(M.dash)u.endZ.value=a.limit+.6*c.body+.9
   u.uF.value=a.phase==='wind'?a.t/M.wind:1
   u.uA.value=+(a.phase==='strike')
  },
  hide(a){const T=view(a).cb.tel[a.mv];if(T)T.visible=false},
  strike(a,P,x,y){
   const m=view(a),M=m.cb.moves[a.mv]
   m.cb.mv=a.mv;m.cb.st=a.st;m.cb.t=a.t   // 共用判定看 m.cb.t：先對上這一格，否則會用上一格的時間當成還沒到，漏掉頂咬
   const hit=M.dash?capySweepHit(m,M,P,x,y):crocBiteHit(m,M,P.X-m.X,P.Y-m.Y)
   // 多人時受驚來源與被掃到的人可能不同，每端只結算自己。
   if(m.net){sharedStrike(m,M,x,y,false);return m.net.tested===m.net.attack}
   if(hit&&a.m.cb){m.cb.hitDone=true;mobHits(m,M)}
   return hit
  }
 }
}
function crocBiteHit(m,M,dx,dy){
 // 與 warningMesh 共用嘴尖、外緣和半角。保留原本正前方最遠距離。
 const s=Math.sin(m.head),co=Math.cos(m.head),z=dx*s+dy*co-M.mouth,x=dx*co-dy*s
 return Math.abs(x)<z*Math.tan(M.arc+.12)&&Math.hypot(x,z)<M.r+m.cb.body*.5+.35-M.mouth
}
// 只量出生水道。北面乾地也可能距艾柏河不到 12 m，不能因此跨岸續追。
// 被貼住時先等半拍，再朝遠離玩家的方向挪出轉頭空間。每步仍查岸線、水深與碰撞。
function crocBackStep(m,d,face,dt){
 const c=m.cb,M=c.moves.croc_snap
 const gap=Math.max(M.mouth+.12,c.capF+c.capW+HERO_R)
 if(d>=gap+.35||d>=M.mouth+.08&&Math.abs(ang(face-m.head))<.08){
  c.closeT=0
  return false
 }
 c.closeT=(c.closeT||0)+dt
 m.v1=0
 if(c.closeT>=.6){
  const step=Math.min(1.55*dt,gap+.35-d)
  for(const offset of [0,.6,-.6,1.2,-1.2,1.6,-1.6]){
   const a=face+offset
   if(mobSweep(m,m.X-Math.sin(a)*step,m.Y-Math.cos(a)*step))break
  }
 }
 if(!tryAimTurn(m,m.head+turnStep(m,ang(face-m.head),7,dt)))m.wv=0
 locoAnim(m)
 return true
}
function crocBank(m,x,y){
 // 初次依巢點選最近的河道，之後固定，與河流名稱及陣列順序無關。
 const r=m.crocRiver??=RIV.reduce((a,b)=>near(a.P,m.hx,m.hy).d<=near(b.P,m.hx,m.hy).d?a:b)
 const n=near(r.P,x,y)
 return n.d-L(r.P[n.i][3],r.P[n.i+1][3],n.t)/2
}
function mobFree(x,y,m,h,cur,near){
 if(m?.capySpawn&&onWalkway(x,y,.9)&&!onWalkway(m.X,m.Y,.9))return false
 if(m?.capySpawn&&Math.hypot(x-700,y-510)<25&&Math.hypot(x-700,y-510)<Math.hypot(m.X-700,m.Y-510))return false
 if(m?.sp==='croc'){
  const gap=crocBank(m,x,y)
  if(gap>5&&gap>=crocBank(m,m.X,m.Y))return false
  if(!m.cb?.returning&&crocDeep(x,y))return false
 }
 if(m?.cb){const g=townGap(x,y);if(g<8&&g<townPad(m)&&g<townGap(m.X,m.Y)-1e-6)return false}   /* 12-22 城牆內一律不得進入（已經在裡面的只准往外走） */
 const hh=h===undefined?(m?m.head:0):h,fx=Math.sin(hh),fy=Math.cos(hh),pts=m?mobPts(m):NOPTS;
 const sy=mobSupport(x,y,m,cur,near),y0=m&&cur===undefined?mobSupport(m.X,m.Y,m):sy;if(sy-y0>STEP)return false;   // 一步最多踏上 0.6 m（同主角）
 if(m&&(cur===undefined?y0-sy>.9&&y0-gridH(m.X,m.Y)>.3&&sy-gridH(x,y)<.3:cur-sy>.95))return false   // 12-23 不從橋、棧道的板邊直接掉下去
 // 半長加兩側橫移量，向外留 1 cm，涵蓋所有取樣點。
 const clear=clearMobArea(x,y,Math.max(pts.f,pts.b)+Math.abs(mobWidth(m)-PR)+.01)
 if(!clear)for(let i=0;i<pts.length;i++){const px=x+fx*pts[i],py=y+fy*pts[i];if(bodyHit(m,px,py,sy,!i))return false}
 if(!clear&&m&&!m.hop&&!(m.cb?.vaultT>0)&&sy-gridH(x,y)>.12&&onProp(x,y,sy))return false
 if(wildBlock(m,x,y,fx,fy,sy,clear))return false
 if(!clear&&m?.hop&&!(m.cb?.vaultT>0)&&m.low<99&&lowHits(m,x,y,hh,sy)>m.low)return false   // 跨下箱子時只准越來越少，不准往另一個插
 if(m&&!mateless&&mobBodyBlock(m,x,y,hh))return false   // 12-15 body-col：生物之間改用膠囊（不能更深地疊進另一隻；已經重疊時允許分開）
 return true}
// 身體中線 5 點有幾點卡在障礙物裡（已經卡住時，用「卡住的點變少」判斷能不能往那裡走，才脫得出來）
function mobClipN(x,y,m,h){const fx=Math.sin(h),fy=Math.cos(h),pts=mobPts(m),sy=mobSupport(x,y,m);let n=0;for(let i=0;i<pts.length;i++)if(bodyHit(m,x+fx*pts[i],y+fy*pts[i],sy,!i))n++;if(wildBlock(m,x,y,fx,fy,sy))n++;return n}
// 撲擊、衝刺的落點：沿路一步一步檢查，撞到東西就停在前一步
function mobReach(x0,y0,dir,L,m){let l=0;const st=.25;while(l+st<=L){const x=x0+Math.sin(dir)*(l+st),y=y0+Math.cos(dir)*(l+st);if(!mobFree(x,y,m,dir))break;l+=st}return l}
// 從 (m.X,m.Y) 往 (nx,ny) 一小步一小步走，撞到就停在最後安全位置；回傳實際走的距離
/* 12-15 生物身體改成沿朝向的膠囊（量骨架：頭在髖前 1.3～1.7 m，原本只用圓心距離，野豬衝撞、狼撲咬會把頭埋進主角身體）。
   capMeasure 開頭 5 秒內每 0.5 秒量一次骨架取最大；capGap＝主角到膠囊表面的距離（負的就是穿進去）。 */
const CAPV=new THREE.Vector3(),HERO_R=.36,CAPS={};
function capMeasure(m,c){if(!m.g)return;m.g.updateMatrixWorld(true);const fx=Math.sin(m.head),fy=Math.cos(m.head),g0=m.g.position;let F=0,B=0,W=0;
 if(!c.capBones){c.capBones=[];m.g.traverse(o=>{if(o.isBone&&!/tail/i.test(o.name))c.capBones.push(o)})}   /* 骨頭清單只建一次；之後每 0.5 秒量一次、不配置新物件 */
 for(const o of c.capBones){o.getWorldPosition(CAPV);const X=CAPV.x-g0.x,Y=g0.z-CAPV.z,al=X*fx+Y*fy,sd=Math.abs(Y*fx-X*fy);if(al>F)F=al;if(-al>B)B=-al;if(sd>W)W=sd}
 if(F<.05){F=c.body;B=c.body*.6;W=c.body*.4}
 const S=CAPS[m.sp]||(CAPS[m.sp]={W:0,F:0,B:0});S.W=Math.max(S.W,Math.min(W+.05,.6));S.F=Math.max(S.F,F+.08);S.B=Math.max(S.B,Math.min(B,F)*.7);   /* 同物種共用最大值（單隻量到低頭姿勢會偏小） */
 c.capW=S.W;c.capF=S.F-S.W;c.capB=S.B}
/* 12-15 飛撲落點停在身體碰到主角處：本體 clamp(d,min,max) 以小體型算，地圖體型放大 1.7～2 倍，落在主角位置會整隻疊上去 */
function capOn(m){const c=m.cb;return !!(c&&(c.agg||c.returning)&&c.capW&&!(c.lift>.3)&&(m.net?.focus||!CB.dead))}
function capStep(m,x,y,g0){const g=capGap(m,x,y);return g>=0||g>=g0}
function leapLen(c,M,d){return CL(d-(c.capW?c.capF+c.capW+HERO_R:0),M.min||0,M.max)}
function capGap(m,x,y,A=m.net?.focus||P){return capDistance(m,A.X-x,A.Y-y)}
function capDistance(m,dx,dy,h=m.head){const c=m.cb;if(!c||!c.capW)return 9;const fx=Math.sin(h),fy=Math.cos(h),al=CL(dx*fx+dy*fy,-c.capB,c.capF);return Math.hypot(dx-fx*al,dy-fy*al)-c.capW-HERO_R}
// 兩隻劇情首領目前各端獨立。即使日後改為跟隨端也只能移動自己的角色。
function largeBoss(m){return m.sp==='lynx'||m.sp==='marsh'}
function separateLocalHero(m,dt){
 const c=m.cb;
 if(!m.o||!m.g.visible||!c.capW||c.st==='dead'||c.lift>.3||CB.dead||CB.dodge||P.climb||P.y>=m.y+m.r)return;
 const fx=Math.sin(m.head),fy=Math.cos(m.head),dx=P.X-m.X,dy=P.Y-m.Y;
 const along=CL(dx*fx+dy*fy,-c.capB,c.capF),qx=dx-fx*along,qy=dy-fy*along;
 const d=Math.hypot(qx,qy),over=c.capW+HERO_R-d;
 if(largeBoss(m)){if(over>0)bossYield(m,dt);return}
 if(over<=.02)return;
 // 與主控一樣每格最多分開 0.6 m。恰在線段上時選側向，沿原移動流程逐步檢查牆與障礙。
 const step=Math.min(.6,over+.02),ux=d>1e-3?qx/d:fy,uy=d>1e-3?qy/d:-fx;
 tryMoveSwept(P.X+ux*step,P.Y+uy*step)
}
function mobSweep(m,nx,ny,h,separating=false){if(m.net?.follow||m.cb?.skillFx&&globalThis.__cast20?.slow?.speed(m)===0)return 0;const dx=nx-m.X,dy=ny-m.Y,d=Math.hypot(dx,dy);if(d<1e-4)return 0;const n=Math.max(1,Math.ceil(d/.25)),sx=dx/n,sy=dy/n;let w=0;const cap=capOn(m);let g0=cap?capGap(m,m.X,m.Y):9;if(m.cb)m.cb.capBlk=false;
 for(let i=0;i<n;i++){const x=m.X+sx,y=m.Y+sy;if(cap){const g=capGap(m,x,y);if(g<0&&g<g0){if(g0>0){
  let t=g0/(g0-g)
  // 分開同伴時，線性內插落在膠囊圓端內側就往回找，避免把怪推進玩家。
  if(separating&&capGap(m,m.X+sx*t,m.Y+sy*t)<0){
   let lo=0,hi=t
   for(let j=0;j<12;j++){
    const mid=(lo+hi)*.5
    if(capGap(m,m.X+sx*mid,m.Y+sy*mid)<0)hi=mid
    else lo=mid
   }
   t=lo
  }
  const x2=m.X+sx*t,y2=m.Y+sy*t;if(!groundNo(m,x2,y2)&&mobFree(x2,y2,m,h)){w+=d/n*t;m.X=x2;m.Y=y2}}m.cb.capBlk=true;break}g0=g}   /* 12-15 Codex #47：擋下時走到剛好碰到，並記下「被主角身體擋住」給命中判定 */if(groundNo(m,x,y)||!mobFree(x,y,m,h))break;m.X=x;m.Y=y;w+=d/n}return w}
// 12-14 野獸卡在障礙物裡（出生點、重生、被推進去）：由近到遠（0.5～15 m）16 個方向找最近的空地挪過去（Codex 審查 #4：大建築裡 2 m 不夠）。這是補救，不是防穿牆：防穿牆靠 mobSweep
function mobUnstick(m,dry=false,spawn=false){
 if(m.net?.follow)return
 const g0=gridH(m.X,m.Y),up=m.y-g0>.3,z=mobSupport(m.X,m.Y,m,up?m.y+.05:g0+.4)   // 站在橋、棧道上就查板面，不查橋下的河床
 // 初生避免落在陡坡，後續已在坡上時交給遊走自行下坡，不逐秒搬動。
 if(!dry||up&&z-g0>.3||(!spawn||slopeAt(m.X,m.Y)<.65)&&waterAt(m.X,m.Y)<=z){
  if(mobFree(m.X,m.Y,m,m.head,z))return
  for(let k=1;k<16;k++){
   const h=m.head+(k%2?1:-1)*Math.ceil(k/2)*Math.PI/8
   // 已經在畫面上追人的照轉身速度轉過去（unH），不一格跳 22 度；剛生出來的直接擺好
   if(mobFree(m.X,m.Y,m,h,z)){if(!spawn&&m.g?.visible&&chaser(m)&&m.cb.st==='chase')m.unH=h;else m.head=h;return}
  }
 }
 for(const r of UNR)for(let k=0;k<16;k++){
  const a=k*Math.PI/8,x=m.X+Math.sin(a)*r,y=m.Y+Math.cos(a)*r,g=gridH(x,y)
  if(slopeAt(x,y)>=.65||(dry?waterAt(x,y)>g:waterAt(x,y)-g>=.5))continue
  const h=mobSupport(x,y,m,g+.4)
  if(mobFree(x,y,m,m.head,h)){m.X=x;m.Y=y;m.y=h;return}
 }
}
const UNR=[.5,1,1.5,2,3,4,6,8,11,15];
// 12-14 野獸移動手感（製作人回報：狼像物件飄來飄去）。原本：一起步就全速、說停就停、轉身幾乎瞬間、繞圈時身體盯著主角橫著滑。
//   改成：有加速度／減速度（m.v1 想要的速度）、跑越快轉越慢、背對目標先減速轉身、到點前提早煞車；身體永遠朝前進方向。
//   動作選擇與播放速度看「這格實際走了多少」（m.va，Codex #8），被擋住就停步，不會原地踏步。
const LOCO={acc:11,dec:15,tsMax:2.0,tsMin:.45};
/* 12-21 岩羊三段（I_）由 dev/animation/ibex_bake.mjs 量：著地的蹄往後掃的速度（身長 1.5 m）；換片段後照烤製輸出改這三個數。12-22 兩段 Sprint 改用遊戲裡實際滑移最小的值（蹄在地上那段不是等速，烤製量的是平均） */
// 岩羊走、小跑、奔跑三段的落蹄相位（週期比例，逐格量四蹄貼地中心）。換步態時從同一隻蹄落地的時刻接，不再從隨機的地方起播、腿在半空交叉
const GAIT_PHASE={I_fawn_walk02:.104,I_horse_Canter:.975,I_horse_Sprint:.43};
function gaitAt(m,n){const a=m.acts[m.cb.anim],b=m.acts[n],p=GAIT_PHASE[m.cb.anim],q=GAIT_PHASE[n];
 if(p===undefined||q===undefined||!a||!b||!a.isRunning())return Math.random()*.3;
 const u=a.time/a.getClip().duration-p+q;return (u-Math.floor(u))*b.getClip().duration}
const STRIDE={I_fawn_walk02:[.95,1.5],I_horse_Canter:[2.6,1.5],I_horse_Sprint:[6.4,1.5],D_fawn_walk02:[1,1.7],deer_walk:[.76,1.7],deer_trot:[1.91,1.7],D_horse_Sprint:[7.2,1.7],wolf_gallop:[2.26,1.45],wolf_trot:[1.47,1.45],wolf_walk:[.52,1.45]};   // 片段 1 倍速時，貼地腳掌往後掃的速度（m/s，12-14 量測時灰狼身長 1.45 m；體型放大時步速等比放大）
const MOVEDIR=[0,.45,-.45,.9,-.9,1.4,-1.4,2.1,-2.1];   // Codex #12：常數，不每格新建。12-14 加到 ±2.1 rad：正面被樹或牆擋住時能沿著邊緣滑過去（全生物測試：野豬卡在樹後）
function mobMoveTo(m,dt,tx,ty,spd,turn=7){const dx=tx-m.X,dy=ty-m.Y,d=Math.hypot(dx,dy);const v=m.v1||0,dh=ang(steer(m,Math.atan2(dx,dy),d,dt)-m.head);
 // 膠囊交疊時，往玩家背後找繞路方向會令首領每格左右甩頭。這一小段只走分離。
 if((m.sp==='lynx'||m.sp==='marsh')&&m.cb?.st==='chase'&&!CB.dodge&&!P.climb&&!P.swim&&P.y<m.y+m.r&&capOn(m)&&capGap(m,m.X,m.Y)<-.001){m.v1=0;return d}
 const tr=turn*(1-.5*Math.min(1,Math.abs(v)/7)),turned=mobFace(m,dh,tr,dt,m.X+dx,m.Y+dy)
 if(m.cb?.man)return d
 let tgt=d<.05?0:spd*Math.max(.15,Math.cos(Math.min(Math.abs(dh),1.45)));tgt=Math.min(tgt,Math.sqrt(2*LOCO.dec*.7*Math.max(0,d-.05)));
 if(chaser(m)){
  // 差一點點轉不過去（尾巴擦著牆、旁邊跑著同伴）就先往前走，走出去自然轉得開；差太多才煞下來換動作
  tgt=Math.min(tgt,brakeFor(m,Math.max(v,.8)));if(!turned)tgt=Math.abs(dh)<.5?tgt*.75:0
  // 前面頂住、又已經對準要去的方向：半秒內換個動作脫身，不貼著障礙物原地踏步
  const c=m.cb
  if(d>.3&&tgt<.3&&v<.3&&Math.abs(dh)<.5){if((c.stopT=(c.stopT||0)+dt)>.12){c.stopT=0;if(planMove(m,tx,ty)){manStep(m,dt);return d}}}else c.stopT=0
 }
 mobAccel(m,dt,tgt);return d}
// 照目前速度往身體正前方走；前面擋住就稍微偏一點方向繞過去，完全擋住就停（Codex #8：不再保留速度原地踏步）
const GRAZE_DIR=[0,.3,-.3,.65,-.65];
function mobAccel(m,dt,tgt,dec=LOCO.dec){
 if(m.sp==='croc')tgt=CL(tgt,-m.cb.speed,m.cb.speed)
 let v=m.v1||0;v+=CL(tgt-v,-dec*dt,LOCO.acc*dt);if(Math.abs(v)<.02)v=0;m.v1=v;if(!v)return;const s=v*dt;
 const c0=mobFree(m.X,m.Y,m)?0:mobClipN(m.X,m.Y,m,m.head);const cg=capOn(m)?capGap(m,m.X,m.Y):9;   /* 12-15 走路也不准走進主角身體（狼群前後夾住時推不開，原本會一路走進去） */   /* 已經有點卡進障礙物：只要卡住的點變少就准走 */
 // 12-23 追擊中只沿身體方向走，擦到邊最多偏四十度滑過去。原本可以偏到 120 度，整隻橫著、倒著貼牆磨
 const smart=chaser(m)&&!c0,dirs=smart?GRAZE_DIR:MOVEDIR,side=smart&&(m.cb.side||m.wv)<0?-1:1
 for(let i=0;i<dirs.length;i++){const da=dirs[i]*side,h=m.head+da,k=smart?s*Math.cos(da):s,nh=smart?m.head:m.head+CL(da,-dt*2.5,dt*2.5),nx=m.X+Math.sin(h)*k,ny=m.Y+Math.cos(h)*k;if((cg>8||capStep(m,nx,ny,cg))&&!groundNo(m,nx,ny)&&(mobFree(nx,ny,m,nh)||c0&&mobClipN(nx,ny,m,nh)<c0)){m.X=nx;m.Y=ny;m.head=nh;return}}m.v1=0}   /* Codex 審查（PR #7 第二輪）：用這格實際採用的朝向 nh 檢查身體，不能用還沒轉到的方向 h 放行 */
// 每格結束時記錄實際移動速度（平滑過）
function mobVel(m,dt){if(m.px===undefined){m.px=m.X;m.py=m.Y}const v=Math.hypot(m.X-m.px,m.Y-m.py)/Math.max(dt,1e-3);const k=1-Math.exp(-dt*12),e=v<20?1/Math.max(dt,1e-3):0;m.vX=(m.vX||0)+((m.X-m.px)*e-(m.vX||0))*k;m.vY=(m.vY||0)+((m.Y-m.py)*e-(m.vY||0))*k;m.px=m.X;m.py=m.Y;m.va=(m.va||0)+(Math.min(v,20)-(m.va||0))*k}   /* vX、vY：同伴避讓時預估牠接下來會在哪裡 */
// 依實際速度選 站／小跑／奔跑，並把播放速度對上實際速度（有遲滯，避免在兩個動作間來回跳）
function locoAnim(m){
 const c=m.cb,v=m.va||0,run=c.anim===c.run
 let n
 const al=c.alert||'D_cattle_alert'
 if(gait3(c)){
  // 起步、停步的門檻錯開：剛動一下又停的，兩個動作來回切會讓頭一格甩五十度
  if(v<(m.sp==='deer'?c.anim===c.idle||c.anim===al?.25:.12:.15))n=c.guard&&m.acts[al]?al:c.idle
  else n=v<1.45?c.walk:v<(run?3.5:4)?c.trot:c.run
 }else n=v<.35?c.idle:(run?v>2.9:v>3.5)?c.run:c.trot
 if(n!==c.anim)mobAnim(m,n,n===c.idle?.3:.22,false,1,n===c.idle?0:gaitAt(m,n));
 const a=m.acts[n];if(!a||n===c.idle||n===al)return;const sv=STRIDE[n]&&STRIDE[n][0]*(m.spec.len||STRIDE[n][1])/STRIDE[n][1];a.timeScale=sv?CL(v/sv,gait3(c)?.12:LOCO.tsMin,LOCO.tsMax):(n===c.run?(c.runTs||1):1)*CL(v/(n===c.run?c.speed:2.4),.5,1.3)}
// 12-14 腳貼地（Codex #6 #11）：奔跑片段的身體整段偏高（四腳都離地 0.1～0.4 m）。不再每格找最低腳掌（會把騰空也壓掉、而且每格重算骨架很耗），
//   改成初始化時每段移動片段取樣一次，記下「整段裡最低腳掌離地多少」當固定修正量，播放時依各片段權重加總往下放：騰空與起伏保留。
const SNAP={},_pv=new THREE.Vector3(),_pm=new THREE.Vector3();
function snapPrep(m){const c=m.cb,key=m.sp;if(SNAP[key])return SNAP[key];const out={};const root=m.g.children[0];const feet=[];const bones=[];root.traverse(o=>{if(o.isBone)bones.push(o)});
 m.g.updateMatrixWorld(true);const leaf=bones.filter(b=>!b.children.some(k=>k.isBone));for(const b of leaf)if(/toe/i.test(b.name))feet.push(b);   /* 12-14 腳用名字找（rearToe／frontToe）：原本取靜止時最低的 4 個末端骨頭，會選到垂地的尾巴尖，貼地修正量算錯、狼整隻被往下拉 */
 if(!feet.length){leaf.sort((a,b)=>a.getWorldPosition(_pv).y-b.getWorldPosition(_pm).y);for(let i=0;i<Math.min(2,leaf.length);i++)feet.push(leaf[i])}
 const mx=new THREE.AnimationMixer(root),y0=m.g.position.y;
 for(const n of[c.idle,c.trot,c.run,c.walk]){const a0=n&&m.acts[n];if(!a0||out[n]!==undefined)continue;const a=mx.clipAction(a0.getClip());a.play();const D=a0.getClip().duration;let mn=1e9;
  for(let k=0;k<12;k++){mx.setTime(D*k/12);m.g.updateMatrixWorld(true);for(const f of feet)mn=Math.min(mn,f.getWorldPosition(_pv).y-y0)}a.stop();out[n]=mn}
 const base=out[c.idle]!==undefined?out[c.idle]:0;for(const n in out)out[n]=Math.max(0,Math.min(.6,out[n]-base));   /* 以待機片段為基準：腳趾骨頭本來就比腳底高一點（灰狼約 7 cm），只修正「比待機時更高」的部分，不然整隻會被多拉下去 */
 mx.stopAllAction();mx.uncacheRoot(root);for(const k in m.acts)if(m.acts[k].isRunning())m.acts[k]._mixer.update(0);SNAP[key]=out;return out}
function mobSnap(m){const c=m.cb;if(!c||gait3(c)||c.lift>0||c.st==='dead')return 0;const S=c.snap||(c.snap=snapPrep(m));let s=0;for(const n in S){const a=m.acts[n];if(a&&a.isRunning())s+=S[n]*a.getEffectiveWeight()}return s}
// 身體貼地：前後腳的地面高度差 → 身體前後傾；轉彎時往內側壓；撲擊時拋物線（c.lift）、起跳抬頭落地低頭（c.lp）
function mobPose(m,dt){
 if(m.sp==='croc'&&m.croc){
  m.croc.drive(dt,m.croc.floor,waterAt(m.X,m.Y),m.cb)
  return
 }
 const h=m.head,fx=Math.sin(h),fy=Math.cos(h),L=m.cb?Math.max(.5,mobHalf(m)+.2):Math.max(.4,m.r*1.2);
 const pit=Math.atan2(gridH(m.X+fx*L,m.Y+fy*L)-gridH(m.X-fx*L,m.Y-fy*L),2*L);const yr=ang(h-(m.ph===undefined?h:m.ph))/Math.max(dt,1e-3);m.ph=h;
 const tp=CL(pit,-.35,.35)+(m.cb&&m.cb.lp||0),tl=m.cb?CL(-yr*(m.va||0)*.035,-.22,.22):0,k=1-Math.exp(-dt*10);
 m.pp=(m.pp||0)+(tp-(m.pp||0))*k;m.pl=(m.pl||0)+(tl-(m.pl||0))*k;m.g.rotation.order='YXZ';m.g.rotation.x=-m.pp;m.g.rotation.z=-m.pl;   /* 12-14 Codex PR#10：局部 +Z 朝前時 rotation.x 正值＝低頭、rotation.z 正值＝向右傾；pp（坡度、起跳 lp）正值要抬頭，pl 依右轉為負要改成向內傾，兩者取負 */if(!m.marsh)m.g.position.y-=mobSnap(m)}
// 直線追擊與出招共用通道檢查。
function chaseClear(m,x,y,tx,ty,swipe=false,contact=false){
 const d=Math.hypot(tx-x,ty-y),n=Math.ceil(d/.3),c=m.cb,goal=c&&c.goalX===tx&&c.goalY===ty?c.goalZ:undefined
 // 有一方站在橋、棧道上時，沿著板面查，兩端還要在同一層
 const deck=decked(m,x,y)||decked(m,tx,ty,goal)
 let z=deck?mobSupport(x,y,m):0
 for(let i=1;i<=n;i++){
  const X=L(x,tx,i/n),Y=L(y,ty,i/n),g=gridH(X,Y)
  let top=g
  if(deck){top=mobSupport(X,Y,m,z+.05);if(top-z>STEP||z-top>.9)return false;z=top}
  if((!contact&&(m.rig||m.cover)&&wildCover(X,Y,0,0,0,swipe?PR:m.sp==='lynx'?.78:.52))||blocked(X,Y,top,true)||top-g<=.3&&(slopeAt(X,Y)>.75||waterAt(X,Y)-g>(m.wade||.5)))return false
 }
 return !(deck&&Math.abs(z-goal)>1.7)
}
// 12-22 撲擊、擊退原本可以停在坡度 .75～.8、水深 .5～.6 的地方，走路與尋路卻不准踏進去 → 撲上去就再也走不下來。改成同一個標準；已經在外面的只准往更緩、更淺的地方走
const badGround=(x,y,m)=>Math.max(slopeAt(x,y)-.75,waterAt(x,y)-gridH(x,y)-(m.wade||.5))
// 12-23 站在橋、棧道、碼頭上：板下的河和陡岸不算。原本一律看地形，野獸追到橋頭就停在岸邊，永遠過不了橋
const decked=(m,x,y,z=m.y)=>z-gridH(x,y)>.3
// 多人：第一次看到、或整隻跳位時，舊的高度不能用。牠站不住的地方（深水、陡岸）或水面上方有板子，就是在橋、棧道上
// up＝主控說牠的腳離地面多高（快照帶過來）。橋上橋下、樁屋板上板下是同一個平面座標，只看座標猜不出來；舊版主控沒帶，才用猜的
function mobLand(m,up){const x=m.X,y=m.Y,g=gridH(x,y);
 if(up!==undefined){
  let z=walkTop(x,y,g+.1)
  for(let c=g+.1;c<g+up+.2;c+=.5){const t=walkTop(x,y,c);if(Math.abs(t-g-up)<Math.abs(z-g-up))z=t}
  m.y=Math.abs(z-g-up)<.6?z:g+up;return
 }
 m.y=walkTop(x,y,waterAt(x,y)-g>.1||slopeAt(x,y)>=.6?99:g+.55)}
function steepOut(m,x,y){const a=badGround(m.X,m.Y,m);return a>=0&&!decked(m,m.X,m.Y)&&badGround(x,y,m)<=a}
function groundNo(m,x,y,cur,near){
 if(slopeAt(x,y)<.75&&waterAt(x,y)-gridH(x,y)<(m.wade||.5))return false
 return !decked(m,x,y,mobSupport(x,y,m,cur,near))&&!steepOut(m,x,y)
}
function shortMove(M){return M&&(M.capy_bite||M.croc_snap||M.wolf_snap||M.boar_spin||M.tiger_swipe||M.deer_kick||M.ibex_butt)}   /* 12-21 岩羊：近身招＝連頂、遠招＝下坡衝撞（navFlank 用；漏掉會在繞路搜尋時讀不到 max 而整格出錯） */
function contactClear(m,x,y,tx,ty,d){
 if(chaseClear(m,x,y,tx,ty,true))return true
 if(!(m.rig||m.cover)||d<=PR)return false
 // 任一方進入地被，短招都可接觸。只查目標會讓已走入灌木的野豬在邊緣來回轉身。
 if(!wildCover(tx,ty,0,0,0,PR)&&!wildCover(x,y,0,0,0,PR))return false
 // 石頭只允許碰玩家朝外的一面。
 const test=WOLFMOD.R.brushBlocked,u=(tx-x)/d,v=(ty-y)/d
 const rock=test(rockGrid,CVS,tx,ty,0,0,0,PR)
 if(rock&&test(rockGrid,CVS,tx,ty,0,0,0,0))return false
 const half=(rock?d-PR:d)/2
 if(test(rockGrid,CVS,x+u*half,y+v*half,u,v,half,PR))return false
 return chaseClear(m,x,y,tx,ty,true,true)
}
// T143：中線可通但長身體無法原地轉到第一段朝向。固定原朝向側移，直到有空間轉身。
function navTurnClear(m,x,y,h,face,z,tx,ty,orbit){
 const angle=ang(face-h),n=Math.ceil(Math.abs(angle)/.2)
 for(let i=1;i<=n;i++){
  const a=h+angle*i/n
  if(!mobFree(x,y,m,a,z+.05)||!orbit&&capDistance(m,tx-x,ty-y,a)<0)return false
 }
 return true
}
// 直撲到貼身的位置，整個身體過不去
function rushShut(m,A,f){
 const x=m.X,y=m.Y
 return f<=0||!mobFree(x,y,m,Math.atan2(A.X-x,A.Y-y))||!navLine(m,x,y,L(x,A.X,f),L(y,A.Y,f),mobSupport(x,y,m))
}
/* 12-23 Astra 第七串：樹旁的野豬、夜鉤猞原地一直出招，六十秒打了三十次、一次都沒中。
   起手前照命中判定的同一套算一遍：從這裡衝過去、撲過去會停在哪，停下來搆不搆得到人。同伴會讓開，不算擋路。 */
function canHit(m,k,A){
 const c=m.cb,M=c.moves[k],d=Math.hypot(A.X-m.X,A.Y-m.Y),h=Math.atan2(A.X-m.X,A.Y-m.Y)
 if(!c.capW)return true
 const z=A.y??c.goalZ??m.y
 if(Math.abs(z-m.y)>1.8&&(decked(m,A.X,A.Y,z)||decked(m,m.X,m.Y)))return false   // 人在樁屋、橋板上面，牠在板下（或反過來）：隔著樓板揮空
 if(k==='croc_lunge'&&waterAt(m.X,m.Y)<=gridH(m.X,m.Y))return false
 if(m.marsh&&k==='boar_spin')return true
 if(M.shape==='cone'||M.shape==='circle')return d<M.r+c.body*.5+.3&&contactClear(m,m.X,m.Y,A.X,A.Y,d)
 mateless=true
 const L=mobReach(m.X,m.Y,h,M.shape==='leap'?leapLen(c,M,d):Math.min(M.dash,Math.max(0,d-c.capF-c.capW-HERO_R)),m)
 mateless=false
 return M.shape==='leap'?Math.abs(d-L)<M.r+.25:d-L<Math.max(c.body*.6+.8,c.capF+c.capW+HERO_R+.3)
}
// 這一招打不到就換一招；都打不到回傳 null，由呼叫的地方換位置
function goodMove(m,k,d,A){
 const c=m.cb
 if(!k||c.force?.length||canHit(m,k,A))return k
 for(const q in c.moves){
  const M=c.moves[q]
  if(q!==k&&(!M.behind||m.marsh)&&d>=M.min&&d<=M.max&&!(c.mcd[q]>0)&&canHit(m,q,A))return c.aimKey=q
 }
 c.aimKey=null
 return null
}
// 連續兩次落空（玩家沒走開），站的位置有問題：換到旁邊另一個角度再打
function noteWhiff(m,A,miss){
 const c=m.cb
 if(!miss||Math.hypot(A.X-c.whX,A.Y-c.whY)>1.5)c.whiff=0
 c.whX=A.X;c.whY=A.Y
 if(miss&&(c.whiff=(c.whiff||0)+1)>=2){c.whiff=0;c.shiftT=2.6;c.shiftTurn=.9;c.spot=false}
}
// 飛撲弧線最高能到多少：樁屋樓板、屋簷底下跳低一點，頭才不會頂穿
function headroom(m,x,y){
 const n=5,z=mobSupport(m.X,m.Y,m),fx=Math.sin(m.head)*mobFront(m),fy=Math.cos(m.head)*mobFront(m)
 for(const h of [.9,.6,.35]){
  let ok=true
  for(let i=0;i<=n&&ok;i++){const X=L(m.X,x,i/n),Y=L(m.Y,y,i/n),g=Math.max(z,gridH(X,Y));ok=!blocked(X,Y,g+h,true)&&!blocked(X+fx,Y+fy,g+h,true)}
  if(ok)return h
 }
 return .15
}
// 同伴擋在中間不算，牠們自己會讓開
function bodyShut(m,A,d){
 const c=m.cb,f=1-(c.capF+c.capW+HERO_R)/d
 if(!(f>.08))return false
 mateless=true;const shut=rushShut(m,A,f);mateless=false
 return shut
}
function rushMax(c){return c.rushMax??(c.rushMax=Math.max(0,...Object.values(c.moves).filter(M=>M.shape==='leap'||M.dash>2).map(M=>M.max)))}
/* 12-23 首領出招要看得清楚（實機：夜鉤猞停在大灌木裡揮爪，胸口和前腳全被蓋住）。灌木、草叢照樣走得過去，但不停在裡面出招：
   離人還遠就繼續靠近，走出草叢才起手；已經到出招距離，就在旁邊找一塊看得到全身的空地站過去。兩次出招之間先站好，不拖慢出招。
   玩家自己躲在草叢裡時，蓋住玩家的那幾叢只放過碰得到人的那一端（不然永遠打不到人）。挪了兩秒還找不到就放行一招，收招後重找。 */
// 回傳身體（鼻尖到臀）有幾成落在灌木、草叢裡
const BUSHES=[];
// 夜鉤猱的中心不能藏在草裡，包含玩家自己躲的那叢。只擦到四肢仍走原本的脫困計時。
function bushCenter(x,y,pad=0){return WOLFMOD.R.brushBlocked(CVG,CVS,x,y,0,0,0,pad)}
// 貼身收招後盯著對手橫著繞步。起步、換邊都有加速，不一格到全速。
// 走不動就往五個方向各探半公尺：同一側邊退邊繞、換邊、換邊邊退、直退，挑第一個通的走半秒，都不通才交回追擊找路
const PACE_TRY=[[1,1],[-1,0],[-1,1],[0,1],[1,0]]
function marshPace(m,d,face,dt){
 const c=m.cb,x=Math.sin(face),y=Math.cos(face)
 const near=(X,Y)=>{const r=c.keep?Math.hypot(X-c.keepX,Y-c.keepY):0;return r>.8&&r>Math.hypot(m.X-c.keepX,m.Y-c.keepY)?0:mobSweep(m,X,Y)}
 const go=(v,s,t)=>near(m.X+(x*v+y*s)*t,m.Y+(y*v-x*s)*t)
 const fwd=()=>c.paceB>0?-.6:c.paceF0>0?0:CL(d-2.5,-.6,d>3.2?.95:.6),to=(k,v)=>CL(v,(c[k]||0)-3*dt,(c[k]||0)+3*dt)
 const step=()=>{const v=to('paceF',fwd()),s=to('paceV',c.paceS0>0?0:c.paceSide*.9),k=c.paceK=Math.min(1,(c.paceK??1)+3.5*dt);if(!(go(v*k,s*k,dt)>Math.hypot(v,s)*k*dt*.3))return false;   // 貼著人磨出來的零點幾公釐不算走得動
  c.paceF=v;c.paceV=s;return c.pacing=true}
 if(c.t<dt*1.5)c.paceV=c.paceF=c.paceB=c.paceS0=c.paceF0=c.paceQ=0,c.paceK=1,c.sway=-9,c.backT=0
 m.v1=0
 if(c.sway>0){
  const w=turnStep(m,c.swayS,1.3,dt,8);c.sway-=dt
  if(poseFree(m,m.X,m.Y,m.head+w)){m.head+=w;return true}
  m.wv=c.sway=0
 }
 mobFace(m,ang(face-m.head),c.sway>-.6?1.3:4,dt)
 c.paceB=Math.max(0,(c.paceB||0)-dt);c.paceS0=Math.max(0,(c.paceS0||0)-dt);c.paceF0=Math.max(0,(c.paceF0||0)-dt)
 // 前面半步是掉不了頭的夾縫、這裡還可以：換邊繞，不把自己走進去
 if((c.paceT=(c.paceT||0)-dt)<=0){
  c.paceT=.2
  const s=c.paceSide*.55,back=face+Math.PI
  if(!swingWay(m,m.X+y*s,m.Y-x*s,back)&&swingWay(m,m.X,m.Y,back)&&swingWay(m,m.X-y*s,m.Y+x*s,back)){c.paceSide=-c.paceSide;c.paceT=.8}
 }
 // 繞進死角：照原路倒退將近一秒，再換另一邊繞
 if(c.backT>0){c.backT-=dt;if(tailStepBack(m,dt))return c.pacing=true;c.backT=0}
 // 夾縫裡挑到的那個方向走完再說
 const slip=()=>{
  const x=Math.sin(c.paceA),y=Math.cos(c.paceA),k=(c.paceQV=Math.min(.7,(c.paceQV||0)+3*dt))*dt
  if(near(m.X+x*k,m.Y+y*k)>k*.3)return c.pacing=true
  // 身上擦著一點邊：眼前這幾公釐動不了，但再二十公分就全空了，照樣挪出去
  if(mobFree(m.X,m.Y,m,m.head)||!poseFree(m,m.X+x*.2,m.Y+y*.2,m.head))return false
  m.X+=x*k;m.Y+=y*k;return c.pacing=true
 }
 if(c.paceQ>0){c.paceQ-=dt;if(slip())return true;c.paceQ=0}
 if(step()){if(c.paceK>.6)c.sway=-9;return true}
 const X=m.X,Y=m.Y,side=c.paceSide
 for(const[s,b]of PACE_TRY){
  const w=go(b?-.6:0,s*side*.9,.5);m.X=X;m.Y=Y
  if(w<.2)continue
  c.paceSide=s?s*side:side;c.paceB=b||!s?.5:0;c.paceF0=b||!s?0:.5;c.paceS0=s?0:.5;c.paceF=b?-.6:0;c.paceV=s*side*.9;c.paceK=0   // 照試過的方向起步，只有快慢從零加上去；兩個方向各自加速會先走成斜的，又撞上
  if(step())return true
 }
 // 前後左右照人的方向都走不動：身體夾在物件中間，換成自己身體的八個方向，前後挪一小段，不站著發呆
 for(let i=0;i<8;i++){
  const a=m.head+((c.paceN2||0)+i*3)*Math.PI/4,w=near(X+Math.sin(a)*.4,Y+Math.cos(a)*.4);m.X=X;m.Y=Y
  if(w<.12)continue
  c.paceN2=((c.paceN2||0)+i*3+4)%8;c.paceA=a;c.paceQ=w/.6;c.sway=-9;c.paceQV=c.paceV=c.paceF=0   // 下次從反方向開始試，來回踱步
  if(slip())return true
 }
 // 挪不動但轉得開：原地左右擺身，一來一回，還是盯著人。連轉都轉不開才照原路退
 if((c.sway=(c.sway||0)-dt)<=-.55){
  const open=a=>poseFree(m,X,Y,m.head+a*.5)&&poseFree(m,X,Y,m.head+a),s=open(.35*side)?side:open(-.35*side)?-side:0
  c.paceSide=-side
  if(s){c.sway=.45;c.swayS=s}
  else{c.sway=-9;if(!tailStepBack(m,dt))return false;c.backT=.9;c.paceQ=0;return c.pacing=true}
 }
 return true
}
function bushHit(m,x,y,h,A){
 const fx=Math.sin(h),fy=Math.cos(h),f=mobFront(m)+.2,b=mobRear(m),R=f+2
 const i1=Math.floor((x+R)/CVS),j1=Math.floor((y+R)/CVS)
 BUSHES.length=0
 for(let i=Math.floor((x-R)/CVS);i<=i1;i++)for(let j=Math.floor((y-R)/CVS);j<=j1;j++){
  const l=CVG.get(i*1000+j)
  if(l)for(const e of l){
   const dx=e.x-x,dy=e.y-y,t=CL(dx*fx+dy*fy,-b,f),r=e.s*(e.t==='sb'?.82:1.02)
   if((dx-fx*t)**2+(dy-fy*t)**2<(r+.2)**2)BUSHES.push(dx*fx+dy*fy,dx*fy-dy*fx,(r+.2)**2,(e.x-A.X)**2+(e.y-A.Y)**2<(r+PR)**2)
  }
 }
 if(!BUSHES.length)return 0
 let n=0
 for(let k=0;k<=8;k++){
  const t=-b+(f+b)*k/8
  // 玩家自己躲的那叢只放過碰得到人的那一端，胸口以後照樣要露出來
  const by=Math.hypot(x+fx*t-A.X,y+fy*t-A.Y)<1.3
  for(let q=0;q<BUSHES.length;q+=4)if((BUSHES[q]-t)**2+BUSHES[q+1]**2<BUSHES[q+2]&&!(by&&BUSHES[q+3])){n++;break}
 }
 return n/9
}
// 玩家身邊看得到全身、又打得到人的站位。四面都是草叢時，挑露出最多的
// 沼背獸近身是轉過去用尾巴打，兩個朝向都要露得出來
const bushFor=(m,x,y,h,A,d)=>m.marsh&&d<5?Math.max(bushHit(m,x,y,h,A),bushHit(m,x,y,h+Math.PI,A)):bushHit(m,x,y,h,A)
function openSpot(m,A,d,face,now,turn=0){
 const c=m.cb,M=shortMove(c.moves),lo=c.capF+c.capW+HERO_R+.15,hi=Math.max(lo+.4,(M.behind?5:M.max)-.35),mid=CL(d,lo,hi)
 let best=Infinity
 for(let k=0;k<=28;k++){
  if(Math.ceil(k/2)*.22<turn)continue
  const a=face+Math.PI+(k%2?1:-1)*Math.ceil(k/2)*.22
  for(let q=0;q<3;q++){
   const r=q===0?mid:q===1?hi:lo,x=A.X+Math.sin(a)*r,y=A.Y+Math.cos(a)*r,h=a+Math.PI,go=Math.hypot(x-m.X,y-m.Y)
   if(go>=best||m.sp==='lynx'&&bushCenter(x,y))continue
   const hid=bushFor(m,x,y,h,A,r),cost=go+hid*9
   if(cost>=best||!turn&&hid&&hid>now-.15||groundNo(m,x,y)||!mobFree(x,y,m,h)||!contactClear(m,x,y,A.X,A.Y,r))continue
   best=cost;c.spotX=x;c.spotY=y;c.spotH=hid
  }
 }
 return best<Infinity
}
function outOfBush(m,A,d,face,dt){
 const c=m.cb
 if(c.shiftT>0){
  c.shiftT-=dt
  if(!c.spot||Math.hypot(A.X-c.spotA,A.Y-c.spotB)>1){c.spot=openSpot(m,A,d,face,1,c.shiftTurn);c.spotA=A.X;c.spotB=A.Y;c.route=null}
  if(c.spot&&c.shiftT>0){
   if(!(c.spotOn)&&Math.hypot(c.spotX-m.X,c.spotY-m.Y)>.35)return toSpot(m,dt)
   // 站定位先面向人，轉好才起手；沒轉好就往前走，又會貼回去繞圈
   const e=ang(face-m.head);c.spotOn=true
   if(!m.marsh&&Math.abs(e)>.3){mobAccel(m,dt,0);if(mobFace(m,e,7,dt)){locoAnim(m);return true}}   // 轉不動就照原本的流程脫身
  }
  c.shiftT=0;c.spot=c.spotOn=false;c.route=null
 }
 c.spotT=(c.spotT||0)-dt
 if(!c.elite||c.bushOff>0){c.bushOff-=dt;return false}
 if((c.bushT=(c.bushT||0)-dt)<=0){
  c.bushT=.1
  const was=c.bush
  c.bush=d<=rushMax(c)?bushFor(m,m.X,m.Y,d<6?face:m.head,A,d):0
  // 只擦到一點葉子（九分之二以內）不算，不然貼著草叢的玩家會讓牠一直換位
  if(c.bush<=Math.max(.23,c.spot?c.spotH+.01:0)){if(was){c.spot=false;c.route=null}c.bush=c.bushN=0;return false}
 }
 if(!c.bush)return false
 if((c.bushN=(c.bushN||0)+dt)>2.2){c.bushN=0;c.bushOff=2;c.bush=c.spot=false;c.route=null;return false}   // 找不到空地，照常出手
 const near=shortMove(c.moves).max
 if(d>near+.8){c.spot=false;c.spotT=0;navFollow(m,A.X,A.Y,dt);navMove(m,dt,c.speed);return true}
 if(!c.spot||Math.hypot(A.X-c.spotA,A.Y-c.spotB)>1){
  if(c.spotT>0&&!c.spot)return false
  c.spotT=.3;c.spot=openSpot(m,A,d,face,c.bush);c.spotA=A.X;c.spotB=A.Y;c.route=null
  if(!c.spot)return false
 }
 const go=Math.hypot(c.spotX-m.X,c.spotY-m.Y)
 if(go<.3&&c.spotH){c.spot=false;c.bush=c.bushN=0;c.bushOff=.9;return false}
 if(go<.3){mobAccel(m,dt,0);mobFace(m,ang(face-m.head),7,dt,A.X,A.Y);return true}
 return toSpot(m,dt)
}
function toSpot(m,dt){
 const c=m.cb
 if(!c.man&&navLine(m,m.X,m.Y,c.spotX,c.spotY,mobSupport(m.X,m.Y,m))){c.route=null;c.vx1=c.spotX;c.vy1=c.spotY}
 else navFollow(m,c.spotX,c.spotY,dt)
 navMove(m,dt,Math.min(c.speed,Math.hypot(c.spotX-m.X,c.spotY-m.Y)>1?6.2:3.6))
 return true
}
const NAV_NEAR=5.5
function detour(m,A,d,dt){
 const c=m.cb,x=m.X,y=m.Y,r=c.route
 // 搜盡局部窗口且多次找不到出口才守候。換路段不重置，接近半公尺或玩家移動就重新追。
 if(!c.searchT||Math.hypot(A.X-c.goalX,A.Y-c.goalY)>.25||d<c.bestD-.5||c.force?.length){
  c.goalX=A.X;c.goalY=A.Y;c.goalZ=A.y??mobSupport(A.X,A.Y,m,m.y+1);c.bestD=d;c.searchT=dt;c.failures=0;c.wall=c.sealed=c.guard=false
 }else c.searchT+=dt
 const short=shortMove(c.moves)
 // 已經在人旁邊，卻三秒多都出不了手：身體被矮箱、長凳卡著轉不過來，准許跨過去
 // 輪到牠、又在人旁邊多久了（等同伴輪流的時間不算）
 c.readyT=short&&c.cd<=0&&d<short.max+.6?(c.readyT||0)+dt:0
 if(c.readyT<dt*2)c.shiftAt=0
 // 身體側著貼在人旁邊，頭轉過去會撞到人，只能繞著人一直走（貼樹的灰狼繞了十八秒）：先走開到咬得到的距離再面向人
 if(c.readyT>.6&&!c.shiftAt&&!m.marsh&&d<c.capF+c.capW+HERO_R-.15&&Math.cos(Math.atan2(A.X-x,A.Y-y)-m.head)<.8){c.shiftAt=2.4;c.shiftT=2;c.shiftTurn=0;c.spot=false}
 if(c.readyT>3.2&&!(c.vaultT>0))c.vaultT=1.2
 if(c.readyT>1.8&&!(c.shiftT>0)&&c.readyT>(c.shiftAt||0)){c.shiftAt=c.readyT+3;c.shiftT=2.6;c.shiftTurn=.9;c.spot=false}   // 貼太近轉不過來：換一個角度
 // 找了好幾輪都進不去（人站在大石縫裡）：停下來盯著人，兩秒後再試，不一直前後蹭
 if(c.failures>=3&&c.searchT>2.5&&!c.force?.length&&!(c.watchT>0))c.watchT=2
 if(c.watchT>0){
  c.watchT-=dt;c.route=null;c.man=null;c.guard=true;c.vx1=x;c.vy1=y
  mobAccel(m,dt,0);mobFace(m,ang(Math.atan2(A.X-x,A.Y-y)-m.head),3,dt)
  if(c.watchT<=0){c.watchT=0;c.failures=1;c.guard=false}
  return true
 }
 if(!c.force?.length&&(m.rig||m.cover)&&short){
  // 只有實體岩石完全遮住接觸面才守候。灌木內要繼續靠近。
  const covered=d<=short.max&&wildCover(A.X,A.Y,0,0,0,0)&&
   WOLFMOD.R.brushBlocked(rockGrid,CVS,A.X,A.Y,0,0,0,-PR)
  const sealed=c.failures>=2&&c.searchT>1.2&&(c.wall||c.sealed&&d<short.max+1)&&
   !chaseClear(m,x,y,A.X,A.Y)&&!(d<=short.max&&contactClear(m,x,y,A.X,A.Y,d))
  if(covered||sealed){
   const face=Math.atan2(A.X-x,A.Y-y)
   mobFace(m,ang(face-m.head),5,dt)
   m.v1=0;c.guard=true;c.route=null;c.jam=c.lockT=0;c.vx1=x;c.vy1=y
   return true
  }
  c.guard=false
 }
 // 同一塊地方反覆「轉不過去 → 退開 → 再轉」時，不能因為換路線就把停滯時間歸零。
 if(c.cd>0||!c.lockT||Math.hypot(x-c.lockX,y-c.lockY)>.45){
  c.lockX=x;c.lockY=y;c.lockT=dt
 }else{
  // 遠處等第一個路點時保留累計，避免剛起步就丟掉路線。近身和繞位照常偵測卡住。
  const waiting=d>=NAV_NEAR&&r?.job&&!r.flank&&!r.points.length
  // 正在原地轉向玩家不算停滯，只慢慢累計，免得轉到一半被叫去繞位
  if(!waiting)c.lockT+=Math.abs(m.wv||0)>2?dt*.3:dt
 }
 // T197：側移路點即使中點可通，前半步也可能擦進玩家膠囊。已確認停滯且能用近招時，
 // 不再讓受阻路線搶先返回。仍須通過原本的名額、冷卻、接觸面、朝向與預備動作。
 if(c.lockT>.55&&c.cd<=0&&!c.force?.length&&c.moves.tiger_swipe&&
    (c.aimKey==='tiger_swipe'||r?.flank&&r.escape&&c.capBlk)&&
    Math.abs(ang(Math.atan2(A.X-x,A.Y-y)-m.head))<c.moves.tiger_swipe.arc+.12&&
    d<=c.moves.tiger_swipe.max&&d>=c.moves.tiger_swipe.min&&!(c.mcd?.tiger_swipe>0)&&
    contactClear(m,x,y,A.X,A.Y,d)){
  c.route=null;c.jam=0;c.aimKey='tiger_swipe';return false
 }
 if(r?.flank&&r.escape&&(r.job||r.i<r.points.length)&&Math.hypot(A.X-r.tx,A.Y-r.ty)<.35)
  return navFollow(m,A.X,A.Y,dt)
 if(r?.flank&&r.escape&&!r.job&&r.i===r.points.length){c.route=null;c.lockT=0}
 if(c.lockT>.55&&!c.force?.length&&!r?.job&&c.cd<=0){
  c.lockT=0
  return navFollow(m,A.X,A.Y,dt,false,true)
 }
 // 玩家在植被內可用近招，轉身與位移仍走全身掃掠。牆、樹、坡、水不放寬。
 // 短招與突進距離重疊時，全寬被擋就鎖短咬或爪擊。
 if(c.cd<=0&&!c.force?.length){
  const M=c.moves,back=M.boar_kick&&Math.abs(ang(Math.atan2(A.X-x,A.Y-y)-m.head))>Math.PI/2
  let close=M.wolf_snap
  if(M.tiger_swipe)close=M.tiger_swipe
  if(M.boar_spin)close=back?M.boar_kick:M.boar_spin
  if(M.ibex_butt)close=M.ibex_butt   // 岩羊漏列過：人站在草叢邊，牠貼在一公尺外只會一直繞路，從不頂人
  if(close&&d>=(close.min||0)&&d<=close.max&&contactClear(m,x,y,A.X,A.Y,d)){
   if(M.tiger_swipe&&d>=M.tiger_lunge.min&&(!chaseClear(m,x,y,A.X,A.Y)||bodyShut(m,A,d)))c.aimKey='tiger_swipe'
   if(M.boar_spin&&close===M.boar_spin&&d>=M.boar_charge.min&&bodyShut(m,A,d))c.aimKey='boar_spin'
   if(M.wolf_snap&&d>=M.wolf_bite.min&&(!chaseClear(m,x,y,A.X,A.Y)||
      c.capW&&(!mobFree(x,y,m,Math.atan2(A.X-x,A.Y-y))||d<c.capF+c.capW+HERO_R)))c.aimKey='wolf_snap'
   c.route=null;c.jam=0;return false
  }
 }
 if(d<.01||chaseClear(m,x,y,A.X,A.Y)){
  // 12-23 其他野獸也先確認整隻身體衝得過去。只看中線時，夜鉤猞、野豬會對著樹幹和屋角起手，招式一出去就被擋掉
  if(c.capW&&c.cd<=0&&!c.force?.length&&d>((c.moves.wolf_bite||shortMove(c.moves))?.max||0)&&d<=rushMax(c)&&bodyShut(m,A,d))return navFollow(m,A.X,A.Y,dt)
  // 灰狼突進前先驗全身到貼身的位置。中線通、肩膀卻撞樹時改走到短咬角度。
  if(c.capW&&c.moves.wolf_snap&&!c.force?.length&&d>c.moves.wolf_snap.max&&d<=c.moves.wolf_bite.max){
   const f=1-(c.capF+c.capW+HERO_R)/d
   if(rushShut(m,A,f)){
    // 12-22 只是同伴站在中間：邊走邊讓過去就好。原本一律停下來搜尋繞位路線，平地上三隻狼也常常定住
    mateless=true;const wall=rushShut(m,A,f);mateless=false
    if(wall||f<=0)return navFollow(m,A.X,A.Y,dt,false,!c.route)
    c.route=null;c.vx1=A.X;c.vy1=A.Y;return true
   }
  }
  // 剛露出牆角時中線已通，長身體未必轉得過去。先走完轉角，避免瞄準後退又重算。
  if(d>.01&&c.route&&!c.route.orbit&&!mobFree(x,y,m,Math.atan2(A.X-x,A.Y-y)))return navFollow(m,A.X,A.Y,dt)
  // 中線暢通但頭尾或同伴擋路時，仍先讓原本的出招邏輯判斷。
  if(!c.jam)c.route=null
  return false
 }
 c.jam=0
 return navFollow(m,A.X,A.Y,dt)
}
// T116：共用一份 48 m 工作區，依序處理；每隻只保留拉直後的路點。
// 由 cbUpdate 在所有野獸移動後推進，跟隨端與已退出追擊者不會續算。
const NAV_N=97*97*2,navQueue=[],navHeap=new Uint16Array(NAV_N),navPos=new Int16Array(NAV_N),
 navCost=new Float64Array(NAV_N),navRank=new Float64Array(NAV_N),navPrev=new Int16Array(NAV_N),
 navFloor=new Float64Array(NAV_N),navOpen=new Int8Array(NAV_N)
let navSize=0
function navPut(i){
 let k=navPos[i]||++navSize
 while(k>1){
  const p=k>>1,j=navHeap[p]
  if(navRank[j]<=navRank[i])break
  navHeap[k]=j;navPos[j]=k;k=p
 }
 navHeap[k]=i;navPos[i]=k
}
function navPop(){
 const first=navHeap[1],i=navHeap[navSize--]
 navPos[first]=-1
 if(navSize){
  let k=1
  while(k*2<=navSize){
   let p=k*2
   if(p<navSize&&navRank[navHeap[p+1]]<navRank[navHeap[p]])p++
   const j=navHeap[p]
   if(navRank[j]>=navRank[i])break
   navHeap[k]=j;navPos[j]=k;k=p
  }
  navHeap[k]=i;navPos[i]=k
 }
 return first
}
const navNear={pl:[],wk:[]}
// 近身先沿目前身體朝向側移或退開，不能沿著指向玩家中心的捷徑硬擠。
// 與一般 A* 共用 navTick 的時間預算和工作區，一般搜尋周圍 3 m，受困時近距離擴到 6 m，陡坡擴到 10 m。
function* navFlank(m,r){
 const {tx,ty}=r,sx=m.X,sy=m.Y,head=m.head,M=m.cb.moves
 const reach=shortMove(M).max
 const dist=Math.hypot(tx-sx,ty-sy)
 // 即使已近身，繞障路線也可能要先往反方向走，不能只朝玩家試轉。
 const turnAway=(r.wx-sx)*(tx-sx)+(r.wy-sy)*(ty-sy)<0
 // 坡度取地形最近格。沿岸格心對齊地圖，避免同一條坡脊因起點小數不同而忽通忽斷。
 const ox=r.bank?Math.round(sx*4)/4:sx,oy=r.bank?Math.round(sy*4)/4:sy
 // 長身體在直角窄道可能要先轉身再側移。灰狼先用 25 cm 細格找短咬角度，
 // 反覆失敗才改搜八種朝向。夜鉤猞只在外露側換向，保留深入植被時的細格。
 let pivot=false
 if(m.rig&&r.escape&&!r.orbit&&!r.bank&&!M.boar_spin){
  if(dist>=10)pivot=m.cb.failures>0&&!wildCover(tx,ty,0,0,0,0)
  else if(wildCover(tx,ty,0,0,0,PR))pivot=M.wolf_snap?m.cb.failures>=2:!wildCover(tx,ty,0,0,0,0)
 }
 const mid=pivot?16:r.bank ? 40 : r.escape&&dist<10&&!r.orbit ? 24 : 12,w=mid*2+1,start=mid*w+mid
 // 33² × 8 = 8712，沿用 97² 的工作區與 navTick 分幀預算。
 const layer=w*w,stepSize=pivot ? .5 : .25
 navPrev.fill(-1,0,layer*(pivot?8:1));navPrev[start]=start
 navFloor[start]=mobSupport(sx,sy,m)
 navHeap[0]=start
 let count=1,escape=-1,score=Infinity,slide=-1,remaining=Math.hypot(r.wx-sx,r.wy-sy)-.75
 for(let k=0;k<count;k++){
  const i=navHeap[k],dir=Math.floor(i/layer),h=head+dir*Math.PI/4,a=i%w,b=(i%layer)/w|0
  const x=i===start?sx:ox+(a-mid)*stepSize,y=i===start?sy:oy+(b-mid)*stepSize
  const d=Math.hypot(tx-x,ty-y),face=Math.atan2(tx-x,ty-y)
  if(!r.escape&&i!==start&&d<=reach&&capDistance(m,tx-x,ty-y,face)>=0&&
     mobFree(x,y,m,face,navFloor[i]+.05)&&contactClear(m,x,y,tx,ty,d)){
   escape=i;break
  }
  // 接觸面與碰撞膠囊之間有時不足一格。沿這條射線補最後不足 25 cm 的路段。
  if(!r.orbit&&d>0&&d<=reach+.23){
   const step=Math.max(0,d-reach+.015),u=x+(tx-x)*step/d,v=y+(ty-y)*step/d
   const arc=(M.wolf_snap||M.tiger_swipe)?.arc||0
   const end=h+Math.sign(ang(face-h))*Math.max(0,Math.abs(ang(face-h))-arc*.48)
   if((i!==start||step>.001)&&capDistance(m,tx-u,ty-v,h)>=0&&
      slopeAt(u,v)<.75&&waterAt(u,v)-gridH(u,v)<(m.wade||.5)&&
      mobFree(u,v,m,h,navFloor[i]+.05)&&contactClear(m,u,v,tx,ty,d-step)&&
      (M.boar_spin||navTurnClear(m,u,v,h,end,navFloor[i],tx,ty,false))){
    if(step>0)r.points.push(v,u)
    r.escape=true
    escape=i;break
   }
  }
  if(r.bank&&i!==start&&d>reach&&d<=(M.wolf_bite||M.boar_charge||M.tiger_lunge||M.deer_charge||M.ibex_ram||M.croc_lunge||M.capy_charge).max&&
     chaseClear(m,x,y,tx,ty)&&navTurnClear(m,x,y,h,face,navFloor[i],tx,ty,false)){
   escape=i;break
  }
  // 遠處被樹群圍住又搜不到玩家時，先走出樹群，向最近可達點靠攏。
  if(pivot&&dist>=10){
   if(d<dist-.5&&d<score){
    score=d;escape=i
    if(d<dist-4)break
   }
  }else if(i!==start&&r.escape&&(dist>=6||turnAway||r.orbit)){
   const dx=r.wx-x,dy=r.wy-y,len=Math.hypot(dx,dy),dir=Math.atan2(dx,dy)
   const cost=len+.5*Math.hypot(x-sx,y-sy)
   if(!r.orbit&&len<remaining){slide=i;remaining=len}
   if(cost<score&&navTurnClear(m,x,y,h,dir,navFloor[i],tx,ty,r.orbit)&&
      (len<.36||navLine(m,x,y,x+dx/len,y+dy/len,navFloor[i]))){
    escape=i;score=cost
    if(!r.bank&&(len<.36||dist>10&&cost<Math.hypot(r.wx-sx,r.wy-sy)-.5))break
   }
  }
  if(pivot){
   for(let t=-1;t<=1;t+=2){
    const j=i%layer+((dir+t+8)%8)*layer
    if(navPrev[j]===-1&&navTurnClear(m,x,y,h,h+t*Math.PI/4,navFloor[i],tx,ty,false)){
     navFloor[j]=navFloor[i];navPrev[j]=i;navHeap[count++]=j
    }
   }
  }
  const gap=capDistance(m,tx-x,ty-y,h)
  for(let v=-1;v<=1;v++)edge:for(let u=-1;u<=1;u++){
   const j=i+u+w*v
   if(a+u<0||a+u>=w||b+v<0||b+v>=w||navPrev[j]!==-1)continue
   const X=ox+(a+u-mid)*stepSize,Y=oy+(b+v-mid)*stepSize,z=navFloor[i]
   if(!r.orbit&&capDistance(m,tx-X,ty-Y,h)<Math.min(0,gap))continue
   // 夜鉤猞貼身重找側路時，半格前就可能擦入玩家，導致每次第一步都被擋回。
   // 固定朝向平移時，兩端圓心的最近點也要通過膠囊檢查，不依賴幀長。
   if(i===start&&r.escape&&!r.orbit&&M.tiger_swipe&&m.cb.capBlk&&gap<stepSize*Math.SQRT2){
    const dx=X-x,dy=Y-y
    for(let end=0;end<2;end++){
     const tip=end?m.cb.capF:-m.cb.capB
     const ax=tx-x-tip*Math.sin(h),ay=ty-y-tip*Math.cos(h)
     const t=(ax*dx+ay*dy)/(dx*dx+dy*dy)
     if(t>0&&t<1&&capDistance(m,tx-x-dx*t,ty-y-dy*t,h)<Math.min(0,gap))continue edge
    }
   }
   // 不只對角線。貼著弧形灌木橫移時，兩端都能站，半格處仍可能被實際掃掠擋回。
   if(slopeAt(X,Y)>=.75||waterAt(X,Y)-gridH(X,Y)>=(m.wade||.5)||!mobFree(X,Y,m,h,z+.05))continue
   // 陡坡格的角落和橋墩可能只佔一小段，岸邊提高取樣密度。
   // 回巢時貼著灌木退開，第一小步可能被擋，不能只驗半格與終點。
   const steps=r.orbit&&m.cb.returning&&i===start?8:r.bank||pivot?4:2
   for(let t=1;t<steps;t++){
    const mx=L(x,X,t/steps),my=L(y,Y,t/steps)
    if((!r.orbit&&capDistance(m,tx-mx,ty-my,h)<Math.min(0,gap))||slopeAt(mx,my)>=.75||
       waterAt(mx,my)-gridH(mx,my)>=(m.wade||.5)||!mobFree(mx,my,m,h,z+.05))continue edge
   }
   const floor=mobSupport(X,Y,m,z+.05)
   if(floor-z>STEP)continue
   navFloor[j]=floor;navPrev[j]=i;navHeap[count++]=j
  }
  yield
 }
 // 狹道裡整段都無法轉身時，先保持原朝向沿路點挪出狹道。
 if(escape<0)escape=slide
 // T197：長身體卡在斜縫，八方向鄰格可能全都不能走。沿身體長軸找能朝前預警的落腳點，
 // 和回巢一樣逐步查地形；只交給 navMove 原速掃掠，不穿過玩家、岩壁或隔著障礙出招。
 if(escape<0&&!r.orbit&&r.escape&&M.tiger_swipe&&dist<=reach){
  const u=Math.sin(head),v=Math.cos(head)
  const e=Math.sign((tx-sx)*v-(ty-sy)*u)*Number.EPSILON*(Math.abs(sx)+Math.abs(sy))
  let z=navFloor[start],gap=capDistance(m,tx-sx,ty-sy,head)
  for(let i=1;i<=60;i++){
   if(i%8===0)yield
   const x=sx-u*i*.05-v*e*i,y=sy-v*i*.05+u*e*i,d=Math.hypot(tx-x,ty-y)
   const g=capDistance(m,tx-x,ty-y,head)
   if(g<Math.min(0,gap)||d>reach||slopeAt(x,y)>=.75||waterAt(x,y)-gridH(x,y)>=(m.wade||.5)||!mobFree(x,y,m,head,z+.05))break
   const floor=mobSupport(x,y,m,z+.05)
   if(floor-z>STEP)break
   z=floor;gap=g
   if(g>=0&&Math.abs(ang(Math.atan2(tx-x,ty-y)-head))<M.tiger_swipe.arc*.48&&contactClear(m,x,y,tx,ty,d)){
    r.points.push(x,y);return true
   }
  }
 }
 // 回巢時斜向窄縫可能容不下轉身或半格側移。沿身體原軸往巢區試探最多 3 m，實際移動仍逐步掃掠。
 if(escape<0&&r.orbit&&m.cb.returning){
  const u=Math.sin(head),v=Math.cos(head),sign=Math.sign((tx-sx)*u+(ty-sy)*v)
  let z=navFloor[start],best=dist
  for(let i=1;i<=60;i++){
   if(i%8===0)yield
   const x=sx+sign*u*i*.05,y=sy+sign*v*i*.05,d=Math.hypot(tx-x,ty-y)
   if(d>=best||slopeAt(x,y)>=.75||waterAt(x,y)-gridH(x,y)>=(m.wade||.5)||!mobFree(x,y,m,head,z+.05))break
   const floor=mobSupport(x,y,m,z+.05)
   if(floor-z>STEP)break
   z=floor;best=d;r.points[0]=x;r.points[1]=y
  }
  return r.points.length>0
 }
 if(escape<0)return false
 // 由終點回溯，先存 (y,x)，整列反轉後就是從起點往前走的 (x,y) 路點。
 for(let j=escape;j!==start;j=navPrev[j]){
  r.points.push(oy+(((j%layer)/w|0)-mid)*stepSize,ox+(j%w-mid)*stepSize)
  if(j%layer===navPrev[j]%layer){
   // 回溯時記錄離終點還有幾個座標，反轉後由尾端計算同一個轉向點。
   const turns=r.turns||(r.turns={})
   turns[r.points.length]=head+Math.floor(j/layer)*Math.PI/4
  }
 }
 r.points.reverse()
 return true
}
function* navSearch(m,r){
 if(r.flank){
  if(yield* navFlank(m,r))return
  r.flank=false
 }
 // 主控距離超過 100 m 時 stepMobs 不跑解卡。先處理出生點本身埋在障礙物內的情況。
 if(m.net?.focus?.remote&&Math.hypot(m.X-P.X,m.Y-P.Y)>=100&&mobClipN(m.X,m.Y,m,m.head)>0){
  mobUnstick(m)
  yield
 }
 const sx=m.X,sy=m.Y,tx=r.tx,ty=r.ty
 // 格心對齊起點，兩端各留 9 m 繞行空間。
 const w=Math.min(97,37+Math.ceil(Math.abs(tx-sx)*2)),h=Math.min(97,37+Math.ceil(Math.abs(ty-sy)*2))
 // 遠距回巢可能超過整個窗口。起點兩側至少留 9 m，先走到本段最近格，再續搜。
 const ix=Math.round((w-1)*.5+CL(sx-tx,-30,30))
 const iy=Math.round((h-1)*.5+CL(sy-ty,-30,30))
 let start=iy*w+ix
 const area=w*h,X=i=>sx+(i%area%w-ix)*.5,Y=i=>sy+((i%area/w|0)-iy)*.5
 walkNear((X(0)+X(w-1))/2,(Y(0)+Y(area-1))/2,Math.hypot(w,h)*.25,navNear)
 // 附近有橋、棧道時分兩層：編號 0～area 是地面，加上 area 是板面。踩到哪一層看是從多高的地方走過去的，
 // 橋上能過河，橋下照樣能穿過去
 const decks=navNear.wk?.length>0
 function open(j,from){
  let i=j%area
  if(decks){
   const x=X(i),y=Y(i),z=mobSupport(x,y,m,navFloor[from]+.05,navNear)
   if(z-gridH(x,y)>.3)i+=area
   if(!navOpen[i]){navFloor[i]=z;navOpen[i]=(i>=area||!groundNo(m,x,y,z,navNear))&&!blocked(x,y,z,true)?1:-1}
  }else if(!navOpen[i]){
   const x=X(i),y=Y(i),g=gridH(x,y),z=navFloor[i]=mobSupport(x,y,m,g+.4,navNear)
   navOpen[i]=!groundNo(m,x,y,g+.4,navNear)&&!blocked(x,y,z,true)?1:-1
  }
  return navOpen[i]>0?i:-1
 }
 const cells=decks?area*2:area
 const s0=mobSupport(sx,sy,m),head0=m.head
 if(decks&&s0-gridH(sx,sy)>.3)start+=area
 function begin(){
  navSize=0;navPos.fill(0,0,cells);navOpen.fill(0,0,cells)
  navCost[start]=0;navRank[start]=0;navPrev[start]=-1;navPut(start)
  navFloor[start]=s0;navOpen[start]=1
 }
 begin()
 // 目標站在橋上、橋下時，走到同一個位置的另一層不算到
 const goal=decks&&!r.orbit&&Math.hypot(m.cb.goalX-tx,m.cb.goalY-ty)<.5?m.cb.goalZ:undefined
 // 側移仍然沒有出口時，允許 A* 繞到背面能合法起手的格子。
 const M=m.cb.moves,reach=r.escape&&!r.orbit?shortMove(M).max:0,back=chaser(m)&&(m.v1||0)>1?3:0
 let best=start,near=Infinity,seen=0,loose=false
 while(navSize||!loose&&!r.orbit&&seen<60&&chaser(m)&&(loose=true)&&(begin(),best=start,near=Infinity,r.points.length=0,r.i=0,true)){
  seen++
  const i=navPop(),x=X(i),y=Y(i),cell=i%area
  let d=Math.hypot(tx-x,ty-y)
  if(Math.abs(navFloor[i]-goal)>1.7)d+=5
  if(d<near){near=d;best=i}
  // 封閉區可能要搜完整個窗口；先沿目前最近格的父鏈前進，不必等到佇列清空。
  if(best!==start&&r.age>.32&&!r.points.length){
   for(let j=best;j!==start;j=navPrev[j])r.points.push(Y(j),X(j))
   r.points.reverse()
  }
  if(i!==start&&reach&&d<=reach&&contactClear(m,x,y,tx,ty,d)){
   const face=Math.atan2(tx-x,ty-y)
   if(capDistance(m,tx-x,ty-y,face)>=0&&mobFree(x,y,m,face,navFloor[i]+.05)){
    best=i;r.contact=true;break
   }
  }
  // 玩家貼著牆、樹站：整隻身體本來就到不了玩家腳下，能面對面咬到就算到了，不必搜完整個範圍
  if(!r.orbit&&i!==start&&m.cb.capW&&d<m.cb.capF+m.cb.capW+HERO_R+.35&&!(Math.abs(navFloor[i]-goal)>1.7)){
   const face=Math.atan2(tx-x,ty-y)
   if(mobFree(x,y,m,face,navFloor[i]+.05)&&chaseClear(m,x,y,tx,ty,true)){best=i;r.contact=true;break}
  }
  if(d<.36||r.orbit&&m.cb.returning&&d<(m.cb.homeR??.8*(5+m.rad)))break
  for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
   const q=cell+b*w+a
   let g=navCost[i]+(a&&b?Math.SQRT2:1)
   // 繞同一棟房子兩邊差不多遠時，回頭要多花時間，優先走現在面向的那一邊，不一下往左一下往右
   if(i===start&&back)g+=back*(1-Math.cos(Math.atan2(a,b)-m.head))
   if(cell%w+a<0||cell%w+a>=w||q<0||q>=area||!decks&&(navPos[q]<0||navPos[q]&&g>=navCost[q]))continue
   const j=open(q,i)
   if(j<0||navPos[j]<0||navPos[j]&&g>=navCost[j])continue
   if(navFloor[j]-navFloor[i]>STEP||a&&b&&(open(cell+a,i)<0||open(cell+b*w,i)<0))continue
   const angle=Math.atan2(a,b),u=X(j),v=Y(j)
   const mx=(x+u)/2,my=(y+v)/2
   if(groundNo(m,mx,my,navFloor[i]+.05,navNear))continue
   if(!mobFree(u,v,m,angle,navFloor[i]+.05,navNear)||!mobFree(mx,my,m,angle,navFloor[i]+.05,navNear)){
    // 撲進樹縫、箱子堆，朝哪裡都走不出去：起點附近准許維持原本的朝向倒著退出來，再重新找路
    if(!loose||Math.hypot(u-sx,v-sy)>2.6||!mobFree(u,v,m,head0,navFloor[i]+.05,navNear)||!mobFree(mx,my,m,head0,navFloor[i]+.05,navNear))continue
    g+=2;if(navPos[j]&&g>=navCost[j])continue
   }
   navCost[j]=g;navRank[j]=g+2*Math.hypot(tx-u,ty-v);navPrev[j]=i;navPut(j)
  }
  yield
 }
 if(!r.orbit&&!r.contact&&M&&near>.36&&!navSize&&Math.hypot(m.cb.goalX-tx,m.cb.goalY-ty)<=.25){
  const c=m.cb
  c.failures++
  // 玩家站在長凳、箱子圍起來的小空地裡，怎麼繞都進不去：這時才跨過去，不留打不到人的死角
  if(near>.8&&c.failures>=2&&!(c.vaultT>0))c.vaultT=3
  // 多個障礙交疊不等於封死。反向試探一圈短招中線，只要有一條可通就繼續繞位。
  if(c.failures===2&&!M.wolf_snap&&wildCover(tx,ty,0,0,0,0)){
   let sealed=true
   for(let i=0;i<72;i++){
    const a=i*Math.PI/36
    if(contactClear(m,tx-1.5*Math.sin(a),ty-1.5*Math.cos(a),tx,ty,1.5)){sealed=false;break}
    if(i%8===7)yield
   }
   c.sealed=sealed
  }
  // 已走到最靠近玩家的格子，再向前就是實牆。岸邊陡坡仍需繼續找路。
  if(!decks&&near>shortMove(M).max&&Math.hypot(m.X-tx,m.Y-ty)<near+.8){
   for(let k=.5;k<=3;k+=.5){
    const u=L(X(best),tx,k/near),v=L(Y(best),ty,k/near)
    if(!blocked(u,v,gridH(u,v),true))continue
    // 單棵樹也會擋住正前方，只有左右連續封閉才視為牆。
    let wall=true
    for(let t=-2;t<=2;t+=.5){
     const a=u+(ty-Y(best))*t/near,b=v-(tx-X(best))*t/near
     if(!blocked(a,b,gridH(a,b),true)){wall=false;break}
    }
    if(wall){c.wall=true;break}
   }
  }
 }
 // 已站在最近格但目標仍被封住時，沿邊找能換角度的落腳點。只用搜過的可達格。
 if(best===start&&near>.36){
  let score=Infinity
  for(let i=0;i<cells;i++){
   if((i&255)===0)yield
   if(navPos[i]!==-1||i===start)continue
   const dx=X(i)-sx,dy=Y(i)-sy
   if(dx*dx+dy*dy>2.25)continue
   const f=Math.hypot(X(i)-tx,Y(i)-ty)-.25*Math.hypot(dx,dy)
   if(f<score){score=f;best=i}
  }
 }
 // 逆推最近可達格，再從起點拉直；限制單次視探長度。
 const chain=[]
 for(let i=best;i!==-1;i=navPrev[i]){
  if(!(i>=0&&i<cells)||chain.length>=cells){r.retry=true;return}
  chain.push(i)
 }
 // 搜尋期間若已沿暫定路線前進，從身旁的格子接回。
 let k=chain.length-1
 if(r.i||Math.hypot(m.X-sx,m.Y-sy)>.3){
  let gap=Infinity
  for(let j=k;j>=0;j--){
   const d=Math.hypot(X(chain[j])-m.X,Y(chain[j])-m.Y)
   if(d<gap){gap=d;k=j}
  }
  // 算路期間照舊往前走，所以接回的容許距離放寬，但中間要真的走得過去
  if(gap>.8&&(gap>2.4||!navLine(m,m.X,m.Y,X(chain[k]),Y(chain[k]),mobSupport(m.X,m.Y,m)))){r.points.length=0;r.i=0;r.retry=true;return}
 }
 // 拉直要分好幾格做，做完才一次換上。原本先清空再慢慢填，野獸會走到一半沒有路點而停下
 const line=[]
 while(k>0){
  const x=X(chain[k]),y=Y(chain[k])
  let j=Math.max(0,k-16)
  for(;j<k-1;j++){
   yield
   if(navLine(m,x,y,X(chain[j]),Y(chain[j]),navFloor[chain[k]]))break
  }
  k=j;line.push(X(chain[k]),Y(chain[k]))
 }
 r.short=near>.8&&!r.contact   // 走不到玩家身邊（圍欄裡、牆後），這條只到最近的地方
 r.points=keepWay(m,r,line)?r.old:line;r.i=r.points===line?0:r.oi
}
// 玩家在牆的另一邊來回跑時，最短路會左右互換，野獸跟著原地掉頭。新路線要掉頭、又省不到 3 公尺，就把原本那條接到玩家身邊繼續走
function keepWay(m,r,line){
 const p=r.old,n=p?.length
 if(!p||r.oi>=n||!line.length)return false
 const a=Math.atan2(line[0]-m.X,line[1]-m.Y),b=Math.atan2(p[r.oi]-m.X,p[r.oi+1]-m.Y)
 if(Math.abs(ang(a-b))<1.2)return false
 const c=m.cb
 if(chaser(m)&&c.flipT>0)return true   // 剛換過邊，先照走
 const X=p[n-2],Y=p[n-1]
 if(wayLen(m,line,0)<wayLen(m,p,r.oi)+Math.hypot(r.tx-X,r.ty-Y)-3||!chaseClear(m,X,Y,r.tx,r.ty)){c.flipT=.9;return false}
 p.push(r.tx,r.ty)
 return true
}
function wayLen(m,p,i){let l=0,x=m.X,y=m.Y;for(;i<p.length;i+=2){l+=Math.hypot(p[i]-x,p[i+1]-y);x=p[i];y=p[i+1]}return l}
function navLine(m,x,y,u,v,z){
 const h=Math.atan2(u-x,v-y),n=Math.ceil(Math.hypot(u-x,v-y)/.25)
 for(let i=1;i<=n;i++){
  const a=L(x,u,i/n),b=L(y,v,i/n)
  if(groundNo(m,a,b,z+.05)||!mobFree(a,b,m,h,z+.05))return false
  const next=mobSupport(a,b,m,z+.05)
  if(next-z>STEP||z-next>.9&&next-gridH(a,b)<.3)return false
  z=next
 }
 return true
}
function navTick(){
 if(!navQueue.length)return
 const end=performance.now()+2
 let wait=0
 do{
  const r=navQueue[0],m=r.mob,c=m.cb
  if(c?.route!==r||(c.st!=='chase'&&!(c.st==='roam'&&c.returning))||m.net?.follow){navQueue.shift();continue}
  // 貼身繞位以目前站位為起點：還在煞車就先等牠停穩，讓別隻先算
  if(r.flank&&!r.go&&(m.v1||0)>.3&&c.capW){
   if(++wait>navQueue.length)return
   navQueue.push(navQueue.shift());continue
  }
  r.go=true
  // 同伴會走開，找路時不把牠們當牆；貼身繞位要占位置，才連同伴一起算
  mateless=!r.flank;const {done}=r.job.next();mateless=false
  if(done){r.job=null;r.still=0;r.age=0;navQueue.shift()}
 }while(navQueue.length&&performance.now()<end)
}
function navMove(m,dt,speed){
 const c=m.cb
 // 有路可走卻半秒沒離開原地（門階、柱腳這種只差幾公分的地方）：先換個動作脫身，還不行就滑到最近的空位
 if(chaser(m)&&!(c.vx1===m.X&&c.vy1===m.Y)){
  if(!(Math.hypot(m.X-c.deadX,m.Y-c.deadY)<.12)){c.deadX=m.X;c.deadY=m.Y;c.deadT=c.deadN=0}
  else if((c.deadT+=Math.abs(m.wv||0)>1?dt*.3:dt)>.4){
   c.deadT=0;c.route=null
   if(++c.deadN>1||!planMove(m,c.vx1,c.vy1)){wedgeOut(m);if(c.slip>0)return}
   if(c.man){c.manHold=true;manStep(m,dt);return}
  }
 }
 // 脫身動作要做完，不然下一格又算出同一條繞位路線、又回到原地轉不動
 if(c.manHold){if(c.man){manStep(m,dt);return}c.manHold=false}
 if(c.route?.flank){
  // 還在算繞位路線：順著衝勢煞停，不是一格定住
  if(c.route.i>=c.route.points.length&&c.capW&&(m.v1||0)>0){mobAccel(m,dt,0,20);return}
  m.v1=0
  // 一格內可能走完短路段。把剩餘步長用在下一段，每一段各自掃掠，不切角。
  const r=c.route,p=r.points
  c.route.v=Math.min(speed,3.5,(c.route.v||.6)+LOCO.acc*dt)
  let left=dt*(c.capW?c.route.v:Math.min(speed,3.5))
  while(left>.001&&r.i<p.length){
   const turn=r.turns?.[p.length-r.i]
   if(turn!==undefined){
    const dh=ang(turn-m.head)
    if(!tryAimTurn(m,m.head+turnStep(m,dh,7,dt)))r.retry=true
    else if(Math.abs(dh)<=.02)r.i+=2
    r.still=0
    break
   }
   const dx=p[r.i]-m.X,dy=p[r.i+1]-m.Y,d=Math.hypot(dx,dy)
   if(d>.001){
    const f=Math.min(1,left/d)
    if(mobSweep(m,m.X+dx*f,m.Y+dy*f,m.head)<d-.001)break
    left-=d
   }
   r.i+=2
  }
  return
 }
 // 等候搜尋時只減速，不以 atan2(0,0) 強迫野獸轉向正北。
 if(c.vx1===m.X&&c.vy1===m.Y){
  mobAccel(m,dt,0)
  // 到了最近的地方還是過不去：停下來盯著人，不頂著牆來回蹭
  const r=c.route
  if(r&&(r.short||r.stay)&&!r.orbit&&(m.v1||0)<.5)mobFace(m,ang(Math.atan2(r.tx-m.X,r.ty-m.Y)-m.head),3,dt,r.tx,r.ty)
 }
 else mobMoveTo(m,dt,c.vx1,c.vy1,speed)
}
function navFollow(m,tx,ty,dt,orbit=false,escape=false){
 const c=m.cb,x=m.X,y=m.Y
 let r=c.route
 if(c.flipT>0)c.flipT-=dt
 // 12-23 草叢擋得住撲擊、擋不住走路。整隻身體一路走得過去就直接朝人跑，不照格子路線一節一節修方向
 if(chaser(m)&&!escape&&!r?.flank&&!(c.pinT>1)&&Math.hypot(tx-x,ty-y)>NAV_NEAR){
  if((c.openT=(c.openT||0)-dt)<=0){c.openT=.15;mateless=true;c.open=navLine(m,x,y,tx,ty,mobSupport(x,y,m));mateless=false}
  if(c.open){c.route=null;c.vx1=tx;c.vy1=ty;return true}
 }else c.open=false
 if(r){
  r.age+=dt
  if(Math.hypot(x-r.x,y-r.y)>.2){r.x=x;r.y=y;r.still=0}
  else r.still+=dt
 }
 // 每 0.4 秒重新驗前方路段；有效的路線繼續沿用。
 let blockedAhead=false
 if(r&&!r.flank&&!r.job&&r.age>=.4&&r.i<r.points.length){
  r.age=0
  mateless=true;blockedAhead=!navLine(m,x,y,r.points[r.i],r.points[r.i+1],mobSupport(x,y,m));mateless=false
 }
 // capBlk 也可能是上一次攻擊留下的，依實際位移判斷。目標貼著灌木時直接找側面。
 const near=!orbit&&c.capW&&Math.hypot(tx-x,ty-y)<NAV_NEAR
 const stuck=r&&!r.job&&r.still>(near ? .2 : .32)
 if(escape||stuck||!r||r.mob!==m||r.retry||r.orbit!==orbit||blockedAhead||Math.hypot(r.tx-tx,r.ty-ty)>(r.flank ? .35 : 1.5)||!r.job&&r.age>(r.points.length&&!r.short?.08:.4)&&r.i>=r.points.length){
  escape=escape||!!(stuck&&c.capW)
  // 岸邊陡坡可能一路延伸到近招範圍外。優先尋找同一側能合法起手的空地。
  let bank=false
  // 野豬在衝撞射程外一格就要選岸邊路線，否則第一條直路會把身體帶進陡岸死角。
  const bankRange=c.moves?.boar_charge?c.moves.boar_charge.max+.5:10
  if(!orbit&&c.capW&&!decked(m,x,y)&&!decked(m,tx,ty,c.goalZ)&&Math.hypot(tx-x,ty-y)<bankRange){
   for(let i=1;i<16;i++)if(slopeAt(L(x,tx,i/16),L(y,ty,i/16))>=.75){bank=escape=true;break}
  }
  const flank=escape||near&&m.rig&&wildCover(tx,ty,0,0,0,PR)
  const wx=r?.points[r.i]??tx,wy=r?.points[r.i+1]??ty
  // 換新路線時先沿舊路線走，新的算好才換；原本會停在原地等
  const old=!escape&&r&&!r.flank&&!r.retry&&r.mob===m&&r.orbit===orbit&&!blockedAhead?r:null
  r=c.route={mob:m,tx,ty,orbit,flank,escape,bank,wx,wy,x,y,points:[],age:0,i:0,still:0,old:null,oi:0,hold:!!r?.retry,stay:!!r?.short&&r.i>=r.points.length}
  if(old)if(old.i<old.points.length){r.old=old.points;r.oi=old.i}else if(old.oi<old.old?.length){r.old=old.old;r.oi=old.oi}
  r.job=navSearch(m,r);navQueue.push(r)
 }
 const p=r.points
 while(r.i<p.length&&r.turns?.[p.length-r.i]===undefined&&Math.hypot(p[r.i]-x,p[r.i+1]-y)<(r.flank ? .001 : r.contact&&r.i===p.length-2 ? .08 : .36))r.i+=2
 if(r.i<p.length){c.vx1=p[r.i];c.vy1=p[r.i+1];r.old=null;return true}
 if(r.old){
  while(r.oi<r.old.length&&Math.hypot(r.old[r.oi]-x,r.old[r.oi+1]-y)<.36)r.oi+=2
  if(r.oi<r.old.length&&r.still<.3){c.vx1=r.old[r.oi];c.vy1=r.old[r.oi+1];return true}
  r.old=null
 }
 // 還沒算出路線：先往目標靠過去，前方的障礙由 steer 避開。貼身繞位（flank）的搜尋以目前站位為準，才需要站定
 if((r.job?!r.flank&&!r.stay:r.points.length&&!r.short)&&!r.hold&&r.still<.3&&Math.hypot(tx-x,ty-y)>1){c.vx1=tx;c.vy1=ty}
 else if(!r.flank&&r.job&&r.age>.05&&navQueue[0]!==r){
  // 其他野獸正在算路，先朝安全的短路段靠近；輪到自己才固定搜尋起點。
  if(r.waitUntil>r.age)return true
  r.waitUntil=r.age+.2
  const f=Math.min(1,1.5/Math.max(.01,Math.hypot(tx-x,ty-y))),u=L(x,tx,f),v=L(y,ty,f)
  const clear=navLine(m,x,y,u,v,mobSupport(x,y,m))
  c.vx1=clear?u:x;c.vy1=clear?v:y
 }else{c.vx1=x;c.vy1=y}
 return true
}
/* 12-22 製作人：「怪物有時會卡頓、轉向攻擊玩家角色時卡卡的」。原本轉身是開關式：上一格每秒 0、下一格每秒 7 弧度，到位又瞬間歸零。
   改成有加減速：剩下的角度煞得住才繼續加速。max 就是原本的轉速上限，任何一格都不會轉得比原本快。 */
const TURN_ACC=34;
function turnStep(m,err,max,dt,acc=TURN_ACC){
 const e=Math.abs(err),a=acc*dt
 let w=m.wv||0
 w=CL(w+CL(Math.sign(err)*Math.min(max,Math.sqrt(1.4*acc*e))-w,-a,a),-max,max)
 let turn=w*dt
 if(turn*err>=0&&Math.abs(turn)>=e){turn=err;w=turn/dt}
 m.wv=w;m.wvOn=true
 return turn
}
/* 12-23 追擊的走位（製作人：「野獸追人時會卡在物件上，轉身一頓一頓很生硬」）
   身體只往頭的方向走，轉彎走弧線：遠遠看到樹、石頭、同伴就先偏開；煞得住才往前衝；
   擠在窄處時挑一個動作做完（往前弧、倒退弧、原地轉），像真的動物那樣退一步再掉頭，不橫著滑、不頂著牆扭。 */
const chaser=m=>{const c=m.cb;return !!(c&&c.capW&&(c.agg||c.returning))}
// 整隻站在 (x,y)、朝 h 行不行：地面、身體、玩家
function poseFree(m,x,y,h){
 if(groundNo(m,x,y)||!mobFree(x,y,m,h))return false
 if(!capOn(m))return true
 const A=m.net?.focus||P
 return capDistance(m,A.X-x,A.Y-y,h)>=Math.min(-.01,capGap(m,m.X,m.Y))
}
// 往 h 走，身體中心還能前進幾公尺（最多看 r）。沿路每 40 公分查中線與兩側，比每一步查整隻省很多
// tip＝中心到身體最前面。
const LANE=.4;
function laneFree(m,h,r,tip=mobFront(m)){
 const fx=Math.sin(h),fy=Math.cos(h),wide=mobWidth(m),far=r+tip,wild=m.rig||m.cover,u=wild?fy*(wide-PR):0,v=wild?-fx*(wide-PR):0
 const brush=wild&&WOLFMOD.R.brushBlocked,rock=brush&&brush(rockGrid,CVS,m.X+fx*far/2,m.Y+fy*far/2,fx,fy,far/2,wide),pad=townPad(m)
 let z=mobSupport(m.X,m.Y,m)
 for(let s=0;s<far-.001;){
  s=Math.min(far,s+LANE)
  // 超過 r 的那段只有頭會到：頭可以懸在板邊外面，只看會不會撞到東西
  const x=m.X+fx*s,y=m.Y+fy*s,step=s<=r+.001,t=step?townGap(x,y):9
  let g=mobSupport(x,y,m,z+.05)
  if(!step)g=Math.min(z+STEP,Math.max(z,g))
  if(step&&(g-z>STEP||z-g>.95||groundNo(m,x,y,z+.05))||t<8&&t<pad&&t<townGap(m.X,m.Y)-1e-6||bodyHit(m,x,y,g,step)||
     u*u+v*v>1e-6&&(bodyHit(m,x+u,y+v,g,step)||bodyHit(m,x-u,y-v,g,step))||rock&&brush(rockGrid,CVS,x,y,0,0,0,wide))return Math.max(0,s-LANE-tip)
  z=g
 }
 return r
}
// 同伴也在動：看走到那裡的時候彼此會不會疊到，不把跑在前面的同伴當成一堵牆
function mateFree(m,h,r,v){
 const fx=Math.sin(h),fy=Math.cos(h),R=pairReach(m)
 let free=r
 for(const o of MOBS){
  if(o===m||o.hide||o.cb?.st==='dead'||!o.g.visible)continue
  const q=R+pairReach(o)+r+.3
  if((o.X-m.X)**2+(o.Y-m.Y)**2>q*q)continue
  const g0=bodyGap(m,m.X,m.Y,h,o)
  for(let k=1;k<=4;k++){
   const s=r*k/4,t=Math.min(1.2,s/Math.max(v,1.5)),g=bodyGap(m,m.X+fx*s-(o.vX||0)*t,m.Y+fy*s-(o.vY||0)*t,h,o)
   if(g<.12&&g<g0-.02){free=Math.min(free,s-r/4);break}
  }
 }
 return free
}
// 想往 h 走：前方有東西就先偏到最省事的空方向，並記住往哪一邊繞，不左右換來換去
const SIDES=[.22,.45,.75,1.1,1.5];
function steer(m,h,d,dt){
 const c=m.cb
 if(!chaser(m))return h
 const v=m.v1||0,r=Math.min(d-(c.returning?.3:c.capF+c.capW+HERO_R),.9+v*.4)
 if((c.lookT=(c.lookT||0)-dt)<=0){
  c.lookT=.05   // 每秒看二十次路就夠
  let off=0
  if(r>.2){
   const see=a=>Math.min(laneFree(m,a,r),mateFree(m,a,r,v)),f0=see(h)
   if(f0<r-.01){
    let best=1.5*f0/r
    const pick=c.side||(ang(m.head-h)<0?-1:1)
    for(let k=0;k<2;k++){
     const s=k?-pick:pick
     for(let i=0;i<SIDES.length;i++){
      let a=SIDES[i],f=see(h+s*a)
      // 剛好過得去就好：在上一檔與這一檔之間對半找，偏角跟著距離慢慢長，不會一檔一檔跳
      if(f>=r-.01){let lo=i?SIDES[i-1]:0;for(let q=0;q<2;q++){const mid=(lo+a)/2;if(see(h+s*mid)>=r-.01)a=mid;else lo=mid}a+=.05}
      const score=1.5*f/r-.75*a-(k&&c.side?.45:0)-.12*Math.abs(ang(h+s*a-m.head))
      if(score>best+.02){best=score;off=s*a}
      if(f>=r-.01)break   // 這一側已經通了，再偏更多沒有意義
     }
    }
    if(off){c.side=Math.sign(off);c.sideT=.6}
   }
  }
  c.off=off
 }
 if((c.sideT=(c.sideT||0)-dt)<0)c.side=0
 c.veer=(c.veer||0)+((c.off||0)-(c.veer||0))*(1-Math.exp(-dt*(c.off?9:5)))
 return h+c.veer
}
// 照現在的速度衝下去煞得住的上限：前面多遠有東西，就只給煞得住的速度
function brakeFor(m,v){
 const r=.2+v*v/(1.4*LOCO.dec),f=Math.min(laneFree(m,m.head,r),mateFree(m,m.head,r,v))
 return f>r-.01?99:Math.sqrt(1.4*LOCO.dec*Math.max(0,f-.05))
}
// 轉身。頭尾會掃到東西、或會壓到玩家身上就回傳 false；給了 gx、gy（要面向的地方）就可以挪動腳步，由 planMove 挑一個脫身動作
function mobFace(m,err,max,dt,gx,gy){
 const h0=m.head,turn=turnStep(m,err,max,dt),h=h0+turn
 if(!turn)return true
 if(m.cb?.capW?poseFree(m,m.X,m.Y,h):mobFree(m.X,m.Y,m,h)){
  mobTurn(m,turn)
  if(m.head!==h0)return true
 }
 m.wv=0
 if(gx!==undefined&&chaser(m)&&Math.abs(err)>.5&&Math.abs(m.v1||0)<1.2&&planMove(m,gx,gy))manStep(m,dt)
 return false
}
/* 擠住的時候各種動作試走 0.4、0.8 秒：[前進速度, 轉速]。一個動作做完還轉不過去，就再往下想一步（先退再轉、先往前再轉）。
   挑最快能「面向目標、前面又走得出去」的那一組，整組做完才重想，不會一下往左一下往右。 */
const TRY=[[1.7,0],[1.7,2.2],[1.7,-2.2],[1.7,4.2],[1.7,-4.2],[-1.4,0],[-1.4,2],[-1.4,-2],[-1.4,3.8],[-1.4,-3.8],[0,4.8],[0,-4.8]];
// 從 (x,y,h) 做第 i 個動作，走到第 k 拍（每拍 0.1 秒）；中途卡住就停在那裡。結果放在 T
const TRIAL={x:0,y:0,h:0,k:0};
function tryMove1(m,x,y,h,i,to){
 const [v,w]=TRY[i]
 let k=0
 for(;k<to;k++){
  const q=k?.1:.05,h2=h+w*q,x2=x+Math.sin(h2)*v*q,y2=y+Math.cos(h2)*v*q   // 起步有加速，第一拍只走到一半
  if(!poseFree(m,x2,y2,h2))break
  x=x2;y=y2;h=h2
 }
 TRIAL.x=x;TRIAL.y=y;TRIAL.h=h;TRIAL.k=k
 return k
}
// 站在這個姿勢，要多久才能面向目標走出去。轉不過去或前面不通就加罰
function poseCost(m,x,y,h,gx,gy){
 const want=Math.atan2(gx-x,gy-y),e=ang(want-h),far=Math.hypot(gx-x,gy-y)
 let bad=0
 if(!poseFree(m,x,y,want))bad+=.7
 else if(Math.abs(e)>.7&&!poseFree(m,x,y,h+e/2))bad+=.5
 else if(far>.8&&!poseFree(m,x+Math.sin(want)*.7,y+Math.cos(want)*.7,want))bad+=.4
 return bad+Math.abs(e)/4+far*.06
}
const NODE=[];
function planMove(m,gx,gy){
 const c=m.cb,old=c.manW||0,side=Math.sign(ang(Math.atan2(gx-m.X,gy-m.Y)-m.head))
 let best=Infinity,a=null,b=null,n=0
 for(let i=0;i<TRY.length;i++){
  if(i===c.manBad)continue   // 剛試過、走不動的那個先不選
  const [v,w]=TRY[i],extra=(v<0?.1:0)+(old&&w*old<0?.3:0)+(w*side<0?.15:0)
  for(let to=4;to<=8;to+=4){
   const k=tryMove1(m,m.X,m.Y,m.head,i,to)
   if(k<2)break
   const q=NODE[n]||(NODE[n]={}),at=poseCost(m,TRIAL.x,TRIAL.y,TRIAL.h,gx,gy)
   n++;q.x=TRIAL.x;q.y=TRIAL.y;q.h=TRIAL.h;q.i=i;q.t=k*.1;q.at=at;q.cost=k*.1+extra+at
   if(q.cost<best){best=q.cost;a=q;b=null}
   if(k<to)break
  }
 }
 c.manBad=-1
 // 一步都動不了：找最近的空位滑出去
 if(!a){if((c.wedge=(c.wedge||0)+1)>3){c.wedge=0;wedgeOut(m)}return false}
 // 做完還是轉不過去：從最有希望的幾個姿勢再往下想一步
 if(a.at>.65){
  const l=NODE.slice(0,n).sort((p,q)=>p.cost-q.cost).slice(0,6)
  for(const p of l)for(let i=0;i<TRY.length;i++){
   const [v,w]=TRY[i],k=tryMove1(m,p.x,p.y,p.h,i,6)
   if(k<2)continue
   const cost=p.cost-p.at+k*.1+.15+(v<0?.1:0)+poseCost(m,TRIAL.x,TRIAL.y,TRIAL.h,gx,gy)
   if(cost<best-.05){best=cost;a=p;b={v,w,t:k*.1,i,n:0}}
  }
 }
 c.wedge=0;c.man={v:TRY[a.i][0],w:TRY[a.i][1],t:a.t,i:a.i,n:0};c.manNext=b;c.manW=c.man.w||b?.w||0
 return true
}
// 照選好的動作走。轉不過去就先退（或先前進），退出空間再轉，和真的動物一樣
function manStep(m,dt){
 const c=m.cb,M=c.man,v=(m.v1||0)+CL(M.v-(m.v1||0),-LOCO.dec*dt,LOCO.acc*dt),h0=m.head
 let w=(m.wv||0)+CL(M.w-(m.wv||0),-TURN_ACC*dt,TURN_ACC*dt),h=h0+w*dt,x=m.X+Math.sin(h)*v*dt,y=m.Y+Math.cos(h)*v*dt
 if(!poseFree(m,x,y,h)){
  h=h0;w=0;x=m.X+Math.sin(h)*v*dt;y=m.Y+Math.cos(h)*v*dt
  if(!v||!poseFree(m,x,y,h)){c.man=c.manNext=null;c.manBad=M.i;m.wv=0;m.v1=0;return}
  if(++M.n>14){c.man=c.manNext=null;c.manBad=M.i;return}   // 走了四分之一秒還是轉不動，換一個
 }
 m.wv=w;m.wvOn=true;m.head=h;m.X=x;m.Y=y;m.v1=v
 if((M.t-=dt)<=0){c.man=c.manNext;c.manNext=null}
}
/* 夜鉤猞身長四公尺多，在艾柏水門那種兩公尺寬、兩邊有護欄的走道裡怎麼挪都掉不了頭，原本就前後蹭到人離開為止。
   確定轉不過去之後，沿走道往後、往前各看一遍哪裡夠寬（一格只看幾步），挑比較快的那一頭：後退就倒著走，前進就跑過去，到了再掉頭。 */
const LANE_FIX=[0,.05,-.05,.12,-.12,.25,-.25,0]
const LANEOUT={back:1.7,rear:16,front:56,step:.5}
function turnRoom(m,x,y,z,h,goal){
 const e=ang(goal-h),near=Math.sign(e)||1
 for(const s of[near,-near]){
  const all=s===near?Math.abs(e):Math.PI*2-Math.abs(e),n=Math.ceil(all/.25)
  let ok=true
  for(let i=1;i<=n&&ok;i++)ok=mobFree(x,y,m,h+s*all*i/n,z+.05)
  if(ok)return s
 }
 return 0
}
function laneOut(m,A,dt){
 const c=m.cb,err=ang(Math.atan2(A.X-m.X,A.Y-m.Y)-m.head)
 let O=c.out
 if(!O){
  if(Math.abs(err)<1.1||c.lift>.3){c.outN=0;return false}
  if((c.outT=(c.outT||0)-dt)>0)return false
  c.outT=.2
  if(turnRoom(m,m.X,m.Y,mobSupport(m.X,m.Y,m),m.head,m.head+err)){c.outN=0;return false}
  if((c.outN=(c.outN||0)+1)<4)return false   // 平常擠一下就轉得過去的，先讓牠自己挪
  O=c.out={h:m.head,h0:m.head,axis:0,long:-1,x:m.X,y:m.Y,scan:null,dir:0,t:0,i:0,v:0}
  c.man=c.manNext=c.route=null
 }
 if(O.axis<13){
  // 蹭了幾下，頭多半是歪的：一格試一個角度，前後加起來最空的就是走道的方向
  const a=O.h0+(O.axis%2?1:-1)*Math.ceil(O.axis/2)*.1,z=mobSupport(O.x,O.y,m)
  let n=0
  if(mobFree(O.x,O.y,m,a,z+.05))for(const k of[1,-1])for(let i=1,q=z;i<=12;i++){
   const x=O.x+Math.sin(a)*k*i*.5,y=O.y+Math.cos(a)*k*i*.5,t=mobSupport(x,y,m,q+.05)
   if(Math.abs(t-q)>STEP||!mobFree(x,y,m,a,q+.05))break
   q=t;n++
  }
  n-=Math.ceil(O.axis/2)*.1
  if(n>O.long){O.long=n;O.h=a}
  O.axis++;mobAccel(m,dt,0);locoAnim(m);return true
 }
 if(!O.dir){
  const z0=mobSupport(O.x,O.y,m),cost=S=>S.k>0?S.s/7:S.s/LANEOUT.back
  O.scan??=[-1,1].map(k=>({s:0,k,x:O.x,y:O.y,h:O.h,z:z0,path:[]}))
  mobAccel(m,dt,0)
  for(let q=0;q<6;q++){
   const l=O.scan.filter(S=>!S.end)
   if(!l.length){c.out=null;c.outN=-40;return false}   // 兩頭都不通：八秒後再看
   const S=l.length>1&&cost(l[1])<cost(l[0])?l[1]:l[0]
   // 走道會彎、方向也只抓到大概：走得動、再往前一公尺也走得動的才算，歪了就修一點
   let ok=false
   for(const a of LANE_FIX){
    const h=S.h+a,x=S.x+Math.sin(h)*LANEOUT.step*S.k,y=S.y+Math.cos(h)*LANEOUT.step*S.k,u=x+Math.sin(h)*S.k,v=y+Math.cos(h)*S.k
    if(groundNo(m,x,y,S.z+.05)||!mobFree(x,y,m,h,S.z+.05)||!mobFree(u,v,m,h,mobSupport(u,v,m,S.z+.05)+.05)&&a!==LANE_FIX[LANE_FIX.length-1])continue
    const z=mobSupport(x,y,m,S.z+.05)
    if(Math.abs(z-S.z)>STEP||S.k<0&&capOn(m)&&capDistance(m,A.X-x,A.Y-y,h)<.05)continue
    S.x=x;S.y=y;S.h=h;S.z=z;S.s+=LANEOUT.step;S.path.push({x,y,h});ok=true;break
   }
   if(!ok||S.s>(S.k>0?LANEOUT.front:LANEOUT.rear)){S.end=true;continue}
   if((O.way=turnRoom(m,S.x,S.y,S.z,S.h,Math.atan2(A.X-S.x,A.Y-S.y)))){O.dir=S.k;O.path=S.path;O.left=S.s;break}
  }
  if(!O.dir){locoAnim(m);return true}
 }
 O.t+=dt
 if(O.t>14||Math.abs(err)<.5&&!O.turn){c.out=null;c.outN=0;return false}   // 人自己跑到前面了
 if(!O.turn){
  const N=O.path[O.i]
  if(N){
   const l=Math.hypot(N.x-m.X,N.y-m.Y),rest=l+(O.path.length-1-O.i)*LANEOUT.step
   if(l<.06){O.i++;return laneOut(m,A,dt)}
   O.v=Math.min(O.v+LOCO.acc*dt,O.dir>0?Math.min(c.speed,Math.sqrt(1.6*LOCO.dec*rest)+.2):Math.min(LANEOUT.back,Math.sqrt(5*rest)+.1))
   const k=Math.min(1,O.v*dt/l),x=m.X+(N.x-m.X)*k,y=m.Y+(N.y-m.Y)*k,h=m.head+ang(N.h-m.head)*k
   if(poseFree(m,x,y,h)){m.X=x;m.Y=y;m.head=h;m.v1=O.v*O.dir;O.stop=0}
   else{m.v1=0;O.v=0;if((O.stop=(O.stop||0)+dt)>.5){c.out=null;c.outN=0;return false}}   // 人或同伴堵住了，重看
   locoAnim(m);return true
  }
 }
 O.turn=true;mobAccel(m,dt,0,28)
 const e=Math.sign(err)===O.way||Math.abs(err)<.6?err:err+O.way*Math.PI*2,h=turnStep(m,e,5,dt)
 if(Math.abs(err)<.35||!poseFree(m,m.X,m.Y,m.head+h)&&(O.stop=(O.stop||0)+dt)>.4){c.out=null;c.outN=0;return false}
 if(poseFree(m,m.X,m.Y,m.head+h))m.head+=h
 locoAnim(m);return true
}
function wedgeOut(m){
 const c=m.cb,z=mobSupport(m.X,m.Y,m)
 for(let k=0;k<4;k++)for(let i=0;i<12;i++){
  const a=m.head+Math.PI+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/6,x=m.X+Math.sin(a)*(.2+k*.25),y=m.Y+Math.cos(a)*(.2+k*.25)
  if(groundNo(m,x,y)||Math.abs(mobSupport(x,y,m)-z)>.3||capOn(m)&&!capStep(m,x,y,capGap(m,m.X,m.Y)))continue
  // 新位置要真的轉得動，不然滑過去還是卡
  if(!mobFree(x,y,m,m.head)||!mobFree(x,y,m,m.head+.12)||!mobFree(x,y,m,m.head-.12))continue
  if(mobClipN((x+m.X)/2,(y+m.Y)/2,m,m.head)>1)continue   // 中途最多擦到一點，不從障礙物中間穿過去
  c.slipX=x;c.slipY=y;c.slip=.8;return
 }
}
function slipOut(m,dt){
 const c=m.cb,dx=c.slipX-m.X,dy=c.slipY-m.Y,d=Math.hypot(dx,dy),k=Math.min(1,1.6*dt/(d||1))
 if(k===1||mobBodyBlock(m,m.X+dx*k,m.Y+dy*k,m.head))c.slip=0
 if(!mobBodyBlock(m,m.X+dx*k,m.Y+dy*k,m.head)){m.X+=dx*k;m.Y+=dy*k}
 c.slip-=dt;m.v1=0;m.bfOk=false;c.route=null
}
// 預警前與爪擊追蹤共用轉身檢查，不能把頭尾掃進障礙物或貼身玩家。
function tryAimTurn(m,h){
 if(!mobFree(m.X,m.Y,m,h))return false
 const prev=m.head
 m.head=h
 if(!capOn(m)||capGap(m,m.X,m.Y)>=-.01)return true
 m.head=prev
 return false
}
const DRY=2.5,AIM_WALK=2.4,AIM_OK=.12;   // 原本一格 1/60 秒轉得到的角度（每秒 7 弧度），固定下來就不受幀率影響
// 沼背獸掉頭到 goal：甩尾掃整個後半圈，差四十度以內就算到。先試近的那一邊，回傳轉得過去的方向（1、-1），兩邊都被物件擋住回傳 0
function swingWay(m,x,y,goal,from=m.head){
 const e=ang(goal-from),near=Math.sign(e)||1
 for(const s of[near,-near]){
  const all=Math.max(0,(s===near?Math.abs(e):Math.PI*2-Math.abs(e))-.62),n=Math.ceil(all/.22)
  let ok=true
  for(let i=1;i<=n&&ok;i++)ok=mobFree(x,y,m,from+s*all*i/n)
  if(ok)return s
 }
 return 0
}
/* 沼背獸近身都用尾巴打。身體三公尺長，在木箱、長凳、草叢之間不是原地轉一圈就好，像在走道裡替長桌子掉頭：
   先把整套想好（橫移幾步、往哪邊轉），冷卻快到時照著做完，尾巴剛好對準人。邊做邊改會一下往左、一下往右，兜十幾秒打不出一招。
   一步四十公分或 22.5 度，找最省時間的走法；一格只看 n 個姿勢，沒看完下一格接著看。 */
const TAIL={s:.4,a:Math.PI/8,go:1.5,w:5,max:1400,far:9}
const TAIL_DIR=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]
function tailJob(m,A){
 const J={x:m.X,y:m.Y,h:m.head,ax:A.X,ay:A.Y,heap:[],seen:new Map(),n:0,path:null,t:0,i:0,fail:false}
 tailPush(J,m,0,0,0,0,null,0)
 return J
}
function tailPush(J,m,i,j,k,g,from,extra){
 const key=((i+20)*41+j+20)*32+k+16
 if(!extra){if(J.seen.get(key)<=g+1e-6)return;J.seen.set(key,g)}   // 已經有更省時間的走法
 const fx=Math.sin(J.h),fy=Math.cos(J.h),x=J.x+(i*fx+j*fy)*TAIL.s,y=J.y+(i*fy-j*fx)*TAIL.s,h=J.h+k*TAIL.a
 const dx=J.ax-x,dy=J.ay-y,d=Math.hypot(dx,dy),e=Math.abs(ang(Math.atan2(dx,dy)+Math.PI-h)),hi=shortMove(m.cb.moves).max-.15
 const N={i,j,k,g,from,x,y,h,d,e,extra,f:g+extra+Math.max(0,e-.6)/TAIL.w+Math.max(0,d-hi)/TAIL.go},H=J.heap
 let q=H.length
 for(;q;){const p=(q-1)>>1;if(H[p].f<=N.f)break;H[q]=H[p];q=p}
 H[q]=N
}
function tailPop(H){
 const top=H[0],N=H.pop(),n=H.length
 if(n){let q=0;for(;;){let a=2*q+1;if(a>=n)break;if(a+1<n&&H[a+1].f<H[a].f)a++;if(H[a].f>=N.f)break;H[q]=H[a];q=a}H[q]=N}
 return top
}
// 這一步中間會不會掃到東西。轉身時頭尾一步就掃七十公分，要多看幾格
function tailStep(m,F,N){
 for(let q=N.k===F.k?2:4,i=q;i>0;i--){const u=i/q;if(!poseFree(m,F.x+(N.x-F.x)*u,F.y+(N.y-F.y)*u,F.h+(N.h-F.h)*u))return false}
 return true
}
// 想 n 步。找到就排出 path（同方向的併成一段），想完都沒有就記 fail
function tailThink(m,A,J,n){
 const hi=shortMove(m.cb.moves).max-.15
 while(n-->0){
  if(!J.heap.length||J.n>TAIL.max){J.fail=true;J.heap.length=0;return}
  const N=tailPop(J.heap)
  if(!N.extra&&J.seen.get(((N.i+20)*41+N.j+20)*32+N.k+16)<N.g-1e-6)continue
  if(!N.extra){
   J.n++
   const F=N.from
   if(F&&!tailStep(m,F,N))continue
  }
  if(N.e<=.6&&N.d<=hi&&contactClear(m,N.x,N.y,J.ax,J.ay,N.d)){
   // 整隻埋在草叢裡看不清楚：多想一下有沒有露得出來的
   if(!N.extra&&bushHit(m,N.x,N.y,N.h,A)>.23)tailPush(J,m,N.i,N.j,N.k,N.g,N.from,.8)
   else{
    const l=[];for(let q=N;q;q=q.from)l.unshift(q)
    J.path=[];J.heap.length=0
    for(let q=1;q<l.length;q++){
     const a=l[q-1],b=l[q],w=(b.i-a.i)+','+(b.j-a.j)+','+(b.k-a.k),z=J.path[J.path.length-1]
     if(z&&z.w===w){z.x=b.x;z.y=b.y;z.h=b.h}else J.path.push({x:b.x,y:b.y,h:b.h,w,turn:b.k!==a.k})
    }
    // 最後那段轉身直接對準人，不先停在格子的角度上
    if(J.path.length&&J.path[J.path.length-1].turn){J.way=Math.sign(+J.path[J.path.length-1].w.split(',')[2]);J.path.pop()}
    J.t=.1+N.g+N.e/TAIL.w+J.path.length*.12   // 每換一段要煞停再起步
    return
   }
  }
  if(N.extra)continue
  for(const s of[1,-1])if(Math.abs(N.k+s)<=12)tailPush(J,m,N.i,N.j,N.k+s,N.g+TAIL.a/TAIL.w,N,0)
  for(const[a,b]of TAIL_DIR)if(Math.abs(N.i+a)<=TAIL.far&&Math.abs(N.j+b)<=TAIL.far)tailPush(J,m,N.i+a,N.j+b,N.k,N.g+TAIL.s*Math.hypot(a,b)/TAIL.go,N,0)
 }
}
// 一路記下從上次出手的站位走過來的每一步。想不出怎麼掉頭時照原路退回去，那裡一定打得到人
function tailMark(m,A){
 const c=m.cb,l=c.trail;if(!l)return
 if(Math.hypot(A.X-c.trailX,A.Y-c.trailY)>.4){c.trail=null;c.keep=false;return}
 const p=l[l.length-1]
 if(Math.hypot(m.X-p.x,m.Y-p.y)<.15&&Math.abs(ang(m.head-p.h))<.2)return
 for(let i=0;i<l.length;i++)if(Math.hypot(m.X-l[i].x,m.Y-l[i].y)<.12&&Math.abs(ang(m.head-l[i].h))<.15){l.length=i+1;return}   // 繞回舊位置：中間那圈不用退
 if(!mobFree(m.X,m.Y,m,m.head))return   // 擦到邊的姿勢不記，回程才不會卡在自己記的點上
 if(l.length>=90)c.trail=null
 else l.push({x:m.X,y:m.Y,h:m.head,both:true})
}
// 往 S 那個姿勢挪一格：位置和朝向一起到。擋住回傳 false
function tailTo(m,S,dt){
 const l=Math.hypot(S.x-m.X,S.y-m.Y),e=ang(S.h-m.head),T=Math.max(l/1.3,Math.abs(e)/3.5),k=Math.min(1,dt/(T||dt)),x=m.X+(S.x-m.X)*k,y=m.Y+(S.y-m.Y)*k,h=m.head+e*k
 // 剛剛真的站過的姿勢，中間這十幾公分是直線補的，差一兩公分不算擋住
 if(!poseFree(m,x,y,h)&&!(l<.35&&Math.abs(e)<.5&&!mobBodyBlock(m,S.x,S.y,S.h)))return false
 m.X=x;m.Y=y;m.head=h;m.wv=0;return true
}
function tailStepBack(m,dt){
 const l=m.cb.trail;if(!l)return false
 let S=l[l.length-1]
 if(Math.hypot(S.x-m.X,S.y-m.Y)<.04&&Math.abs(ang(S.h-m.head))<.06)S=l[l.length-2]
 return !!S&&tailTo(m,S,dt)
}
function tailBack(m,A){
 const l=m.cb.trail;if(!l)return null
 const J=tailJob(m,A);J.heap.length=0;J.path=l.slice().reverse();J.t=.3;J.n=99
 for(let i=0,q=J;i<J.path.length;i++){const p=J.path[i];J.t+=Math.max(Math.hypot(p.x-q.x,p.y-q.y)/1.3,Math.abs(ang(p.h-q.h))/3.5);q=p}
 return J
}
// 照想好的做。回傳 1＝還在做、2＝尾巴對準了、0＝卡住，要重想
function tailGo(m,A,J,dt){
 const c=m.cb,S=J.path[J.i],to=(k,v)=>CL(v,(c[k]||0)-5*dt,(c[k]||0)+5*dt)
 m.v1=0
 if(!S){
  let e=ang(Math.atan2(A.X-m.X,A.Y-m.Y)+Math.PI-m.head)
  const near=Math.abs(e)<.7
  if(!near&&J.way&&Math.sign(e)!==J.way&&Math.abs(e)>1.2)e+=J.way*Math.PI*2
  const t=turnStep(m,e,7,dt)
  // 人一直繞著走，尾巴永遠差幾度，等「完全對準」會等上十二秒。已經大致對著人跟了三分之一秒就甩（和上面「尾巴已經對著人就直接甩」同一個寬度）
  J.near=Math.abs(e)<.5?(J.near||0)+dt:0
  if(Math.abs(e)<=AIM_OK||!t||J.near>.33)return 2
  if(poseFree(m,m.X,m.Y,m.head+t)){m.head+=t;J.bad=0;return Math.abs(e-t)<=AIM_OK?2:1}
  m.wv=0
  return near?2:(J.bad=(J.bad||0)+dt)>.12?0:1
 }
 if(S.both){
  if(Math.hypot(S.x-m.X,S.y-m.Y)<.02&&Math.abs(ang(S.h-m.head))<.03){J.i++;return 1}
  c.pacing=true
  if(tailTo(m,S,dt)){J.bad=0;return 1}
 }else if(S.turn){
  const e=S.h-J.hh,t=turnStep(m,e,7,dt)
  if(Math.abs(e)<.004){J.i++;return 1}
  if(poseFree(m,m.X,m.Y,m.head+t)){m.head+=t;J.hh+=t;J.bad=0;return 1}
  m.wv=0
 }else{
  const x=S.x-m.X,y=S.y-m.Y,l=Math.hypot(x,y)
  if(l<.006){J.i++;if(!J.path[J.i]||J.path[J.i].turn)c.tailV=0;return 1}
  let rest=l
  for(let i=J.i+1,a=S;J.path[i]&&!J.path[i].turn;i++){rest+=Math.hypot(J.path[i].x-a.x,J.path[i].y-a.y);a=J.path[i]}   // 接著還是橫移就不煞停
  c.tailV=Math.min(to('tailV',1.9),Math.sqrt(10*rest)+.1)
  const k=Math.min(1,c.tailV*dt/l)
  c.pacing=true
  if(mobSweep(m,m.X+x*k,m.Y+y*k)>l*k*.5){J.bad=0;return 1}
 }
 return(J.bad=(J.bad||0)+dt)>.12?0:1
}
// 還沒走到人旁邊、或身邊三公尺怎麼挪都打不到：繞著人找一個轉得開的站位，照平常的走法跑過去，到了再想怎麼掉頭。
// 要比 limit 秒還快才值得
function tailFar(m,A,limit=Infinity){
 const c=m.cb,hi=shortMove(c.moves).max-.3,b=Math.atan2(m.X-A.X,m.Y-A.Y),z=mobSupport(m.X,m.Y,m)
 if(Math.hypot(A.X-c.tailAX,A.Y-c.tailAY)>.5)c.tailTry=0
 c.tailAX=A.X;c.tailAY=A.Y
 let skip=limit<Infinity?0:c.tailTry||0,best=limit,found=false
 for(let i=0;i<=16;i++)for(const r of[2.2,2.7,hi]){
  const a=b+(i%2?1:-1)*Math.ceil(i/2)*.39,x=A.X+Math.sin(a)*r,y=A.Y+Math.cos(a)*r,go=Math.hypot(x-m.X,y-m.Y),off=Math.abs(ang(Math.atan2(x-m.X,y-m.Y)-m.head)),cost=go/4+.7+off/3
  if(go<.6||limit<Infinity&&off>1||cost>=best||!poseFree(m,x,y,a)||!contactClear(m,x,y,A.X,A.Y,r))continue
  const all=cost+(swingWay(m,x,y,a,a+Math.PI)?0:.8)+(navLine(m,m.X,m.Y,x,y,z)?0:3)
  if(all>=best||skip-->0)continue
  best=all;found=true
  c.spot=true;c.spotX=x;c.spotY=y;c.spotH=0;c.spotOn=false;c.spotA=A.X;c.spotB=A.Y;c.shiftT=3;c.route=null
 }
 if(limit===Infinity)c.tailTry=found?(c.tailTry||0)+1:0   // 走不到的話，下次換下一個
 return found
}
// 近身的下一招：0＝照原本的流程、1＝這一格已經在走位、2＝尾巴對準了可以出手
function tailWork(m,A,d,dt){
 const c=m.cb,near=shortMove(c.moves).max
 c.tailT=(c.tailT||0)-dt
 // 尾巴已經對著人就直接甩。人一直繞著動，等想好掉頭的走法早就過期了
 if(c.cd<=0&&!c.tail?.on&&d<=near&&Math.abs(ang(Math.atan2(A.X-m.X,A.Y-m.Y)+Math.PI-m.head))<.5&&contactClear(m,m.X,m.Y,A.X,A.Y,d)){c.tail=c.tailNew=null;return 2}
 let J=c.tail
 if(J&&(Math.hypot(A.X-J.ax,A.Y-J.ay)>.5&&!(J.on&&J.i>=J.path.length&&d<near+.3)||d>6||!J.on&&Math.hypot(m.X-J.x,m.Y-J.y)>1))J=c.tail=null,c.tailHold=false
 if(d>(J?6:near+(c.cd>0?.6:.1))||c.cd>3){c.tail=c.tailNew=null;c.tailHold=false;return 0}
 if(!J?.on){
  // 已經可以出手才開始想，或繞步繞到現在要動手了：停下來把這個站位想完，不邊走邊過期
  const now=c.cd<=0||c.tailHold
  if(!c.tailNew&&(c.tailT<=0||c.tailT<.8&&c.shiftT>0&&c.spot&&Math.hypot(m.X-c.spotX,m.Y-c.spotY)<.6)){c.tailT=.2;if(!J||Math.hypot(m.X-J.x,m.Y-J.y)>.08)c.tailNew=tailJob(m,A)}
  const Q=c.tailNew
  if(Q){
   tailThink(m,A,Q,now?160:40)
   if(Q.path){
    // 再繞下去會愈來愈難掉頭：往回繞
    if(J&&Q.t>J.t+.3&&!now&&c.cd>0){c.paceSide=-c.paceSide;c.tailT=.5}
    J=c.tail=Q;c.tailNew=null
   }
   else if(Q.fail){
    c.tailNew=null
    const B=c.tailHold?null:tailBack(m,A)
    if(B)J=c.tail=B
    else if(!c.tailHold){c.tailT=1;if(c.cd>0)c.paceSide=-c.paceSide;tailFar(m,A)}
   }else if(now){mobAccel(m,dt,0,28);return 1}
  }
  if(!J)return 0
  // 冷卻一到剛好做完。轉得開的地方不用趕；要挪好幾步的早一點開始
  if(c.cd>J.t+.15&&!(J.t>1.1&&c.cd<1.9))return 0
  if(!J.path[0]?.both&&!c.tailHold&&(Math.hypot(m.X-J.x,m.Y-J.y)>.01||Math.abs(ang(m.head-J.h))>.01)){c.tailHold=true;c.tailNew=tailJob(m,A);mobAccel(m,dt,0,28);return 1}
  c.tailHold=false
  // 剛追到人、還要東挪西轉很久：旁邊有好轉身的地方就直接跑過去
  if(c.cd<=0&&J.t>1.2&&!c.tailRun){c.tailRun=true;if(tailFar(m,A,J.t)){c.tail=null;c.tailT=1;return 0}}
  J.on=true;J.tight=J.t>1.1;c.tailTight=J.n>16||c.tailTight||J.tight;J.i=0;J.hh=J.h+ang(m.head-J.h);c.man=c.manNext=c.route=null;c.tailV=0
  if(!J.path[0]?.both&&Math.hypot(m.X-J.x,m.Y-J.y)>.01){if(J.path.length&&!J.path[0].turn)J.path.unshift({h:J.h,turn:true});J.path.unshift({x:J.x,y:J.y,turn:false})}
 }
 const r=tailGo(m,A,J,dt)
 if(!r){c.tail=null;c.tailT=(c.tailBad=(c.tailBad||0)+1)%3?0:1.2;return 1}   // 連三次做到一半卡住，先照原本的流程換位置
 if(r===2&&J.tight)c.cd=Math.min(c.cd,.05)
 return r===2&&c.cd<=0&&d<=near+.2?2:1
}
/* 12-24 貼身讓步：玩家貼在身側、背後往裡擠，身體一轉就會撞到人，原本三十秒一招都出不了。
   轉不過去將近一秒就退開半步，同時把讓出來的空隙拿來轉身，轉到打得到人的方向再接原本的招。
   玩家跟著擠進來也一樣：人過不了身體，距離只會愈讓愈開，不必退得比人快。傷害、冷卻、判定都不變。
   behind：後蹬、甩尾這種往後打的，走開之後是尾巴對著人。各物種共用這一份：cbMob 每格叫 closeTick 計時，輪到牠出手時叫 closeStep。 */
const GIVE={wait:.8,go:2.1,hop:3.6,acc:9,turn:5.5,max:2.8,run:1.1}
// 夜鉤猞身長四公尺，掃到人要正對著：退開的時候（每秒 v 公尺）一定轉到差 face 弧度以內才算甩開，不會歪著身子就揮；
// 退完盯著人停 rest 秒才起手，玩家看得到牠要來了。原本貼著打的時候牠有一半的招會卡住、晚一秒才出；現在不卡了，
// 退開過之後只要人還在近身，每招多歇 slow 秒，出招密度和原本相同，不會變難
const BACK={v:3,face:.2,rest:.35,slow:.45}
const GIVE_DIR=[0,.5,-.5,1,-1,1.5,-1.5]
// 沼背獸自己會想好怎麼掉頭，多等牠一下。狼群有同伴接手，等久一點再退：一被擠就讓，整群出手變密，三隻狼會比原本難打
const giveWait=m=>m.marsh?2.2:m.sp==='wolf'&&motion?.pack?.member(m)?2.4:GIVE.wait
// 往後打的（沼背獸甩尾、野鹿後蹬）用身體後半截算。嘴特別長、咬點在外面的物種用 giveMin 給最短距離
const giveNeed=(c,behind)=>Math.max(c.giveMin||0,(behind?c.capB:c.capF)+c.capW+HERO_R)
// 哪些物種用這一份：野豬原地就能旋身，不用讓；鱷魚有自己的退步（crocBackStep，沿岸查水深），兩份同時計時會提早退、又互相歸零
const gives=m=>m.sp!=='croc'&&(!!m.marsh||!m.cb.moves.boar_spin)
// 貼著、頭（尾）沒對著人、又近到轉不過去，持續多久了。每格都要算：擠著挪來挪去的那幾格也是在卡
function closeTick(m,A,dt){
 const c=m.cb,behind=!!(m.marsh||c.timid),dx=A.X-m.X,dy=A.Y-m.Y
 c.giveHit=false
 if(c.give||!c.capW||c.returning||c.flee||!gives(m))return
 if((c.giveRest=(c.giveRest||0)-dt)>0){c.closeT=0;return}
 const shut=!(c.lift>.3)&&Math.hypot(dx,dy)<giveNeed(c,behind)&&capGap(m,m.X,m.Y,A)<.4&&Math.abs(ang(Math.atan2(dx,dy)+(behind?Math.PI:0)-m.head))>.45
 c.closeT=Math.max(0,Math.min(giveWait(m)+.3,(c.closeT||0)+(shut?dt:-dt*.5)))
 if(c.closeT>=giveWait(m)&&c.cd<=.4)c.man=c.manNext=null
}
function closeEnd(c){c.giveBad=c.give=c.closeT=c.shiftT=c.readyT=c.shiftAt=c.searchT=c.lockT=c.pinT=c.jam=c.giveRun=0;c.spot=c.spotOn=false;c.route=c.man=c.manNext=null;return false}
function closeStep(m,A,d,face,dt,behind=false){
 const c=m.cb,need=giveNeed(c,behind)
 if(!c.capW||c.lift>.3||c.force?.length){c.give=c.closeT=0;return false}
 const e=ang(face+(behind?Math.PI:0)-m.head),off=Math.abs(e)
 if(!c.give){
  // 一群裡一次只讓一隻退，不會一碰就散
  if(!(c.closeT>=giveWait(m))||c.cd>.4||MOBS.some(o=>o!==m&&o.cb?.give>0&&o.sp===m.sp&&Math.hypot(o.X-m.X,o.Y-m.Y)<8))return false
  closeEnd(c);c.giveN=0;c.giveV=Math.abs(m.v1||0);c.giveO=0;c.aimKey=null
 }
 c.give+=dt
 if(off<=AIM_OK||off<.5&&d>=need+.25||c.give>GIVE.max&&!c.giveRun){if(m.sp==='lynx'){c.cd=Math.max(c.cd,BACK.rest);c.wary=true}return closeEnd(c)}
 // 甩不掉、但人已經在這一招的扇形裡：不等完全對正，直接出手
 const M=shortMove(c.moves)
 if(!c.timid&&c.give>(c.giveN||behind||c.dryT>DRY?.12:.7)&&c.cd<=0&&(M?.shape==='cone'||behind)&&off<(behind?.5:m.sp==='lynx'?BACK.face:M.arc-.04)&&d<=M.max&&contactClear(m,m.X,m.Y,A.X,A.Y,d)){closeEnd(c);if(m.sp==='lynx'){c.cd=Math.max(c.cd,BACK.rest);c.wary=true}else c.giveHit=true;return false}
 const x=m.X,y=m.Y
 // 人繞著跟、退了一秒還貼在身側：順著身體往前跑幾步甩開，再回頭
 if(c.giveRun||c.give>GIVE.run&&d<need-.35){
  c.giveRun=(c.giveRun||0)+dt
  mobFace(m,CL(ang(face+Math.PI-m.head),-.5,.5),2.5,dt)
  mobAccel(m,dt,c.speed)
  locoAnim(m)
  // 拉開了、或前面不通：接著邊退邊轉
  if(d>need+1.6||c.giveRun>1.6||m.v1<.5&&c.giveRun>.75){c.giveRun=0;c.give=.02;c.giveV=0;if(++c.giveN>1)return closeEnd(c)}
  return true
 }
 // 主要是遠離人，再偏向自己身體的前後，步子才像走路不像平移
 let to=face+Math.PI
 to+=CL(ang(m.head+(off<2.2===behind?0:Math.PI)-to),-.7,.7)
 // 半秒還甩不掉（人繞著跟）就退快一點。夜鉤猞身長四公尺，慢慢退四隻腳才踩得住
 c.giveV=Math.min(c.give>(m.sp==='lynx'?1:.5)&&d<need-.35?GIVE.hop:m.sp==='lynx'?BACK.v:GIVE.go,c.giveV+GIVE.acc*dt)
 const s=c.giveV*dt
 let go=0
 for(let i=-1;i<GIVE_DIR.length&&go<s*.5;i++){
  const o=i<0?c.giveO:GIVE_DIR[i],w=mobSweep(m,m.X+Math.sin(to+o)*(s-go),m.Y+Math.cos(to+o)*(s-go))
  if(w>s*.5)c.giveO=o
  go+=w
 }
 if(go<s*.5)c.giveV*=.5
 const t=turnStep(m,e,GIVE.turn,dt),k=[1,.5,.25].find(k=>poseFree(m,m.X,m.Y,m.head+t*k))
 if(k)m.head+=t*k
 if(k!==1)m.wv*=k||0
 // 窄橋、夾縫裡四面都退不動也轉不動：不站著等，交回原本的脫困動作，過一會兒再試
 c.giveBad=go<s*.3&&Math.abs(t*(k||0))<.3*dt?(c.giveBad||0)+dt:0
 if(c.giveBad>.25){
  c.giveRest=1.5;closeEnd(c)
  // 轉不動也退不動，保留停頓，原地向側面揮爪。離開射程或隔牆就取消。
  if(m.sp==='lynx'&&d<=M.max&&contactClear(m,m.X,m.Y,A.X,A.Y,d)){
   c.corner=true;c.cd=Math.max(c.cd,BACK.rest);m.v1=m.wv=0;locoAnim(m);return true
  }
  return false
 }
 m.v1=((m.X-x)*Math.sin(m.head)+(m.Y-y)*Math.cos(m.head))/dt
 c.pacing=true
 locoAnim(m)
 return true
}
function aimMove(m,M,face,dt){
 const delta=ang(face-(M.dir||0)-m.head)
 // 偏很多時邊走邊轉，不釘在原地旋轉；快對準了才煞停起手
 if(Math.abs(delta)>.6&&!M.dir&&!(m.cb.lockT>.3)&&laneFree(m,m.head,.8)>=.8&&(!capOn(m)||capGap(m,m.X+Math.sin(m.head)*.3,m.Y+Math.cos(m.head)*.3)>.7)){
  mobFace(m,delta,7,dt);mobAccel(m,dt,Math.min(AIM_WALK,Math.max(m.v1||0,AIM_WALK*.6)));locoAnim(m);return false
 }
 if(m.cb.giveHit&&Math.abs(delta)<M.arc){m.v1=0;return true}
 // 人繞著走，頭永遠落後幾度，一直等「再對準一點」就永遠不出手。已經大致對著人跟了三分之一秒，或輪到牠卻很久沒出手，人在扇形裡就打；預備時還會繼續跟著轉
 if(M.shape==='cone'&&!M.dir){
  const c=m.cb,near=Math.abs(delta)<Math.min(.3,M.arc*.5)
  c.aimHold=near?(c.aimHold||0)+dt:0
  if(c.aimHold>.33||c.dryT>DRY&&Math.abs(delta)<M.arc-.04){c.aimHold=0;m.v1=0;return true}
 }
 const turn=turnStep(m,delta,7,dt)
 if(tryAimTurn(m,m.head+turn)){
  if(Math.abs(delta)<=AIM_OK)return true
  // 12-22 邊煞停邊瞄準。原本瞄準的第一格速度直接歸零，跑到一半突然定格再轉身；和預備時一樣順著衝勢滑一小段
  mobAccel(m,dt,0,28);locoAnim(m);return false
 }
 m.wv=0
 // 原地旋身不需朝向。扇形轉不開但已對準中央一半時，就用當下朝向預警。
 // 一整步會碰到玩家時，先試轉到扇形中央一半內；仍須通過相同的身體檢查。
 if(M.shape==='cone'&&Math.abs(delta)>=M.arc*.5&&Math.abs(delta)-Math.abs(turn)<M.arc*.48&&
    tryAimTurn(m,m.head+delta-Math.sign(delta)*M.arc*.48)){m.v1=0;return true}
 if(M.shape==='circle'||M.shape==='cone'&&Math.abs(delta)<M.arc*.5){m.v1=0;return true}
 // 牆角連轉向都受阻時，只有已在原爪擊預警扇形內的目標才可用當前朝向起手。
 if(m.cb.lockT>.55&&M===m.cb.moves.tiger_swipe&&!m.cb.force?.length&&Math.abs(delta)<M.arc+.12){m.v1=0;return true}
 if(m.cb.readyT>5&&M.shape==='cone'&&!M.dir&&Math.abs(delta)<M.arc+.06){m.v1=0;return true}   // 兜了五秒還是轉不正，人在扇形裡就直接打
 if(chaser(m)&&planMove(m,m.X+Math.sin(m.head+delta)*4,m.Y+Math.cos(m.head+delta)*4)){manStep(m,dt);locoAnim(m);return false}
 // 正後方若被灌木擋住，沿兩側試退。只走第一條通過身體與地形掃掠的路。
 const a=face+Math.PI,s=dt*2
 for(let i=0;i<=12;i++){
  const b=a+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/12
  if(mobSweep(m,m.X+Math.sin(b)*s,m.Y+Math.cos(b)*s)>0){m.v1=0;locoAnim(m);return false}
 }
 // 貼牆時能走的方向可能只剩身體長軸。朝遠離玩家的一端滑行，另一端也必須通過原碰撞掃掠。
 // 沿切線移動時朝外偏一點浮點誤差，避免相切被誤判成更深重疊。
 if(M===m.cb.moves.tiger_swipe){
  const x=Math.sin(m.head),y=Math.cos(m.head),a=Math.cos(delta)<0?s:-s
  const e=Math.sign(delta)*Number.EPSILON*(Math.abs(m.X)+Math.abs(m.Y))
  if(!mobSweep(m,m.X+x*a-y*e,m.Y+y*a+x*e))mobSweep(m,m.X-x*a-y*e,m.Y-y*a+x*e)
 }
 m.v1=0;locoAnim(m);return false
}
// 準備轉身時保留同一招，避免野豬在後蹬與旋身之間反覆換向。超出招式距離才重選。
const moveOptions=[]
// 沼背獸的甩尾與後蹬都從後側選招；預警方向、轉身與命中共用同一份 moves。
function chooseMove(m,d,A=P,probe=false){
 const c=m.cb
 if(c.force?.length)return c.force[0]
 if(m.sp==='capy')return d<=c.moves.capy_bite.max?'capy_bite':d<=c.moves.capy_charge.max?'capy_charge':null
 if(m.sp==='croc'){
  if(d<=c.moves.croc_snap.max)return 'croc_snap'
  return d<=c.moves.croc_lunge.max&&waterAt(m.X,m.Y)>gridH(m.X,m.Y)?'croc_lunge':null
 }
 const back=Math.abs(ang(Math.atan2(A.X-m.X,A.Y-m.Y)-m.head))>Math.PI/2
 // 12-23 沼背獸的近招都打背後，人貼在正面時一招都選不到，只能呆站（最長四秒）→ 轉過身去甩尾。招式、傷害、判定都不變
 const tail=m.marsh&&!back,held=tail&&c.moves[c.aimKey]
 if(held?.behind&&d<=held.max&&!(c.mcd[c.aimKey]>0))return c.aimKey
 let n=0
 for(const k in c.moves){
  const M=c.moves[k]
  if(d<M.min||d>M.max||c.mcd[k]>0||M.behind&&!back||M.shape==='cone'&&!M.behind&&back&&c.moves.boar_kick)continue
  if(probe||k===c.aimKey)return k
  moveOptions[n++]=k
 }
 if(!n&&tail)for(const k in c.moves){
  const M=c.moves[k]
  if(!M.behind||d<M.min||d>M.max||c.mcd[k]>0)continue
  if(probe)return k
  moveOptions[n++]=k
 }
 if(probe)return null
 c.aimKey=n?moveOptions[Math.floor(Math.random()*n)]:null
 return c.aimKey
}
function placeTel(m,k){const c=m.cb,M=c.sideSwipe||c.moves[k],T=c.tel[k];T.visible=true;if(T.userData.warn){fitWarning(m,T,M)
 if(m.capy&&m.net?.follow&&M.dash)T.material.uniforms.endZ.value=c.lx+.6*c.body+.9
 return}if(M.shape==='leap'){T.position.copy(E(c.lx,c.ly,gridH(c.lx,c.ly)))}else{T.position.copy(E(m.X,m.Y,gridH(m.X,m.Y)));T.rotation.y=Math.PI-m.head-(M.dir||0)}}
// 共用 chase 網路狀態，但膽小的鹿只在被逼近時反擊。逃跑中被圍住先找斜向出口。
// 12-21 受驚的岩羊（c.flee）也走這條逃跑路線，只是不後蹬、不角頂（岩羊的反擊只給被打的那隻，見 cbMob）。
const FLEE_ANGLES=[0,.5,-.5,1,-1,1.6,-1.6,2.3,-2.3]
function deerFlee(m,A,d,face,dt){
 const c=m.cb
 if(c.timid&&closeStep(m,A,d,face,dt,true))return true
 const kick=c.timid&&c.cd<=0&&d<2.9&&Math.abs(ang(face-m.head))>Math.PI-.8&&contactClear(m,m.X,m.Y,A.X,A.Y,d)
 // 玩家在草叢裡時角頂沒有合法通道，照常轉身撤離、近距離後蹬，不能一直追著找角頂起點。
 const charge=c.timid&&!kick&&c.cd<=0&&!c.rammed&&d<8&&c.hp<c.max*.55&&!WOLFMOD.R.brushBlocked(CVG,CVS,A.X,A.Y,0,0,0,PR)
 if(kick||charge){
  if(c.route?.orbit)c.route=null
  if(charge){
   if(detour(m,A,d,dt)){navMove(m,dt,c.speed);locoAnim(m);return true}
   if(!aimMove(m,c.moves.deer_charge,face,dt))return true
   c.rammed=true
  }
  c.mv=kick?'deer_kick':'deer_charge'
  const M=c.moves[c.mv],u=c.tel[c.mv].material.uniforms
  if(m.net)m.net.attack++
  c.atkN=++atkSeq;c.st='wind';c.t=0;c.wind=M.wind;c.route=null;c.guard=false;c.hitDone=false;m.v1=0
  mobAnim(m,M.clip,.1,true,1,M.off);placeTel(m,c.mv);u.uF.value=u.uA.value=0
  return true
 }
 const v=c.speed*(c.t<2.5?1:.84),away=face+Math.PI
 // 先嘗試本體的 2.4 m 直線與斜向出口。選定後保留方向，避免在窄坡反覆轉頭。
 if(!c.escapeT||c.escapeT<=c.t||Math.hypot(A.X-c.fromX,A.Y-c.fromY)>2){
  // 連續選路卻沒有拉開距離，改搜遠側出口，給 A* 足夠時間繞出凹地。
  const trapped=c.escapeT>0&&d<c.lastRange+1&&Math.hypot(A.X-c.fromX,A.Y-c.fromY)<2
  c.fromX=A.X;c.fromY=A.Y;c.lastRange=d;c.escapeT=c.t+(trapped?1.6:.65)
  const z=mobSupport(m.X,m.Y,m)
  c.escapeSide=trapped?-(c.escapeSide||1):0
  let h=away+c.escapeSide*1.25
  if(!trapped)for(const off of FLEE_ANGLES){
   const a=away+off
   if(!navLine(m,m.X,m.Y,m.X+2.4*Math.sin(a),m.Y+2.4*Math.cos(a),z))continue
   if(!navTurnClear(m,m.X,m.Y,m.head,a,z,A.X,A.Y,false))continue
   h=a;break
  }
  c.exitX=m.X+9*Math.sin(h);c.exitY=m.Y+9*Math.cos(h)
  c.route=null
  c.escapeNav=trapped
 }
 const z=mobSupport(m.X,m.Y,m),h=Math.atan2(c.exitX-m.X,c.exitY-m.Y)
 if(!c.escapeNav&&!c.route&&navLine(m,m.X,m.Y,m.X+2.4*Math.sin(h),m.Y+2.4*Math.cos(h),z)
    &&navTurnClear(m,m.X,m.Y,m.head,h,z,A.X,A.Y,false)){
  c.guard=false
  mobTurn(m,turnStep(m,ang(h-m.head),12,dt,160))   // 逃命轉得快，但一樣有起有收
  if(Math.abs(ang(h-m.head))<.55)mobAccel(m,dt,v)
  else m.v1=0
 }else{
  // 受困才用共用 A* 與側移，沒有出口就停下警戒，下一次選路再試。
  navFollow(m,c.exitX,c.exitY,dt,true)
  navMove(m,dt,v)
  c.guard=c.vx1===m.X&&c.vy1===m.Y
 }
 locoAnim(m);return true
}
// 12-22 追擊距離（LEASH）：放棄追擊、轉身跑回出生點
function leashHome(m,gate){const c=m.cb,again=c.leash;c.flee=false;c.returning=c.leash=c.heal=true;c.route=null;c.guard=false;c.lift=c.lp=0;c.agg=false;c.st='roam';c.townT=0;
 hideTel(m);freePack(m);m.st='idle';m.t=1;c.gated=c.gated||!!gate;c.warnT=again?0:gate?LEASH.gate:LEASH.warn;if(gate&&!again)mobCry(m,true)}
// 只由主控結算。按到家時的缺血量線性累算，保留不到一點的進度，避免取整後小傷永遠補不完。
function homeRecovery(m,dt){
 const c=m.cb,h=c.homeHeal
 if(c.hp!==h.last||c.st!=='roam'||c.agg||c.noRespawn||c.hp<=0){c.homeHeal=null;return}
 h.age+=dt
 if(h.age<=3)return
 if(h.age+1e-8>=23){
  // 全滿才清舊傷害帳。途中挨打仍屬原代，不重算歷次傷害。
  c.homeHeal=null;globalThis.__cast20?.slow?.clear(c);m.net?.respawn();c.hp=c.hpSeen=c.max;c.pz=null
 }else c.hp=c.hpSeen=h.last=h.start+Math.floor((c.max-h.start)*(h.age-3)/20+1e-8)
}
// 回傳 true＝這隻在戰鬥中（一般遊走邏輯跳過）
// 只累計最近 win 秒移動中的貼身繞行，反向相抵。短停不加分也不跟轉，停走或離開 off 秒清空。
const HUG={win:4,need:2,off:2,turn:3.5,part:.8,near:2.95,pace:1.5}
function marshHug(m,A,d,dt){
 const c=m.cb,h=c.hug||(c.hug={s:new Int8Array(HUG.win*60),i:0,sum:0,x:A.X,y:A.Y,idle:0,elapsed:0,span:0,on:false,who:A})
 if(h.who!==A||d>8){h.s.fill(0);h.sum=h.idle=h.elapsed=0;h.on=false;h.who=A;h.x=A.X;h.y=A.Y;return}
 // 以戰鬥時鐘量相鄰座標的間隔。30 Hz 輸入可跨兩步，重複座標本身不累計。
 const dx=A.X-h.x,dy=A.Y-h.y,len=Math.hypot(dx,dy)
 h.elapsed+=dt;h.idle+=dt
 if(h.idle>=HUG.off-1e-8&&h.idle-dt<HUG.off-1e-8){h.s.fill(0);h.sum=0}
 if(len<=1e-7){
  if(h.elapsed>=h.span-1e-8||d>=HUG.near)h.on=false
  return
 }
 // 間隔超過一次 30 Hz 採樣視為停走，重新起步只計當步。
 const span=h.elapsed<=1/30+1e-8?h.elapsed:dt
 h.span=span;h.elapsed=0;h.x=A.X;h.y=A.Y
 const side=(dx*(m.Y-A.Y)-dy*(m.X-A.X))/Math.max(d,.1)
 // 慢走時依切向分量佔比辨認，不設最低繞行速度。
 const v=d<HUG.near&&Math.abs(side)>Math.min(HUG.pace*span,len*Math.SQRT1_2)?Math.sign(side):0
 if(v)h.idle=0
 for(let i=Math.round(span*60);i>0;i--){
  h.sum+=v-h.s[h.i];h.s[h.i]=v;h.i=(h.i+1)%h.s.length
 }
 h.on=v*h.sum>=HUG.need*60
}
function cbMob(m,dt){const c=m.cb;if(!c)return false;c.pacing=false;
 const focus=m.net&&!m.net.follow?m.net.target(m):null,A=focus||P,absent=m.net?!focus:CB.dead;
 const dx=A.X-m.X,dy=A.Y-m.Y,d=Math.hypot(dx,dy);if(!m.marsh)mobFlash(m,dt);
 // 與野獸共用戰鬥時鐘及交戰者，介面只鎖操作。多人沒有有效目標時按最遠距離回穩。
 if(c.pz&&SV2&&!m.net?.follow)SV2.poiseTick(c.pz,dt,m.net&&absent?Infinity:d);
 // 12-21 岩羊群：生命變少＝被打（本機、技能、隊友打的都算）→ 這隻不逃了、回頭用頂角／衝撞反擊；還在吃草的同群受驚逃開
 if(c.herd){if(c.hp<c.hpSeen&&!m.net?.follow){c.flee=false;if(c.st==='roam')alertDeer(m)}c.hpSeen=c.hp}
 for(const k in c.mcd)c.mcd[k]-=dt;c.immune=Math.max(0,c.immune-dt);
 // 被打往後縮（彈簧）
 if(c.rcP>0){
  const e=Math.exp(-18*dt),b=c.rcV+18*c.rcP;
  c.rcP=(c.rcP+b*dt)*e;c.rcV=(c.rcV-18*b*dt)*e;
  if(c.rcP<.004)c.rcP=c.rcV=0
 }
 if(c.show)stepShow(m,dt);
 if(c.vaultT>0)c.vaultT-=dt;
 if((c.hopT=(c.hopT||0)-dt)<=0&&(c.agg||c.returning||c.flee)){c.hopT=.1;hopCheck(m)}
 if(!m.wvOn)m.wv=0;m.wvOn=false;   // 上一格沒在轉身，這一格從靜止開始加速
 // 換手等待第一份快照時，保留這一代已在多人房看過的模型。初到、重生或已離開視野仍照舊隱藏。
 // 不把舊姿勢當作新的快照，命中、碰撞和獎勵仍只認原來的 seen。
 if(m.net&&m.g?.visible&&(m.net.follow?m.net.seen:!m.net.solo()))m.net.drawGen=m.net.gen
 if(m.net?.follow){
  c.route=null;c.jam=0;m.bfOk=false;
  if(!m.net.seen){if(m.net.drawGen!==m.net.gen)m.g.visible=false}
  else{m.net.view(m,dt);separateLocalHero(m,dt)}
  return true
 }
 if(c.homeHeal)homeRecovery(m,dt)
 if(c.vx||c.vy){const want=Math.hypot(c.vx,c.vy)*dt;if(mobSweep(m,m.X+c.vx*dt,m.Y+c.vy*dt)<want*.99)c.vx=c.vy=0;const f=Math.exp(-dt*8);c.vx*=f;c.vy*=f;if(Math.hypot(c.vx,c.vy)<.05)c.vx=c.vy=0}
 // 起點在擊退之後。只縮短自主移動，不改攻擊、擊退、轉向和冷卻。
 if(c.slowStep){c.slowX=m.X;c.slowY=m.Y}
 if(c.st==='dead'){
  // 依死亡片段軀幹著地的時間（MOB_CLIP、岩羊在 MOBCB；夜鉤猞 1.19），跨過該格只揚塵一次。fallOff＝遠景片段跳過站著的那段。
  const fall=c.fall||1.19;
  if(skillFX&&c.t<fall&&c.t+dt>=fall)skillFX.feedback('fall',_hp.set(m.X-600,m.y,550-m.Y));
  // 12-17 製作人：「生成速度加快一點」→ 重生 30 秒改 18 秒（仍要玩家離出生點 25 m 以上，不會在眼前冒出來）
  // 固定出生點仍被同伴占用時稍等，避免重生到橋上或同伴身上。
  const occupied=m.capySpawn&&c.t>=(window.RC_DEV?5.9:17.9)&&MOBS.some(o=>o!==m&&!o.hide&&o.cb?.st!=='dead'&&Math.hypot(o.X-m.capySpawn.X,o.Y-m.capySpawn.Y)<1.76)
  c.t+=dt;c.sink=c.t>3.5?Math.min(1.2,(c.t-3.5)*.5):0;if(c.t>(window.RC_DEV?6:18)&&!occupied&&!c.noRespawn&&(window.RC_DEV||(m.net?!m.net.near(m.hx,m.hy,25):Math.hypot(P.X-m.hx,P.Y-m.hy)>25))){m.net?.respawn();delete c.skillFx;c.sink=0;if(c.timid){c.rammed=false;c.cd=0}if(c.herd)c.flee=false;c.st='roam';c.hp=c.max;c.agg=false;c.pz=null;
   // 保留舊群的重生方式，僅新增編號要尋找可站立點。
   if(m.sp==='croc'){m.X=m.hx;m.Y=m.hy;c.returning=c.leash=c.heal=false;c.route=null}
   else if(m.capySpawn){
    const {X,Y}=m.capySpawn
    m.X=X;m.Y=Y
   }
   else if(m.extraId!=null||gait3(c))[m.X,m.Y]=mobSpot(m.hx,m.hy,m.rad);
   else{m.X=m.hx+(Math.random()-.5)*m.rad;m.Y=m.hy+(Math.random()-.5)*m.rad}
   m.st='idle';m.t=1;m.uT=undefined;mobAnim(m,c.idle,.3)}return true}
 // 已掛群體控制的水豚不進入一般索敵追擊。死亡、硬直與遠端插值仍走共用流程。
 if(m.sp==='capy'&&m.capy?.state&&c.st!=='stag'){
  const a=m.capy.state
  c.lx=a.limit||0;c.ly=+(a.phase==='alert')+(c.herdInside?2:0)
  c.st=a.st;c.t=a.t;c.agg=['wind','strike','recover'].includes(c.st)
  if(c.st==='recover')c.rec=c.moves[a.mv].recover
  if(c.capW===undefined)capMeasure(m,c)
  return true
 }
 // 只在近身時開戰。越岸立即取消預警與攻擊，回巢途中不重新鎖人。
 const deep=m.sp==='croc'&&crocDeep(m.X,m.Y)
 const offBank=m.sp==='croc'&&(absent||crocBank(m,A.X,A.Y)>12||crocNoFight(m,A))
 if(m.sp==='croc'&&c.st!=='stag'){
  if(c.leash?c.st!=='roam':deep||(c.agg||c.st!=='roam')&&(offBank||c.st==='roam'&&d>=c.aggro)){
   leashHome(m);c.warnT=0;c.man=c.manNext=null;c.slip=0;m.v1=0
  }
  if(c.st!=='chase'||c.leash)c.closeT=0
  if(c.leash)c.agg=false
  // 漲潮淹過腳下時仍能游回岸邊。只有脫戰回巢可跨深水。
  m.wade=c.returning?2:SW_OUT
 }
 // 一般野獸自行退開。首領等當格 AI 與命中結束後在 bodyFix 一次分配，避免前後各退一次。
 if(c.capW===undefined||((c.capT-=dt)<=0&&m.g&&m.g.visible)){c.capT=.5;capMeasure(m,c)}else if(CAPS[m.sp]){const S=CAPS[m.sp];c.capW=S.W;c.capF=S.F-S.W;c.capB=S.B}   /* 12-15 一直量（同物種取最大）：製作人電腦上開頭 5 秒只量到低頭姿勢，野豬前端偏短 */
 if(!(c.lift>.3)&&c.capW&&m.sp!=='lynx'&&m.sp!=='marsh'){const g=capGap(m,m.X,m.Y);if(g<0){   /* 12-14 Codex #3：衝刺、撲咬中也不能疊在主角身上（騰空時例外，落地後再推開）；12-15 改膠囊，每格最多推 0.25 m 免得跳 */
  const fx=Math.sin(m.head),fy=Math.cos(m.head),al=CL(dx*fx+dy*fy,-c.capB,c.capF),qx=dx-fx*al,qy=dy-fy*al,qd=Math.hypot(qx,qy),ux=qd>1e-3?-qx/qd:-fx,uy=qd>1e-3?-qy/qd:-fy,push=Math.min(-g,.25),px=m.X+ux*push,py=m.Y+uy*push;
  if(!groundNo(m,px,py)&&mobFree(px,py,m)){m.X=px;m.Y=py}m.v1=Math.min(m.v1||0,1.2)}}
 if(c.slip>0){if(c.st==='chase'||c.returning){slipOut(m,dt);locoAnim(m);return true}c.slip=0}
 if(m.unH!==undefined){
  const e=ang(m.unH-m.head);m.head+=CL(e,-6*dt,6*dt);m.wv=0;c.man=c.manNext=null;mobAccel(m,dt,0)
  // 轉半圈也只要半秒；被人的身體頂住、每格轉過去又被推回來的，不能一直等
  if(Math.abs(e)<=6*dt||c.st!=='chase'||(m.unT=(m.unT||0)+dt)>.8){m.unH=undefined;m.unT=0}
  else{c.t+=dt;c.cd-=dt;locoAnim(m);return true}
 }
 if(c.st==='chase'&&d>5&&Math.hypot(m.X-c.pinX,m.Y-c.pinY)<(c.pinT>1?1:.6)&&(c.pinT>1||Math.cos(Math.atan2(dx,dy)-m.head)<.7)){c.pinT+=dt;if(c.pinT>1&&c.pinT-dt<=1)c.man=c.manNext=c.route=null}
 else{c.pinX=m.X;c.pinY=m.Y;c.pinT=0}
 // 狹長走道掉不了頭：先退到（或跑到）寬的地方再轉
 if(m.sp==='lynx'){
  const home=c.st==='roam'&&c.returning&&!(c.warnT>0)
  if(c.corner&&(c.st!=='chase'||absent||c.force?.length||d>c.moves.tiger_swipe.max||!contactClear(m,m.X,m.Y,A.X,A.Y,d)))c.corner=false
  if((home||c.st==='chase'&&!c.corner&&!c.force?.length&&(!absent||c.out))&&laneOut(m,home?{X:m.hx,Y:m.hy}:A,dt)){c.t+=dt;c.cd-=dt;return true}
  if(!home&&c.st!=='chase')c.out=null
 }
 if(c.st==='chase')closeTick(m,A,dt)
 if(c.man){if(c.st==='chase'||c.returning&&!(c.warnT>0)){c.t+=dt;c.cd-=dt;if(c.readyT>0&&c.cd<=0)c.readyT+=dt;manStep(m,dt);locoAnim(m);return true}c.man=null}
 if(c.introT>0){c.introT-=dt;const fa=Math.atan2(P.X-m.X,P.Y-m.Y);mobFace(m,ang(fa-m.head),4,dt);if(c.introT<=1e-6){c.introT=0;c.agg=true;c.st='chase';c.t=0;c.show=null;if(!c.roared)mobCry(m,true);c.roared=false}return true}   /* 12-16 菁英現身：先面對玩家對峙，時間到才進攻 */
 if(c.show==='howl'||c.show==='low'){
  if(c.hp<c.showHp||absent||d<3.2)c.show=null   // 被打、玩家衝到面前或離開就不演了
  else{mobFace(m,ang(Math.atan2(dx,dy)-m.head),3,dt);mobAccel(m,dt,0);c.cd=Math.max(c.cd,.1);locoAnim(m);return true}
 }
 if(c.st==='roam'){
  c.waitT=0
  // 同群可能分散在出生圈兩端。超出脫戰線時不能留下 agg，否則會一直跳過遊走。
  const startled=gait3(c)&&c.startled
  if(gait3(c))c.startled=false
  // 挑釁、命中與接手主控可能只寫入仇恨。下一幀目標已離開時，全物種都要恢復遊走。
  if(absent||d>=45)c.agg=false
  // 放棄追擊的回程：離家剩一半距離前不理人，挨打也照樣跑回去，不會被同一個人在邊界反覆拉扯
  const away=m.sp==='croc'?c.leash||offBank:leashed(m)
  if(c.leash)c.returning=true
  if(away||townGap(A.X,A.Y)<0)c.agg=false
  if(!away&&!(townGap(A.X,A.Y)<0)&&(c.agg||((startled||((focus?focus.mode:CB.mode)||c.hostile||c.timid)&&d<c.aggro)&&!absent&&(focus||!window.RC_SAFE)))&&d<45){
   // 岩羊群：被打的（agg）留下來打，只是受驚的（startled）逃開
   if(c.herd)c.flee=!c.agg
   c.agg=true;c.st='chase';c.t=0;c.returning=c.leash=c.gated=false;c.route=null;c.lockT=0;c.townT=0
   if(c.herd){if(c.flee)mobVoice(m,'flee')}   /* 被打的那隻已在 cbMob 開頭驚動同群 */
   else if(!c.timid){if(!packHowl(m,d))mobCry(m)}
   else{mobVoice(m,'flee');if(!startled)alertDeer(m)}
  }
  // 被引出整個巡邏圈後，沿可走路線回到圈內。途中照常感知，使用原遊走速度。
  if(c.returning){
   c.homeR=m.sp==='croc'?(deep?.05:.8):homeR(m)
   if(c.warnT>0){   // 停下來瞪一眼（城門口會低吼），再轉身回去
    c.warnT-=dt;mobAccel(m,dt,0);if(!absent&&(m.v1||0)<1)mobFace(m,ang(Math.atan2(dx,dy)-m.head),5,dt);locoAnim(m);return true
   }
   if(Math.hypot(m.X-m.hx,m.Y-m.hy)>c.homeR){
    navFollow(m,m.hx,m.hy,dt,true);navMove(m,dt,c.leash?c.speed*LEASH.run:gait3(c)?2.6:m.v);locoAnim(m);return true
   }
   // 追擊、逃跑或失去目標後回到巡邏圈才開始計時。任務限定的野獸沿用不回血規則。
   globalThis.__cast20?.slow?.clear(c)
   if(!c.noRespawn&&c.hp>0&&c.hp<c.max&&!c.homeHeal)c.homeHeal={start:c.hp,last:c.hp,age:0}
   c.leash=c.heal=c.gated=false
   // 逃跑時可能踏進淺水。回到遊走時即使主控已超過一百公尺，也要重新檢查落腳面。
   m.uT=undefined;c.returning=false;c.route=null;m.v1=0;mobAnim(m,c.idle,.3)
  }
  return c.agg}
 if(absent||d>45||shy(c)&&c.st==='chase'&&(c.t>9||d>26&&c.t>1)){c.flee=false;c.returning=true;c.route=null;c.guard=false;c.lift=c.lp=0;c.agg=false;c.st='roam';hideTel(m);freePack(m);m.st='idle';m.t=1;mobAnim(m,c.idle,.3);return true}
 c.t+=dt;c.cd-=dt;const face=Math.atan2(dx,dy),enr=m.sp!=='croc'&&m.sp!=='capy'&&!c.timid&&c.hp<c.max*.35;
 if(m.sp==='croc'&&c.st==='stag'&&c.t+1e-9>=c.stagD&&(c.leash||d>=c.aggro)){
  leashHome(m);c.warnT=0;m.v1=0;return true
 }
 if(m.marsh)marshHug(m,A,d,dt)
 if(c.st==='stag'){m.v1=0;if(c.t+1e-9>=c.stagD){c.st='chase';c.t=0;c.cd=Math.max(c.cd,.25)}return true}
 if(c.st==='chase'&&shy(c)){
  if(c.t===dt)c.escapeT=0
  return deerFlee(m,A,d,face,dt)
 }
 if(c.st==='chase'&&!shy(c)){
  // 只在兩次出招之間判斷，正在撲的那一下照樣打完
  const home=Math.hypot(m.X-m.hx,m.Y-m.hy),R=leashR(m),inTown=townGap(A.X,A.Y)<0
  c.townT=inTown?(c.townT||0)+dt:0
  const gate=inTown&&(townGap(m.X,m.Y)<townPad(m)+1.5||c.townT>6)
  if(gate||home>R||leashed(m)){leashHome(m,gate);return true}
 }
 if(c.st==='chase'){if(m===PACK&&PACK.cb.st==='chase')PACK=null;
  // 12-18 製作人：「怪物發呆」。量測：三隻狼一起追時，整群 2.6 秒內一定有一隻出手，但攻擊名額總是先被陣列前面的那隻拿走，
  // 個別的狼最久 36 秒都輪不到、一直在旁邊繞圈，看起來就像在發呆 → 名額空出來時，交給「等最久」的那隻（PACK_NEXT 每幀在 cbUpdate 算好）
  if(PACK_NEXT!==m)c.aimTime=0
  c.aiming=false
  const paired=motion&&!focus?.remote&&motion.pack.member(m)
  const mine=paired?motion.pack.ready(m):packReady(m,focus)
  c.waitT=focus?.remote?0:(c.waitT||0)+dt
  if(m.sp==='croc'&&mine&&crocBackStep(m,d,face,dt))return true
  if(!mine){c.searchT=0;c.guard=false;c.jam=0;c.aimKey=null}
  // 輪到牠、人也在近身範圍，累計多久沒出手。退步、換位置、重找路都不歸零，真的出手才算數
  if(mine&&c.cd<=0&&d<(shortMove(c.moves)?.max||0)+.6)c.dryT=(c.dryT||0)+dt
  const corner=m.sp==='lynx'&&c.corner&&mine
  if(corner&&c.cd>0){locoAnim(m);return true}
  if(!corner&&(mine||c.give)&&gives(m)&&closeStep(m,A,d,face,dt,!!m.marsh)){c.tail=c.tailNew=null;return true}
  // 夾在攤位、箱子中間要回頭，前後挪了一秒還轉不過去：找一條先退出來的路，走出一公尺才恢復直追
  if(c.pinT>1&&c.pinT<4&&chaser(m)&&!c.force?.length){navFollow(m,A.X,A.Y,dt,false,!c.route);navMove(m,dt,c.speed);locoAnim(m);return true}
  if(paired&&!mine&&motion.pack.press(m,A,d,dt,face,mobMoveTo,mobFace,mobSweep,chaseClear)){locoAnim(m);return true}
  if(m.marsh)tailMark(m,A)
  const tail=m.marsh&&mine&&!c.force?.length?tailWork(m,A,d,dt):0
  if(tail===1){locoAnim(m);return true}
  // 想好怎麼掉頭了就照著等，不再換位置、繞路
  const planned=corner||tail===2||!!c.tail
  const pace=mine&&m.marsh&&c.paceSide&&c.cd>0&&d<(c.keep?6:5)&&!c.force?.length
  if(!planned&&!pace&&(c.elite||c.shiftT>0)&&(mine||!PACK)&&!(c.watchT>0)&&!c.force?.length&&outOfBush(m,A,d,face,dt)){locoAnim(m);return true}
  // 沼背獸喘息：先繞步；剩 1.2 秒改由繞路先挑好打得到人的位置，免得冷卻好了人還在燈座、草叢後面
  // 夾在物件中間（keep）：人沒走開就不去找路，走遠了反而鑽進出不來的縫
  if(pace&&(c.cd>1.2||planned||c.keep)&&(marshPace(m,d,face,dt)||c.keep)){locoAnim(m);return true}
  if(mine&&!planned&&detour(m,A,d,dt)){navMove(m,dt,c.speed*(d>AI.far?AI.rush:1));locoAnim(m);return true}
  if(pace&&c.cd<=1.2&&marshPace(m,d,face,dt)){locoAnim(m);return true}

  if(mine&&c.cd<=0){const q=corner?'tiger_swipe':chooseMove(m,tail===2?Math.min(d,2.95):d,A),k=corner||tail===2?q:goodMove(m,q,d,A);
   if(q&&!k){const far=d>(shortMove(c.moves)?.max||3)+.5;navFollow(m,A.X,A.Y,dt,false,!far&&!c.route);navMove(m,dt,far?c.speed:c.speed*.6);locoAnim(m);return true}   // 這裡衝不到人：遠的照跑，近的換位置
   if(k){const M=c.moves[k];
    // 衝撞、飛撲會再往前七到十三公尺。落點超出追擊距離太多就不出手，直接放棄
    const go=M.shape==='leap'?leapLen(c,M,d):M.dash||0
    if(Math.hypot(m.X+Math.sin(face)*go-m.hx,m.Y+Math.cos(face)*go-m.hy)>leashR(m)+LEASH.over){leashHome(m);return true}
    if(m.sp==='lynx'&&bushCenter(m.X,m.Y)){
     if(openSpot(m,A,d,face,1))toSpot(m,dt)
     else mobMoveTo(m,dt,A.X,A.Y,c.speed*.6)
     locoAnim(m);return true
    }
    const before=m.head
    if(!corner&&tail!==2&&!aimMove(m,M,face,dt)){
     if(PACK_NEXT===m&&m.head!==before){
      c.aimTime=(c.aimTime||0)+dt
      c.aiming=c.aimTime<Math.PI/7
     }
     return true
    }
    // 預備第一格還會煞車滑行，近草緣時別讓這一步滑回草內。
    if(m.sp==='lynx'&&m.v1&&bushCenter(m.X,m.Y,Math.abs(m.v1)*dt))m.v1=0
    c.aimKey=null
    if(m.marsh){
     // 夾在物件中間才擠出這個站位：歇息時就在附近踱步，不走遠了再擠回來
     c.keep=!!c.tailTight||c.cd<-1.5;c.tailTight=c.tailRun=false;c.keepX=m.X;c.keepY=m.Y;c.tail=c.tailNew=null;c.tailBad=c.tailTry=0
     c.trail=[{x:m.X,y:m.Y,h:m.head,both:true}];c.trailX=A.X;c.trailY=A.Y
    }
    if(m.sp==='lynx'){
     // 偏角只屬於這次預警和命中，不能寫入共用招式表
     c.sideSwipe=corner?{...M,dir:ang(face-m.head),track:0}:null
     c.corner=false
    }
    if(c.force?.length)c.force.shift()
    c.searchT=0;c.lockT=0;c.jam=0;c.route=null;c.bushOff=c.bushN=0;takePack(m,focus);if(m.net)m.net.attack++;c.atkN=++atkSeq;c.giveHit=false;c.dryT=c.aimHold=0;c.mv=k;c.st='wind';c.t=0;c.hitDone=false;mobAnim(m,M.clip,.1,true,enr?1/.72:1,M.off||0);mobAccel(m,dt,0,28);
    c.wind=corner?M.wind:Math.max(.4,M.wind*(enr?.72:1));   /* 12-14 共同決議：敵人預備時間（含狂暴）下限 0.4 秒 */if(M.shape==='leap'){const L=mobReach(m.X,m.Y,face,leapLen(c,M,d),m);c.lx=m.X+Math.sin(face)*L;c.ly=m.Y+Math.cos(face)*L}placeTel(m,k);c.tel[k].material.uniforms.uF.value=0;c.tel[k].material.uniforms.uA.value=0;if(!m.net||Math.hypot(P.X-m.X,P.Y-m.Y)<28)mobWind(m);return true}}
  const mm=c.mmin!==undefined?c.mmin:(c.mmin=Math.min(...Object.values(c.moves).filter(M=>!M.behind).map(M=>M.min||0))+.3),want=Math.max(mm,c.capW?Math.min(2.2,c.capF+c.capW+HERO_R):2.2);   /* 12-15 小體型（夜鉤猞）追到身體快碰到才停，爪擊不會隔空 1.5 m 揮 */   /* 12-15 Codex PR#41：最近的招也要 2.8 m（夜鉤猞）時，太近就退開到出招距離，不會貼著主角永遠不出招 */
  // 12-23 沒有別隻在出手時（只是兩次出招之間的空檔）也守在出招距離盯著人。原本一收招就轉身往外圈跑、半秒後又掉頭回來，看起來猶豫不決
  if(mine||PACK===m||focus?.pack===m||!PACK&&!focus?.remote){
   if(d>want+.3){
    const speed=c.speed*(d>AI.far?AI.rush:1)*(d<5?.6:1)
    if(c.jam>.25||!mine&&!chaseClear(m,m.X,m.Y,A.X,A.Y)){
     navFollow(m,A.X,A.Y,dt)
     navMove(m,dt,speed)
     if(!c.route||c.route.i>=c.route.points.length&&!c.route.job)c.jam=0
    }else{
     mobMoveTo(m,dt,A.X,A.Y,speed)
     c.jam=m.v1>.4||c.man||Math.abs(m.wv||0)>1.5?0:(c.jam||0)+dt   /* 正在原地轉過來不算被擋住 */
    }
   }else{mobAccel(m,dt,0);if(m.v1<1)mobFace(m,ang(face-m.head),5,dt,A.X,A.Y)}locoAnim(m)}
  // 等待者依物種的半徑同向繞行。相向時兩隻會互擋，第三隻反覆搶到名額。
  else{
   // 已經在圈內就沿著現在的距離繞，不必先背對玩家跑出去
   const R=c.orbit,ring=Math.min(R,Math.max(d,want+.8)),blocked=!focus?.remote&&c.waitT>=1.5&&d<=R+2&&
    (m.v1<.6||!chaseClear(m,m.X,m.Y,A.X,A.Y))
   // 環繞點領先一公尺左右，走成一條弧線；貼樹久候時往前移，讓尋路跨過障礙，不能每次換人出手都丟掉未走完的路段。
   const a=Math.atan2(m.X-A.X,m.Y-A.Y)+(c.orbS||1)*(blocked?.5:Math.max(dt*.5,1/ring))
   const tx=A.X+Math.sin(a)*ring,ty=A.Y+Math.cos(a)*ring,far=Math.hypot(tx-m.X,ty-m.Y)>2
   if(c.holdT>0){c.holdT-=dt;mobAccel(m,dt,0);mobFace(m,ang(face-m.head),4,dt)}   // 兩邊都走不動：站著盯人，過一下換邊
   // 等待輪攻也要繞過障礙。以自己的環繞點分流，保留膠囊分離與攻擊名額。
   else if(blocked||far&&!chaseClear(m,m.X,m.Y,tx,ty)){
    navFollow(m,tx,ty,dt,true)
    navMove(m,dt,c.speed*.8)
   }else{c.route=null;mobMoveTo(m,dt,tx,ty,far?c.speed*.8:2.4,far?7:4)}
   if(!(c.holdT>0))if((m.v1||0)<.3&&!c.man&&Math.abs(m.wv||0)<1){if((c.idleT=(c.idleT||0)+dt)>.3){c.idleT=0;c.holdT=.9;c.orbS=-(c.orbS||1)}}else c.idleT=0
   locoAnim(m)}
  return true}
 const M=c.sideSwipe||c.moves[c.mv],T=c.tel[c.mv],oldX=m.X,oldY=m.Y;
 if(c.st==='wind'){const u=c.t/c.wind;mobAccel(m,dt,0,28);   /* 起手前順著衝勢滑一小段才停（有重量），撲擊則是站定蓄力 */
  if(M.shape==='leap'){if(u<.7){const L=mobReach(m.X,m.Y,face,leapLen(c,M,d),m);c.lx=m.X+Math.sin(face)*L;c.ly=m.Y+Math.cos(face)*L}const fa=Math.atan2(c.lx-m.X,c.ly-m.Y);mobTurn(m,turnStep(m,ang(fa-m.head),7,dt))}
  // 野鹿後蹬：預備時屁股跟著人轉。原本方向釘死，人在旁邊繞，三十秒蹬十五次全部落空
  // 沼背獸只對貼身繞圈的人，在預警前段把尾巴轉向現在的位置，末段鎖定，沿用原命中扇形。
  else if(m.marsh&&M.behind){
   if(c.hug?.on&&u<HUG.part){if(!tryAimTurn(m,m.head+turnStep(m,ang(face-M.dir-m.head),HUG.turn,dt)))m.wv=0}
   else m.wv=0
  }
  else if(c.timid&&M.behind){if(!tryAimTurn(m,m.head+turnStep(m,ang(face-M.dir-m.head),u<.8?6:2,dt)))m.wv=0}
  else if(M.track!==0&&!M.behind){
   // 追蹤轉速照舊：前七成每秒 5 弧度、之後 .6。只在七成之前先收慢，不會突然定住，也不會比原本轉得多
   const turn=turnStep(m,ang(face-m.head),u<.7?Math.min(5,.6+(.7-u)*c.wind*TURN_ACC):.6,dt)
   if(M.shape==='cone'){if(!tryAimTurn(m,m.head+turn))m.wv=0}
   else mobTurn(m,turn)
  }   /* 12-15 Astra T18：起手不再瞬間轉向（夜鉤猞一格轉 180°）；後蹬保持朝向，飛撲沿最短弧轉向落點 */
  placeTel(m,c.mv);T.material.uniforms.uF.value=Math.min(1,u);if(c.t+((c.timid||m.sp==='capy')?1e-8:0)>=c.wind){c.st='strike';c.lstop=0;c.dsum=0;if(enr&&m.acts[M.clip])m.acts[M.clip].timeScale=1;c.t=0;c.hitDone=false;c.miss=false;c.dodged=false;c.sx=m.X;c.sy=m.Y;T.material.uniforms.uA.value=1;if(!m.net||Math.hypot(P.X-m.X,P.Y-m.Y)<28)(m.sp==='boar'&&c.mv==='boar_charge'&&rca('boarCharge',.85))||(M.shape==='leap'&&rca('beastLeap'))||sfx('bite',.6)}return true}
 if(c.st==='strike'){const st=M.strike;
  if(M.shape==='line'){const s=Math.min(M.dash/st*dt,Math.max(0,M.dash-(c.dsum||0)));c.dsum=(c.dsum||0)+s;   /* 12-15 dash 是整段公尺（js/game.js 1184：M.dash / 出招秒數）；原本當秒速，野豬衝撞只衝 6.6 m（本體 11）、狼撲咬 2.5 m（本體 7.4） */
   mobSweep(m,m.X+Math.sin(m.head)*s,m.Y+Math.cos(m.head)*s);c.dT=(c.dT||0)+dt;if(c.dT>.05){c.dT=0;dust(E(m.X,m.Y,gridH(m.X,m.Y)+.15),1,.3,M.dash>9?1.6:1.1,.6,0xb0a080,1.2,.45)}
   if(m.sp==='capy'){if(!c.hitDone&&capySweepHit(m,M,A,oldX,oldY)){c.hitDone=true;mobHits(m,M)}}
   else if(!c.hitDone){const fx=Math.sin(m.head),fy=Math.cos(m.head),hx=m.X+fx*c.body*.6,hy=m.Y+fy*c.body*.6,px=A.X-hx,py=A.Y-hy,al=px*fx+py*fy,sd=Math.abs(-px*fy+py*fx);
    if((al>-c.body&&al<.9&&sd<M.w/2+.35)||((c.capBlk||capGap(m,m.X,m.Y)<.08)&&al>-c.body&&sd<M.w/2+.35+c.capW)){c.hitDone=true;mobHits(m,M)}}}
  else if(m.marsh&&c.mv==='boar_spin')m.marsh.combat.resolveSweep(m,A,mobHits)
  else if(M.shape==='circle'){if(!c.hitDone&&c.t>=M.at){c.hitDone=true;if(d<M.r+c.body*.5+.35)mobHits(m,M);else c.miss=true}}
  else if(M.shape==='cone'){if(M.dash&&!M.dir&&d>c.body+.6){const s=M.dash/st*dt;mobSweep(m,m.X+Math.sin(m.head)*s,m.Y+Math.cos(m.head)*s)}if(!c.hitDone&&c.t>=M.at){c.hitDone=true;const a2=Math.abs(ang(Math.atan2(dx,dy)-m.head-(M.dir||0)));if(M.mouth?crocBiteHit(m,M,dx,dy):d<M.r+c.body*.5+.35&&(d<.9||a2<M.arc+.12))mobHits(m,M);else c.miss=true}}
  else if(M.shape==='leap'){const u=Math.min(1,c.t/st),e=u*.8+u*u*(3-2*u)*.2,Ld=Math.hypot(c.lx-c.sx,c.ly-c.sy);if(!c.lstop){const tx=c.sx+(c.lx-c.sx)*e,ty=c.sy+(c.ly-c.sy)*e,want=Math.hypot(tx-m.X,ty-m.Y);if(mobSweep(m,tx,ty,m.head)<want*.99){c.lstop=1;c.lx=m.X;c.ly=m.Y;if(T.userData.warn)fitWarning(m,T,M)}}   /* 被攔下：落地特效、震動、命中都改用實際停下的位置（Codex 審查第二輪） */   /* 12-14 Codex #3：飛撲每格沿路檢查（蓄力後才走進路徑的 NPC、野獸也會擋住），撞到就停在那裡落地 */
   
   if(c.t<=dt*1.5||c.liftMax===undefined)c.liftMax=headroom(m,c.lx,c.ly)
   c.lift=Math.min(c.liftMax,CL(Ld*.16,.25,.9))*4*u*(1-u);c.lp=(.5-u)*.5;   /* 12-14 撲擊走拋物線（原本貼著地面平移過去）：水平幾乎等速、高度照重力弧線，起跳抬頭、落地低頭 */
   if(!c.hitDone&&c.t>=M.at-1e-3){c.hitDone=true;const g=E(c.lx,c.ly,gridH(c.lx,c.ly)+.15);dust(g,4,.4,1.6,.7,0xb0a080,2.2,.5);if(Math.hypot(P.X-c.lx,P.Y-c.ly)<8)CB.shake=Math.max(CB.shake,.15*.12);if(Math.hypot(A.X-c.lx,A.Y-c.ly)<M.r+.35)mobHits(m,M);else c.miss=true}}
  if(focus&&focus.remote)sharedStrike(m,M,oldX,oldY,c.t>=st);
  if(c.t+((c.timid||m.sp==='capy')?1e-8:0)>=st){if(!c.timid)noteWhiff(m,A,c.miss||!c.hitDone);c.st='recover';c.t=0;c.lift=0;c.lp=0;m.v1=0;c.lstop=0;T.visible=false;const lunging=M.shape==='leap'||M.dash>=3;c.rec=M.recover*(enr?.7:1);if(m.sp!=='croc'&&m.sp!=='capy'&&!c.timid&&lunging&&(c.miss||!c.hitDone||c.dodged)){   // 遊戲：正在閃避的玩家不算碰到 → 一樣算撲空
   c.rec+=(M&&M.wrec!==undefined?M.wrec:WHIFF.rec);c.vx+=Math.sin(m.head)*WHIFF.skid*6;c.vy+=Math.cos(m.head)*WHIFF.skid*6}
   if(M.cd)c.mcd[c.mv]=M.cd;if(m.sp==='wolf'&&!c.timid)packHandoff(m)}return true}
 if(c.st==='recover'){
  if(c.t+((c.timid||m.sp==='capy')?1e-8:0)>=c.rec){
   c.st='chase';c.t=0;c.cd=(AI.cd[0]+Math.random()*AI.cd[1])/(c.pace||1)
   if(c.wary&&(c.wary=d<giveNeed(c,false)+1.2))c.cd+=BACK.slow
   // 兩招一組，近身收招後依序加一秒、三秒喘息。
   if(m.marsh&&d<5&&!c.force?.length){c.paceN=(c.paceN||0)+1;c.cd+=c.paceN%2?1:3;c.paceSide=-(c.paceSide||1)}
   else if(m.marsh)c.paceSide=0
   freePack(m)
  }
  return true
 }
 return true}
// 12-22 夜鉤猞登場前掌重踏那一格：吼聲、揚塵、鏡頭震動一起來。只有畫面與聲音，不碰任何人的生命與操作。
function showBeat(m){const c=m.cb;if(c.show==='howl'){mobCry(m);return}
 c.roared=true;mobCry(m,true);
 const fx=Math.sin(m.head),fy=Math.cos(m.head),g=E(m.X+fx*1.9,m.Y+fy*1.9,gridH(m.X+fx*1.9,m.Y+fy*1.9)+.15);
 dust(g,8,.7,2.4,.9,0xb0a080,2.6,.5);if(skillFX)skillFX.feedback('fall',_hp.copy(g));
 const d=Math.hypot(P.X-m.X,P.Y-m.Y);if(d<26)CB.shake=Math.max(CB.shake,.05*(1-d/30))}
function stepShow(m,dt){const c=m.cb;if(!c.show)return;const s=WOLFMOD?.SH?.SHOWS[c.show],t=c.showT||0;c.showT=t+dt;
 if(!s||c.showT>=s.length||c.hp<=0||c.st!=='roam'&&c.st!=='chase')c.show=null;else if(t<s.beat&&c.showT>=s.beat)showBeat(m)}
// 灰狼群第一次發現玩家：帶頭那隻抬頭長嚎，附近的同伴壓低警戒，1.85 秒內都不出招。已經挨打、貼得太近就直接打，不演；同一群 30 秒內只嚎一次。
const HOWL_T={};
function packHowl(m,d){const c=m.cb;if(m.sp!=='wolf'||d<6||c.hp<c.max||!m.rig?.actions.M_wolf_idle1||!WOLFMOD.SH)return false
 const key=m.hx+','+m.hy,now=performance.now();if(now-(HOWL_T[key]??-Infinity)<30000)return false
 HOWL_T[key]=now
 for(const o of MOBS){const k=o.cb;if(o.sp!=='wolf'||o.hx!==m.hx||o.hy!==m.hy||o.hide||!k||o.net?.follow||k.st!=='roam'&&k.st!=='chase'||k.returning||Math.hypot(o.X-m.X,o.Y-m.Y)>14)continue
  k.show=o===m?'howl':'low';k.showT=0;k.showHp=k.hp}
 return true}
function mobHits(m,M){if(townShield(m))return;   /* 撲到一半人已經進城：城牆擋得住，兩邊都打不到 */
 if(m.sp==='croc'&&crocNoFight(m,P))return;
 if(m.net){if(m.net.focus?.remote||m.net.tested===m.net.attack)return;m.net.tested=m.net.attack}const r=hurtHero(Math.round(m.cb.dmg*M.dmg*(.9+Math.random()*.2)*(motion?motion.pack.damage(m, CB.guard, P, GUARD.arc):1)),m,!!M.heavy,M);if(r==='dodged')m.cb.dodged=true;else m.cb.dodged=false}
// 多人野獸的戰鬥接口。只有主控跑 AI；每位玩家用畫面上的位置判定自己的閃避與格擋。
function sharedStrike(m,M,x,y,final){
 const c=m.cb,n=m.net;
 if(m.sp==='croc'&&crocNoFight(m,P)){n.tested=n.attack;return}
 if(n.tested===n.attack)return;
 const dx=P.X-m.X,dy=P.Y-m.Y,d=Math.hypot(dx,dy);
 let hit=false;
 if(M.shape==='line'){
  // 快照不連續時也檢查兩格之間掃過的線段。
  const s=Math.sin(m.head),co=Math.cos(m.head),al=dx*s+dy*co-c.body*.6,sd=Math.abs(dx*co-dy*s);
  const span=Math.max(0,(m.X-x)*s+(m.Y-y)*co);
  hit=m.sp==='capy'?capySweepHit(m,M,P,x,y):al>-c.body-span&&((al<.9&&sd<M.w*.5+.35)||(sd<M.w*.5+.35+c.capW&&capGap(m,m.X,m.Y,P)<.08));
  if(!hit&&!final)return
 }else{
  if(!final&&c.t<M.at-1e-3)return;
  if(M.shape==='leap')hit=Math.hypot(P.X-c.lx,P.Y-c.ly)<M.r+.35;
  else if(M.mouth)hit=crocBiteHit(m,M,dx,dy)
  else hit=d<M.r+c.body*.5+.35&&(M.shape==='circle'||d<.9||Math.abs(ang(Math.atan2(dx,dy)-m.head-(M.dir||0)))<M.arc+.12)
 }
 n.tested=n.attack;
 if(hit&&!CB.dead&&!window.RC_SAFE)hurtHero(Math.round(c.dmg*M.dmg*(.9+Math.random()*.2)),m,!!M.heavy,M)
}
function sharedAdopt(m){
 const c=m.cb;c.waitT=0;m.st='idle';m.t=.3;m.v1=0;
 if(m.capy){
  // 換手時取消未完成的衝撞，不重複命中，也不佔狼群出手名額。
  hideTel(m)
  if(c.st!=='dead'&&c.st!=='stag'){c.st='roam';c.agg=false}
  return
 }
 if(c.st==='wind'||c.st==='strike'||c.st==='recover'){
  // #257 Astra：灰狼進入收招時已把出手名額交出去（packHandoff），接手主控時不要再替收招中的狼搶回名額
  if(!c.timid&&!(m.sp==='wolf'&&c.st==='recover'))takePack(m,m.net.target(m));c.hitDone=m.net.tested===m.net.attack;c.lstop=0
 }
}
window.__mobWorld={MOBS,toast,land:mobLand,foot:m=>m.y-gridH(m.X,m.Y),
 // 以建立野獸時的實際數值表分版，不依賴玩家模組的非同步載入順序或網址參數。
 get statsV2(){return MOBCB.boar.armor!=null},senbaHit:v2SenbaFx,senbaBurst:v2SenbaBurst,
 strikeNumber(m,d,grade,crit){const hp=hitPoint(m,m.X-P.X,m.Y-P.Y);hp.y+=.5;dmgNum(hp,String(d),crit?'big':grade>=2?'hv':grade===0?'arm':'')},
 get P(){return P},CB,get SK(){return SK},get skillFX(){return skillFX},
 ang,CL,gridH,spellHeight,E,bodyR,hitPoint,burst,dmgNum,_hp,capMeasure,placeTel,sharedStrike,locoAnim,hideTel,
 freePack,mobDie,mobAnim,sfx,ringFx,pillar,crack,spear,cresc,adopt:sharedAdopt,stagger:mobStagger,reward:growKill,share:m=>growShare(m),cry:m=>mobCry(m,true),shield:(m,x,y)=>townShield(m,false,x,y),inTown:(x,y)=>townGap(x,y)<0,
 taunt(x,y){for(const m of MOBS)if(m.net&&m.cb.st!=='dead'&&Math.hypot(m.X-x,m.Y-y)<SK.wall.r&&!townShield(m,false,x,y))m.cb.agg=true}}
function cbHeroFx(dt){// 主角閃紅（被打）、蓄滿／反擊窗口發金光、劍上的蓄力光
 if(!CB.hmats){if(!hero)return;const s=new Set();hero.traverse(o=>{if(o.isMesh&&o.material){(Array.isArray(o.material)?o.material:[o.material]).forEach(x=>{if(x.emissive)s.add(x)})}});CB.hmats=[...s];CB.hem0=CB.hmats.map(x=>x.emissive.clone())}
 const red=CB.flash||0,gold=CB.cwin>0?.35+.25*Math.sin(performance.now()/60):CB.charge&&CB.charge.k>=1?.25+.2*Math.sin(performance.now()/45):0;
 CB.hmats.forEach((mt,i)=>{const o=CB.hem0[i];mt.emissive.setRGB(o.r+red*.24+gold*.9,o.g+red*.03+gold*.65,o.b+red*.02+gold*.2)});
 if(CB.sword){const bm=CB.sword.children[0].material;if(!CB.bem0)CB.bem0=bm.emissive.clone();const k=gold>0?gold*1.6:0;bm.emissive.setRGB(CB.bem0.r+k,CB.bem0.g+k*.75,CB.bem0.b+k*.25)}}
// ---------- 12-15 body-col：身體碰撞（主角↔生物、生物↔生物、轉身不甩進牆） ----------
// 身體一律是膠囊：有量過骨架的（capW／capF／capB，見 capMeasure）用沿頭尾的線段＋半徑；還沒量的、沒有戰鬥資料的用圓（半徑 r×0.6，跟原本 mobSepR 一樣）。
// segSeg：兩條 2D 線段最近距離，最近點寫進 SEGP（不配置新物件）。
const SEGP={px:0,py:0,qx:0,qy:0};
function segSeg(p1x,p1y,q1x,q1y,p2x,p2y,q2x,q2y){const d1x=q1x-p1x,d1y=q1y-p1y,d2x=q2x-p2x,d2y=q2y-p2y,rx=p1x-p2x,ry=p1y-p2y,a=d1x*d1x+d1y*d1y,e=d2x*d2x+d2y*d2y,f=d2x*rx+d2y*ry;let s=0,t=0;
 if(a<1e-9){if(e>1e-9)t=CL(f/e,0,1)}else{const c=d1x*rx+d1y*ry;if(e<1e-9)s=CL(-c/a,0,1);else{const b=d1x*d2x+d1y*d2y,den=a*e-b*b;s=den>1e-9?CL((b*f-c*e)/den,0,1):0;t=(b*s+f)/e;if(t<0){t=0;s=CL(-c/a,0,1)}else if(t>1){t=1;s=CL((b-c)/a,0,1)}}}
 SEGP.px=p1x+d1x*s;SEGP.py=p1y+d1y*s;SEGP.qx=p2x+d2x*t;SEGP.qy=p2y+d2y*t;return Math.hypot(SEGP.px-SEGP.qx,SEGP.py-SEGP.qy)}
const bodyCap=m=>!!(m.cb&&m.cb.capW&&m.cb.st!=='dead');
function bRad(m){return bodyCap(m)?m.cb.capW:m.r*.6}
function bReach(m){return bodyCap(m)?Math.max(m.cb.capF,m.cb.capB)+m.cb.capW:m.r*.6}
// T76：離主控 100 m 外骨架不更新，跟隨端接管才量到跑動姿勢，灰狼前段可從 .63 變 1.11 m。
// 僅共享野獸彼此預留實測跑動身形（中線前段、後段、半徑）。對主角、命中和地形仍用原尺寸。
// 野鹿取 Sprint 與角頂逐格量測上限，前段 .597、後段 .601 公尺。
// 12-21 岩羊身長 1.5 m：照野鹿（1.7 m）等比縮，前段多留 7 公分給衝撞低頭（暫代，未逐格量測）。
// 鱷魚 3.4 m：各動作獨立用 capMeasure 逐格取前後段上限（衝咬 1.170、出入水 0.2772）。
const packSize={croc:{f:1.17,b:.28},capy:{f:.5,b:.45},deer:{f:.60,b:.61},wolf:{f:1.12,b:.55},boar:{f:.70,b:.72},ibex:{f:.6,b:.55}},packW=.6;
function pairReach(m){
 if(!m.net)return bReach(m);
 const u=packSize[m.sp],c=m.cb;
 return Math.max(u.f,u.b,c.capF||0,c.capB||0)+packW
}
// a 放在 (x,y,h) 時，a、b 兩個身體表面的距離（負的＝疊進去）；最近點留在 SEGP（p 在 a 上、q 在 b 上）
function bodyGap(a,x,y,h,b){
 const ca=bodyCap(a),cb=bodyCap(b),fx=Math.sin(h),fy=Math.cos(h),gx=Math.sin(b.head),gy=Math.cos(b.head);
 let aB=ca?a.cb.capB:0,aF=ca?a.cb.capF:0,bB=cb?b.cb.capB:0,bF=cb?b.cb.capF:0,r=bRad(a)+bRad(b);
 if(a.net&&b.net){
  const u=packSize[a.sp],v=packSize[b.sp];
  aB=Math.max(aB,u.b);aF=Math.max(aF,u.f);bB=Math.max(bB,v.b);bF=Math.max(bF,v.f);r=2*packW
 }
 return segSeg(x-fx*aB,y-fy*aB,x+fx*aF,y+fy*aF,b.X-gx*bB,b.Y-gy*bB,b.X+gx*bF,b.Y+gy*bF)-r
}
// 主控看不到的同群野獸也會圍攻遠方隊友。已經重疊時允許分開。
function mobBodyBlock(m,x,y,h){
 const R=pairReach(m);
 for(const o of MOBS){
  if(o===m||o.hide||o.cb?.st==='dead'||(!o.g.visible&&!(m.net&&o.net&&!o.net.follow)))continue;
  const q=R+pairReach(o)+.05,dx=x-o.X,dy=y-o.Y;
  if(dx*dx+dy*dy>q*q)continue;
  const g=bodyGap(m,x,y,h,o);
  if(g<0&&g<bodyGap(m,m.X,m.Y,m.head,o)-1e-4)return true
 }
 return false
}
// 先測再轉。轉完才呼叫 mobFree 會拿新朝向和自己比，擋不住原地甩頭。
function mobTurn(m,delta){
 const h=m.head+delta;
 // 單機追擊也可能把頭轉入相鄰野獸。離戰遊走維持原有判定。
 if((!m.net&&!m.cb?.agg)||!mobBodyBlock(m,m.X,m.Y,h))m.head=h
}
// 主角身體（半徑 HERO_R）到 m 的膠囊表面距離
function heroGapAt(m,X,Y){const c=m.cb,fx=Math.sin(m.head),fy=Math.cos(m.head),dx=X-m.X,dy=Y-m.Y,al=CL(dx*fx+dy*fy,-c.capB,c.capF);return Math.hypot(dx-fx*al,dy-fy*al)-c.capW-HERO_R}
/* index.html 的 blocked() 用（主角移動、被擊退）：主角不能走進生物的膠囊身體。已經重疊時（生物轉身、落地壓到）只要不更深就准走，不會卡死；
   騰空的撲擊（lift>0.3）不擋；倒下的、沒量過骨架的照舊用圓 r+PR。 */
let SLIP=null;   // 流影步滑行時：回 true 的野獸（小型）不擋主角
function mobBlockHero(X,Y,y){const same=X===P.X&&Y===P.Y;for(const m of MOBS){if(SLIP&&m.cb&&SLIP(m))continue;   /* Codex #104：查的就是主角目前位置（teleport／閃現落點先改 P 再查）＝純重疊檢查；「不更深就放行」只給 tryMove 的移動步伐 */
 if(!m.o||m.hide||!(y<m.y+m.r)||(m.net?.follow&&!m.net.seen)||(m.cb&&m.cb.st==='dead'))continue;   /* T48 審查 P1：屍體不擋（原本死後改用圓 r+PR，貼著狼側身擊殺後主角 16 個方向都走不出去） */
  if(bodyCap(m)){if(m.cb.lift>.3)continue;const dx=X-m.X,dy=Y-m.Y,q=bReach(m)+HERO_R;if(dx*dx+dy*dy>q*q)continue;const g=heroGapAt(m,X,Y);if(g<0&&(same||g<heroGapAt(m,P.X,P.Y)-1e-4))return true}
  else{const r=m.r+PR,d2=(X-m.X)**2+(Y-m.Y)**2;if(d2<r*r&&(same||(X-P.X)**2+(Y-P.Y)**2>1||d2<(P.X-m.X)**2+(P.Y-m.Y)**2-1e-6))return true}}return false}   /* 圓形（沒量過骨架）：主角一步之內（tryMove）已經在圓裡時只擋「更靠近圓心」的步伐；其他呼叫（地圖生成擺物件）照原本整個圓都擋 */
/* stepMobs 用：每隻生物這格的 AI 動完之後立刻檢查（畫面擺位置之前，所以不會有一格穿模）。
   1 轉身、移動把頭尾甩進牆／樹／建築（AI 轉向本身不檢查碰撞）：先試回到上一格的朝向，不行就回到上一格的位置與朝向（上一格是乾淨的）。
   2 跟主角重疊（轉身、落地、被推）：沿膠囊最近點的方向一次推開（最多 0.6 m，每一步都經過 mobFree 檢查牆與其他生物）。
   騰空撲擊中不處理（落地再處理）；不改速度、傷害等數值。 */
const gliding=m=>{const c=CB.cast?.r20;return !!c?.S.move?.pass&&c.t<c.time.at&&!m.cb.elite&&(m.cb.mass??1)<=1.2};   // 正從小型野獸身上滑過去：先不把牠推開，滑完那一格再推
function bodyFix(m,dt){const c=m.cb;if(c?.skillFx&&globalThis.__cast20?.slow?.speed(m)===0){m.bfOk=false;return}if(!c||c.st==='dead'||!c.capW||m.hide||!m.g.visible){m.bfOk=false;return}
 if(!(c.lift>.3)){
  if(m.bfOk){const n=mobClipN(m.X,m.Y,m,m.head);if(n>0){if(mobClipN(m.X,m.Y,m,m.bfH)===0)m.head=m.bfH;else if(mobClipN(m.bfX,m.bfY,m,m.bfH)<n){m.X=m.bfX;m.Y=m.bfY;m.head=m.bfH;m.v1=0}}}   /* T48 審查 P2：原地改回上格朝向只在完全不卡牆時採用，否則退回上格完整姿勢（上格是乾淨的） */
  if(!CB.dead&&!gliding(m)&&(c.agg||c.returning||largeBoss(m))){let g=heroGapAt(m,P.X,P.Y);if(g<-.02&&m.bfOk&&m.bfH!==m.head){const h=m.head;m.head=m.bfH;const g2=heroGapAt(m,P.X,P.Y);if(g2>g&&mobClipN(m.X,m.Y,m,m.head)===0)g=g2;else m.head=h}
   if(largeBoss(m)){if(g<0)bossYield(m,dt)}
   else if(g<-.02){const fx=Math.sin(m.head),fy=Math.cos(m.head),dx=P.X-m.X,dy=P.Y-m.Y,al=CL(dx*fx+dy*fy,-c.capB,c.capF),qx=dx-fx*al,qy=dy-fy*al,qd=Math.hypot(qx,qy),ux=qd>1e-3?-qx/qd:-fx,uy=qd>1e-3?-qy/qd:-fy;
    heroPushOut(m,ux,uy,g);m.v1=Math.min(m.v1||0,1.2)}}}
 else if(c.st==='strike'&&!c.lstop&&!CB.dead&&!CB.dodge&&c.moves[c.mv]&&c.moves[c.mv].shape==='leap'&&heroGapAt(m,P.X,P.Y)<0)leapTouch(m,c);
 m.lpX=m.X;m.lpY=m.Y;   /* 上一格位置（leapTouch 用） */
 if(mobClipN(m.X,m.Y,m,m.head)===0){m.bfX=m.X;m.bfY=m.Y;m.bfH=m.head;m.bfOk=true}else if(m.bfOk&&(m.X-m.bfX)**2+(m.Y-m.bfY)**2>1)m.bfOk=false}   /* T48 審查 P2：這格還卡著就保留最近的乾淨紀錄（不覆寫），離開超過 1 m 才作廢，免得退回去像瞬移 */
/* 推離主角：先照最近點的方向推；被牆或另一隻擋住（主角背靠牆、兩隻夾著，原本會卡在疊進 0.2 m 的位置一直不動）就依序改試
   偏 ±35°、±70°、±105°（沿牆或沿另一隻身側滑開）。每個方向都走 mobSweep（牆、其他生物、坡度、水都檢查），哪個方向讓距離變大就用哪個。 */
const PUSHA=[0,.6,-.6,1.2,-1.2,1.8,-1.8];
// 讓位沿膠囊最近法線。軸心附近選側向，正後方不通就貼牆試，所有候選必須真的拉開。
const YIELD_ANGLES=[0,.52,-.52,1.05,-1.05,1.48,-1.48,Math.PI]
let yieldSpent=0,yieldFrame=0
function beginYield(){yieldSpent=0;yieldFrame++}
function bossYield(m,dt){
 const c=m.cb
 if(!(dt>0)||CB.dead||CB.dodge||P.climb||P.swim||P.y>=m.y+m.r||c.lift>.3||m.hide)return
 const fx=Math.sin(m.head),fy=Math.cos(m.head),dx=P.X-m.X,dy=P.Y-m.Y
 const al=CL(dx*fx+dy*fy,-c.capB,c.capF),qx=dx-fx*al,qy=dy-fy*al,d=Math.hypot(qx,qy)
 const nx=d>1e-5?qx/d:fy,ny=d>1e-5?qy/d:-fx
 const gap=d-c.capW-HERO_R
 if(gap>=0)return
 // 以半徑平方近似承重面積。兩邊均按秒限速，低幀率也不跳過窄障礙。
 const t=Math.min(.05,dt),r=Math.max(c.capW,m.r),share=HERO_R**2/(HERO_R**2+r*r)
 const walk=Math.min(.1,Math.max(0,m.v||0)*t)
 const length=Math.min(walk,-gap*(1-(1-share)**(60*t)))
 if(!m.net?.follow&&length>0)yieldBossStep(m,nx,ny,length,gap)
 const before=capGap(m,m.X,m.Y,P)
 // 起步 60 ms 加速，餘距縮短時指數收勢。一次接觸結束就清除累積。
 const age=m.yieldFrame===yieldFrame-1?m.yieldAge:0
 m.yieldFrame=yieldFrame;m.yieldAge=Math.min(.06,age+t)
 const step=Math.min(3*t-yieldSpent,3*t*Math.min(1,(age+t*.5)/.06),-before*(1-Math.exp(-22*t)))
 if(step>1e-5&&P.onG){
  const floor=heroFloor(P.X,P.Y,P.y+.05)
  for(const a of YIELD_ANGLES){
   if(a===Math.PI&&d>1e-5)break
   const u=Math.cos(a),v=Math.sin(a)
   const x=P.X+(nx*u-ny*v)*step,y=P.Y+(nx*v+ny*u)*step
   if(capDistance(m,x-m.X,y-m.Y)<=before+1e-7)continue
   const top=heroFloor(x,y,P.y+.05)
   if(!Number.isFinite(top)||Math.abs(top-floor)>.24||waterAt(x,y)-top>.35)continue
   // tryMove 一次成功才寫座標，含天花板、地面、柵欄、其他野獸與遠端玩家。
   if(tryMove(x,y)){yieldSpent+=step;return}
  }
 }
 // 牆角或腳下無路，首領僅能用掉本格尚未用完的步長。不能把人推下崖。
 if(!m.net?.follow&&walk>length&&before<0)yieldBossStep(m,nx,ny,Math.min(-before,walk-length),before)
}
function yieldBossStep(m,nx,ny,step,gap){
 const x=m.X,y=m.Y,h=mobSupport(x,y,m),blocked=m.cb.capBlk
 for(const a of YIELD_ANGLES){
  if(a===Math.PI&&Math.abs(gap+m.cb.capW+HERO_R)>1e-5)break
  const u=Math.cos(a),v=Math.sin(a)
  const X=x-(nx*u-ny*v)*step,Y=y-(nx*v+ny*u)*step
  if(capGap(m,X,Y,P)<=gap+1e-7||Math.abs(mobSupport(X,Y,m)-h)>.24)continue
  const moved=mobSweep(m,X,Y)
  m.cb.capBlk=blocked
  if(moved>0)return
 }
}
function heroPushOut(m,ux,uy,g){const x0=m.X,y0=m.Y,L=Math.min(-g+.02,.6);
 for(const a of PUSHA){const c=Math.cos(a),s=Math.sin(a),vx=ux*c-uy*s,vy=ux*s+uy*c,k=L/Math.max(.35,c);
  const moved=mobSweep(m,x0+vx*k,y0+vy*k),gap=heroGapAt(m,P.X,P.Y)
  if(gap>g+.01){
   // 跑動時骨架重新量測可能使膠囊突然變長。斜退被同伴截斷後，利用原本剩餘的退讓距離再試一次。
   const left=Math.min(k,.6)-moved
   if(gap<-.02&&left>.01){
    const x=m.X,y=m.Y,blk=m.cb.capBlk
    for(const b of PUSHA){
     const u=Math.cos(b),v=Math.sin(b),d=Math.min(left,(-gap+.02)/Math.max(.35,u))
     mobSweep(m,x+(ux*u-uy*v)*d,y+(ux*v+uy*u)*d)
     if(heroGapAt(m,P.X,P.Y)>=0)return
     m.X=x;m.Y=y;m.cb.capBlk=blk
    }
   }
   return
  }
  m.X=x0;m.Y=y0}}
/* 3 飛撲在空中撞上主角身體（主角在蓄力後才迎上去，落點是蓄力時算的）：原本騰空時不檢查，狼會從主角身體中間穿過去落在背後。
   改成退回到「剛好碰到」的位置（上一格與這格之間二分 8 次），就地結束水平位移（跟撞到牆、NPC 一樣設 lstop），之後照原本的落地流程。
   閃避中不擋（翻滾可以從撲擊底下鑽過去）。落地命中仍照原本的 M.r 判定，不改數值。 */
function leapTouch(m,c){const x1=m.X,y1=m.Y,x0=m.lpX!==undefined?m.lpX:c.sx,y0=m.lpY!==undefined?m.lpY:c.sy;let a=0,b=1;   /* 上一格就已經碰到（主角迎面撞上）就停在上一格，不再更深 */
 m.X=x0;m.Y=y0;if(heroGapAt(m,P.X,P.Y)>=0){for(let i=0;i<8;i++){const t=(a+b)*.5;m.X=x0+(x1-x0)*t;m.Y=y0+(y1-y0)*t;if(heroGapAt(m,P.X,P.Y)<0)b=t;else a=t}m.X=x0+(x1-x0)*a;m.Y=y0+(y1-y0)*a}
 c.lstop=1;c.lx=m.X;c.ly=m.Y;if(c.tel&&c.tel[c.mv])placeTel(m,c.mv)}   /* Codex #104：預警跟著搬到新落點（新預警 fitWarning、灰狼舊式 makeTel2 圓都由 placeTel 處理），命中用的 c.lx/c.ly 與地上的圈一致 */
function cbMobBody(m,dt){
 // 夜鉤猞與沼背獸只在本機主控戰鬥時用固定步長。轉身、退步、傷害窗口和身體校正共用同一時鐘。
 const c=m.cb
 if((m.sp==='lynx'||m.marsh)&&c){
  if(c.st==='chase'||c.st==='wind'||c.st==='strike'||c.st==='recover'||c.st==='stag'){
   // 沼背獸互推與貼繞同用戰鬥步，避免高格率在採樣之間多推一次。夜鉤猞仍依畫面時間讓位。
   m.fixedVel=true
   const ticks=(c.bossCarry||0)+dt*60,n=Math.floor(ticks+1e-9)
   c.bossCarry=Math.max(0,ticks-n)
   if(!n&&!m.marsh&&c.capW&&heroGapAt(m,P.X,P.Y)<0)bodyFix(m,dt)
   for(let i=0;i<n;i++){
    // 僅記錄最後一步的起點，供繪製時補間。戰鬥、地形與連線仍讀 m。
    if(i===n-1){
     const p=m.bossPrev||(m.bossPrev={})
     p.X=m.X;p.Y=m.Y;p.y=m.y;p.head=m.head;p.lift=c.lift||0
    }
    if(c.bossTurn===packTurn)c.bossGap-=1/60
    if(!mobPaceStep(m,1/60)){m.fixedVel=false;m.bfOk=false;c.bossCarry=0;return false}
    bodyFix(m,m.marsh?1/60:dt/n);mobVel(m,1/60)
   }
   return true
  }
  c.bossCarry=0;m.bossPrev=null
 }
 const r=mobPaceStep(m,dt)
 if(r)bodyFix(m,dt);else m.bfOk=false;return r
}
function mobPaceStep(m,dt){
 const c=m.cb
 const speed=c?.skillFx&&!m.net?.follow?globalThis.__cast20?.slow?.speed(m):1
 // 定身保留轉身、攻擊與冷卻。連衝刺、飛撲與擊退都不能改變落腳點。
 if(speed===0){
  const x=m.X,y=m.Y
  c.vx=c.vy=0
  const r=cbMob(m,dt)
  if(c.st!=='dead'){m.X=x;m.Y=y;m.v1=0}
  return r
 }
 const slow=c&&(c.st==='chase'||c.st==='roam')?speed:1
 if(slow<1)c.slowStep=true
 const r=cbMob(m,dt)
 if(slow<1){
  c.slowStep=false
  const x=c.slowX+(m.X-c.slowX)*slow,y=c.slowY+(m.Y-c.slowY)*slow
  if((x!==m.X||y!==m.Y)&&mobFree(x,y,m,m.head)){m.X=x;m.Y=y}
 }
 return r
}
// 12-14 Codex #4：分開（mobSep）和移動檢查（mobFree→mobBodyBlock）用同一個身體形狀；兩隻完全同位置時用固定方向；mobFree 允許「拉開距離」的移動，不會互相卡死（12-15 body-col 由 mobSepR 圓改成膠囊）
// 共享群也檢查尚未進入交戰的同伴。每格先算一次外接半徑，遠處的配對不用算線段。
const SEPA=[],SEP_R=[];
// 靠牆或被第三隻擠住時，原本的對半推可能只有一邊能走。只補推剩餘距離，
// 斜向也必須拉開這一對，並沿用 mobSweep 的地形、玩家及其他生物碰撞。
function sepSlide(m,o,nx,ny,left){
 const gap=bodyGap(m,m.X,m.Y,m.head,o)
 if(gap>=-.001||left<.001)return
 const k=Math.min(left,-gap+.01)
 for(let i=0;i<5;i++){
  const angle=(i%2?1:-1)*Math.ceil(i/2)*Math.PI/6,u=Math.cos(angle)*k,v=Math.sin(angle)*k
  const x=m.X+nx*u-ny*v,y=m.Y+ny*u+nx*v
  if(bodyGap(m,x,y,m.head,o)<=gap)continue
  if(mobSweep(m,x,y,undefined,true)>0)return
 }
}
function mobSep(){
 const A=SEPA;A.length=0;
 for(const m of MOBS){
  if(m.net?.follow||!m.cb||(!m.cb.agg&&!m.net)||m.cb.st==='dead'||m.hide||m.cb.lift>.3)continue;
  SEP_R[A.length]=pairReach(m);A.push(m)
 }
 for(let i=0;i<A.length;i++)for(let j=i+1;j<A.length;j++){
  const a=A[i],b=A[j];
  if(!(a.net&&b.net)&&!(a.cb.agg&&b.cb.agg))continue;
  const reach=SEP_R[i]+SEP_R[j];
  if((a.X-b.X)**2+(a.Y-b.Y)**2>reach*reach)continue;
  const g=bodyGap(a,a.X,a.Y,a.head,b);if(g>=0)continue;   /* 12-15 body-col：兩隻身體膠囊最近點的方向推開（原本圓心距離，狼頭會埋進另一隻身側） */
  let nx=SEGP.px-SEGP.qx,ny=SEGP.py-SEGP.qy,l=Math.hypot(nx,ny);if(l<1e-3){nx=a.X-b.X;ny=a.Y-b.Y;l=Math.hypot(nx,ny);if(l<1e-3){nx=Math.sin(i*2.4);ny=Math.cos(i*2.4);l=1}}nx/=l;ny/=l;const k=Math.min(-g*.5+.01,.3);
  const da=mobSweep(a,a.X+nx*k,a.Y+ny*k,undefined,true),db=mobSweep(b,b.X-nx*k,b.Y-ny*k,undefined,true)
  if(da+db<-g-.001){
   sepSlide(a,b,nx,ny,.3-da)
   sepSlide(b,a,-nx,-ny,.3-db)
  }
  // 模型在 stepMobs 先擺好了，主控若分離成功，這一格就要跟上快照。
  if(a.net){a.g.position.x=a.X-600;a.g.position.z=550-a.Y}
  if(b.net){b.g.position.x=b.X-600;b.g.position.z=550-b.Y}
 }}
function cbUpdate(dt,gdt){navTick();mobSep();PACK_T-=gdt;packPick();stepSfx();stepLockFx(dt);stepProj(gdt);if(SV2)v2SenbaStep(gdt);stepBuffs(gdt);stepVig(dt);stepPunch(dt);stepSparks(dt);stepFlash(dt);stepNums(dt);stepRings(dt);stepFx2(gdt);stepSpears(dt);stepHud(dt);stepSkBar();cbHeroFx(dt);
 window.__mobSync?.shots(gdt);stepSkillFX(gdt);
 const A=CB.atk?CB.atk.A:null,t=CB.atk?CB.atk.t:0;trailPush((!!A&&!CB.atk.fx&&A.fx!=='p'&&t>=(A.fx==='s'?.04:CB.atk.strike-.07)&&t<=(CB.atk?.strike??0)+(A.fx==='s'?.14:.1))||(!CB.cast?.fx&&!!CB.trailOn),CB.cast?CB.cast.S.col:A&&(A.heavy||CB.counter>0?0xffd27a:0xdff6ff),gdt);
 enchantDemo?.step(!CCMODE);
 for(const m of MOBS)if(m.cb?.rcP&&!m.hide)recoilPose(m,m.cb)}
// 遠端骨架在 __mpTick 更新之後才可取樣，兩種玩家共用一個預算和接觸池。
function stepEnchantFX(dt,gdt){
 contactFX?.stepEnchant(gdt,camera,CB,P.y,QN==='low',CCMODE);
 contactFX?.step(dt,camera);
}
const vig=document.createElement('div');vig.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:3;opacity:0';document.body.appendChild(vig);const VG={k:0,col:'200,30,20'};
function vignette(k,col){if(k>=VG.k||col!==VG.col){VG.k=k;VG.col=col;vig.style.background=`radial-gradient(ellipse at center,transparent 55%,rgba(${col},.55) 100%)`}}
function stepVig(dt){VG.k=Math.max(0,VG.k-dt*2.2);const low=!CB.dead&&CB.hp<D.maxHp*.3&&inCombat()?.25+.15*Math.sin(performance.now()/220):0;
 if(low>VG.k&&VG.col!=='200,30,20'){VG.col='200,30,20';vig.style.background='radial-gradient(ellipse at center,transparent 55%,rgba(200,30,20,.55) 100%)'}vig.style.opacity=Math.max(VG.k,low)}
let FOV0=null,PUNCH=0;function punch(k){PUNCH=Math.max(PUNCH,k)}
function stepPunch(dt){if(FOV0===null)FOV0=camera.fov;PUNCH=Math.max(0,PUNCH-dt*9);const f=FOV0-PUNCH;if(Math.abs(camera.fov-f)>.01){camera.fov=f;camera.updateProjectionMatrix()}}
// 時間與鏡頭
function cbTime(dt){
 beginYield()
 // 在動畫、碰撞、網路同步取樣之前還原上一格的視覺偏移。
 // 使用停格縮時前的實際幀間隔，火花和受擊僵直仍走原本的時鐘。
 for(const m of MOBS){const c=m.cb;if(m.marsh&&c?.flash>0)mobFlash(m,dt);if(!c)continue;
  if(c.posed)m.g.position.copy(c.basePos);if(c.bent)c.neck.quaternion.copy(c.baseQ);c.posed=c.bent=false
 }
 const hold=Math.min(dt,Math.max(0,CB.hs));CB.hs-=hold;if(motion)motion.pack.prepare(dt-.94*hold,MOBS,P,CB.dead||window.RC_SAFE);return dt-.94*hold
}
let shakeAge=0;
const shakeV=new THREE.Vector3();
function cbShake(dt){
 const k=first?.28:1;
 camera.position.addScaledVector(CB.kick,k*.8);
 CB.kick.multiplyScalar(Math.exp(-dt*16));
 if(CB.shake<.002){CB.shake=0;shakeAge=0;return}
 // 先順著打擊方向推，再沿畫面垂直方向回彈。頻率不依賴幀率。
 shakeV.set(.42*Math.sin(85*shakeAge),Math.cos(66*shakeAge),0).applyQuaternion(camera.quaternion);
 camera.position.addScaledVector(shakeV,k*CB.shake);
 shakeAge+=dt;CB.shake*=Math.exp(-dt*16)
}
// 測試：在玩家附近叫出灰狼
/* 12-15 body-col：出生點錯開（原本不同物種的第 i 隻用同一個角度；mobFree 又拿「舊位置的地面高度」比台階，常常 24 個候選全部不合格，
   最後都落在同一個保底點 → 野豬和灰狼生在同一點、疊在一起好幾秒）。
   改成：物種加偏移角（SPOFF）；每個候選用「該點自己的地面」檢查身體 5 點不在牆／樹／建築裡（blocked＋walkTop，同 mobUnstick）、不在水裡、不陡；
   再檢查與已經叫出來（交戰中）的生物中心距離 ≥ 兩者身體半長之和（任何朝向都不重疊）。找不到完全分開的點就退而求其次用「只有身體靠太近」的點。 */
const SPOFF={wolf:0,boar:.45,lynx:.9};
function spawnR(m){return bodyCap(m)?bReach(m):(m.spec.len||1)*.6}
function spawnOk(m,x,y){if(waterAt(x,y)-gridH(x,y)>=.3||slopeAt(x,y)>=.75||!mobFree(x,y,m,m.head,mobSupport(x,y,m,gridH(x,y)+.4)))return 0;const r=spawnR(m);
 for(const o of MOBS){if(o===m||o.hide||!o.cb||!o.cb.agg||o.cb.st==='dead')continue;const q=r+spawnR(o);if((x-o.X)**2+(y-o.Y)**2<q*q)return 1}return 2}
function spawnPlace(m,a0){let fx=NaN,fy=NaN,lx=0,ly=0;for(let k=0;k<48;k++){const a=a0+(k%8)*.4*(k%2?1:-1),R=12-Math.floor(k/8)*1.2,x=P.X+Math.sin(a)*R,y=P.Y+Math.cos(a)*R;lx=x;ly=y;
  const ok=spawnOk(m,x,y);if(ok===2){m.X=x;m.Y=y;m.y=mobSupport(x,y,m,gridH(x,y)+.4);return}if(ok===1&&fx!==fx){fx=x;fy=y}}
 if(fx===fx){m.X=fx;m.Y=fy}else{m.X=lx;m.Y=ly}m.y=mobSupport(m.X,m.Y,m,gridH(m.X,m.Y)+.4)}   /* 都不行時 mobUnstick 每秒會再挪到空地 */
function cbSpawnWolves(n=3,sp='wolf'){const W=MOBS.filter(m=>m.sp===sp);if(!W.length){toast('灰狼模型還在載入');return}for(let i=0;i<n&&i<W.length;i++){const m=W[i];mobInit(m);if(m.ohx===undefined){m.ohx=m.hx;m.ohy=m.hy}spawnPlace(m,i/n*6.28+1+(SPOFF[sp]||0));m.hx=m.X;m.hy=m.Y;
  const c=m.cb;delete c.skillFx;c.hp=c.max;c.st='roam';c.agg=true;c.immune=0;c.pz=null;m.g.visible=true}toast('戰鬥測試：叫出 '+Math.min(n,W.length)+' 隻'+(sp==='boar'?'野豬':'灰狼')+'（'+combatKeyTip()+'）');CB.engagedT=6}
// ---------- 技能（照遊戲 SKILLS 的近戰六招：範圍、時間、傷害、魔力、冷卻都用遊戲的數字） ----------
// 技能三段（1 樸素／2 加技能顏色的能量／3 再加衝擊環、餘燼、畫面閃光），用相同天賦球升段，畫面和數值一起升（見 tiered）
const SK={
 cleave:{name:'重斬',col:0xe2725f,mp:14,cd:6,cast:.56,at:.26,dmg:54,len:8,w:2.8,clip:'1H_Melee_Attack_Chop'},
 dash:{name:'突進斬',col:0x8fd08a,mp:12,cd:5,cast:.34,at:.3,dmg:40,len:9,w:2.4,clip:'1H_Melee_Attack_Stab'},   /* 12-16 晚 測試回饋「疾步斬沒有好處」→ 製作人選突進斬：衝到目標面前停下，第一刀必暴擊、打斷預備動作 */
 quake:{name:'震地踏',col:0xc79a5a,mp:20,cd:9,cast:.6,at:.34,dmg:46,r:5.6,clip:'Jump_Full_Short',span:1.0},
 flurry:{name:'連斬',col:0xe88a6a,mp:12,cd:6,cast:.68,at:.1,dmg:12,n:4,gap:.14,range:3.6,arc:1.15},
 pierce:{name:'穿刺',col:0xd9a45f,mp:8,cd:4,cast:.46,at:.22,dmg:32,len:6.2,w:1.9,lunge:2.6,clip:'1H_Melee_Attack_Stab'},
 kick:{name:'破勢踢',col:0xc9b072,mp:6,cd:6,cast:.46,at:.2,dmg:8,range:2.9,arc:1.0,clip:'Unarmed_Melee_Attack_Kick'}};
const SK_KEYS=['cleave','dash','quake','flurry','pierce','kick','judge','reap'];
// 12-15 製作人新增兩招（數值照 Claude 12-15 提案表，製作人核可）：動作暫用現有段落（審判之劍＝躍斬 MH_JUMP、收割揮擊＝迴旋斬 MH_SPIN），Astra T31 切完整原片後換；
//   特效先用現有零件拼（光柱、金環、裂地、新月刃光），T29 特效工作台第二階段做正式版（天上落下的金色光劍＋落地光柱、大範圍新月刃光）
//   遊戲本體 js/core.js 的 SKILLS 還沒加（不在 map/ 推送範圍），地圖接回本體時照這裡的數值補：judge 稀有天賦球（菁英掉落）、reap 一般天賦球
Object.assign(SK,{
 judge:{name:'審判之劍',glyph:'審',col:0xf2d36b,mp:18,cd:10,cast:1.0,at:.45,dmg:60,leap:6,r:3.5,clip:'MH_JUDGE',fb:'Jump_Full_Short',req:{str:22,end:14},rare:1},
 reap:{name:'收割揮擊',glyph:'割',col:0xbfe0ea,mp:14,cd:7,cast:.9,at:.35,dmg:38,range:4,arc:2.356,clip:'MH_REAP',fb:'1H_Melee_Attack_Slice_Horizontal',req:{str:16,agi:10}}});
// 技能圖示合成一張（ui/skills.png，15 格；網頁成品檔案數有上限）
// 12-21 製作人核准的 12 張新圖示接在後面（第 16～27 格）。弓四招、冰槍、雷擊、烈焰斬、雷光突刺、守護之光還不是遊戲裡的技能（SK 沒有），先佔格不顯示；代號等技能做好時沿用
const SK_ICONS=['cleave','dash','quake','flurry','pierce','kick','wall','blade','fire','heal','warcry','blink','missile','judge','reap',
 'bowQuick','bowCharge','bowPierce','bowRain','iceSpear','thunder','enFire','enIce','flameSlash','thunderThrust','guardLight','thousand_cranes'],SKICON=k=>(SK_ICONS.indexOf(k)/(SK_ICONS.length-1)*100).toFixed(3);
// 沒有圖示的技能先用「字＋技能顏色」頂著；圖示進 ui/skills.png 後加進 SK_ICONS 就自動換（審判之劍、收割揮擊已於 12-15 補上）
const skIc=k=>SK_ICONS.indexOf(k)>=0?`<s class="ic" style="background-position:${SKICON(k)}% 0"></s>`:`<s class="ic" style="background:radial-gradient(circle at 35% 28%,rgba(255,255,255,.55),transparent 55%),#${SK[k].col.toString(16).padStart(6,'0')};display:flex;align-items:center;justify-content:center;font:900 22px serif;color:#3a2a10;text-decoration:none;text-shadow:0 1px 0 rgba(255,255,255,.5)">${SK[k].glyph||''}</s>`;const GCD=1;
// 記下起手時的冷卻總長。升級或配點只影響下一次施放。
const castCooldown=Object.create(null);
CB.skCd={};CB.cast=null;
// 出招後的一秒間隔：每把武器各自倒數，換到另一把出招不會蓋掉原本那把剩下的。CB.gcd 是手上這把還剩多少（設成 0 就全部清掉）
CB.gcdOf={};Object.defineProperty(CB,'gcd',{configurable:true,enumerable:true,get:()=>CB.gcdOf[handKind()]||0,set(v){if(v>0)CB.gcdOf[handKind()]=v;else CB.gcdOf={}}});
// 12-13 製作人決定：學會後再用「相同的天賦球」升段（第 2、3 段），畫面和數值一起升（基礎技能等級到就會，第 1 顆同名球升到第 2 段）
//   數值提案（可再調）：傷害／治療 ×1.15、×1.30；鐵壁減傷 70→75→80%、時間 4→4.5→5 秒；戰吼 ×1.25→1.30→1.35、8→9→10 秒；影步必暴擊 3→3.5→4 秒；第 3 段冷卻 ×0.9。範圍、時間點不變
CB.skTier={};const tierOf=id=>SK[id]?.noTier?1:CB.skTier[id]||1;   /* noTier：〈千羽迴信〉不能升階 */
function tiered(S,T){if(T<=1)return S;const k=T===2?.15:.30,o=Object.assign({},S);if(o.dmg)o.dmg=o.dmg*(1+k);if(o.heal)o.heal=Math.round(o.heal*(1+k));
 if(S===SK.wall){o.cut=S.cut+.05*(T-1);o.dur=S.dur+.5*(T-1)}if(S===SK.warcry){o.mul=S.mul+.05*(T-1);o.dur=S.dur+(T-1)}if(S===SK.blink)o.dur=S.dur+.5*(T-1);if(T>=3)o.cd=S.cd*.9;return o}
// 共用特效：碎石（一個 InstancedMesh）、塵土（貼圖看板）、地面裂痕（貼地條帶）、新月刀光
const ROCKN=72;const rockM=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.11,0),new THREE.MeshLambertMaterial({color:0x8a7f70}),ROCKN);rockM.frustumCulled=false;rockM.castShadow=true;scene.add(rockM);
const ROCK=[];for(let i=0;i<ROCKN;i++)ROCK.push({l:0,p:new THREE.Vector3(),v:new THREE.Vector3(),r:new THREE.Euler(),w:new THREE.Vector3(),s:1});const _m4=new THREE.Matrix4(),_q=new THREE.Quaternion(),_s=new THREE.Vector3();
function rocks(x,y,n,spd,up,spread=.3){let k=0;const g=gridH(x,y);for(const r of ROCK){if(r.l>0)continue;r.l=1.2+Math.random()*.6;const a=Math.random()*6.283;r.p.copy(E(x+Math.sin(a)*spread*Math.random(),y+Math.cos(a)*spread*Math.random(),g+.05));
  r.v.set(Math.sin(a)*spd*(.3+Math.random()),up*(.6+Math.random()*.6),Math.cos(a)*spd*(.3+Math.random()));r.w.set(Math.random()*12,Math.random()*12,Math.random()*12);r.s=.6+Math.random()*1.1;r.g=g;if(++k>=n)break}}
function stepRocks(dt){let i=0;for(const r of ROCK){if(r.l>0){r.l-=dt;r.v.y-=14*dt;r.p.addScaledVector(r.v,dt);const gy=gridH(r.p.x+600,550-r.p.z);if(r.p.y<gy+.04){r.p.y=gy+.04;r.v.y*=-.3;r.v.x*=.6;r.v.z*=.6}r.r.x+=r.w.x*dt;r.r.y+=r.w.y*dt}
  const sc=r.l>0?r.s*Math.min(1,r.l*2.5):0;_q.setFromEuler(r.r);_s.set(sc,sc,sc);_m4.compose(r.p,_q,_s);rockM.setMatrixAt(i++,_m4)}rockM.instanceMatrix.needsUpdate=true}
const dustTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');const r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'rgba(255,255,255,.9)');r.addColorStop(.5,'rgba(255,255,255,.35)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
const DUST=[];for(let i=0;i<40;i++){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:dustTex,transparent:true,depthWrite:false,color:0xb8a888}));s.visible=false;s.renderOrder=4;scene.add(s);DUST.push({s,t:1,L:1,v:new THREE.Vector3(),r0:.5,r1:2,o:.6})}
function dust(p,n,r0,r1,L,col=0xb8a888,spd=1.5,o=.55){for(let k=0;k<n;k++){const d=DUST.find(q=>q.t>=q.L)||DUST[k%DUST.length];d.t=0;d.L=L*(.8+Math.random()*.4);d.r0=r0;d.r1=r1*(.8+Math.random()*.4);d.o=o;d.s.material.color.setHex(col);
  d.s.position.copy(p).add(new THREE.Vector3((Math.random()-.5)*.6,Math.random()*.3,(Math.random()-.5)*.6));const a=Math.random()*6.283;d.v.set(Math.sin(a)*spd,.4+Math.random()*.6,Math.cos(a)*spd);d.s.visible=true;d.s.material.rotation=Math.random()*6}}
function stepDust(dt){for(const d of DUST){if(d.t>=d.L){d.s.visible=false;continue}d.t+=dt;const u=d.t/d.L;d.s.position.addScaledVector(d.v,dt);d.v.multiplyScalar(Math.exp(-dt*2.5));d.s.scale.setScalar(d.r0+(d.r1-d.r0)*(1-(1-u)*(1-u)));d.s.material.opacity=d.o*(1-u)*(1-u*.3)}}
// 地面裂痕：沿直線（重斬）或放射（震地踏）的貼地條帶，亮橘色的縫慢慢暗下去
const crackTex=(()=>{const c=document.createElement('canvas');c.width=64;c.height=512;const g=c.getContext('2d');g.clearRect(0,0,64,512);
 for(let pass=0;pass<2;pass++){g.strokeStyle=pass?'rgba(255,255,255,1)':'rgba(255,255,255,.35)';g.lineWidth=pass?2.2:7;g.lineCap='round';g.beginPath();let x=32;g.moveTo(x,512);for(let y=512;y>0;y-=16){x=CL(x+(Math.random()-.5)*14,10,54);g.lineTo(x,y)}g.stroke();
  for(let b=0;b<9;b++){let bx=32+(Math.random()-.5)*16,by=Math.random()*480+16;g.beginPath();g.moveTo(bx,by);for(let s=0;s<4;s++){bx+=(Math.random()<.5?-1:1)*(4+Math.random()*7);by-=6+Math.random()*10;g.lineTo(bx,by)}g.stroke()}}
 const t=new THREE.CanvasTexture(c);return t})();
const CRACKS=[];
function crack(x0,y0,dir,len,wid,col,life=1.1){const seg=Math.max(2,Math.ceil(len/.5)),P=[],U=[],I=[];const fx=Math.sin(dir),fy=Math.cos(dir),rx=Math.cos(dir),ry=-Math.sin(dir);
 for(let i=0;i<=seg;i++){const s=i/seg*len;for(const side of[-1,1]){const X=x0+fx*s+rx*side*wid/2,Y=y0+fy*s+ry*side*wid/2,v=E(X,Y,gridH(X,Y)+.06);P.push(v.x,v.y,v.z);U.push(side<0?0:1,i/seg)}}
 for(let i=0;i<seg;i++){const a=i*2,b=a+1,c=a+2,d=a+3;I.push(a,c,b,b,c,d)}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(U,2));g.setIndex(I);
 const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-6,uniforms:{map:{value:crackTex},uC:{value:new THREE.Color(col)},uP:{value:0},uG:{value:1},uF:{value:0}},
  vertexShader:'varying vec2 vu;void main(){vu=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform sampler2D map;uniform vec3 uC;uniform float uP,uG,uF;varying vec2 vu;void main(){if(vu.y>uP)discard;float a=texture2D(map,vu).r;vec3 dark=vec3(.12,.09,.07);vec3 c=mix(dark,uC*2.2,uG*a);gl_FragColor=vec4(c,a*(.55+.45*uG)*(1.-uF));}'});
 const mesh=new THREE.Mesh(g,m);mesh.renderOrder=3;mesh.frustumCulled=false;scene.add(mesh);CRACKS.push({mesh,t:0,L:life,grow:.16});}
function stepCracks(dt){for(let i=CRACKS.length-1;i>=0;i--){const c=CRACKS[i];c.t+=dt;const U=c.mesh.material.uniforms;U.uP.value=Math.min(1,c.t/c.grow);U.uG.value=Math.max(0,1-c.t/.6);U.uF.value=CL((c.t-c.L)/1.2,0,1);
  if(c.t>c.L+1.2){scene.remove(c.mesh);c.mesh.geometry.dispose();c.mesh.material.dispose();CRACKS.splice(i,1)}}}
// 新月刀光（連斬、反擊、重擊）：薄弧面，往外擴、淡出
const crescMk=(r0,span)=>{const P=[],U=[],I=[],seg=24;for(let i=0;i<=seg;i++){const a=(-.5+i/seg)*Math.PI*span;for(const r of[r0,1]){P.push(Math.sin(a)*r,0,Math.cos(a)*r);U.push(i/seg,r>.9?1:0)}}
 for(let i=0;i<seg;i++){const a=i*2,b=a+1,c=a+2,d=a+3;I.push(a,c,b,b,c,d)}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(U,2));g.setIndex(I);return g};const crescG=crescMk(.55,.9),crescThin=crescMk(.84,.75);
const CRES=[];for(let i=0;i<8;i++){const m=new THREE.Mesh(crescG,new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,uniforms:{uC:{value:new THREE.Color()},uO:{value:0}},
 vertexShader:'varying vec2 vu;void main(){vu=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'uniform vec3 uC;uniform float uO;varying vec2 vu;void main(){float e=sin(vu.x*3.14159);float a=pow(vu.y,2.)*e*uO;gl_FragColor=vec4(uC,a);}'}));m.visible=false;m.renderOrder=6;scene.add(m);CRES.push({m,t:1,L:.2})}
function cresc(x,y,h,dir,roll,r,col,L=.18,o=1,thin){const c=CRES.find(q=>q.t>=q.L)||CRES[0];c.t=0;c.L=L;c.r=r;c.o=o;c.m.geometry=thin?crescThin:crescG;c.m.position.copy(E(x,y,h));c.m.rotation.set(0,Math.PI-dir,0);c.m.rotateZ(roll);c.m.material.uniforms.uC.value.setHex(col);c.m.visible=true}
function stepCresc(dt){for(const c of CRES){if(c.t>=c.L){c.m.visible=false;continue}c.t+=dt;const u=c.t/c.L;c.m.scale.setScalar(c.r*(.75+.35*u));c.m.material.uniforms.uO.value=(c.o??1)*(1-u)*(u<.15?u/.15:1)}}
// 畫面閃光（第三段）
const scrFlash=document.createElement('div');scrFlash.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;background:radial-gradient(circle,rgba(255,240,210,.55),rgba(255,220,160,.15) 60%,transparent)';document.body.appendChild(scrFlash);let scrT=0;
function screenFlash(k){scrT=Math.max(scrT,k)}
const LATER=[];function later(t,f){LATER.push([t,f])}
function stepFx2(dt){for(let i=LATER.length-1;i>=0;i--){LATER[i][0]-=dt;if(LATER[i][0]<=0){const f=LATER[i][1];LATER.splice(i,1);f()}}stepRocks(dt);stepDust(dt);stepCracks(dt);stepCresc(dt);scrT=Math.max(0,scrT-dt*4);scrFlash.style.opacity=scrT}
// 範圍判定（遊戲 inLane／圓）
function inLane(m,x,y,dir,len,w){const dx=m.X-x,dy=m.Y-y,fx=Math.sin(dir),fy=Math.cos(dir),al=dx*fx+dy*fy,sd=Math.abs(-dx*fy+dy*fx),b=bodyR(m);return al>-b&&al<len+b&&sd<w/2+b}
// 放技能
// T35：出招時決定版本，模組尚未載入或載入失敗時整招沿用舊版。
let contactFX=null,skillFX=null,fxCast=null,fxSeed=0;
// 0.17 特效入口。數值端只在附魔狀態改變時呼叫。缺魔與手動解除同樣傳 null。
let enchantDemo=null;
const enchantPending=new Map();
function enchantOwner(avatar){return avatar===CB||avatar===hero?null:avatar}
function setEnchantFX(avatar,element){
 if(arguments.length===1){element=avatar;avatar=CB}
 if(avatar!==null&&typeof avatar!=='object')return;
 if(element!==null&&element!=='fire'&&element!=='ice')return;
 const id=enchantOwner(avatar);
 if(contactFX)return contactFX.setEnchant(id,element);
 if(!OLD_FX){if(element)enchantPending.set(id,element);else enchantPending.delete(id)}
}
// claude-enchant 由 presence 變化派送。只消費已解析的角色，不再送網路訊息。
window.addEventListener('rc:enchant-remote',e=>{
 const r=e.detail?.remote;
 if(r?.g&&r!==CB&&r!==hero)setEnchantFX(r,e.detail.element);
});
function removeEnchantFX(avatar){
 const id=enchantOwner(avatar);
 enchantPending.delete(id);
 contactFX?.removeEnchant(id);
}
// 僅供已確認的命中事件，絕不從遠端揮刀推算命中或傷害。
function hitEnchantFX(avatar,m,point,heavy=false){
 contactFX?.enchantHit(enchantOwner(avatar),m,point,heavy);
}
if(!OLD_FX){
 Promise.all([import('./dev/render/fx.mjs'),fetch('./dev/fx/presets.json?v=4171e8ccae').then(r=>{if(DAYNIGHT)RC_DATE=[r.headers.get('date'),Date.now()];return r.json()})])
 .then(([mod,defs])=>{
  for(const id of ['cleave','quake','judge','reap'])if(!defs[id])throw Error('缺少特效 '+id);
  contactFX=mod.createContact?.(THREE,scene,QN==='low');
  for(const [id,value] of enchantPending)contactFX?.setEnchant(id,value);
  enchantPending.clear();
  if(location.hostname==='preview.realmclimb.pages.dev'&&new URLSearchParams(location.search).get('enchant')==='demo'){
   import('./dev/render/enchant_demo.mjs').then(m=>{enchantDemo=m.preview(setEnchantFX)}).catch(e=>console.warn('附魔試映載入失敗',e));
  }
  skillFX=mod.createFX(THREE,scene,mod.combatPresets(defs,SK),{low:QN==='low',height:(x,z)=>gridH(x+600,550-z),
   // 只取 discMesh 的鋪面，不把橋、牆或其他碰撞體當作石板。
   paving:(x,z)=>{for(const q of PLAZA)if((x+600-q.x)**2+(550-z-q.y)**2<q.r*q.r)return .06;return 0}
  });
 }).catch(e=>console.warn('技能特效改用舊版',e));
}
function startSkillFX(c){
 const normal=!!c.A;
 if(!skillFX||(!normal&&!skillFX.supports(c.id)))return;
 fxCast=c;c.fx=skillFX;c.fxX=P.X;c.fxY=P.Y;c.fxRoot=heroRoot;
 skillFX.quality(QN==='low');
 if(normal)skillFX.start(c.A===M1H.heavy?'heavy':'light',c.dur,c.strike,1,CCH?.api?.S?.sex,++fxSeed);
 else skillFX.start(c.id,c.S.cast,c.S.at,c.T,CCH?.api?.S?.sex,++fxSeed);
}
function stepSkillFX(gdt){
 const c=fxCast;
 if(!c){
  if(skillFX?.active)skillFX.update(gdt,0,0,hero.position,hero.rotation.y,null);
  return
 }
 // 單格位移超過最遠躍斬或換身體時，移除原位置的殘影。
 if(heroRoot!==c.fxRoot||Math.hypot(P.X-c.fxX,P.Y-c.fxY)>SK.judge.leap+.1){
  skillFX.reset();c.fx=null;fxCast=null;return
 }
 c.fxX=P.X;c.fxY=P.Y;
 const normal=!!c.A;
 if(CB.dead||((normal?CB.atk:CB.cast)!==c&&c.t<(normal?c.dur:c.S.cast)))skillFX.cancel();
 const blade=normal||c.id==='cleave'||c.id==='reap'||c.id==='flurry'||c.id==='pierce'||c.id==='dash';
 const visual=CB.weaponFX||CB.sword;
 if(blade&&visual&&c.t<(normal?c.dur:c.S.cast))visual.updateWorldMatrix(true,false);
 skillFX.update(gdt,c.t,heroActs[heroCur]?.time||0,hero.position,hero.rotation.y,visual,c.hitN);
 if(!skillFX.active)fxCast=null;
}
/* 12-16 製作人：「技能框不要預設所有技能都掛好」→ 技能照等級學會（MMORPG 慣例），未學會的格子顯示鎖與解鎖等級，升級時提示學會新技能 */
const SK_UNLOCK={cleave:1,dash:2,quake:3,flurry:4,pierce:5,kick:6,judge:7,reap:8,wall:3,heal:4,blade:5,fire:6,warcry:7,blink:8,missile:9,thousand_cranes:1};   /* thousand_cranes〈千羽迴信〉：不限等級，只認專屬天賦球（v2Learn） */
const skLocked=id=>!GROW.sk.includes(id);const skLvOk=id=>(GROW.lv||1)>=(SK_UNLOCK[id]||1);
// 突進斬目標：鎖定中的怪優先；否則面前 66° 內最近的一隻
function dashTarget(maxD){if(lockOk(CB.lock))return Math.hypot(CB.lock.X-P.X,CB.lock.Y-P.Y)-bodyR(CB.lock)<=maxD?CB.lock:null;let best=null,bs=1e9;for(const m of cbEnemies()){const dx=m.X-P.X,dy=m.Y-P.Y,d=Math.hypot(dx,dy)-bodyR(m);if(d>maxD)continue;if(Math.abs(ang(Math.atan2(dx,dy)-P.head))>1.15)continue;if(d<bs){bs=d;best=m}}return best}
// 突進以實際走過的路段判命中。鎖定只決定方向與暴擊，不能隔牆或追打已離開的目標。
function dashHitTest(c,m,len){
 const dx=m.X-c.x0,dy=m.Y-c.y0,fx=Math.sin(c.dir),fy=Math.cos(c.dir),along=dx*fx+dy*fy
 // 正面貼到大型獸的鼻尖時，中心可能仍在一般圓形判定外。
 if(!inLane(m,c.x0,c.y0,c.dir,len+1.2,c.S.w)&&
    !(m===c.tg&&along>=len&&tgSurf(m,Math.hypot(m.X-P.X,m.Y-P.Y))<=1.2))return false
 const t=CL(along,0,len),x=c.x0+t*fx,y=c.y0+t*fy
 const steps=Math.ceil(Math.hypot(m.X-x,m.Y-y)/.2)
 for(let j=1;j<steps;j++){
  const u=j/steps
  if(blocked(L(x,m.X,u),L(y,m.Y,u),L(P.y,m.y,u),true))return false
 }
 return true
}
function trySkill(id){const S=SK[id];if(S&&skLocked(id)){dmgNum(headPos(),skLvOk(id)?'尚未學會（'+skillOpenHint()+'）':'Lv.'+SK_UNLOCK[id]+' 才能學','warn');return false}if(!S||!canAct()||CB.cast)return false;
 const lack=WS?.lacks(id,nextKind());if(lack){dmgNum(headPos(),lack,'warn');return false}
 if((CB.skCd[id]||0)>0){dmgNum(headPos(),'冷卻中','warn');return false}if(CB.gcdOf[nextKind()]>0)return false;if(CB.mp<S.mp){dmgNum(headPos(),'魔力不足','warn');return false}
 if(waitBlade(id))return true;
 CB.atk=null;CB.dodge=null;CB.charge=null;CB.guard=false;CB.queued=null;CB.visYaw=0;CB.hop=0;const TT=tierOf(id);let S2=tiered(S,TT);{const k=SPELLS_ID.has(id)?(D.castMul||1):1/(D.atkSpeed||1);if(Math.abs(k-1)>1e-6){S2=Object.assign({},S2,{cast:S2.cast*k,at:S2.at*k});if(S2.gap)S2.gap*=k}}   /* 出手時間：法術 ×castMul、其餘 ÷atkSpeed（同 game.js fireSkill） */
 P.head=aimAt(S.len||S.range||5.5);CB.mp-=S.mp;CB.skCd[id]=castCooldown[id]=GROW.core?GROW.core.cooldown(S2,D.cooldownCut):S2.cd;   /* 成長模組還沒載好或載入失敗時照技能原冷卻，技能不會整個失效 */CB.gcdOf[handKind()]=GCD;   /* 12-23 製作人：不同武器之間沒有共用冷卻。出招後的一秒間隔只算在出招那把，換手就能接另一把的技能 */CB.engagedT=6;
 CB.cast={id,S:S2,T:TT,t:0,x0:P.X,y0:P.Y,dir:P.head,hitN:0,done:false};if(id==='dash'){const tg=dashTarget(S.len+1);CB.cast.tg=tg;CB.cast.L=tg?CL(Math.hypot(tg.X-P.X,tg.Y-P.Y)-bodyR(tg)-.85,0,S.len):3;if(tg)CB.cast.dir=P.head=Math.atan2(tg.X-P.X,tg.Y-P.Y)}startSkillFX(CB.cast);showMove(S.name);
 if(SV2&&S.senba)SV2.openLetter(THREE,heroActs,heroMix);
 {const ck=heroActs[S.clip]?S.clip:S.fb;if(ck)hHold(ck,0,.06)}   /* Codex：沒有 Meshy 片段的身體（?oldmh、舊測試身體、載入失敗）改用備援動作 */if(id==='dash'){CB.dodgeI=Math.max(CB.dodgeI,S.at+.05)}
 if(id==='quake')sfx('swingH',.6);
 if(id==='judge'){const ct=CB.target,ok=ct&&ct.cb&&ct.cb.st!=='dead'&&(lockOk(CB.lock)&&ct===CB.lock||Math.hypot(ct.X-P.X,ct.Y-P.Y)<=S.leap+4),tg=ok?ct:nearest(S.leap+4);   /* Codex：舊目標走遠了就不用，重新找 10 m 內最近的 */let L=S.leap;if(tg){const d=tgSurf(tg,Math.hypot(tg.X-P.X,tg.Y-P.Y));L=CL(d-.3,1.2,S.leap);P.head=CB.cast.dir=Math.atan2(tg.X-P.X,tg.Y-P.Y);CB.target=tg}CB.cast.L=L;CB.cast.mv=0;sfx('swingH',.7)}
 if(id==='reap')sfx('swingH',.8);return true}
function stepCast(dt){const c=CB.cast,S=c.S,id=c.id;c.t+=dt;const t=c.t,T=c.T;const col=S.col;
 if(t>=S.at&&!c.sent&&id!=='blink'){c.sent=true;window.__mobSync?.skill(id,P.X,P.Y,P.head,c.x0,c.y0)}
 if(SK_B.indexOf(id)>=0){castB(c,dt);
  if(id==='blink'&&c.done&&!c.sent){c.sent=true;window.__mobSync?.skill(id,P.X,P.Y,P.head,c.x0,c.y0)}
  if(t>=S.cast){CB.cast=null;CB.trailOn=false;CB.hop=0;afterAction()}return{lock:id!=='wall'&&id!=='warcry',anim:true}}
 const pose=(clip,hit)=>{const imp=HCLIP[clip]||hit;const cd=heroActs[clip]?heroActs[clip].getClip().duration:S.cast;hHold(clip,t<=hit?t/hit*imp:imp+Math.min(1,(t-hit)/(S.cast-hit))*(cd-imp)*.8)};
 if(id==='cleave'){pose(S.clip,S.at);if(t<S.at*.7&&CB.target)P.head+=CL(ang(Math.atan2(CB.target.X-P.X,CB.target.Y-P.Y)-P.head),-dt*6,dt*6);
  if(!c.done&&t>=S.at){c.done=true;const x=P.X+Math.sin(P.head)*.9,y=P.Y+Math.cos(P.head)*.9;if(!c.fx){crack(x,y,P.head,S.len,T>=2?1.5:1.0,T>=2?col:0xffb070,1.2);const hd=P.head;
   for(let i=0;i<=8;i++){const s=i/8*S.len;const X=x+Math.sin(hd)*s,Y=y+Math.cos(hd)*s;later(i/8*.16,()=>{rocks(X,Y,T>=3?5:T>=2?3:2,2.2,5+3*(1-i/8),.4);dust(E(X,Y,gridH(X,Y)+.2),1,.5,1.8+T*.3,.9);if(T>=2&&i%2===0)burst(E(X,Y,gridH(X,Y)+.15),4,col,3,.3,2)})}
   if(T>=3){ringFx(E(x,y,gridH(x,y)+.1),3,col,true);screenFlash(.5)}}
   let any=0;for(const m of cbEnemies())if(inLane(m,x-Math.sin(P.head)*.9,y-Math.cos(P.head)*.9,P.head,S.len,S.w)){skillHit(m,S.dmg,{fx:c.fx,strong:1,G:FEEL.heavy});any=1}if(!any&&c.fx)c.fx.miss();
   CB.shake=Math.max(CB.shake,.5*.12);if(any)CB.hs=Math.max(CB.hs,.1);sfx('slam',.55)}}
 else if(id==='dash'){pose(S.clip,S.at*.35);if(!c.ws){c.ws=1;rca('dashWhoosh')||sfx('swingH',1)}   /* 12-17 製作人選的破風聲：起步就響 */
 const u0=Math.min(1,(t-dt)/S.at),u1=Math.min(1,t/S.at),e=u=>u<.5?2*u*u:1-2*(1-u)*(1-u),s=(e(u1)-e(u0))*(c.L??S.len*.94);
  if(s>0){const ox=P.X,oy=P.Y;tryMoveSwept(P.X+Math.sin(c.dir)*s,P.Y+Math.cos(c.dir)*s);
   if(!c.fx&&T>=1){const p=hero.position.clone().add(new THREE.Vector3(0,.9,0));burst(p,T>=3?6:3,T>=2?col:0xe8f0ff,2,.3,.2)}
   if(!c.fx&&Math.random()<.6)dust(E(P.X,P.Y,gridH(P.X,P.Y)+.15),1,.3,1.2,.5,0xc8b898,1)}
  CB.trailOn=t<S.at+.04;
  if(!c.done&&t>=S.at){c.done=true;const x0=c.x0,y0=c.y0,len=Math.hypot(P.X-x0,P.Y-y0);let any=0;for(const m of cbEnemies())if(dashHitTest(c,m,len)){any=1;skillHit(m,S.dmg,{fx:c.fx,strong:1,G:FEEL.heavy,ownSound:true,critSure:m===c.tg});
     if(!c.fx)cresc(m.X,m.Y,gridH(m.X,m.Y)+.7,c.dir+Math.PI/2,.35,1.6,T>=2?col:0xffffff,.22)}
   if(!c.fx)crack(x0,y0,c.dir,Math.hypot(P.X-x0,P.Y-y0),.25,T>=2?col:0xffffff,.5);if(any)rca('dashHit')||sfx('hitH',.9)}}   /* 砍中才有斬擊聲（兩版隨機） */
 else if(id==='quake'){const span=S.span,cd=heroActs[S.clip]?heroActs[S.clip].getClip().duration:1;const land=.62*cd*span;hHold(S.clip,t<=S.at?t/S.at*land:land+Math.min(1,(t-S.at)/(S.cast-S.at))*(cd*span-land));
  CB.hop=t<S.at?.55*Math.sin(Math.PI*t/S.at):0;
  if(!c.done&&t>=S.at){c.done=true;if(!c.fx){const g=E(P.X,P.Y,gridH(P.X,P.Y)+.08);ringFx(g,3,T>=2?col:0xe8dcc8,true);if(T>=2){setTimeout(()=>ringFx(g.clone(),3,0xfff0c0,true),60)}
   for(let k=0;k<(T>=2?7:5);k++){const a=k/(T>=2?7:5)*6.283+Math.random()*.4;crack(P.X+Math.sin(a)*.4,P.Y+Math.cos(a)*.4,a,S.r*(.55+Math.random()*.35),.55,T>=2?col:0xffb070,1)}
   rocks(P.X,P.Y,T>=3?40:T>=2?28:18,5.5,4.5,1.2);for(let k=0;k<(T>=2?12:8);k++){const a=k/(T>=2?12:8)*6.283;const X=P.X+Math.sin(a)*2.2,Y=P.Y+Math.cos(a)*2.2;dust(E(X,Y,gridH(X,Y)+.2),1,.6,2.4,1.1,0xb8a888,3)}
   if(T>=3){screenFlash(.6);burst(hero.position.clone().add(new THREE.Vector3(0,.3,0)),30,col,9,.5,2)}}
   let any=0;for(const m of cbEnemies())if(Math.hypot(m.X-P.X,m.Y-P.Y)<S.r+bodyR(m)){skillHit(m,S.dmg,{fx:c.fx,strong:1,G:FEEL.brk,up:1});any=1}if(!any&&c.fx)c.fx.miss();
   CB.shake=Math.max(CB.shake,.6*.12);CB.hs=Math.max(CB.hs,any?.12:.06);sfx('slam',.8)}}
 else if(id==='flurry'){const k=Math.min(S.n-1,Math.floor(Math.max(0,t-S.at+S.gap*.5)/S.gap));const clip=k%2?'1H_Melee_Attack_Slice_Horizontal':'1H_Melee_Attack_Slice_Diagonal';
  const tk=t-(S.at+k*S.gap),seg=S.gap;const imp=HCLIP[clip];hHold(clip,CL(imp+tk/seg*.12*(k===S.n-1?1:.8),0,1),.03);CB.trailOn=true;
  while(c.hitN<S.n&&t>=S.at+c.hitN*S.gap){const i=c.hitN++,last=i===S.n-1;let any=0;
   for(const m of cbEnemies()){const dx=m.X-P.X,dy=m.Y-P.Y,d=Math.hypot(dx,dy),b=bodyR(m);if(d<=S.range+b&&(d<=1+b||Math.abs(ang(P.head-Math.atan2(dx,dy)))<=S.arc)){skillHit(m,S.dmg*(last?1.6:1),{fx:c.fx,strong:last,G:last?FEEL.heavy:FEEL.light});any=1}}
   if(!c.fx){const fx=Math.sin(P.head),fy=Math.cos(P.head);cresc(P.X+fx*.6,P.Y+fy*.6,P.y+1.0,P.head,(i%2?-1:1)*(.4+.2*i),last?2.6:2.0,T>=2?col:0xf0f4ff,last?.24:.16);
   if(T>=3&&last){ringFx(E(P.X+fx*1.6,P.Y+fy*1.6,P.y+1),3,col)}}sfx(last?'swingH':'swing',1)}}
 else if(id==='pierce'){pose(S.clip,S.at);if(t<S.at){const u0=Math.max(0,(t-dt)/S.at),u1=Math.min(1,t/S.at),e=u=>1-(1-u)*(1-u);tryMoveSwept(P.X+Math.sin(c.dir)*(e(u1)-e(u0))*S.lunge,P.Y+Math.cos(c.dir)*(e(u1)-e(u0))*S.lunge)}
  if(!c.done&&t>=S.at){c.done=true;const x=P.X,y=P.Y;let any=0;for(const m of cbEnemies())if(inLane(m,x,y,c.dir,S.len,S.w)){skillHit(m,S.dmg,{fx:c.fx,strong:1,G:FEEL.heavy});any=1}
   if(!c.fx)spear(x,y,P.y+1.0,c.dir,S.len,T>=2?col:0xf4f0e8,T);if(any)CB.hs=Math.max(CB.hs,.06);CB.shake=Math.max(CB.shake,.3*.12);sfx('swingH',1)}}
 else if(id==='kick'){pose(S.clip,S.at);if(!c.done&&t>=S.at){c.done=true;let any=0;for(const m of cbEnemies()){const dx=m.X-P.X,dy=m.Y-P.Y,d=Math.hypot(dx,dy),b=bodyR(m);if(d<=S.range+b&&(d<=1+b||Math.abs(ang(P.head-Math.atan2(dx,dy)))<=S.arc)){skillHit(m,S.dmg,{fx:c.fx,kick:1,G:FEEL.brk});any=1}}
   if(!c.fx){const fx=Math.sin(P.head),fy=Math.cos(P.head);dust(E(P.X+fx*1.2,P.Y+fy*1.2,P.y+.6),T>=2?4:2,.3,1.3,.5,0xe8e0d0,2,.5);}if(any)CB.hs=Math.max(CB.hs,.07);if(!any)sfx('dodge',1)}}
 else if(id==='judge'){pose(heroActs[S.clip]?S.clip:S.fb,S.at);
  if(t<S.at){const e=u=>u*u*(3-2*u),u0=Math.max(0,(t-dt)/S.at),u1=Math.min(1,t/S.at),st=(e(u1)-e(u0))*c.L;if(st>0)tryMoveSwept(P.X+Math.sin(c.dir)*st,P.Y+Math.cos(c.dir)*st);CB.trailOn=t>S.at*.55}
  else CB.trailOn=t<S.at+.08;
  if(!c.done&&t>=S.at){c.done=true;if(!c.fx){const g=gridH(P.X,P.Y),gc=T>=2?col:0xffe6a0;pillar(P.X,P.Y,g,gc,T);ringFx(E(P.X,P.Y,g+.08),3,gc,true);if(T>=2)setTimeout(()=>ringFx(E(P.X,P.Y,g+.1),3,0xfff4d0,true),70);
   for(let k=0;k<6;k++){const a=k/6*6.283+Math.random()*.5;crack(P.X+Math.sin(a)*.3,P.Y+Math.cos(a)*.3,a,S.r*(.6+Math.random()*.4),.5,gc,1)}
   rocks(P.X,P.Y,T>=3?30:20,4.5,4,1);burst(E(P.X,P.Y,g+.6),T>=2?26:16,gc,7,.4,1.5);flash(E(P.X,P.Y,g+1.2),2.2,0xfff0c0,.22);if(T>=3)screenFlash(.55);}
   let any=0;for(const m of cbEnemies())if(Math.hypot(m.X-P.X,m.Y-P.Y)<S.r+bodyR(m)){skillHit(m,S.dmg,{fx:c.fx,strong:1,G:FEEL.brk,up:1});any=1}if(!any&&c.fx)c.fx.miss();
   CB.shake=Math.max(CB.shake,.7*.12);CB.hs=Math.max(CB.hs,any?.12:.06);sfx('slam',.8)}}
 else if(id==='reap'){pose(heroActs[S.clip]?S.clip:S.fb,S.at);CB.trailOn=t>S.at*.5&&t<S.at+.12;
  if(!c.done&&t>=S.at){c.done=true;let any=0;for(const m of cbEnemies()){const dx=m.X-P.X,dy=m.Y-P.Y,d=Math.hypot(dx,dy),b=bodyR(m);if(d<=S.range+b&&(d<=1+b||Math.abs(ang(P.head-Math.atan2(dx,dy)))<=S.arc)){skillHit(m,S.dmg,{fx:c.fx,strong:1,kick:1,G:FEEL.heavy});any=1}}if(!any&&c.fx)c.fx.miss();
   if(!c.fx){const rc=T>=2?col:0xf2f8ff;for(let k=0;k<3;k++)later(k*.035,()=>cresc(P.X,P.Y,P.y+.95-k*.12,P.head+(k-1)*.9,.15,4.2-k*.4,rc,.26));
   if(T>=3)ringFx(E(P.X,P.Y,P.y+.95),3,col);for(let k=0;k<8;k++){const a=P.head+(k/7-.5)*S.arc*2,X=P.X+Math.sin(a)*2.6,Y=P.Y+Math.cos(a)*2.6;dust(E(X,Y,gridH(X,Y)+.15),1,.35,1.4,.6,0xd8d0c0,1)}}
   if(any)CB.hs=Math.max(CB.hs,.08);CB.shake=Math.max(CB.shake,.35*.12);sfx('swingH',1.1)}}
 else if(S.senba&&SV2)v2SenbaCast(c,pose);
 if(t>=S.cast){CB.cast=null;CB.trailOn=false;CB.hop=0;afterAction()}
 return{lock:true,anim:true}}
// 12-15 審判之劍落地光柱（暫用；正式版由 T29 特效工作台做）：開口圓柱、加法混合，0.45 秒內往上拉長後淡出
const PILLARS=[];const pillarG=(()=>{const g=new THREE.CylinderGeometry(.55,.85,1,20,1,true);g.translate(0,.5,0);return g})();
function pillar(x,y,g,col,T){const m=new THREE.Mesh(pillarG,new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
 m.position.copy(E(x,y,g));m.renderOrder=6;scene.add(m);PILLARS.push({m,t:0,L:T>=2?.55:.45,H:T>=2?9:7})}
// 穿刺的氣流：一條往前衝出去的錐形光，第二段加螺旋
const SPEARS=[];const spearG=(()=>{const g=new THREE.CylinderGeometry(.02,.32,1,14,1,true);g.rotateX(Math.PI/2);g.translate(0,0,.5);return g})();
function spear(x,y,h,dir,len,col,T){const m=new THREE.Mesh(spearG,new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
 m.position.copy(E(x,y,h));m.rotation.y=Math.PI-dir;m.scale.set(1,1,.1);m.renderOrder=6;scene.add(m);SPEARS.push({m,t:0,L:.28,len,T})}
function stepPillars(dt){for(let i=PILLARS.length-1;i>=0;i--){const q=PILLARS[i];q.t+=dt;const u=q.t/q.L;if(u>=1){scene.remove(q.m);q.m.material.dispose();PILLARS.splice(i,1);continue}
 const w=1-u*.5;q.m.scale.set(w,q.H*Math.min(1,u*5),w);q.m.material.opacity=(u<.15?u/.15:1-(u-.15)/.85)*.8}}
function stepSpears(dt){stepPillars(dt);for(let i=SPEARS.length-1;i>=0;i--){const s=SPEARS[i];s.t+=dt;const u=s.t/s.L;if(u>=1){scene.remove(s.m);s.m.material.dispose();SPEARS.splice(i,1);continue}
 s.m.scale.set(1+u*.6,1+u*.6,s.len*Math.min(1,u*4));s.m.material.opacity=(1-u)*.75;s.m.rotation.z+=dt*(s.T>=2?18:0)}}
// 技能命中（遊戲 hitMon 的 skill 版：strong＝能打斷預備）
function skillHit(m,dmg,o){if(townBlock(m,o.town))return;const c=m.cb;const counter=CB.counter>0,crit=counter||!!o.critSure||(!m.net?.follow&&v2Stun(c))||Math.random()<v2CritP((D.crit+GEAR.crit)*(o.crit2?2:1));const mk=GROW.core?GROW.core.skillPower(o.kind||CB.cast?.id,D,(GROW.st.end+(wearBonus.end??0))):(D.dmgMul||1);const power=(dmg*mk*GEAR.dmg+(o.guardAdd||0))*growLvDeal(c)*v2Def(c,o.kind||CB.cast?.id,o.ignore),boost=counter?PERFECT.mul:1,war=CB.buff&&CB.buff.warcry>0?(CB.buff.wcMul||SK.warcry.mul):1;
 const d=Math.max(1,Math.round(power*(crit?v2CritK():1)*boost*war));
 const acting=c.st==='wind'||c.st==='strike';if(!m.net?.follow){c.hp-=d;c.agg=true}if(!c.timid)CB.fightT=2.5;CB.target=m;markPlate(m);let G=o.G||FEEL.light,res='hit';
 if(c.hp<=0)res='kill';else if(acting){if(c.st==='wind'&&(o.strong||o.kick)){res='brk';G=FEEL.brk}else{res='armor';G=FEEL.armor}}
 const dx=m.X-P.X,dy=m.Y-P.Y,l=Math.hypot(dx,dy)||1;impact(m,G,dx/l,dy/l,res,crit,true,o.ownSound||o.contactSound?.(res,crit),o.magic||o.kind||CB.cast?.id==='kick'?0:o.strong?2:1);
 // 0.20 推力為初速。舊踢擊與上挑仍用原值；跟隨端交給主控判定定身。
 const push=res==='armor'?0:o.kick?5.5:o.up?3:o.push||0
 if(push&&!m.net?.follow&&!(c.skillFx?.on.root&&globalThis.__cast20?.slow?.speed(m)===0)){c.vx+=dx/l*push;c.vy+=dy/l*push}
 const hp=hitPoint(m,dx,dy),grade=res==='armor'?0:crit||res==='brk'?3:o.strong?2:1;
 if(o.slow&&!m.net?.accepted&&c.hp>0)globalThis.__cast20?.slow?.hit(m,o.slow.id,'solo',o.slow.cast);
 o.visual?.(grade);
 if(o.magic)o.magic.impact(o.kind,hp,grade,res==='armor');else if(o.fx)o.fx.hit(m,hp,grade,res==='armor');else{burst(hp,[6,12,20,28][grade],[0xb8c8d8,0xfff0d0,0xffd27a,0xffc14a][grade],[4,6,8,10][grade],[.2,.26,.32,.38][grade]);flash(hp,[.45,.75,1.0,1.3][grade],[0xd8e8ff,0xfff6e8,0xffe0a0,0xffd070][grade],[.08,.1,.13,.16][grade]);}
 if(!(SV2&&m.net?.follow))dmgNum(hp.clone().add(new THREE.Vector3(0,.5,0)),String(d),crit?'big':grade>=2?'hv':res==='armor'?'arm':'');
 if(counter&&res!=='armor')CB.counter=0;   // 反擊／影步的必定暴擊只算下一擊
 if(m.net?.hit(d,grade,res==='armor'?0:res==='brk'?-(o.stag||(o.kick?.5:.6)):o.stag||(o.strong||o.kick?.4:.18),push,dx/l,dy/l,crit,enchVisual(o.magic||o.kind||CB.cast?.id==='kick'?0:o.strong?2:1),
  SV2?SV2.skillForce(o.kind||CB.cast?.id,m.sp):undefined,D.v2?.P,D.v2?.T,Math.max(1,Math.round(power*v2CritK()*boost*war)),o.slow?.id))return;
 if(SV2&&v2Poise(m,SV2.skillForce(o.kind||CB.cast?.id,m.sp),res))return;
 if(res==='kill'){mobDie(m,Math.atan2(dx,dy));return}if(res==='brk'){mobStagger(m,o.stag||(o.kick?.5:.6));dmgNum(hp.clone().add(new THREE.Vector3(0,1,0)),'打斷','stag');return}if(res==='armor')return;
 if(c.immune<=0&&!(c.timid&&c.st==='chase'&&!o.strong&&!o.kick))mobStagger(m,o.stag||(o.strong||o.kick?.4:.18))}
// 技能列（畫面下方）
const skBar=document.createElement('div'),skEls=[];skBar.id='skBar';document.body.appendChild(skBar)
function combatKeyTip(){
 if(!gameInput)return ''
 const k=gameInput.label
 return k('attack')+' 攻擊／按住蓄力　'+k('heavy')+' 重擊　'+k('dodge')+' 閃避　'+k('guard')+' 格擋　'+k('lock')+' 鎖定'
}
function refreshSkillKeys(){
 if(gameInput)hud.querySelector('.cbtip').textContent=combatKeyTip()
 const skillButton=skBar.querySelector('.pg')
 if(skillButton){
  const ready=firstSkillReady()
  skillButton.classList.toggle('learnable',ready)
  skillButton.title=ready?'可學第一招・'+skillOpenHint():'技能窗：學習技能、拖到快捷列'
 }
 for(const el of skBar.querySelectorAll('.pg small'))el.textContent=gameInput?.label('skills')||'K'   /* T137 P2：中央改放技能圖示，鍵名只在下方顯示一次 */
 for(const el of skBar.querySelectorAll('.sk[data-i]>b')){
  const i=+el.parentNode.dataset.i+1;el.textContent=gameInput?gameInput.label('skill'+i):''
  el.title=el.textContent
 }
}
// 只在重建快捷列時解析 DOM。數量、段數與冷卻有變化才更新。
const hbCounts=[]
let hbTier=null,hbLv=0,hbN=0
// 12-20 製作人：快捷列看得到冷卻。技能和道具都是黑色扇形＋剩餘秒數；冷卻結束時金框亮一下。
// 治療藥水、獸肉等共用一組冷卻（背包 potLeft），速效藥水自己一組（qLeft）；新一輪冷卻開始時記下總長算扇形比例。
let hbPotT=0,hbPotPrev=0,hbQT=0,hbQPrev=0,hbTopN=0,hbTopV='',hbLeftV=''
// resize 事件在本幀繪製之前執行。即使遊戲迴圈沒跑，也要讓已開的角色頁立即讓位。
function hbMeasureTop(){
 const r=skBar.getBoundingClientRect()
 if(!r.height)return
 if(!skw.hidden){
  // 量到的是螢幕像素。換回技能視窗的 CSS 座標，縮放後仍留出快捷列。
  const zoom=Number(getComputedStyle(document.body).zoom)||1
  const fit=Math.min(zoom,innerWidth/1140,r.top/555)
  if(fit>0){
   skw.style.zoom=String(fit/zoom)
   skw.style.setProperty('--room',Math.floor(r.top/fit)+'px')
  }
 }
 const v=Math.round(innerHeight-r.top)+'px'
 if(v!==hbTopV){hbTopV=v;document.documentElement.style.setProperty('--skbar-top',v)}
 const x=Math.round(r.left)+'px';if(x!==hbLeftV){hbLeftV=x;document.documentElement.style.setProperty('--skbar-left',x)}   // 聊天框靠它讓位：裝了副武器，快捷列會寬一格
}
addEventListener('resize',hbMeasureTop)
function hbMask(slot,left,tot){
 if(slot.cd===left)return
 const was=slot.cd>0;slot.cd=left
 slot.mask.style.background=left>0?`conic-gradient(rgba(0,0,0,.65) ${Math.min(1,left/(tot||left))*360}deg,rgba(0,0,0,.12) 0)`:''
 const sec=left>0?String(Math.ceil(left)):'';if(slot.sec!==sec){slot.sec=sec;slot.mask.textContent=sec}
 if(was&&!(left>0)){slot.el.classList.remove('rdy');void slot.el.offsetWidth;slot.el.classList.add('rdy')}
}
function stepSkBar(){
 if(hbLv!==(GROW.lv||1)||hbN!==GROW.sk.length)hbRender()
 const I=hbInv()
 if(I){
  const pl=I.potLeft?I.potLeft():0,ql=I.qLeft?I.qLeft():0,T=GROW.core&&GROW.core.ITEMS
  if(pl>hbPotPrev+.5)hbPotT=pl;hbPotPrev=pl
  if(ql>hbQPrev+.5)hbQT=ql;hbQPrev=ql
  for(let i=0;i<hbCounts.length;i++){
   const slot=hbCounts[i],n=I.count(slot.id),it=T&&T[slot.id]
   if(n!==slot.n){slot.n=n;slot.em.textContent='×'+n;slot.el.classList.toggle('none',!n)}
   if(slot.id==='qpot')hbMask(slot,ql,hbQT)
   else if(it&&(it.heal||it.regen))hbMask(slot,pl,hbPotT)
  }
 }
 // 快捷列變成兩排：量出頂端離畫面底部多高，撿東西的訊息、互動提示照這個高度往上讓
 if(++hbTopN%20===0)hbMeasureTop()
 skBar.classList.toggle('on',!window.RC_DEV||inCombat())
 if(hbTier){const v=TIER_TX[tierOf('cleave')];if(hbTier.textContent!==v)hbTier.textContent=v}
 for(let i=0;i<skEls.length;i++){
  const slot=skEls[i],k=slot.k,S=SK[k],cd=CB.skCd[k]||0,t=tierOf(k)
  if(slot.t!==t){slot.t=t;slot.u.textContent=t>1?TIER_TX[t]:''}
  hbMask(slot,cd,castCooldown[k]||S.cd)
  slot.el.classList.toggle('nomp',CB.mp<S.mp)
 }
}
// ---------- 其餘技能（照遊戲 SKILLS；主角拿單手劍能用的七招：鐵壁、飛刃、火球術、治癒之光、戰吼、影步、魔法飛彈） ----------
Object.assign(SK,{
 wall:{name:'鐵壁',col:0xe8c25c,mp:18,cd:14,cast:.3,at:.1,dur:4,cut:.7,r:10,clip:'Sword_Block'},
 blade:{name:'飛刃',col:0x9fc4e0,mp:10,cd:3,cast:.44,at:.24,dmg:27,range:18,speed:26,clip:'Throw'},
 fire:{name:'火球術',col:0xf2a24a,mp:16,cd:2.5,cast:.5,at:.3,dmg:34,range:22,speed:20,r:3.2,clip:'Spellcast_Shoot'},
 heal:{name:'治癒之光',col:0x7fd6c4,mp:30,cd:16,cast:.7,at:.45,heal:40,r:8,clip:'Spellcast_Raise'},
 warcry:{name:'戰吼',col:0xff8a5c,mp:22,cd:20,cast:.5,at:.2,dur:8,mul:1.25,r:10,clip:'Cheer'},
 blink:{name:'影步',col:0xa58bd6,mp:14,cd:8,cast:.2,at:.08,range:13,dur:3,clip:'Dodge_Forward'},
 missile:{name:'魔法飛彈',col:0x8f8be8,mp:9,cd:4,cast:.56,at:.2,dmg:12,n:3,gap:.11,range:21,speed:16,clip:'Spellcast_Shoot'}});
Object.assign(HCLIP,{Throw:.5,Spellcast_Shoot:.38,Spellcast_Raise:.7,Cheer:.4});
const SK_B=['wall','blade','fire','heal','warcry','blink','missile'];const TIER_TX=['','Ⅰ','Ⅱ','Ⅲ'];CB.buff={wall:0,warcry:0};CB.skPage=0;
// 飛行物：飛刃（迴旋氣刃、貫穿）、火球（命中爆炸）、魔法飛彈（追蹤）
const PROJ=[];
// 只算畫面高度。直射火球不讀取飛彈的追蹤方向，判定仍完全使用平面座標。
function spellHeight(q,g){
 const m=q.aim
 let h=g+q.lift
 if(m?.cb&&m.cb.st!=='dead'&&m.cb.hp!==0){
  const x=m.X-q.x,y=m.Y-q.y,r=bodyR(m)+.35
  const side=x*q.vy-y*q.vx,ahead=x*q.vx+y*q.vy
  if(q.kind==='missile'||(Math.abs(side)<=r&&ahead>=-r)){
   const left=Math.max(0,Math.hypot(x,y)-r)
   const end=(m.g?.position.y??m.y??gridH(m.X,m.Y))+(m.cb.h||.6)
   if(left+q.d<=q.S.range+r||q.kind==='missile')
    h=q.startH+(end-q.startH)*q.d/Math.max(.001,q.d+left)
  }
 }
 // 取樣山脊前後，離開高點即可下降。
 h=Math.max(h,g+.4)
 for(let i=-2;i<=2;i++){
  const d=i*.4
  if(!i||q.d+d<=0||q.d+d>q.S.range)continue
  h=Math.max(h,gridH(q.x+d*q.vx,q.y+d*q.vy)+.4-.5*Math.abs(d))
 }
 return h
}
function proj(kind,x,y,h,dir,S,o={}){const magic=skillFX?.magic;let sp=null,mesh=null;
 if(!magic){sp=new THREE.Sprite(new THREE.SpriteMaterial({map:flashTex,color:S.col,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));sp.renderOrder=7;
 sp.scale.setScalar(kind==='fire'?1.1:kind==='missile'?.55:.4);scene.add(sp);if(kind==='blade'){mesh=new THREE.Mesh(crescG,new THREE.MeshBasicMaterial({color:S.col,transparent:true,opacity:.85,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));mesh.scale.setScalar(.75);mesh.renderOrder=7;scene.add(mesh)}}
 PROJ.push({kind,S,magic,startH:h,lift:h-gridH(x,y),aim:kind==='fire'?CB.target:o.tgt,fxDist:0,T:o.T||1,x,y,h,dir,t:0,d:0,sp,mesh,hit:new Set(),tgt:o.tgt||null,town:townGap(P.X,P.Y)<0,vx:Math.sin(dir),vy:Math.cos(dir),wob:o.wob||0})}
function stepProj(dt){for(let i=PROJ.length-1;i>=0;i--){const q=PROJ[i],S=q.S;q.t+=dt;
 if(q.kind==='missile'&&q.tgt&&q.tgt.cb&&q.tgt.cb.st!=='dead'){const want=Math.atan2(q.tgt.X-q.x,q.tgt.Y-q.y),cur=Math.atan2(q.vx,q.vy);const nd=cur+CL(ang(want-cur),-dt*5,dt*5)+Math.sin(q.t*14+q.wob)*dt*2;q.vx=Math.sin(nd);q.vy=Math.cos(nd)}
 const s=S.speed*dt;q.x+=q.vx*s;q.y+=q.vy*s;q.d+=s;const g=gridH(q.x,q.y);q.h=q.kind==='blade'?Math.max(q.h,g+.4):spellHeight(q,g);let p;if(q.magic)q.magic.fly(q,dt);else{p=E(q.x,q.y,q.h);q.sp.position.copy(p);
 if(q.mesh){q.mesh.position.copy(p);q.mesh.rotation.set(0,q.t*28,0)}
 if(Math.random()<.9)burst(p,q.kind==='fire'?2:1,S.col,1,q.kind==='fire'?.35:.22,.3);if(q.kind==='fire'&&Math.random()<.5)dust(p.clone(),1,.25,.7,.5,0x553322,.4,.35);}
 let done=q.d>=S.range;
 for(const m of cbEnemies()){if(done)break;if(q.hit.has(m))continue;const dd=Math.hypot(m.X-q.x,m.Y-q.y);if(dd<bodyR(m)+.35){q.hit.add(m);
   if(q.kind==='blade'){skillHit(m,S.dmg,{magic:q.magic,kind:q.kind,town:q.town,G:FEEL.light,crit2:1})}
   else if(q.kind==='missile'){skillHit(m,S.dmg,{magic:q.magic,kind:q.kind,town:q.town,G:FEEL.light});done=true}
   else if(q.kind==='fire'){done=true}}}
 if(done){if(q.kind==='fire')explode(q.x,q.y,q.h,S,q.T,q.magic,q.town);else if(!q.magic&&q.kind==='missile')burst(p,10,S.col,4,.3);
  if(q.sp){scene.remove(q.sp);q.sp.material.dispose()}if(q.mesh){scene.remove(q.mesh);q.mesh.material.dispose()}PROJ.splice(i,1)}}}
function explode(x,y,h,S,T=1,magic=null,town=false){
 if(magic)magic.cast('fire',x-600,gridH(x,y),550-y,S.r);else{const p=E(x,y,h);flash(p,1.6+.3*T,0xffc070,.2);burst(p,T>=2?36:20,0xffa040,9,.45,2);ringFx(E(x,y,gridH(x,y)+.08),3,0xff9040,true);
 for(let k=0;k<(T>=2?6:3);k++)dust(p.clone(),1,.5,2.2,.9,0x3a2a20,2.5,.55);if(T>=3){rocks(x,y,10,4,4,.6);screenFlash(.3)}crack(x,y,Math.random()*6.28,.01,2.6,0xff8030,.6);}
 for(const m of cbEnemies())if(Math.hypot(m.X-x,m.Y-y)<S.r+bodyR(m))skillHit(m,S.dmg,{magic,kind:'fire',town,strong:1,G:FEEL.heavy});CB.shake=Math.max(CB.shake,.35*.12);sfx('fireBoom',.75)}   /* 火球爆炸仍用原本的爆裂聲（重斬類換新後不適合火焰） */
// 鐵壁的護盾、戰吼的氣焰
const shieldM=new THREE.Mesh(new THREE.IcosahedronGeometry(1.15,2),new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{uO:{value:0},uC:{value:new THREE.Color(0xe8c25c)},uT:{value:0}},
 vertexShader:'varying vec3 vn,vp;void main(){vn=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vp=-mv.xyz;gl_Position=projectionMatrix*mv;}',
 fragmentShader:'uniform float uO,uT;uniform vec3 uC;varying vec3 vn,vp;void main(){float f=pow(1.-abs(dot(normalize(vn),normalize(vp))),2.2);float hex=.5+.5*sin(vp.y*18.+uT*4.);gl_FragColor=vec4(uC,(f*.9+.08*hex)*uO);}'}));
shieldM.visible=false;shieldM.renderOrder=7;scene.add(shieldM);
function stepBuffs(dt){CB.buff.wall=Math.max(0,CB.buff.wall-dt);CB.buff.warcry=Math.max(0,CB.buff.warcry-dt);
 if(skillFX){shieldM.visible=false;skillFX.quality(QN==='low');skillFX.magic.buffs(CB.buff.wall,CB.buff.warcry);return}
 const w=CB.buff.wall;shieldM.visible=w>0;if(w>0){shieldM.position.copy(hero.position).add(new THREE.Vector3(0,.85,0));shieldM.material.uniforms.uO.value=Math.min(1,w*3)*((CB.buff.wallT||1)>=2?1:.6)*(1+.15*Math.sin(performance.now()/90));shieldM.material.uniforms.uT.value=performance.now()/1000}
 if(CB.buff.warcry>0&&Math.random()<dt*((CB.buff.wcT||1)>=2?14:6))burst(hero.position.clone().add(new THREE.Vector3((Math.random()-.5)*.6,.2+Math.random()*1.2,(Math.random()-.5)*.6)),1,0xff7040,1.2,.5,1.5)}
// 施放（stepCast 會先呼叫這個；處理七招）
function castB(c,dt){const S=c.S,id=c.id,t=c.t,T=c.T;const imp=HCLIP[S.clip]||S.at,cd=heroActs[S.clip]?heroActs[S.clip].getClip().duration:S.cast;
 if(id==='blink'){hHold(S.clip,Math.min(cd*.4,t/S.cast*cd*.4))}else if(id==='wall'){hHold(S.clip,.3)}else hHold(S.clip,t<=S.at?t/S.at*imp:imp+Math.min(1,(t-S.at)/(S.cast-S.at))*(cd-imp)*.8);
 if(c.done||t<S.at)return;c.done=true;if(CAST_SFX[id])rca(CAST_SFX[id],.85);const fx=Math.sin(P.head),fy=Math.cos(P.head),hh=P.y+1.1;
 const magic=skillFX?.magic;
 if(id==='wall'){CB.buff.wall=S.dur;CB.buff.wallCut=S.cut;CB.buff.wallT=T;if(magic)magic.cast(id,P.X-600,P.y,550-P.Y,S.r);else{ringFx(E(P.X,P.Y,gridH(P.X,P.Y)+.08),3,S.col,true);if(T>=2)setTimeout(()=>ringFx(E(P.X,P.Y,gridH(P.X,P.Y)+.08),3,0xfff0c0,true),80);}sfx('parry',.8);
  for(const m of cbEnemies())if(Math.hypot(m.X-P.X,m.Y-P.Y)<S.r&&!townBlock(m)){m.cb.agg=true;dmgNum(new THREE.Vector3().copy(m.g.position).add(new THREE.Vector3(0,1.4,0)),'！','stag')}}
 else if(id==='blade'){proj('blade',P.X+fx*.6,P.Y+fy*.6,hh,P.head,S,{T});sfx('swing',1)}
 else if(id==='fire'){proj('fire',P.X+fx*.7,P.Y+fy*.7,hh+.1,P.head,S,{T});sfx('swingH',.7)}
 else if(id==='missile'){const tg=CB.target&&CB.target.cb&&CB.target.cb.st!=='dead'?CB.target:nearest(S.range);for(let k=0;k<S.n;k++)later(k*S.gap,()=>{proj('missile',P.X+fx*.6,P.Y+fy*.6,hh+.2,P.head+(k-1)*.35,S,{tgt:tg,wob:k*2,T});sfx('swing',.5)})}
 else if(id==='heal'){CB.hp=Math.min(D.maxHp,CB.hp+S.heal);dmgNum(headPos(2.2),'+'+S.heal,'heal');if(magic)magic.cast(id,P.X-600,P.y,550-P.Y,S.r);else{ringFx(E(P.X,P.Y,gridH(P.X,P.Y)+.08),3,S.col,true);
  for(let k=0;k<(T>=2?24:12);k++)later(k*.02,()=>gather(hero.position.clone().add(new THREE.Vector3(0,1.1,0)),2,S.col,1.6));for(let k=0;k<(T>=2?18:8);k++)later(k*.03,()=>burst(hero.position.clone().add(new THREE.Vector3((Math.random()-.5)*1.4,.1,(Math.random()-.5)*1.4)),1,0xbff8e8,1.5,.8,3));}rca('skillHeal',1)||sfx('perfect',.8)}   /* 12-19 A9：治癒之光換製作人 ElevenLabs 新音效（吃獸肉的回復聲另計，仍是 heal） */
 else if(id==='warcry'){CB.buff.warcry=S.dur;CB.buff.wcMul=S.mul;CB.buff.wcT=T;if(magic)magic.cast(id,P.X-600,P.y,550-P.Y,S.r);else{const g=E(P.X,P.Y,gridH(P.X,P.Y)+.1);ringFx(g,3,S.col,true);later(.08,()=>ringFx(g.clone(),3,0xffc080,true));if(T>=3)later(.16,()=>ringFx(g.clone(),3,0xff6040,true));
  dust(g.clone(),T>=2?8:4,.6,2.6,.8,0xc8a888,4)}
  CB.shake=Math.max(CB.shake,.3*.12);punch(2);rca('heroWarcry')||(sfx('growl',1.2),sfx('down',.6))}   /* 12-19 D4：戰吼換新音效（原本借野獸低吼＋擊殺提示音） */
 else if(id==='blink'){const tg=CB.target&&CB.target.cb&&CB.target.cb.st!=='dead'&&Math.hypot(CB.target.X-P.X,CB.target.Y-P.Y)<S.range?CB.target:nearest(S.range);
  const ox=P.X,oy=P.Y,oh=P.y;if(!magic){dust(E(ox,oy,gridH(ox,oy)+.6),T>=2?6:3,.4,1.6,.6,0x4a3a6a,1.5,.7);burst(E(ox,oy,gridH(ox,oy)+.9),14,S.col,3,.35);}
  if(tg){const a=tg.head,bx=tg.X-Math.sin(a)*(bodyR(tg)+.9),by=tg.Y-Math.cos(a)*(bodyR(tg)+.9);teleport(bx,by,1);P.head=Math.atan2(tg.X-P.X,tg.Y-P.Y);CB.target=tg}
  else{teleport(P.X+fx*6,P.Y+fy*6,1)}CB.counter=Math.max(CB.counter,S.dur);CB.kx=CB.ky=0;
  if(magic){if(fxCast){skillFX.cancel();fxCast.fxX=P.X;fxCast.fxY=P.Y}
   magic.blink(ox-600,oh,550-oy,P.X-600,P.y,550-P.Y)
  }else{crack(ox,oy,Math.atan2(P.X-ox,P.Y-oy),Math.hypot(P.X-ox,P.Y-oy),.3,S.col,.35);
  dust(E(P.X,P.Y,gridH(P.X,P.Y)+.6),T>=2?6:3,.4,1.6,.6,0x4a3a6a,1.5,.7);burst(headPos(1),16,S.col,3,.35);}sfx('perfect',.6)}}
// ---------- 12-16 晚 製作人：技能列改成「快捷列」＋技能窗（K）＋天賦球學技能 ----------
// 快捷列 8 格預設是空的；技能窗裡學會的技能、背包裡的回復道具與傳送卷軸都能拖上來（也可以先點一下再點格子）。
// 格子內容存在 localStorage rc_hotbar_<角色編號>（雲端存檔會帶走 rc_ 開頭的鍵）。格子之間可拖曳交換，拖出快捷列或右鍵清掉。
const HB=[],HB_N=20;const hbKey=()=>(LO?.on?'rc_hotbar2_':'rc_hotbar_')+(localStorage.getItem('rc_cid')||'0');   /* 12-23 手上是副武器時用第二套 */
let hbCid=null,hbPick=null,ITEMIC=null;
import('./dev/game/item_icons.mjs').then(m=>{ITEMIC=m.itemIcon;WICON=m.weaponIcon;hbRender()}).catch(()=>{});
const hbInv=()=>window.__inv&&window.__inv.INV;

function hbLoad(){hbCid=hbKey();HB.length=0;try{const j=JSON.parse(localStorage.getItem(hbCid)||'null');if(Array.isArray(j))for(const q of j.slice(0,HB_N))HB.push(q&&(q.t==='sk'||q.t==='it')&&typeof q.id==='string'?{t:q.t,id:q.id}:null)}catch(e){}while(HB.length<HB_N)HB.push(null)}   // 舊存檔只有 8 格：上排 12 格補空格，原本的配置不動
function hbSave(){if(window.RCMP?.writable===false||hbCid!==hbKey())return;try{localStorage.setItem(hbCid,JSON.stringify(HB));window.__save?.now('hotbar')}catch(e){}}
function hbFlash(i){const el=skBar.querySelector('.sk[data-i="'+i+'"]');if(!el)return;el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),2600)}
/* 12-17 T119 A1／A12：目前真的能用的回復手段（快捷列上已學會的治癒之光、背包裡的回復藥），提示只列這些 */
function firstSkillReady(){
 return !!GROW.core&&GROW.orb>0&&!GROW.sk.length&&!skillReadOnly()&&Object.keys(SK_UNLOCK).some(id=>SK[id]&&!undiscovered(id)&&skLvOk(id))
}
function firstSkillHint(){if(!CCMODE&&!QST){setTimeout(firstSkillHint,5000);return}if(QST?.view().quest==='01')return;   /* 12-22 任務 01 會在郵筒旁教第一招，開場不先跳提醒 */if(firstSkillReady()&&!CCMODE)toast('你有 '+GROW.orb+' 顆天賦球。'+skillOpenHint()+'，新技能會自動放入快捷列的空格')}
function skillOpenHint(){const key=gameInput?.label('skills')||'K';return key==='—'||'ontouchstart' in window?'點快捷列的「技能」':'按 '+key+' 開啟技能窗'}
function healAdvice(){const out=[];const hi=HB.findIndex(q=>q&&q.t==='sk'&&q.id==='heal'&&!skLocked('heal'));
 const key=hi>=0?(gameInput?.label('skill'+(hi+1))||String(hi+1)):null;
 if(hi>=0&&!(CB.skCd.heal>0))out.push('魔力足夠時'+(key==='—'||'ontouchstart' in window?'點'+hbWhere(hi):'按 '+key)+' 施放治癒之光');
 const I=hbInv(),id=I?.quickId(),use=gameInput?.label('heal')||'R';
 if(id&&(id==='qpot'||I.potLeft()<=0))out.push((use==='—'||'ontouchstart' in window?'開啟背包，':'按 '+use+' ')+(id==='meat'?'吃獸肉':id==='qpot'?'喝速效藥水':'喝治療藥水'));
 return out}
window.__healAdvice=healAdvice;
/* 12-17 T119 A9：接下「遠岸的第一盞燈」時依身上的錢和藥給整備提示（0 金時照舊說去買藥，玩家白跑一趟） */
function prepAdvice(){const I=hbInv(),T=GROW.core&&GROW.core.ITEMS;if(!I||!T)return'這一趟可能會遇上危險：出發前到藥草屋向瑟琳買藥水，到鐵匠鋪找布洛克整備武器。';
 const fast=I.count('qpot'),slow=I.count('potion'),meat=I.count('meat'),key=gameInput?.label('heal')||'R';
 const cheap=['qpot','potion'].filter(id=>T[id]&&T[id].buy).sort((a,b)=>T[a].buy-T[b].buy)[0],price=cheap?T[cheap].buy:20,g=I.P.gold|0;
 if(fast||slow||meat){const stock=[fast&&fast+' 瓶速效藥水',slow&&slow+' 瓶治療藥水',meat&&meat+' 塊獸肉'].filter(Boolean).join('、');
  return'這一趟可能會遇上危險：你身上有 '+stock+'（'+(key==='—'||'ontouchstart' in window?'可從背包使用':'按 '+key+' 使用回復道具')+'）。出發前也可以到鐵匠鋪找布洛克整備武器。'}
 if(g>=price)return'這一趟可能會遇上危險：你有 '+g+' 金，出發前到藥草屋向瑟琳買藥水（'+T[cheap].name+' '+price+' 金），也可以到鐵匠鋪找布洛克整備武器。';
 return'這一趟可能會遇上危險：你只有 '+g+' 金，藥草屋最便宜的'+(cheap?T[cheap].name:'藥水')+'要 '+price+' 金。可以先到梅朵原打幾隻野獸，把毛皮、獠牙賣給費瑞商會的卡斯帕，再去買藥。'}
window.__prepAdvice=prepAdvice;
function hbSet(i,q){if(i<0||i>=HB_N)return;for(let j=0;j<HB_N;j++)if(j!==i&&q&&HB[j]&&HB[j].t===q.t&&HB[j].id===q.id)HB[j]=null;HB[i]=q;hbSave();hbRender()}
function hbIcon(q){if(!q)return '';if(q.t==='sk')return skIc(q.id);const T=GROW.core&&GROW.core.ITEMS;return ITEMIC&&T?`<s class="ic it">${ITEMIC(q.id,T[q.id])}</s>`:`<s class="ic it">${(T&&T[q.id]&&T[q.id].glyph)||'？'}</s>`}
function hbName(q){if(!q)return '';if(q.t==='sk')return SK[q.id]?SK[q.id].name:'';const T=GROW.core&&GROW.core.ITEMS;return T&&T[q.id]?T[q.id].name:q.id}
function releaseArrow(){
 if(bladeState.request==='bowCharge')bladeState.released=true
 else window.__cast20?.release()
}
function hbUse(i){const q=hbVisible(HB[i]);if(!q){dmgNum(headPos(),'這格是空的（'+skillOpenHint()+'，再把技能拖到這一格）','warn');return}
 if(q.t==='sk'){trySkill(q.id);return}
 const I=hbInv();if(!I||CB.dead||window.RC_MODAL)return;if(!(I.count(q.id)>0)){dmgNum(headPos(),hbName(q)+' 用完了','warn');return}
 const T=GROW.core&&GROW.core.ITEMS;if(T&&T[q.id]&&T[q.id].tp){if(window.__tpMap)window.__tpMap();return}
 I.use(q.id,CB.hp/(D.maxHp||1))}
function skPageSet(){hbRender()}   // 舊名字仍在讀檔、升級時呼叫
addEventListener('rc:player',hbRender)
addEventListener('storage',e=>{if(e.key==='rc_cid')hbRender()})
// 12-20 製作人選樣板 A：上排 F1～F12 小格分三組（HB[8～19]），下排 1～8 照舊（HB[0～7]）
// 未學會前連殘留快捷格都視為空格。保留底層存檔，學會或完成讀檔後沿用原位。
function undiscovered(k){
 const s=SK[k],m=SKW2_META[k];
 return skLocked(k)&&!!(s?.orbItem||s?.unique||s?.hidden||s?.source==='hidden'||m?.t==='唯一'||m?.hidden||m?.source==='hidden')
}
function hbNeed(id){
 const w=SK[id]?.wp
 if(w==='gs'||w==='tw')return handKind()===w?'':w==='gs'?'需要雙手劍':'需要雙刀'
 if(w==='bo'||w==='st')return handKind()===w?'':w==='bo'?'需要弓':'需要法杖'
 return WS?.lacks(id,handKind())||''
}
function hbVisible(q){return q?.t==='sk'&&undiscovered(q.id)?null:q}
const hbSlot=(q,i)=>!hbVisible(q)?`<div class="sk empty" data-i="${i}"><b></b><span>空</span></div>`:q.t==='sk'&&!SK[q.id]?`<div class="sk locked off" data-i="${i}" title="這個版本沒有這招，格子保留"><b></b><span>停用</span></div>`:q.t==='sk'&&skLocked(q.id)?`<div class="sk locked" data-i="${i}" title="${hbName(q)}・還沒學會"><b></b><span>${hbName(q)}</span></div>`:
  `<div class="sk${q.t==='it'?' item':hbNeed(q.id)?' need':''}" data-i="${i}"${q.t==='sk'?` data-k="${q.id}"`:''} title="${hbName(q)}${q.t==='sk'&&hbNeed(q.id)?'・'+WS.lacks(q.id,handKind()):''}">${hbIcon(q)}<i></i><b></b><u></u><em class="n"></em><span>${q.t==='sk'&&hbNeed(q.id).replace('需要','需')||hbName(q)}</span></div>`
function hbWhere(i){return i<8?'快捷列下排第 '+(i+1)+' 格':'快捷列上排第 '+(i-7)+' 格'}
function hbRender(){if(hbCid!==hbKey())hbLoad();skBar.dataset.lv=hbLv=GROW.lv||1;skBar.dataset.n=hbN=GROW.sk.length;
 skBar.innerHTML='<div class="hbTop">'+[0,1,2].map(g=>'<div class="grp">'+[0,1,2,3].map(j=>hbSlot(HB[8+g*4+j],8+g*4+j)).join('')+'</div>').join('')+(document.fullscreenEnabled?'<button class="hbFull" type="button" title="遊戲全螢幕：F1～F12 全部給遊戲用" aria-label="遊戲全螢幕"></button>':'')+'</div><div class="hbMain">'+HB.slice(0,8).map(hbSlot).join('')+
  (window.RC_DEV?`<div class="sk tier"><em>段數</em><strong>${TIER_TX[tierOf('cleave')]}</strong></div>`:'')+`<div class="sk pg" title="技能窗：學習技能、拖到快捷列"><em>技能</em><strong aria-hidden="true">◈</strong><small></small></div></div>`;
 refreshSkillKeys();swapPaint();skEls.length=hbCounts.length=0;hbTier=skBar.querySelector('.tier strong');
 skBar.querySelectorAll('.sk[data-i]').forEach(e=>{const i=+e.dataset.i;
  if(e.dataset.k)skEls.push({el:e,k:e.dataset.k,u:e.querySelector('u'),mask:e.querySelector('i'),cd:-1,sec:'',t:0})
  if(e.classList.contains('item'))hbCounts.push({el:e,id:HB[i].id,em:e.querySelector('em.n'),mask:e.querySelector('i'),n:-1,cd:-1,sec:''})
  e.addEventListener('pointerdown',ev=>{ev.preventDefault();ev.stopPropagation();if(ev.pointerType==='mouse'&&window.__rcRefocusEat?.())return;if(SKW2&&!skw.hidden)return;if(ev.button===2){hbSet(i,null);return}
   if(hbPick){hbSet(i,hbPick);hbPick=null;skwRender();return}
   const q=hbVisible(HB[i]);if(q)hbDragStart(ev,q,i);else hbUse(i)});
  e.addEventListener('contextmenu',ev=>ev.preventDefault())});
 const t=skBar.querySelector('.tier');if(t)t.addEventListener('pointerdown',ev=>{ev.preventDefault();ev.stopPropagation();const n=tierOf('cleave')%3+1;for(const k in SK)CB.skTier[k]=n});
 skBar.querySelector('.pg').addEventListener('pointerdown',ev=>{ev.preventDefault();ev.stopPropagation();skwToggle()});
 /* 12-20 製作人：一般視窗下 F1、F3、F6、F7、F10、F11、F12 會被瀏覽器搶走 → 上排旁邊放「全螢幕」鈕（全螢幕＋鍵盤鎖定後 F1～F12 全歸遊戲） */
 const fb=skBar.querySelector('.hbFull');hbFullPaint();if(fb){fb.addEventListener('pointerdown',ev=>{ev.preventDefault();ev.stopPropagation()});fb.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();window.__rcFull?.()})}}
// 拖曳：按住超過 6 px 才算拖，放開時在格子上就放進去；從快捷列拖出去就清掉；沒移動就當作按一下（施放／使用）
// 12-20 製作人：背包裡的回復道具、傳送卷軸也能直接拖到快捷列（背包面板呼叫 window.__hbDrag）
window.__hbDrag=(ev,q)=>hbDragStart(ev,q,-2);
// 12-22 製作人：進出全螢幕（按鈕、選單、長按 Esc、瀏覽器自己退出）圖示都要跟著變：四角向外＝進入，向內＝離開
function hbFullPaint(){const b=skBar.querySelector('.hbFull');if(!b)return;const on=!!document.fullscreenElement,t=on?'離開全螢幕':'遊戲全螢幕：F1～F12 全部給遊戲用';
 b.setAttribute('aria-pressed',on);b.setAttribute('aria-label',on?'離開全螢幕':'遊戲全螢幕');b.title=t;
 b.innerHTML='<svg viewBox="0 0 24 24" width="62%" height="62%" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(on?'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5':'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')+'"/></svg>'}
document.addEventListener('fullscreenchange',hbFullPaint);
/* 12-23 快捷列第一格左邊：手上是主武器還是副武器、另一把是什麼、按哪個鍵換。放在列內，任何解析度都不會壓到別的面板。沒裝副武器就不顯示 */
var swapEl,WICON;   // var：開頁第一次畫快捷列時這行還沒跑到
function swapPaint(){const o=LO?.other();
 if(!swapEl){swapEl=document.createElement('button');swapEl.id='wpSwap';swapEl.type='button';swapEl.className='sk wp';swapEl.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();if(barEditing())swapEdit();else swapWeapon()})}
 const row=skBar.querySelector('.hbMain');if(row&&row.firstChild!==swapEl)row.prepend(swapEl);swapEl.hidden=!o;if(!o)return;
 const K=WS.KINDS,k=handKind(),key=gameInput?.label('swap'),ic=x=>WICON?WICON(x==='sw'&&swStyle().icon||K[x].icon,'#dfe6ee'):K[x].mark;   // 單手劍照身上那款畫（青鋼、赤銅）

 swapEl.title='換成'+K[o].name;swapEl.setAttribute('aria-label',(LO.on?'副武器':'主武器')+K[k].name+'，換成'+K[o].name);
 swapEl.innerHTML='<b>'+(key&&key!=='—'?key:'')+'</b><s class="a">'+ic(k)+'</s><s class="o">'+ic(o)+'</s><s class="w" aria-hidden="true">'+(WICON?WICON(o==='sw'&&swStyle().icon||K[o].icon,'#24170a'):K[o].mark)+'</s><em>'+(LO.on?'副':'主')+'</em><span>'+K[k].name+'</span>'}
let hbDrag=null;const hbGhost=document.createElement('div');hbGhost.id='hbGhost';hbGhost.hidden=true;document.body.appendChild(hbGhost);
function hbDragStart(ev,q,from){
 if(hbDrag||ev.button!==0)return
 hbDrag={q,from,id:ev.pointerId,x:ev.clientX,y:ev.clientY,on:false};hbGhost.innerHTML=hbIcon(q);
 addEventListener('pointermove',hbMove);addEventListener('pointerup',hbUp);addEventListener('pointercancel',hbCancel);addEventListener('blur',hbCancel)}
function hbMove(ev){const d=hbDrag;if(!d||ev.pointerId!==d.id)return;if(!d.on&&Math.hypot(ev.clientX-d.x,ev.clientY-d.y)>6){d.on=true;hbGhost.hidden=false;document.body.classList.add('hb-drag')}
 if(d.on){hbGhost.style.left=ev.clientX+'px';hbGhost.style.top=ev.clientY+'px'}}
// 手機捲動、切到背景、關閉視窗都只取消拖曳，不清格也不施放。忽略其他手指。
function hbCancel(ev){
 if(!hbDrag||ev?.type==='pointercancel'&&ev.pointerId!==hbDrag.id)return
 removeEventListener('pointermove',hbMove);removeEventListener('pointerup',hbUp)
 removeEventListener('pointercancel',hbCancel);removeEventListener('blur',hbCancel)
 hbDrag=null;hbGhost.hidden=true;document.body.classList.remove('hb-drag')
}
function hbUp(ev){const d=hbDrag;if(!d||ev.pointerId!==d.id)return;hbCancel();if(SKW2&&!skw.hidden)return;
 if(!d.on){if(d.from>=0){hbUse(d.from);if(d.q.id==='bowCharge')releaseArrow()}else if(d.from===-1){hbPick=d.q;skwRender()}return}   // -2＝從背包拖：沒拖動就交給背包自己的點選
 const el=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('#skBar .sk[data-i]');
 if(el){const i=+el.dataset.i;if(d.from>=0){const o=HB[i];HB[i]=d.q;HB[d.from]=o;hbSave();hbRender()}else{hbSet(i,d.q);hbPick=null;skwRender()}}
 else if(d.from>=0)hbSet(d.from,null)}
// ---- 技能窗（K）----
const skw=document.createElement('div');skw.id='skWin';skw.hidden=true;skw.setAttribute('role','dialog');document.body.appendChild(skw);let skwTab=0;
// 所有入口共用同一個對話框。舊的 ?skw=v2 書籤也進正式新版。
window.RC_SK020??=true;
let skPending='載入中…';
function skFrame(){
 if(!skw.querySelector('[role=status]')){
  skw.innerHTML='<div class="hd"><strong>技能</strong><button type="button" class="x">關閉</button></div><div role="status" style="margin:auto;padding:2rem"></div>';
  skw.querySelector('button').onclick=()=>skwToggle(false)
 }
 skw.querySelector('[role=status]').textContent=skPending
}
skw.classList.add('v20');
if(!document.getElementById('skw20css')){
 const css=document.createElement('link');css.id='skw20css';css.rel='stylesheet';
 css.href=rcVersioned('./dev/game/skill_window.css?v=fa48a67560');document.head.append(css)
}
const SKW2=!window.RC_SK020&&new URLSearchParams(location.search).get('skw')==='v2';
const SKW2_META={
 cleave:{t:'物理',r:'近戰',lv:1,req:{str:12}},dash:{t:'物理',r:'近戰',lv:2,req:{agi:12}},pierce:{t:'物理',r:'近戰',lv:2,req:{}},flurry:{t:'物理',r:'近戰',lv:3,req:{}},
 kick:{t:'物理',r:'近戰',lv:5,req:{}},blade:{t:'物理',r:'遠程',lv:5,req:{acc:15}},quake:{t:'物理',r:'近戰',lv:3,req:{end:28,str:18},rare:1},
 judge:{t:'物理',r:'近戰',lv:7,req:{str:22,end:14},rare:1},reap:{t:'物理',r:'近戰',lv:8,req:{str:16,agi:10},rare:1},
 fire:{t:'魔法',r:'遠程',el:'火',lv:6,req:{int:12}},missile:{t:'魔法',r:'遠程',lv:2,req:{}},
 wall:{t:'防禦',lv:3,req:{end:18,str:10}},heal:{t:'治療',lv:4,req:{int:18,luk:8}},warcry:{t:'增益',lv:7,req:{str:28,end:22},rare:1},blink:{t:'位移',lv:8,req:{agi:32,acc:16},rare:1},
 thousand_cranes:{t:'唯一',r:'遠程',lv:1,req:{},rare:1}};   /* 〈千羽迴信〉：全服唯一，要專屬天賦球 */
const SKW2_PLAN=[
 [1,'快射','物理','遠程','',1,{agi:10},0,'0.3 秒連射兩箭，弓的起手技。'],[1,'蓄力射','物理','遠程','',3,{acc:14},0,'按住蓄力，最多 2.5 倍傷害並穿透一隻。'],
 [1,'三重箭','物理','遠程','',2,{},0,'一口氣連射三箭。'],[1,'後躍射擊','物理','遠程','',4,{},0,'向後躍開 5 m，在半空射出一箭。'],
 [1,'穿甲箭','物理','遠程','',6,{acc:20},0,'無視目標 50% 防禦，對野豬、沼背獸特別有效。'],[1,'箭雨','物理','遠程','',9,{acc:26,agi:18},1,'指定地點 4 m 內落箭 3 秒。'],
 [2,'冰槍','魔法','遠程','冰',4,{int:16},0,'冰屬性單體攻擊，命中後減速 30%。'],[2,'雷擊','魔法','遠程','雷',7,{int:22},0,'雷屬性攻擊，麻痺並打斷預備動作。'],
 [2,'震退波','魔法','近身範圍','',4,{},0,'以自己為中心放出魔力震波，推開周圍敵人（要拿法杖）。'],
 [3,'火焰附魔','附魔','','火',5,{int:14,str:10},0,'開關技能：開啟期間普攻與劍技帶火，傷害提高 15%，每秒消耗魔力。'],[3,'冰霜附魔','附魔','','冰',8,{int:20,str:14},1,'開關技能：開啟期間普攻帶冰，連中同一隻 4 次（間隔不超過 4 秒）凍住 1 秒、菁英 0.5 秒，凍完 8 秒內不再疊；每秒消耗魔力。'],
 [3,'守護之光','防禦','','',9,{int:22,end:16},1,'自己與隊友得到護盾 6 秒。'],
 [0,'烈焰斬','物理','近戰','火',9,{str:24,int:16},1,'火焰新月斬，留下燃燒的地面。'],[0,'雷光突刺','物理','近戰','雷',10,{agi:24,int:16},1,'雷屬性突刺，麻痺沿線敵人。']];
const SKW2_ST={str:'力量',agi:'敏捷',acc:'命中',int:'智力',luk:'幸運',end:'耐力'};
const skw2Tags=(t,r,el,rare)=>`<span class="sk2tags">${rare?'<i class="rare">稀有</i>':'<i class="basic">基礎</i>'}<i>${t}</i>${r?`<i>${r}</i>`:''}${el?`<i class="el el-${el}">${el}</i>`:''}</span>`;
const SKW_TABS=[['劍技',['cleave','dash','pierce','flurry','kick','blade','quake','judge','reap']],['弓術',[]],['魔法',['fire','missile']],['輔助',['wall','heal','warcry','blink']],['獨特',['thousand_cranes']]];
function skillRequirement(k){
 const m=SKW2_META[k];
 return SKW2?m:{lv:SK_UNLOCK[k],req:{}};
}
function skillEligible({lv,req},stats){
 return GROW.lv>=lv&&Object.entries(req).every(([k,n])=>stats[k]>=n);
}
function skillConditions({lv,req,rare},stats){
 const values=Object.entries(req).map(([k,n])=>`<em class="${stats[k]>=n?'ok':'no'}">${SKW2_ST[k]} ${n}${stats[k]>=n?'':'（目前 '+stats[k]+'）'}</em>`).join('');
 return `<span class="sk2cond">學習條件：<em class="${GROW.lv>=lv?'ok':'no'}">Lv.${lv}</em>${values}${rare?'<em class="orbq">對應天賦球</em>':''}</span>`;
}
function skillReadOnly(){return SKW2||window.__inv?.INV?.cosmeticDemo||window.RCMP?.writable===false}
function learnSkill(k){
 if(SK[k]?.orbItem)return v2Learn(k);   // 專屬天賦球技能：只走專屬球的交易，普通天賦球不能學
 if(skillReadOnly()||!GROW.core||GROW.bad||!Object.hasOwn(SK_UNLOCK,k)||!SK[k]||!skLocked(k)||GROW.orb<1)return false;
 if(!skLvOk(k))return false;
 GROW.orb--;GROW.sk.push(k);
 if(growSave('learn'))return true;
 GROW.sk.pop();GROW.orb++;toast('存檔失敗，請稍後再學習');return false;
}
function refreshLearning(){refreshSkillKeys();if(!skw.hidden)skwRender()}
window.addEventListener('rc:cosmetics',refreshLearning);
if(SKW2)window.addEventListener('rc:grow',e=>{if(e.detail?.why==='alloc')refreshLearning()});
function skwToggle(open){const o=open??skw.hidden;if(o===!skw.hidden)return;if(o&&window.RC_MODAL)return;skw.hidden=!o;if(o)hbMeasureTop();panelSound(o);window.RC_MODAL=o;if(gameInput)gameInput.reset();if(!o){hbCancel();hbPick=null}skwRender()}
/* 12-17 T119 A8：學之前就看得到效果（數值取技能資料，Ⅰ 階基礎值） */
const SK_FX={
 cleave:S=>'朝前方 '+S.len+' m 直線重斬，路上的敵人都會被砍到。',
 quake:S=>'跳起踏地，周圍 '+S.r+' m 內的敵人受到傷害。耐力越高，傷害越高。',
 flurry:S=>'向前連砍 '+S.n+' 刀，每刀基礎傷害 '+S.dmg+'，最後一刀的傷害為 1.6 倍。',
 pierce:S=>'向前突刺 '+S.lunge+' m，刺穿前方 '+S.len+' m 內的敵人。',
 kick:S=>'近身一腳破勢，打斷敵人正在預備的攻擊。',
 judge:S=>'向前躍進最多 '+S.leap+' m，落下光劍，落點周圍 '+S.r+' m 受到重擊。',
 reap:S=>'向前揮掃 '+S.range+' m，攻擊角度約 '+Math.round(S.arc*360/Math.PI)+'°。',
 wall:S=>S.dur+' 秒內受到的傷害減少 '+Math.round(S.cut*100)+'%，也不會被擊退。',
 blade:S=>'擲出飛刃，射程 '+S.range+' m。',
 fire:S=>'射出火球，命中後周圍 '+S.r+' m 內的敵人一起受傷。',
 heal:S=>'回復 '+S.heal+' 點生命。',
 warcry:S=>S.dur+' 秒內造成的傷害 ×'+S.mul+'。',
 blink:S=>'瞬間移到 '+S.range+' m 內目標的背後（沒有目標就往前 6 m），之後 '+S.dur+' 秒內的下一擊必定暴擊。',
 missile:S=>'連發 '+S.n+' 枚追蹤魔彈，射程 '+S.range+' m。'};
function skwDesc(k){const S=tiered(SK[k],tierOf(k));const a=[];const fx=SK_FX[k];if(S.dmg&&k!=='flurry')a.push('基礎傷害 '+Math.round(S.dmg*(S.n||1)));if(S.heal&&!fx)a.push('治療 '+S.heal);a.push('魔力 '+S.mp,'冷卻 '+chNum(GROW.core?GROW.core.cooldown(S,D.cooldownCut):S.cd)+' 秒');return (fx?fx(S):'')+a.join('　')}
function learnAndPlace(k){if(!learnSkill(k))return;rca('talent');   /* 12-17 T119 A2：自動放進空格時直接說第幾格、按哪個鍵，格子閃一下；快捷列滿了才教拖曳替換 */
  const had=HB.findIndex(q=>q&&q.t==='sk'&&q.id===k),e=had>=0?had:HB.indexOf(null);if(had<0&&e>=0)hbSet(e,{t:'sk',id:k});else hbRender();skwRender();
  if(e>=0){const key=gameInput?gameInput.label('skill'+(e+1)):String(e+1);toast('學會「'+SK[k].name+'」：已放在'+hbWhere(e)+(key==='—'?'，請先設定這格的按鍵':'，按 '+key+' 施放'));hbFlash(e)}
  else toast('學會「'+SK[k].name+'」：快捷列已滿，把它拖到要替換的格子上')}
function skwRender(){if(skw.hidden)return;return skFrame();
}
function legacySkillPreview(){
 const unique=skwTab===4,list=SKW_TABS[skwTab][1],stats=SKW2?growStats():null;
 const rows=list.filter(k=>SK[k]&&(unique||!undiscovered(k))).map(k=>{
  const got=!skLocked(k),m=SKW2_META[k],req=skillRequirement(k),ok=skillEligible(req,stats);
  let action;
  if(got){
   const i=HB.findIndex(q=>q&&q.t==='sk'&&q.id===k);
   action=`<span class="st">${i>=0?'在'+hbWhere(i):SKW2?'已學會':'已學會・拖到快捷列'}</span>`;
  }else if(unique)action=window.__inv?.INV?.count(SK[k].orbItem)>0?`<button data-learn="${k}" ${canLearnOrb(k)?'':'disabled'}>學習（專屬獨特天賦球 ×1）</button>`:'<span class="st lock">需要專屬獨特天賦球</span>';
  else if(window.__inv?.INV?.cosmeticDemo&&!SKW2)action='<span class="st lock">試穿期間不可學習</span>';
  else if(!ok)action='<span class="st lock">未達條件</span>';
  else if(SKW2)action=`<span class="st ok2">${m.rare?'有天賦球即可學':'條件已達'}</span>`;
  else action=`<button data-learn="${k}" ${GROW.orb>0&&GROW.core&&!skillReadOnly()?'':'disabled'}>學習（天賦球 ×1）</button>`;
  const dash=k==='dash'?'衝到目標面前，命中目標時必定暴擊，並打斷牠的預備動作。沒有目標時向前短衝 3 m。':'';
  return `<div class="row${got?' got':''}${hbPick&&hbPick.id===k?' pick':''}" data-k="${k}">${skIc(k)}<div class="tx"><b>${SK[k].name}${unique?'':skw2Tags(m.t,m.r,m.el,m.rare)}</b><small>${dash}${skwDesc(k)}${WS?.lacks(k,handKind())?`<em class="lack">${WS.lacks(k,handKind())}</em>`:''}</small>${unique?'':skillConditions(req,stats)}</div>${action}</div>`;
 }).join('')+(SKW2?SKW2_PLAN.filter(p=>p[0]===skwTab).map(([tab,name,t,r,el,lv,req,rare,desc])=>
  `<div class="row plan"><span class="sk2ph">${name[0]}</span><div class="tx"><b>${name}${skw2Tags(t,r,el,rare)}</b><small>${desc}</small>${skillConditions({lv,req,rare},stats)}</div><span class="st lock">提案中</span></div>`).join(''):'');
 skw.innerHTML=`<div class="hd"><strong>技能</strong>${unique?'':`<span class="orb">天賦球 ×${GROW.orb}</span>`}<button class="x" data-x>關閉</button></div><div class="tabs">${SKW_TABS.map((t,i)=>`<button data-tab="${i}" class="${i===skwTab?'on':''}">${t[0]}</button>`).join('')}</div>${LO?.other()?`<div class="hand"><span>快捷列跟著武器換，現在設定的是 <b>${handTag()}</b></span><button data-hand>改設定${LO.on?'主武器':'副武器'}・${WS.KINDS[LO.other()].name}</button></div>`:''}${SKW2&&!unique?'<p class="note sk2demo">示範版僅供檢視。灰色列為提案中的技能，無法學習或調整快捷列。</p>':''}<div class="body">${rows||'<p class="soon">之後開放</p>'}</div><p class="note">${unique?'':SKW2?'能力條件包含外觀加成。':'每升一級可獲得 1 顆天賦球。已學會的技能可拖到快捷列，也可點選後再點格子。'}</p>`;
 skw.querySelector('[data-x]').onclick=()=>skwToggle(false);
 skw.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{skwTab=+b.dataset.tab;skwRender()});
 const hand=skw.querySelector('[data-hand]');if(hand)hand.onclick=swapEdit;
 if(SKW2)return;
 skw.querySelectorAll('[data-learn]').forEach(b=>b.onclick=ev=>{ev.stopPropagation();const k=b.dataset.learn;learnAndPlace(k)});
 skw.querySelectorAll('.row.got').forEach(r=>r.addEventListener('pointerdown',ev=>{if(ev.target.closest('button'))return;ev.preventDefault();const q={t:'sk',id:r.dataset.k};hbDragStart(ev,q,-1)}))}
addEventListener('rc:open-skills',e=>{e.preventDefault();skwToggle()});
addEventListener('keydown',e=>{
 if(skw.hidden||e.repeat||!gameInput)return
 const key=gameInput.panelKey(e)
 if(key&&gameInput.action(key)==='swap'){e.preventDefault();e.stopImmediatePropagation();swapEdit();return}
 if(!key||(key!=='Escape'&&gameInput.action(key)!=='skills'))return
 e.preventDefault();e.stopImmediatePropagation();skwToggle(false)
},true);
// ===== ENCHANT BEGIN =====
// ---------- 0.17 火焰附魔、冰霜附魔：開關技能（12-21 製作人定案規則；數值出處見 dev/docs/stats_v2/claude_draft.md「附魔」） ----------
// 規則：學會後按一次開、再按一次關。開啟當下先扣第一秒，之後每滿 1 秒扣一次；扣不起下一秒就自動解除並提示「魔力不足，附魔已解除」。
//   每秒扣魔力上限的 3%（火）／4%（冰），至少 3／4 點，四捨五入成整數。自然回魔是每秒上限的 1.33%（滿條 75 秒），所以任何智力都是淨減，不能永遠開著。
//   兩種只能開一種：開另一種時直接換（特效端 setEnchantFX 負責舊的熄滅／融化轉場，再點燃新的）。開關不吃共用冷卻，開啟後該招 1 秒內不能再開。
//   火：普攻與劍技（破勢踢除外）命中傷害 ×1.15。冰：普攻命中疊霜，上一層 4 秒內再命中才累積，滿 4 層凍結 1 秒（菁英 0.5 秒），之後 8 秒內不再疊霜。
//   倒下、開始敲礦、技能被移除（換角、重設）時自動解除。狀態不存檔：重新登入一律關閉。
// 特效只呼叫 Astra 的入口 setEnchantFX(element)（或 contactFX.setEnchant），模組不存在就略過，兩邊可以分開合併。
// 多人：狀態放在 presence.enchant（mp.js），凍結經 mobsync 的 'f' 事件交給主控。
// 為了少和僵直、審查修正衝突，這區用「包住原函式」接 trySkill、hitMob、skillHit、stepBuffs、stepSkBar、skwRender、skwDesc，不改原本的程式行。
const ENCH={
 fire:{id:'enFire',name:'火焰附魔',glyph:'炎',col:0xff7a3a,pct:.03,min:3,dmg:.15,lv:5,req:{int:14,str:10}},
 ice:{id:'enIce',name:'冰霜附魔',glyph:'霜',col:0x8fd8ff,pct:.04,min:4,stacks:4,keep:4,freeze:1,freezeElite:.5,lock:8,lv:8,req:{int:20,str:14},rare:1},
 cd:1};
const EN={on:null,left:0,clock:0};
const enchEl=id=>id===ENCH.fire.id?'fire':id===ENCH.ice.id?'ice':null;
const enchDrain=el=>Math.max(ENCH[el].min,Math.round((D.maxMp||0)*ENCH[el].pct));
const enchMining=()=>!!(window.__mine?.MN?.on||CB.sword?.userData?.pick);
for(const el of ['fire','ice']){const E0=ENCH[el];
 SK[E0.id]={name:E0.name,glyph:E0.glyph,col:E0.col,toggle:el,cd:ENCH.cd,cast:0,at:0,noTier:1,...(E0.rare?{rare:1}:{}),get mp(){return enchDrain(el)}};
 SK_UNLOCK[E0.id]=E0.lv}
// 技能視窗：新版有「輔助」頁就放那裡（並拿掉提案中的同名列），舊版放「魔法」頁。不改 SK_B（施放分流用）。
{const t=SKW_TABS.find(x=>x[0]==='輔助')||SKW_TABS.find(x=>x[0]==='魔法');if(t)t[1]=[...t[1],ENCH.fire.id,ENCH.ice.id]}
if(typeof SKW2_META==='object')for(const el of ['fire','ice']){const E0=ENCH[el];SKW2_META[E0.id]={t:'附魔',el:el==='fire'?'火':'冰',lv:E0.lv,req:E0.req,...(E0.rare?{rare:1}:{})}}
if(typeof SKW2_PLAN==='object')for(let i=SKW2_PLAN.length-1;i>=0;i--)if(SKW2_PLAN[i][1]===ENCH.fire.name||SKW2_PLAN[i][1]===ENCH.ice.name)SKW2_PLAN.splice(i,1);
// 跟附魔特效入口使用同一種刀擊分類，獨立於暴擊與傷害等級。
function enchVisual(blade){return !blade||!EN.on?0:EN.on==='ice'?blade+2:blade}
function enchFX(el){try{if(typeof setEnchantFX==='function')setEnchantFX(el);else contactFX?.setEnchant?.(el)}catch(e){console.warn('附魔特效',e)}}
// 狀態改變只走這裡：特效、廣播（mp.js 收 rc:enchant）、提示、技能窗
function enchSet(el,why){const was=EN.on;if(was===el)return false;EN.on=el;EN.left=el?1:0;enchFX(el);window.__rcEnchant=el;
 dispatchEvent(new CustomEvent('rc:enchant',{detail:{element:el,from:was,why}}));
 if(why==='mp')dmgNum(headPos(),'魔力不足，附魔已解除','warn');else if(why==='mine')dmgNum(headPos(),'拿出礦鎬，附魔已解除','warn');
 if(!skw.hidden)skwRender();return true}
function enchTry(id){const el=enchEl(id),S=SK[id];if(!el)return false;
 if(skLocked(id)){dmgNum(headPos(),skLvOk(id)?'尚未學會（'+skillOpenHint()+'）':'Lv.'+SK_UNLOCK[id]+' 才能學','warn');return false}
 if(CB.dead||CCMODE)return false;
 if(EN.on===el){enchSet(null,'manual');return true}   // 關閉永遠可以，不看冷卻與魔力
 if(enchMining()){dmgNum(headPos(),'敲礦中不能附魔','warn');return false}
 if((CB.skCd[id]||0)>0){dmgNum(headPos(),'冷卻中','warn');return false}
 const c=enchDrain(el);if(CB.mp+1e-9<c){dmgNum(headPos(),'魔力不足','warn');return false}
 CB.mp-=c;CB.skCd[id]=castCooldown[id]=ENCH.cd;enchSet(el,EN.on?'swap':'on');showMove(S.name);return true}
function enchStep(dt){EN.clock+=dt;if(!EN.on)return;const el=EN.on;
 if(CB.dead)return enchSet(null,'dead');if(skLocked(ENCH[el].id))return enchSet(null,'lost');if(enchMining())return enchSet(null,'mine');
 EN.left-=dt;while(EN.left<=1e-6){const c=enchDrain(el);if(CB.mp+1e-9<c)return enchSet(null,'mp');CB.mp-=c;EN.left+=1}}
// 霜層記在野獸 cb.enchFrost（完整名稱，避免和其他欄位撞名）。peek 只判斷這一下會不會凍結，命中確定後才 commit。
function enchFrost(m,commit){const I=ENCH.ice,c=m.cb;if(EN.on!=='ice'||!c||c.st==='dead')return 0;const f=c.enchFrost||(c.enchFrost={n:0,t:-1e9,lock:-1e9});
 if(EN.clock<f.lock)return 0;const n=(EN.clock-f.t>I.keep?0:f.n)+1;if(!commit)return n>=I.stacks?1:0;
 f.t=EN.clock;if(n<I.stacks){f.n=n;return 0}f.n=0;f.lock=EN.clock+I.lock;return c.elite?I.freezeElite:I.freeze}
function enchFreeze(m,sec){const c=m.cb;if(!c||c.st==='dead'||!(sec>0))return;dmgNum(m.g.position.clone().add(new THREE.Vector3(0,(c.h||.6)+1.4,0)),'凍結','stag');
 if(m.net?.follow){m.net.freeze?.(sec);return}mobStagger(m,sec)}
const enchBlade=o=>!o?.magic&&!o?.kind&&!!CB.cast&&SK_KEYS.includes(CB.cast.id)&&CB.cast.id!=='kick';
{const base=trySkill;trySkill=function(id){return SK[id]?.toggle?enchTry(id):base(id)}}
{const base=hitMob;hitMob=function(m,a,dx,dy){if(!EN.on||!m.cb)return base(m,a,dx,dy);
 const n0=CB.stats.hits;base(m,EN.on==='fire'?Object.assign({},a,{dmg:a.dmg*(1+ENCH.fire.dmg)}):a,dx,dy);
 if(EN.on==='ice'&&CB.stats.hits!==n0){const s=enchFrost(m,true);if(s)enchFreeze(m,s)}}}   // 失手不算命中，不疊霜
{const base=skillHit;skillHit=function(m,dmg,o){return base(m,EN.on==='fire'&&enchBlade(o)?dmg*(1+ENCH.fire.dmg):dmg,o)}}
{const base=stepBuffs;stepBuffs=function(dt){base(dt);enchStep(dt)}}
{const base=stepSkBar;stepSkBar=function(){base();for(const s of skEls){const el=SK[s.k]?.toggle;if(!el)continue;const on=EN.on===el;
 if(s.enchOn!==on){s.enchOn=on;s.el.classList.toggle('ench-on',on);s.el.dataset.ench=el}s.el.classList.toggle('nomp',!on&&CB.mp<enchDrain(el))}}}
{const base=skwDesc;skwDesc=function(k){const el=SK[k]?.toggle;if(!el)return base(k);const E0=ENCH[el],n=enchDrain(el);
 return (el==='fire'?'開啟後普攻與劍技傷害 +'+Math.round(E0.dmg*100)+'%（火屬性）。':'開啟後普攻命中疊霜，'+E0.keep+' 秒內累積 '+E0.stacks+' 層就凍結目標 '+E0.freeze+' 秒（菁英 '+E0.freezeElite+' 秒），之後 '+E0.lock+' 秒內不再疊霜。')+
  '再按一次關閉；和'+(el==='fire'?'冰霜':'火焰')+'附魔只能開一種。　每秒魔力 '+n+'（魔力上限 '+Math.round(E0.pct*100)+'%），不夠就自動解除'}}
{const base=skwRender;skwRender=function(){base();if(skw.hidden)return;for(const el of ['fire','ice']){const r=skw.querySelector('.row[data-k="'+ENCH[el].id+'"]');if(!r)continue;
 const on=EN.on===el;r.classList.toggle('ench-on',on);r.dataset.ench=el;const b=r.querySelector('.tx b');if(on&&b&&!b.querySelector('.enchTag'))b.insertAdjacentHTML('beforeend','<em class="enchTag">開啟中</em>')}}}
{const st=document.createElement('style');const B=x=>x.split(',').map(s=>s+','+s.replace('#skBar','body[data-ui] #skBar')).join(',');st.textContent=   // 版面主題（hud2.css）用 body[data-ui] 加 !important 蓋框線，這裡兩種都寫
 B('#skBar .sk.ench-on')+'{box-shadow:inset 0 0 0 2px #ffb45a,0 0 12px 2px #ff7a3aaa!important;border-color:#ffc27a!important;animation:rcEnchOn 1.6s ease-in-out infinite}'+
 B('#skBar .sk.ench-on[data-ench=ice]')+'{box-shadow:inset 0 0 0 2px #9fe3ff,0 0 12px 2px #5cc8ffaa!important;border-color:#bfefff!important}'+
 '#skBar .sk.ench-on::after{content:"開";position:absolute;right:2px;top:2px;z-index:3;font:800 10px/1 system-ui;padding:2px 3px;border-radius:4px;background:#e0702ee6;color:#fff;text-shadow:0 0 2px #000}'+
 '#skBar .sk.ench-on[data-ench=ice]::after{background:#2f8fc8e6}#skBar .hbTop .sk.ench-on::after{font-size:9px;padding:1px 2px}'+
 '@keyframes rcEnchOn{50%{filter:brightness(1.18)}}@media (prefers-reduced-motion:reduce){#skBar .sk.ench-on{animation:none}}'+
 '#skWin .row.ench-on{border-color:#ffb45a;box-shadow:inset 0 0 0 1px #ffb45a55}#skWin .row.ench-on[data-ench=ice]{border-color:#9fe3ff;box-shadow:inset 0 0 0 1px #9fe3ff55}'+
 '#skWin .enchTag{margin-left:8px;padding:0 7px;border-radius:999px;font:600 11.5px/18px var(--pm-sans,system-ui);font-style:normal;color:#fff;background:#d9692ecc;vertical-align:2px}#skWin .row[data-ench=ice] .enchTag{background:#2f8fc8cc}'+
 '.mpName .mpEnch{display:block;margin-top:1px;font:700 10px/1.2 system-ui;font-style:normal;color:#ffb070;text-shadow:0 0 3px #000}.mpName .mpEnch[data-el=ice]{color:#a8e6ff}';
 document.head.appendChild(st)}
window.__enchant={get on(){return EN.on},ENCH,EN,drain:enchDrain,toggle:id=>trySkill(id)};
// ===== ENCHANT END =====
// ---------- v0.20 技能視窗（畫面在 dev/game/skill_window.mjs、規則在 skill_rules.mjs） ----------
// 新版預設啟用。升階與稀有天賦球存在 rc_grow 的 skT、orbS（GROW.xtra 本來就會原樣寫回）。
// 新招式要等動作與施放接好、登記進 SK 才算開放（live）；在那之前視窗看得到、不能學。
const SW20={arms:()=>LO,swapBar:swapEdit,late:null,post:null,scars:[]};
if(window.RC_SK020&&!SKW2)Promise.all([import('./dev/game/skill_window.mjs'),import('./dev/game/skill_rules.mjs')]).then(([W,R])=>{
 const grow=()=>R.growView({lv:GROW.lv,sk:GROW.sk,orb:GROW.orb,skT:GROW.xtra?.skT,orbS:GROW.xtra?.orbS});
 const sync=()=>{CB.skTier=grow().skT};
 // 學會、扣球、升階一次寫入；寫不進去就整筆還原
 const commit=n=>{const was=[GROW.sk,GROW.orb,GROW.xtra];GROW.sk=n.sk;GROW.orb=n.orb;GROW.xtra=R.growPatch(GROW.xtra||{},n);delete GROW.xtra.sk;delete GROW.xtra.orb;
  if(growSave('learn')){sync();return true}[GROW.sk,GROW.orb,GROW.xtra]=was;return false};
 const live=id=>!R.NEW[id]||!!SK[id]||window.RC_SK020==='all';
 const swap=()=>SW20.arms(),slot=id=>{const i=HB.findIndex(q=>q?.t==='sk'&&q.id===id);return i<0?'':hbWhere(i)};
 // 放進「裝著那把武器」的那一套；另一套沒開著，直接改它的存檔
 function put(id){const L=swap(),on=L?.on||0,key=i=>(i?'rc_hotbar2_':'rc_hotbar_')+(localStorage.getItem('rc_cid')||'0');let other=[];
  if(L)try{other=JSON.parse(localStorage.getItem(key(1-on))||'[]')||[]}catch(e){}
  while(other.length<HB_N)other.push(null);
  const bars=on?[other,HB]:[HB,other],q=R.placeFor(bars,L?L.slot:['sw'],on,id);
  if(q.bar<0)return'裝上'+R.WEAPON[R.weaponOf(id)]+'後就能放上快捷列';if(q.i<0)return'快捷列已滿，把它拖到要替換的格子上';
  if(q.bar===on){if(!slot(id))hbSet(q.i,{t:'sk',id});hbFlash(q.i);const k=gameInput?.label('skill'+(q.i+1));return'已放在'+hbWhere(q.i)+(k&&k!=='—'?'，按 '+k+' 施放':'')}
  other[q.i]={t:'sk',id};localStorage.setItem(key(q.bar),JSON.stringify(other));window.__save?.now('hotbar');return'已放進'+(q.bar?'副武器':'主武器')+'的'+hbWhere(q.i)}
 function old(id,t){const S=R.tuned(id,t>1?tiered(SK[id],t):SK[id],GROW.lv),k=S.dmg&&GROW.core?GROW.core.skillPower(id,D,GROW.st.end+(wearBonus.end??0))*GEAR.dmg:0,one=Math.round((S.dmg||0)*k),n=S.n||1;
  return{name:S.name,one,n,all:id==='flurry'?one*(n-1)+Math.round(S.dmg*1.6*k):one*n,heal:S.heal,mp:S.mp,cd:S.cd,S,desc:SK_FX[id]?SK_FX[id](S):skwDesc(id).replace(/　每秒魔力.*$/,'。')}}
 const cooldown=(cd,S)=>S?.toggle||!GROW.core?cd:GROW.core.cooldown({dur:S?.dur,cd},D.cooldownCut);
 const extra=()=>[...(SK.thousand_cranes?['thousand_cranes']:[]),...GROW.sk.filter(id=>id!=='thousand_cranes'&&!R.infoOf(id)&&SK[id])].map(id=>{const q=old(id,1),got=!skLocked(id),has=!got&&window.__inv?.INV?.count(SK[id].orbItem)>0;return{id,name:q.name,unique:true,tier:+got,max:1,rare:false,state:got?'got':has?'ready':'short',need:'',live:true,conds:[],next:null,desc:q.desc,tags:[],slot:slot(id),on:false,
  stats:[{k:'cd',name:'冷卻',v:String(+cooldown(q.cd,q.S).toFixed(1)),unit:'秒'},{k:'mp',name:'魔力',v:String(q.mp)}],action:got?{kind:'max',text:'已學會'}:has?{kind:canLearnOrb(id)?'go':'off',text:'學習（專屬獨特天賦球 ×1）'}:{kind:'max',text:'需要專屬獨特天賦球'}}});
 const SW=W.createSkillWindow(skw,{close:()=>skwToggle(false),drag:(ev,id)=>{ev.preventDefault();hbDragStart(ev,{t:'sk',id},-2)},put:id=>toast(put(id)),swapBar:()=>SW20.swapBar(),
  learn(id){if(skillReadOnly()||!GROW.core||GROW.bad||GROW.lrn||!live(id))return;if(SK[id]?.orbItem)return learnAndPlace(id);const r=R.advance(grow(),growStats(),id,commit);
   if(r.failed)return toast('存檔失敗，請稍後再試（天賦球沒有扣）');if(!r.ok)return;rca('talent');toast(r.tier>1?'「'+(R.NEW[id]||SK[id]).name+'」升到第 '+r.tier+' 階':'學會「'+(R.NEW[id]||SK[id]).name+'」'+(SK[id]?'：'+put(id):''));hbRender()},
  state(){const L=swap(),on=L?.on||0;return{g:grow(),stats:growStats(),d:D,gear:GEAR,hand:L?L.kind():'sw',old,slot,live,on:EN.on?ENCH[EN.on].id:'',extra:extra(),readOnly:skillReadOnly()||!GROW.core,
   cooldown,bar:L?.other()?{now:(on?'副武器・':'主武器・')+R.WEAPON[L.kind()],to:R.WEAPON[L.other()]}:null}}});
 // 進場後閒下來才載技能圖集，不跟進場搶下載
 {const w=setInterval(()=>{if(!entered)return;clearInterval(w);setTimeout(()=>W.warmArt(skw),2500)},1000)}
 {const base=skwToggle;skwToggle=function(open){const shut=skw.hidden;base(open);if(shut&&!skw.hidden)SW.open()}}
 skwRender=function(){if(!skw.hidden)SW.render()};
 {const base=growApply;growApply=function(){base();sync();tuneGrow()}}
 // 既有招的第三輪調整：只有 R.RULE.tune 打開才動。施放時換成調過的那份（新物件），施放中的招式帶著它走，共用的 SK 內容不改
 function tuneGrow(){if(R.RULE.tune&&D.v2)D.spellMul=R.spellGrowth(D.v2.int)}
 {const base=trySkill;trySkill=function(id){const S=SK[id],T=S&&R.tuned(id,S,GROW.lv);if(!S||T===S)return base(id);SK[id]=T;try{return base(id)}finally{SK[id]=S}}}
 {const base=stepSkBar;stepSkBar=function(){base();if(R.RULE.tune)for(const s of skEls){const S=SK[s.k],T=S&&R.tuned(s.k,S,GROW.lv);if(T!==S)s.el.classList.toggle('nomp',CB.mp<T.mp)}}}
 {const base=hbIcon;hbIcon=function(q){const a=q?.t==='sk'?W.iconOf(q.id):null;return a?.cls==='a2'?`<s class="ic a2${q.id==='gsSweep'?' sweepTone':''}" style="background-position:${a.pos}"></s>`:base(q)}}
 // 新招式的施放（dev/game/skill_cast020.mjs）。目前是崩山斬、交叉斬兩招樣板：拿著試用的雙手劍、雙刀才放得出來。
 // 其他玩家的演出另走 v20 事件，命中與傷害走原本的逐擊結算
 async function castInit(R){
  const urls={gs:'c/cast_gs.json?v=bdad8d27d4',tw:'c/cast_tw.json?v=23c5a5c3a7',bo:'c/cast_bo.json?v=8c918eda8d',st:'c/cast_st.json?v=0a5d4e78b5'}
  window.__rcPackMode=true
  // 背包要到進場尾聲才就緒。先照本機記的兩把武器把動作包與特效程式抓好，揭幕不必再等；記錄不符只是白抓一包。
  const ahead={},pack=u=>ahead[u]?.catch(()=>loadJSON(u))||loadJSON(u);
  try{
   const kinds=(JSON.parse(localStorage.getItem('rc_equip_'+localStorage.getItem('rc_cid')))?.slot||[]).filter(k=>Object.hasOwn(urls,k))
   for(const k of kinds)(ahead[urls[k]]=loadJSON(urls[k])).catch(()=>{});
   if(kinds.length){import('./dev/game/skill_load020.mjs').catch(()=>{});import('./dev/game/skill_cast020.mjs').then(M=>{for(const k of kinds)M.loadLayers(k).catch(()=>{})}).catch(()=>{})}
  }catch{}
  const initial=await entryHands
  if(!initial.some(k=>['bo','gs','tw','st'].includes(k)))await afterReveal
  const [M,{skillPacks}]=await Promise.all([import('./dev/game/skill_cast020.mjs'),import('./dev/game/skill_load020.mjs')])
  const {request,data}=skillPacks(M,pack,urls)
  data.request=window.__rcSkillPack=request
  await Promise.allSettled(initial.map(request))
  // 沒有裝備的武器在揭幕後逐把預備，換手或遠端先進視野可直接插隊。
  afterReveal.then(async()=>{
   for(const k of Object.keys(urls)){
    if(initial.includes(k))continue
    await new Promise(ok=>setTimeout(ok,120))
    await Promise.allSettled([request(k),weaponTrial?.prepare?.(k,CCH?.api.S?.sex==='f'?'f':'m')])
   }
  })
  const hemi=()=>scene.children.find(o=>o.isHemisphereLight),lit={dir:new THREE.Vector3(),sun:new THREE.Color(),ambient:new THREE.Color()};
  // Meshy 石塊：解壓、置中、縮到最長邊 1 公尺
  // 不走 loadGLB 的排隊：進場時前面排著上百棟建築，等輪到它早就放完第一招了；三顆合計不到 1 MB
  const stone=async n=>{const f='m/'+n+'.json',r=await asset(f);if(!r.ok)throw new Error(f+' '+r.status);const t=await r.text();if(t.trimStart()[0]!=='{')throw new Error(f+' 不是模型檔：伺服器回傳了別的內容，多半是這個分支沒有這個檔');const g0=(await parseLevel(f,JSON.parse(t))).scene;let mesh=null;g0.updateMatrixWorld(true);g0.traverse(o=>{if(o.isMesh&&!mesh)mesh=o});const src=mesh.geometry,g=new THREE.BufferGeometry(),p=new THREE.Vector3();
   for(const k of['position','normal','uv']){const at=src.attributes[k];if(!at)continue;const d=at.isInterleavedBufferAttribute?at.data.array:at.array,z=at.normalized?1/({Int8Array:127,Uint8Array:255,Int16Array:32767,Uint16Array:65535}[d.constructor.name]||1):1,n=at.itemSize,out=new Float32Array(at.count*n);for(let i=0;i<at.count;i++){out[i*n]=at.getX(i)*z;out[i*n+1]=at.getY(i)*z;if(n>2)out[i*n+2]=at.getZ(i)*z}g.setAttribute(k,new THREE.BufferAttribute(out,n))}
   g.setIndex(src.index);g.applyMatrix4(mesh.matrixWorld);g.computeBoundingBox();const b=g.boundingBox,c=b.getCenter(p),k=1/Math.max(b.max.x-b.min.x,b.max.y-b.min.y,b.max.z-b.min.z);g.translate(-c.x,-c.y,-c.z);g.scale(k,k,k);return{geometry:g,material:mesh.material}};
  const ST=M.createCaster({T:THREE,scene,P,CB,hero:()=>hero,root:()=>heroRoot,sex:()=>CCH?.api?.S?.sex||'m',mixer:()=>heroMix,acts:()=>heroActs,D:()=>D,
   hand:()=>SW20.arms()?.kind()||window.__mpHost?.weaponTrial?.choice||'sw',tier:id=>window.RC_SK020==='all'?Math.max(1,R.tierOf(R.growView({sk:GROW.sk,skT:GROW.xtra?.skT}),id)):R.tierOf(R.growView({sk:GROW.sk,skT:GROW.xtra?.skT}),id),
   aim:aimAt,
   place(x,y){
    // 只試落腳處。沿線檢查固定障礙，允許越過目標本身，不在牆前留下半程位移。
    const n=Math.ceil(Math.hypot(x-P.X,y-P.Y)/.18);
    let h=P.y;
    for(let i=1;i<=n;i++){
     const X=P.X+(x-P.X)*i/n,Y=P.Y+(y-P.Y)*i/n,g=heroFloor(X,Y,h+.05);
     if(!Number.isFinite(g)||Math.abs(g-h)>STEP||blocked(X,Y,g,true)||g+CLEAR>deckCeiling(X,Y,g))return false;
     h=g;
    }
    if(!P.onG||Math.abs(h-P.y)>STEP||!tryMove(x,y))return false;
    P.y=h;return true;
   },
   // 滑行走正式的 tryMove（牆、柱、建築、其他玩家、大型野獸照擋），每步不超過 0.2 公尺。
   // 看下一步與前方 0.6、1.2 公尺：比 45 度還陡就停在邊上（和往上最多走 45 度同一標準；遊戲在 49 度以上會自己往下滑），不管這一格腳有沒有離地。下坡時每一步都貼回地面，不會變成飛出去
   move(ds,dir,pass){if(!pass)return tryMoveSwept(P.X+Math.sin(dir)*ds,P.Y+Math.cos(dir)*ds);const n=Math.ceil(ds/.2),fx=Math.sin(dir),fy=Math.cos(dir),k=ds/n,ground=P.onG&&!P.swim;SLIP=pass?R.canPass:null;
    try{for(let i=0;i<n;i++){const f=P.y+.05,at=q=>heroFloor(P.X+fx*q,P.Y+fy*q,f),h0=at(0);if(!P.swim&&(h0-Math.min(at(k),at(.6))>.6||h0-at(1.2)>1.2))break;if(!tryMove(P.X+fx*k,P.Y+fy*k))break;
     if(ground){const g=heroFloor(P.X,P.Y,P.y+.05),d=P.y-g;if(d>0&&d<.45&&!blocked(P.X,P.Y,g)){P.y=g;P.vy=0}}}}finally{SLIP=null}},

   mobs:()=>MOBS,enemies:cbEnemies,can:canAct,draw:id=>waitBlade(id),cooldown:(s,id)=>castCooldown[id]=cooldown(s),
   // 原式 skillHit 一字不改：結算那一下借用同樣是物理刀招的重斬（攻擊力、刀刃命中聲），僵直招式力換成這一招自己的
   // later＝迴身橫掃：扣血、僵直照舊當下結算；火花、亮邊、接觸閃光、附魔光、跳字、叫聲、命中聲交給它，等劍掃到那一隻才播。三隻的份不再擠在命中那一格
   shareSound:(...a)=>window.RC_SK020&&window.__mobSync?.sound?.(...a),
   visual:(...a)=>window.RC_SK020&&window.__mobSync?.visual(...a),hitPoint,
   hit(m,dmg,S,h,later){const c=CB.cast,id=c?.id,was=SV2,glint=contactFX,lit0=m.cb.flash||0,own=[dmgNum,hitEnchantFX,rca];let spark;if(c&&S.kind!=='magic')c.id='cleave';
    if(later){const[num,ench,cry]=own;
     dmgNum=(p,...r)=>{const q=p.clone();later(()=>num(q,...r))};hitEnchantFX=(a,b,p,h)=>{const q=p.clone();later(()=>ench(a,b,q,h))};
     rca=(ev,v,r)=>{if(!RCA?.ready)return false;later(()=>{if(!cry(ev,v,r)&&ev==='beastHit')sfx('hitH',v,r)});return true};
     if(glint)contactFX={...glint,emit:(p,...r)=>{const q=p.clone();later(()=>glint.emit(q,...r))}};const dir=Math.atan2(P.Y-m.Y,P.X-m.X);
     spark={hit:(_,p,grade)=>{const q=p.clone();later(()=>{ST.fx.strike(q,dir,grade);burst(q,[4,8,12,16][grade],0xe6dcff,5+grade,.26)})}}}
    if(SV2)SV2=Object.create(SV2,{skillForce:{value:()=>S.force}});
    // 弓招＝物理攻擊 × 遠程加成（skill_rules 的 attackMul）；skillHit 對 blade 只乘遠程加成，物理那份在這裡補上，和技能說明一致
    try{skillHit(m,S.kind==='ranged'?dmg*(D.dmgMul||1):dmg,{contactSound:(res,crit)=>{
     if(!ST.audio)return false;
     if(ST.audio("contact",h))return true;
     const play=()=>ST.audio("impact",h,[res,crit,!!S.brk]);
     if(later)later(play);else play();
     return true;
    },ignore:S.ignore,guardAdd:h.add,stag:S.stag,slow:(S.slow||S.root||S.sunder)?h:null,kind:S.kind==='magic'?'missile':S.kind==='ranged'?'blade':undefined,visual:grade=>{const show=()=>ST.contact?.(m,grade,h.id,h.back);if(later&&h.id!=='chainBolt')later(show);else show()},strong:!!S.brk,push:S.push,critSure:h.sure,fx:spark,G:S.force>=4?FEEL.crush:FEEL.skill})}finally{SV2=was;contactFX=glint;[dmgNum,hitEnchantFX,rca]=own;if(c)c.id=id}
    if((h.id==='bowEagle'||h.id==='bowRain'||h.id==='bowBind'||h.id==='bowTriple')&&(QN==='ultra'||QN==='extreme')&&m.cb.flash>lit0){m.cb.flash=Math.max(lit0,.21*m.cb.flash);mobFlash(m,0)}
    if(later){const mc=m.cb,f=mc.flash,tone=mc.ftone;if(f>lit0){mc.flash=lit0;mc.rim?.set(0,0,0);later(()=>{mc.flash=Math.max(mc.flash,f);mc.ftone=tone;mobFlash(m,0)})}}},
   stamp:m=>MOBS.includes(m)&&m.g?.visible?(m.net?.gen||0)+':'+m.g.id:'',
   hold:(n,t,fd=.05)=>hHold(n,t,fd),done:afterAction,say:t=>dmgNum(headPos(),t,'warn'),name:showMove,sfx,recording:(key,v,r)=>rca(key,v,r),stop:s=>{CB.hs=Math.max(CB.hs,s)},shake:(k,x,z)=>{CB.shake=Math.max(CB.shake,k);camKick(x,-z,k)},
   wardSolid:(x,y,z)=>solidAt(x+600,550-z,y),
   height:(x,z)=>walkTop(x+600,550-z,P.y+.4),rocks:()=>Promise.all(M.MODELS.map(n=>stone(n+(QN==='low'||QN==='mid'?'f':'')))),camera:()=>camera,grade:()=>Math.max(0,['low','mid','high','ultra','extreme'].indexOf(QN)),
   night:()=>DAYN?.L?Math.min(1,DAYN.L.night)*(DAYN.weight??1):0,   // 0 白天～1 深夜。出招那一刻夜間光照還沒套上，light() 讀到的永遠是白天
   light(){const h=hemi();lit.dir.copy(sun.position).sub(sun.target.position);lit.sun.copy(sun.color).multiplyScalar(sun.intensity*.62);lit.ambient.copy(h.color).lerp(h.groundColor,.35).multiplyScalar(h.intensity*.8);return lit}},data);
  {const base=trySkill;trySkill=function(id){return ST.ready(id)?ST.cast(id):base(id)}}
  {const base=stepCast;stepCast=function(dt){return CB.cast?.r20?ST.step(dt):base(dt)}}
  {const base=stepSkillFX;stepSkillFX=function(gdt){ST.tick(gdt);base(gdt)}}
  // 招式照亮四周：借用劇情提示／附魔武器那一盞點光源（數量不變，著色器不必重編），下一格先還回去再讓晝夜那邊重設
  let lent=null;const L=DNLIGHTS[0];
  SW20.late=()=>{if(lent!==null){L.intensity=lent;lent=null}ST.late(true)};
  SW20.post=()=>{const l=ST.fx.lamp,b=ST.fx.blast;scene.userData.fxWarp=ST.fx.haze;
   if(l&&L&&l.k>L.intensity){lent=L.intensity;L.position.copy(l.at);L.color.copy(l.col);L.distance=l.far;L.intensity=l.k}
   // 倒伏的草：每位玩家的特效各回報自己的幾段，合起來最多四段，新的優先。鍵是「玩家:第幾招」，兩人同時放不會互蓋
   const S=M.scarsOf(SW20.scars);crackPrint.n.value=S.length;S.forEach((z,i)=>{crackPrint.at.value[i].set(z.from.x,z.from.z,z.to.x,z.to.z);crackPrint.k.value[i]=z.spin?-z.k:z.k}); // 負的＝迴身橫掃的一圈
   if(turf){turf.u.turfScars.value=S.length;turf.u.turfScar.value=crackPrint.at.value;turf.u.turfScarK.value=crackPrint.k.value}
   if(turf){turf.u.turfBlastK.value.set(b?b.r:0,b?b.k:0);if(b)turf.u.turfBlast.value.set(b.from.x,b.from.z,b.to.x,b.to.z)}};
  M.joinScars(SW20.scars,()=>ST.fx.scars); // 其他玩家接上後也用 joinScars 掛進來，離線時呼叫它回傳的函式拿掉，再 dispose()
  // 四系施放器、片段與圖示就緒後才開放學習和快捷列。關閉開關時不動舊技能表。
  for(const id of Object.keys(M.READY))if(['st','bo','gs','tw'].includes(R.NEW[id].wp))SK[id]=R.NEW[id];
  hbRender();if(!skw.hidden)SW.render();
  window.__cast20=ST;
 }
 sync();tuneGrow();hbRender();if(!skw.hidden)SW.open();window.__skw20=SW;return skillBoot=castInit(R)}).catch(e=>{
 if(!window.__skw20){skPending='技能載入失敗，請重新整理';if(!skw.hidden)skFrame()}
 console.warn('v0.20 技能模組載入失敗',e)
});
hbLoad();skPageSet(0);
// ---------- 畫面上的條：生命／體力／魔力、目標生命 ----------
// 12-15 晚 製作人：下方三條太細太小看不清楚 → 每條都標名稱與數字（粗細、寬度在 theme_parchment.css）
const hud=document.createElement('div');hud.id='cbHud';hud.className='v2';{const q=new URLSearchParams(location.search).get('ui');let u='c';try{if(q&&/^[abc]$/.test(q))localStorage.setItem('rc_ui2',q);u=localStorage.getItem('rc_ui2')||'c'}catch(e){u=q||'c'}document.body.dataset.ui=/^[abc]$/.test(u)?u:'c'}   /* 12-16 製作人選定介面 C（清透玻璃）為預設；改用 rc_ui2，舊的選樣紀錄不再蓋過預設 */   /* 12-16 製作人：血／魔改到左上一顆圓（中線分開，左血右魔），體力做成外圈，經驗條壓扁拉長貼齊畫面最下方 */
hud.innerHTML='<div class="vit"><div class="orb"><div class="fill hp"><i></i></div><div class="fill mp"><i></i></div><div class="gloss"></div><div class="split"></div>'+
 '<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" class="rb"/><circle cx="50" cy="50" r="46" class="rf"/></svg><div class="lvb" id="vLv">1</div></div>'+
 '<div class="plate"><div class="row hp"><em>生命</em><b></b></div><div class="row mp"><em>魔力</em><b></b></div><div class="row st"><em>體力</em><span class="sbar"><i></i></span><b></b></div></div></div>'+
 '<div class="hpb xp" title="經驗（點一下開啟能力值面板）"><i id="xpI"></i><b id="xpT"></b></div><div class="cbtip"></div>';document.body.appendChild(hud);
// 12-17 23:10 製作人：血魔球改成真的液體（dev/game/vital_orb.mjs），數字寫在球上，右邊的數值板拿掉；球下方顯示倒下保護期倒數
let VORB=null;import('./dev/game/vital_orb.mjs').then(m=>{const o=hud.querySelector('.orb');VORB=m.createVitalOrb(o);const fr=new Image();fr.className='frame';fr.alt='';fr.decoding='async';fr.src='ui/orb_frame.png?v=28a3f06cba';o.appendChild(fr);hud.classList.add('liquid');HUDV.fill(-1)})   /* 12-18 製作人：外框改用 GPT 畫的金環（中間鏤空、上方紅寶石、下方空白銘牌放等級） */.catch(e=>console.log('血魔球載入失敗，沿用舊樣式',e&&e.message));
{const gE=document.createElement('div');gE.className='grace';gE.hidden=true;gE.title='保護期內再倒下，不會扣經驗、也不會掉金幣';hud.querySelector('.vit').appendChild(gE)}
// 12-15 能力值面板（C、rc:open-char 事件或點經驗條）：版面照本體萬獸原野的角色視窗（可分配點數、六項能力列、重設／確認配點、戰鬥數值兩欄），外框用羊皮紙主題。
// 製作人 22:04：先分配、再確認。＋／－只改暫存 chPend（－只能退回這次暫存的點數），能力與戰鬥數值即時預覽「原值 → 新值」；按「確認配點」才寫進 GROW 並存檔（growSave('alloc') → rc:grow）。
// 有暫存沒確認就關閉：先問「要放棄嗎？」。面板開著時同背包一樣暫停遊戲按鍵（RC_MODAL）。
const chP=document.createElement('div');chP.id='chPanel';chP.hidden=true;chP.setAttribute('role','dialog');chP.setAttribute('aria-label','角色');document.body.appendChild(chP);
const chPend={str:0,agi:0,acc:0,int:0,luk:0,end:0};let chAsk=false,chT=-1e9;
function chSum(){let n=0;for(const k in chPend)n+=chPend[k];return n}
function chClear(){for(const k in chPend)chPend[k]=0;chAsk=false}
const chEsc=s=>String(s).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'})[c]);
const chNum=v=>String(Math.round((v+1e-9)*100)/100),chPct=v=>chNum(v*100)+'%';
function chChange(a,b,fmt=chNum,dir=1){
 const from=fmt(a),to=fmt(b);
 return from===to?from:from+' → <i class="'+((b-a)*dir<0?'dn':'up')+'">'+to+'</i>'
}
function chPreview(C,before,after,st){
 const cost=M1H.light.reduce((sum,a)=>sum+a.cost,0);
 const row=(label,a,b,fmt,dir)=>'<div><dt>'+label+'</dt><dd>'+chChange(a,b,fmt,dir)+'</dd></div>';
 let html='<section class="predict"><dl>'+
  row('輕三連耗體',cost*actCost(before),cost*actCost(after),chNum,-1)+
  row('掉落有效幸運',before.lukEff,after.lukEff)+
  (C.PANEL?row('暴擊傷害',before.critDmg,after.critDmg,chPct):row('幸運暴擊加成',before.luckCrit,after.luckCrit,chPct))+
  row('技能冷卻縮短',before.cooldownCut,after.cooldownCut,chPct)+'</dl>';
 html+='<b>已學技能'+(GROW.sk.length>4?' <small>捲動看全部 '+GROW.sk.length+' 招</small>':'')+'</b><small>'+(C.PANEL?C.PANEL.preview:'同級主目標全中時的平均傷害，含裝備與暴擊，不計臨時增益。')+'</small><dl class="skills">';
 for(const k of GROW.sk){
  if(!Object.hasOwn(SK,k))continue;
  const S=tiered(SK[k],tierOf(k));
  const a=C.expected(k,S,before,(GROW.st.end+(wearBonus.end??0)),GEAR),b=C.expected(k,S,after,st.end,GEAR);
  const cd=chChange(C.cooldown(S,before.cooldownCut),C.cooldown(S,after.cooldownCut),chNum,-1);
  html+='<div><dt>'+S.name+'</dt><dd>'+(a===null?'':(S.heal?'回復 ':'')+chChange(a,b))+'</dd><small>冷卻 '+cd+' 秒</small></div>'
 }
 if(!GROW.sk.length)html+='<div>學會技能後可看單次傷害與冷卻。</div>';
 return html+'</dl></section>'
}
// 詳細數據：每一列都是戰鬥真的用的倍率，會受裝備影響的已乘上裝備（stats_panel.test.mjs 逐列和實際出招比對）：[名稱, 取值, 顯示, 1＝越大越好／-1＝越小越好]
const CH_D=[['生命上限',d=>d.maxHp,v=>v,1],['體力上限',d=>d.maxSt,v=>v,1],['魔力上限',d=>d.maxMp,v=>v,1],['魔力回復',d=>d.mpRegen,v=>v.toFixed(1)+' /秒',1],
 ['法術傷害（含裝備）',d=>d.spellMul*GEAR.dmg,chPct,1],['近戰傷害（含裝備）',d=>d.dmgMul*GEAR.dmg,chPct,1],['重擊傷害（含裝備）',d=>d.dmgMul*GEAR.dmg*GEAR.heavy,chPct,1],['飛刃傷害（含裝備）',d=>d.throwMul*GEAR.dmg,chPct,1],
 ['攻擊速度',d=>d.atkSpeed,chPct,1],
 ['移動速度',d=>d.speedMul,chPct,1],['暴擊率（含裝備）',d=>v2CritP(d.crit+GEAR.crit),chPct,1],['普攻失手率',d=>d.miss,chPct,-1],['攻擊與閃避耗體（含裝備）',actCost,chPct,-1],['奔跑耗體',d=>d.stCost||1,chPct,-1],
 ['受到的傷害（含裝備減傷）',d=>d.defMul*(1-(GEAR.dr||0)),chPct,-1],['掉寶與金幣',d=>d.luck,chPct,1]];
// 支撐不足的副作用：試玩版沒有接上的（命中不足→射箭與投擲出手變慢，地圖沒有 aimMul）就只寫支撐關係、不標紅
const CH_NOSIDE={acc:1};
const CH_V2=[['暴擊傷害',d=>d.critDmg,chPct,1],['破甲',d=>d.armorPen,chPct,1],['完美閃避加時',d=>d.dodgeAdd,v=>chNum(v)+' 秒',1]];   // 12-21 新數值 v2 才顯示
// 12-22 製作人：拿掉右欄配點預覽；戰鬥數值區只列主要數值（兩兩一組），詳細數值、技能預估與規則收進「詳細數據」。
// 數值沿用現行公式，不改戰鬥：物理／魔法攻擊＝100×近戰／法術倍率×裝備傷害；物理防禦＝耐力總值（受傷公式的防禦），受傷比例＝防禦倍率×(1−裝備減傷)，同 hurtHero；魔法防禦＝智力總值。
// 魔法防禦目前只顯示並標「尚未生效」（Astra 12-22：不寫減傷比例，免得玩家以為智力已能減傷）；之後屬性怪接上時，受傷公式依攻擊種類改用智力。物理防禦的「受到傷害」以攻勢 8 估算並標明。
let chDetail=false;
const chInt=v=>String(Math.round(v+1e-9));
function chKey(d,st){
 const g=GEAR.dmg||1;
 return {hp:d.maxHp,st:d.maxSt,mp:d.maxMp,patk:100*d.dmgMul*g,matk:100*d.spellMul*g,pdef:st.end,mdef:st.int,
  pin:d.defMul*(1-(GEAR.dr||0)),stc:actCost(d),crit:v2CritP(d.crit+GEAR.crit),cdmg:d.critDmg||1.5,aspd:d.atkSpeed,mspd:d.speedMul}
}
function chMain(D1,D2,s1,s2){
 const a=chKey(D1,s1),b=chKey(D2,s2);
 const card=(k,n,fmt,cls,sub)=>'<div class="kv'+(cls?' '+cls:'')+'"><span>'+n+'</span><b>'+chChange(a[k],b[k],fmt)+'</b>'+(sub?'<small>'+sub+'</small>':'')+'</div>';
 // 小字列：配點讓它變好或變壞時上色。出招消耗放在體力格，力量加太快、耐力跟不上時當場看得到代價。
 const tag=(k,n)=>n+(chPct(a[k])===chPct(b[k])?chPct(b[k]):'<i class="'+(b[k]<a[k]?'up':'dn')+'">'+chPct(b[k])+'</i>');
 return '<section class="cv"><div class="res">'+card('hp','生命',chInt,'hp')+card('st','體力',chInt,'stm',tag('stc','出招消耗 '))+card('mp','魔力',chInt,'mp')+'</div><div class="pair">'+
  card('patk','物理攻擊',chNum)+card('matk','魔法攻擊',chNum)+
  card('pdef','物理防禦',chInt,'',tag('pin','受傷 ')+'（攻勢 8）')+card('mdef','魔法防禦',chInt,'off','尚未生效')+
  card('crit','暴擊率',chPct)+card('cdmg','暴擊傷害',chPct)+card('aspd','攻擊速度',chPct)+card('mspd','移動速度',chPct)+'</div></section>'
}
let chTab='stats',titleRenderer=null,chCleanup=null;
function chDispose(){const fn=chCleanup;chCleanup=null;if(typeof fn==='function')fn()}
function registerCharTab(key,render){
 if(key!=='title'||typeof render!=='function')return false;
 titleRenderer=render;if(!chP.hidden&&chTab===key)chRender();return true
}
function chRender(){chDispose();chP.dataset.page=chTab;const g=window.__grow.get(),C=GROW.core,S=C&&C.STATS;
 if(!S){chP.innerHTML='<div class="ct"><b>能力值</b><button data-x title="關閉（Esc）">✕</button></div><p>能力值載入中……</p>';return}
 if(chSum()>g.pts)chClear();   // 點數被讀檔改少時，暫存作廢（不會扣超過）
 const keys=C.STAT_KEYS||Object.keys(S),st2={},base2={};for(const k of keys){st2[k]=g.effective[k]+chPend[k];base2[k]=GROW.st[k]+chPend[k]}
 const D1=C.derive(growStats(),GROW.lv,GROW.st),D2=C.derive(st2,GROW.lv,base2),used=chSum(),left=g.pts-used,top=chP.scrollTop,skillTop=chP.querySelector('.skills')?.scrollTop||0,detailTop=chP.querySelector('.cdw')?.scrollTop||0;
 const header=`<div class="ct"><b>${chEsc(localStorage.getItem('rc_name')||'旅人')}</b><span>Lv.${g.lv}</span><small class="cx">${g.lv>=C.LV_CAP?'已達第一層的上限':`經驗 ${g.exp} / ${g.need}`}</small><button data-x title="關閉（Esc）">✕</button></div>`+C.tabBar(chTab);
 let h=header+`<div class="cp"><span>可分配點數</span><b>${left}</b></div><div class="crs">`;
 for(const k of keys){const s=S[k],sup=S[s.sup].name,v=st2[k],solo=CH_NOSIDE[k]||C.PANEL&&k==='luk',bad=!solo&&D2.deficit[k]>0;
  const effect=C.PANEL?C.PANEL.eff[k]:k==='int'?'冷卻每點 −1%，上限 30%':k==='luk'?'暴擊每點 +0.4%，上限 +15%':s.eff;
  const side=C.PANEL?s.side:k==='luk'?'只有掉落受限，最多算智力的兩倍':s.side;
  const note=solo?(C.PANEL?.note[k]||(k==='luk'?'單獨配點就有完整效果，不需要其他能力支撐。':'每點增加 0.5% 暴擊率，也能支撐敏捷。')):sup+'支撐缺口 '+chChange(D1.deficit[k],D2.deficit[k],chNum,-1)+'　'+(bad?'':'不足時，')+side;
  h+=`<div class="cr" data-stat="${k}"><img class="ic" src="ui/stats/${k}.webp" alt="" width="44" height="44" decoding="async"><span class="nm">${s.name}</span><span class="val">${chPend[k]?`${GROW.st[k]} → <i>${base2[k]}</i>`:base2[k]}${wearBonus[k]?`<em class="wb" title="外觀加成">+${wearBonus[k]}</em>`:''}</span><span class="eff">${effect}</span>`+
   `<span class="btns"><button data-k="${k}" data-d="-1" ${chPend[k]?'':'disabled'} aria-label="減少${s.name}" title="退回暫存的${s.name}（按住 Shift 點擊可調整 5 點）">－</button><button data-k="${k}" data-d="1" ${left>0?'':'disabled'} aria-label="增加${s.name}" title="增加${s.name}（按住 Shift 點擊可調整 5 點）">＋</button></span>`+
   `<small class="note${bad?' bad':''}">${note}</small></div>`}
 h+=`</div><div class="ca">${used?`<small>暫存 ${used} 點，按「確認配點」才生效</small>`:''}<button data-r ${used?'':'disabled'}>重設</button><button class="go" data-ok ${used?'':'disabled'}>確認配點</button></div><h3 class="cvh"><span>${chDetail?'詳細數據':'主要數值'}</span><button data-detail aria-pressed="${chDetail}">${chDetail?'‹ 返回主要數值':'詳細數據 ›'}</button></h3>`;
 if(chDetail){
  h+='<section class="cdw"><p class="dnote">物理／魔法攻擊是攻擊指數：100＝基準威力（不是每刀的傷害）。力量每點物理攻擊 +1.25、智力每點魔法攻擊 +1.25，再乘武器與裝備倍率；有加成時，每點會再多一些。普攻、重擊與多數技能用攻擊力乘上各自的倍率；震地踏看耐力，飛刃看命中。附魔的額外傷害另計。出招消耗用在攻擊與閃避，已含獸飾；奔跑不受獸飾影響。物理防禦＝耐力總值，受到傷害以同等級、攻勢 8 的野獸估算，已含披肩等裝備減傷；魔法防禦＝智力總值，等有魔法攻擊的野獸登場才生效。</p><dl class="cd">';
  for(const [n,f,fmt,dir] of C.PANEL?CH_D.concat(CH_V2):CH_D)h+='<div><dt>'+n+'</dt><dd>'+chChange(f(D1),f(D2),fmt,dir)+'</dd></div>';
  h+='</dl>'+chPreview(C,D1,D2,st2)+
   '<div class="rules">'+(C.PANEL?C.PANEL.rules:'支撐缺口＝能力值的一半減去支撐值，最低 0。每點加成從第 6 點起算。命中與幸運合計的基礎暴擊率最高 50%，裝備與招式另計。<br>技能先套用段數再縮短冷卻，最短 1.5 秒，持續增益至少為效果時間加 1 秒。共用冷卻仍為 1 秒，進行中的冷卻不變。')+'</div></section>'
 }else h+=chMain(D1,D2,growStats(),st2);
 if(chTab!=='stats')h=header+'<section class="charContent">'+(chTab==='cosmetic'?C.wardrobe(window.__inv?.INV):titleRenderer?'':'<p>稱號尚未開放。</p>')+'</section>';
 if(chAsk)h+='<div class="cask"><div><p>有尚未確認的配點，要放棄嗎？</p><button data-giveup>放棄</button><button class="go" data-back>返回</button></div></div>';
 chP.innerHTML=h;chP.scrollTop=top;const skills=chP.querySelector('.skills');if(skills)skills.scrollTop=skillTop;const cdw=chP.querySelector('.cdw');if(cdw)cdw.scrollTop=detailTop;
 if(chTab==='title'&&titleRenderer)chCleanup=titleRenderer(chP.querySelector('.charContent'));
 if(chAsk)chP.querySelector('[data-back]').focus()}
function chOpen(tab){
 const valid=['stats','title','cosmetic'].includes(tab);
 if(!chP.hidden){if(valid&&!chAsk&&chTab!==tab){chTab=tab;chRender();chP.scrollTop=0}return true}
 chTab=valid?tab:'stats';
 if(window.RC_MODAL){const sh=window.__inv&&window.__inv.SHOP;if(sh&&sh.isOpen())sh.close();if(window.RC_MODAL)return false}   // 背包／裝備開著就換成能力值；任務對話、創角中不開
 chClear();chDetail=false;chP.hidden=false;panelSound(true);window.RC_MODAL=true;if(gameInput)gameInput.reset();chRender();return true}
// force＝不問直接放棄暫存；later＝用按鍵關的，等這個按鍵事件跑完才放開遊戲輸入。回傳 false＝有暫存，已跳出詢問
function chClose(force,later){if(chP.hidden)return true;if(!force&&chSum()>0){chAsk=true;chRender();return false}
 chDispose();chClear();chP.hidden=true;panelSound(false);const off=()=>{
  if(!chP.hidden)return;
  window.RC_MODAL=false;
  // 鍵盤關窗時 hidden 的觀察器先於計時器執行，解除輸入封鎖後再同步 T66 游標。
  if(typeof pointer!=='undefined')pointer?.sync()
 };if(later)setTimeout(off,0);else off();return true}
// 開／關切換：C、點經驗條、rc:open-char 都走這裡；同一下按鍵可能同時觸發按鍵與事件，150 毫秒內只算一次
function chToggle(){const t=performance.now();if(t-chT<150)return;chT=t;if(chP.hidden)chOpen();else chClose()}
// 確認配點：一次檢查總數不超過可用點數，全部寫入後只存一次檔
function chCommit(){const n=chSum();if(!n||!GROW.core||n>GROW.pts){chClear();chRender();return}
 /* 審查 6：先確認寫入，再更新派生值、清待配點、提示成功；寫不進去就把能力還原，待配點留著讓玩家重試 */
 const st0={...GROW.st},pts0=GROW.pts;for(const k in chPend)if(chPend[k]>0&&k in GROW.st)GROW.st[k]+=chPend[k];GROW.pts-=n;
 if(!growSave('alloc')){Object.assign(GROW.st,st0);GROW.pts=pts0;toast('存檔失敗，配點沒有完成，請稍後再按一次確定');chRender();return}
 chClear();growApply();toast('配點完成');sfx('ding',.6);chRender()}
chP.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;
 if(b.closest('.charContent')&&chTab==='title')return;
 if(b.dataset.page){chOpen(b.dataset.page);chP.querySelector('.charTabs [aria-pressed=true]')?.focus();return}
 if(b.dataset.wear){
  if(CB.dead||!window.__inv?.INV.toggleCosmetic(b.dataset.wear)){
   chP.querySelector('[role=status]').textContent=window.RCMP?.writable===false?'唯讀狀態無法更換外觀。':'請在脫離戰鬥且站穩後更換外觀。';return
  }
  chRender();chP.querySelector('[data-wear="'+b.dataset.wear+'"]').focus();return
 }
 if(b.hasAttribute('data-detail')){chDetail=!chDetail;chRender();const c=chP.querySelector('.cdw');if(c)c.scrollTop=0;chP.querySelector('[data-detail]')?.focus();return}
 if(b.hasAttribute('data-x'))return void chClose();
 if(b.hasAttribute('data-giveup'))return void chClose(true);
 if(b.hasAttribute('data-back')){chAsk=false;return chRender()}
 if(b.hasAttribute('data-r')){chClear();return chRender()}
 if(b.hasAttribute('data-ok'))return chCommit();
 const k=b.dataset.k,d=+b.dataset.d;if(!k||!(k in chPend))return;const n=e.shiftKey?5:1;
 if(d>0)chPend[k]+=Math.max(0,Math.min(n,GROW.pts-chSum()));else chPend[k]-=Math.min(n,chPend[k]);chRender();
 // 重畫後焦點回到同一顆鈕，鍵盤才能連續加點；那顆鈕已停用就換到同一列的另一顆。
 const row=chP.querySelector('.cr[data-stat="'+k+'"]');(row?.querySelector('[data-d="'+b.dataset.d+'"]:not(:disabled)')||row?.querySelector('[data-d]:not(:disabled)'))?.focus({preventScroll:true})});
// Esc、C（角色鍵）、Alt+S 關面板（有暫存先問）；詢問框開著時 Esc＝返回。攔在遊戲選單之前，不讓同一下 Esc 又打開選單
addEventListener('keydown',e=>{if(chP.hidden||e.repeat)return;const c=e.code;
 if(c!=='Escape'&&!(gameInput?gameInput.action(e.altKey?'Alt+'+c:c)==='char':e.altKey&&c==='KeyS'))return;
 e.preventDefault();e.stopImmediatePropagation();
 if(c==='Escape'&&chAsk){chAsk=false;chRender();return}
 const t=performance.now();if(t-chT<150)return;chT=t;chClose(false,true)},true);
window.__ui=Object.assign(window.__ui||{},{char:chToggle,charOpen:chOpen,registerCharTab,charClose:f=>chClose(!!f),charOn:()=>!chP.hidden});
addEventListener('rc:open-char',e=>{e.preventDefault();chToggle()});
hud.querySelector('.xp').addEventListener('pointerdown',e=>{e.stopPropagation();chToggle()});
addEventListener('rc:level',()=>{if(!chP.hidden)chRender()});
// 只建一張名牌，沿用 #cbTgt 供介面、創角與效能檢查辨識。沒有鎖定時僅保留最後一次本人命中。
const tgE=document.createElement('div');tgE.id='cbTgt';tgE.className='mobPlate';tgE.dataset.kind='beast';
tgE.innerHTML='<div class="mobTitle"><span></span><small></small></div><div class="hpb t"><i></i></div>';
document.body.appendChild(tgE);
const tgLv=tgE.querySelector('small'),tgStyle=document.createElement('style');
// 金環的暗邊、黃銅反光與血球同色的深紅液面。外框畫在條外，不占刻度寬度。
tgStyle.textContent=`
#cbTgt.mobPlate[data-kind] {
 position:fixed;left:0;top:0;width:114px;padding:0;margin:0;background:none;border:none;border-radius:0;box-shadow:none;
 flex-direction:column;text-align:center;line-height:1;pointer-events:none;user-select:none;transform-origin:50% 100%;z-index:5;
 --rim:linear-gradient(106deg,#83603a,#f5d99b 9%,#a7804d 22%,#654723 46%,#bc9051 71%,#ffe7ad 89%,#80582f)
}
#cbTgt.mobPlate[data-kind=boss]{width:144px}
#cbTgt.mobPlate .mobTitle{
 display:flex;align-items:baseline;justify-content:center;gap:6px;white-space:nowrap;margin:0 -32px 5px;
 text-shadow:0 1px 2px #100b06,0 0 3px #120b04,0 0 6px #100b06,0 0 8px #100b06;
}
#cbTgt.mobPlate .mobTitle span{font:700 14px/17px var(--pm-serif,serif);letter-spacing:.07em;color:#fff6dd}
#cbTgt.mobPlate .mobTitle small{font:600 12px/15px Georgia,serif;color:#ffe2a5;letter-spacing:.025em}
#cbTgt.mobPlate[data-kind=boss] .mobTitle span{color:#ffdf9c;font-size:16px}
#cbTgt.mobPlate .hpb.t,#cbTgt.mobPlate .v2sb{
 position:relative;isolation:isolate;border-radius:5px;overflow:visible;box-sizing:content-box;
 border:1px solid #251608;box-shadow:0 1px 4px #0a0501cf,0 0 0 1px #211407;
}
#cbTgt.mobPlate .hpb.t:before,#cbTgt.mobPlate .v2sb:before{
 content:"";position:absolute;inset:-2px;border-radius:inherit;padding:1px;background:var(--rim);
 -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude
}
#cbTgt.mobPlate .hpb.t{height:7px;margin:0;background:linear-gradient(#080406,#281214)}
#cbTgt.mobPlate .hpb.t i{
 position:absolute;left:0;top:0;bottom:0;border-radius:4px;transition:none;
 background:radial-gradient(ellipse at 30% 15%,#ff9e855e,transparent 52%),
 radial-gradient(ellipse at 66% 92%,#ea202779,transparent 54%),
 linear-gradient(#740711,#db282b 36%,#af0d1e 62%,#570412 95%);
 box-shadow:inset 1px 0 2px #470008,inset -1px 0 #ff9686aa
}
#cbTgt.mobPlate .hpb.t:after,#cbTgt.mobPlate .v2sb i:before{
 content:"";position:absolute;inset:0;border-radius:inherit;
 background:linear-gradient(174deg,#ffede292,transparent 44%),linear-gradient(#ffdfba61,transparent 36%,#19020a30 78%,#ffc28c35)
}
#cbTgt.mobPlate .v2sb{height:4px;margin:4px 2px 0;border-color:#091118}
#cbTgt.mobPlate .v2sb i{border-radius:4px;box-shadow:inset 0 -1px #00101c47}
#cbTgt.mobPlate .v2sb.x i:before{border:0;left:0}
#cbTgt.mobPlate .v2sb.x i:after{display:none}
#cbTgt.mobPlate .v2sb.x s{top:-3px}
#cbTgt.mobPlate .v2sb.x s svg{display:block}
#cbTgt.mobPlate .v2sb.x em{border-radius:1px}
@media(prefers-reduced-motion:reduce){#cbTgt.mobPlate *{transition:none!important;animation:none!important}}
`;
document.head.appendChild(tgStyle);
const PLATE={target:null,gen:0,hp:-1,x:0,y:0,scale:0,alpha:0,rayT:0,blocked:false};
function plateOff(){
 if(!PLATE.target)return;
 PLATE.target=null;tgE.style.display='none';v2BarOff()
}
function stepTargetPlate(dt){
 if(CB.plateHit&&(CB.dead||CB.plateHit.cb.st==='dead'||(CB.plateHit.net?.gen||0)!==CB.plateGen))CB.plateHit=null;
 if(CB.plateT>0){CB.plateT-=dt;if(CB.plateT<=0)CB.plateHit=null}
 const m=CB.lock||CB.plateHit,c=m?.cb;
 if(!c||CB.dead||c.st==='dead'||c.hp<=0||!v2TargetVisible(m)||Math.hypot(m.X-P.X,m.Y-P.Y)>(CB.lock?LOCK.lose:25)){plateOff();return}
 const u=PLATE,boss=m.sp==='lynx'||c.elite,gen=m.net?.gen||0,swap=u.target!==m||u.gen!==gen;
 // head 是此刻骨架的世界座標，包含撲跳、斜坡與受擊姿勢。未綁頭骨的物種才用模型高度。
 if(m.look?.head)m.look.head.getWorldPosition(numV);
 else numV.set(m.g.position.x,m.g.position.y+(c.h||.6),m.g.position.z);
 const cam=camera.position,dx=numV.x-cam.x,dy=numV.y-cam.y,dz=numV.z-cam.z,dist=Math.hypot(dx,dy,dz);
 // 低頭時下緣至少要越過肩背，抬頭時跟著耳尖／角移動。
 const crown=m.sp==='deer'?.34:m.sp==='ibex'?.42:boss?1.08:m.sp==='boar'?.61:.49;
 const back=m.sp==='boar'?1.48:m.sp==='wolf'?.65:boss?2.18:0;
 numV.y=Math.max(numV.y+crown,m.g.position.y+back);
 numV.project(camera);
 if(!(Math.abs(numV.z)<=1&&Math.abs(numV.x)<=1&&Math.abs(numV.y)<=1)){plateOff();return}
 // 只測一條視線，重用地圖的地形、房屋及模型碰撞資料。草葉和樹冠不會讓名牌反覆閃爍。
 if(swap||(u.rayT-=dt)<=0){
  u.rayT=.075;u.blocked=false;
  const n=Math.min(128,Math.ceil(dist/.3));
  for(let i=1;i<n;i++){const k=i/n;if(solidAt(cam.x+600+dx*k,550-cam.z-dz*k,cam.y+dy*k,true)){u.blocked=true;break}}
 }
 if(swap){
  u.target=m;u.gen=gen;u.hp=-1;u.alpha=u.blocked?0:1;u.scale=0;
  tgN.textContent=c.name;tgLv.textContent='Lv.'+c.lv;tgE.dataset.kind=boss?'boss':'beast';
  v2BarOff()
 }
 u.alpha=CL(u.alpha+(u.blocked?-1:1)*dt/.14,0,1);
 if(u.alpha<=0){tgE.style.display='none';v2BarOff();return}
 const scale=Math.round(100*CL(1.18-.021*dist,.72,1.1))/100;
 const x=Math.round((.5+.5*numV.x)*innerWidth),y=Math.round((.5-.5*numV.y)*innerHeight)-7;
 if(u.x!==x||u.y!==y||u.scale!==scale){
  u.x=x;u.y=y;u.scale=scale;
  tgE.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-100%) scale('+scale+')'
 }
 if(tgE.style.display!=='flex')tgE.style.display='flex';
 if(u.opacity!==u.alpha)tgE.style.opacity=u.opacity=u.alpha;
 if(u.hp!==c.hp){u.hp=c.hp;tgI.style.width=CL(c.hp/c.max*100,0,100)+'%'}
 if(SV2)v2Bar(c,dt)
}
const hpI=hud.querySelector('.fill.hp i'),hpB=hud.querySelector('.row.hp b'),stI=hud.querySelector('.row.st i'),mpI=hud.querySelector('.fill.mp i'),stB=hud.querySelector('.row.st b'),mpB=hud.querySelector('.row.mp b'),stR=hud.querySelector('.ring .rf'),orbE=hud.querySelector('.orb'),tgN=tgE.querySelector('span'),tgI=tgE.querySelector('.t i');
// 數字有變才改文字（不每格新建字串寫 DOM）
const HUDV=[-1,-1,-1,-1,-1,-1];function hudNum(el,i,v,m){if(HUDV[i]===v&&HUDV[i+1]===m)return;HUDV[i]=v;HUDV[i+1]=m;el.textContent=v+' / '+m}
const graceE=hud.querySelector('.grace');let graceS=-1;
function stepGrace(){const inv=window.__inv?.INV,ld=inv?.P?.lastDeath||0,left=ld>0?300000-(Date.now()-ld):0,sec=left>0?Math.ceil(left/1000):0;if(sec===graceS)return;graceS=sec;document.body.classList.toggle('rc-grace',!!sec);if(!graceE)return;graceE.hidden=!sec;if(sec)graceE.innerHTML='<b>倒下保護</b>'+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')+'<small>再倒下不扣經驗、金幣</small>'}
function stepHud(dt){const fh=CL(CB.hp/D.maxHp,0,1),fs=CL(Math.max(0,CB.st)/D.maxSt,0,1);if(VORB){VORB.set(Math.ceil(Math.max(0,CB.hp)),D.maxHp,Math.floor(Math.max(0,CB.mp)),D.maxMp,fh<.25&&!CB.dead);VORB.setStamina?.(fs,!!CB.tired)}stepGrace();hpI.style.height=(100*fh)+'%';hudNum(hpB,0,Math.ceil(CB.hp),D.maxHp);stI.style.width=(100*fs)+'%';stR.style.strokeDashoffset=(289*(1-fs)).toFixed(1);orbE.classList.toggle('stfull',fs>.995);orbE.classList.toggle('low',fh<.25);orbE.classList.toggle('tired',!!CB.tired);hudNum(stB,2,Math.ceil(Math.max(0,CB.st)),D.maxSt);mpI.style.height=(100*CL(CB.mp/D.maxMp,0,1))+'%';hudNum(mpB,4,Math.floor(Math.max(0,CB.mp)),D.maxMp);
 hud.classList.toggle('on',!window.RC_DEV||inCombat()||CB.hp<D.maxHp||CB.st<D.maxSt)}
// ===== COMBAT END =====
