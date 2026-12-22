// T147。g 是 assets/audio/audio-index.json 的 sounds 鍵，n 是從 0 起算的片段。
// 換成單檔時整列改為 { file: 'talent.ogg', vol: 0.8, gap: 0.4 }，路徑相對 assets/audio/；'~/' 開頭相對 map/。
// pick：同一事件的幾個版本，依 w 權重隨機挑一個。
// gap、delay、offset、duration、fade 均為秒。主音和疊音共用事件間隔。
const knock = { file: '~/sfx/mail_knock.mp3', vol: .55, rj: .03 }
export const cues = {
  // 12-17 製作人 ElevenLabs 生成、選定（map/sfx/，Claude 後製：高通 80 Hz、2:1 壓縮、峰值 −2 dB）：
  // 突進斬：起步播破風（第 4 版），砍中才播斬擊（第 2 版為主 7 成、第 4 版 3 成，連續衝刺不會每下同一聲）
  dashWhoosh: { file: '~/sfx/dash_whoosh.mp3', vol: .8, gap: .18 },
  dashHit: { gap: .12, pick: [{ file: '~/sfx/dash_hit_a.mp3', vol: .95, w: 7 }, { file: '~/sfx/dash_hit_b.mp3', vol: .9, w: 3 }] },
  // 傳送卷軸：讀條開始播施放（第 4 版），讀到 0.71 秒播出發（第 4 版，最響處 0.79 秒正好落在讀條滿 1.5 秒、人消失）；讀條被打斷就收掉
  tpCast: { file: '~/sfx/tp_cast.mp3', vol: .8, gap: .5 },
  tpGo: { file: '~/sfx/tp_go.mp3', vol: .9, gap: .5 },
  // 12-17 學技能（天賦球）：製作人 ElevenLabs 生成、直接指定用這版（魔法吸收＋上揚閃光＋收尾鈴聲）
  talent: { file: '~/sfx/talent.mp3', vol: .9, gap: .35 },
  // 12-17 萊特岬點燈（製作人 ElevenLabs 生成，Claude 分析後挑）：
  // 信號燈閃亮＝第 2 版（低頻悶響＋火焰鼓起來撐約 0.6 秒再收，最像「燈火一亮」）；遠岸回光＝第 3 版（四版裡唯一有低沉共鳴長音、尾巴最長，其他三版只有高頻沙沙聲）
  // 後製：高通 60／40 Hz（保留低頻悶響）、2:1 壓縮、響度對齊傳送音（約 −16～−20 LUFS）
  lampFlash: { file: '~/sfx/lamp_flash.mp3', vol: .9, gap: .3 },
  lampReply: { file: '~/sfx/lamp_reply.mp3', vol: .95, gap: 1 },
  // 12-17 19:00 製作人 ElevenLabs 生成（Claude 分析後確認）：
  // 劍砍中野獸＝第 4 版、第 3 版輪流（兩版低頻肉感最多；第 3 版原本「刷」之後 0.16 秒才「砰」，剪掉開頭 50 ms 讓打擊感不延遲）
  beastHit: { gap: .04, cycle: true, pick: [{ file: '~/sfx/beast_hit_a.mp3', offset: .028, vol: .8 }, { file: '~/sfx/beast_hit_b.mp3', vol: .8 }] },
  // 夜鉤猞現身咆哮＝第 2 版（低頻占 35%，四版裡最厚重；咆哮最響在 0.5 秒，對峙結束一撲上來就到）。覆蓋音效庫的 growl/tiger/roar
  'growl/tiger/roar': { file: '~/sfx/lynx_roar.mp3', vol: .9, gap: 3 },
  // 灰狼撲咬＝第 2 版（從低吼直接接咬合，吼聲最長、最有壓迫感）。灰狼出招預備時播
  wolfBite: { file: '~/sfx/wolf_bite.mp3', vol: .75, gap: .8 },
  // 12-19 第五批 A1 翻滾閃避（製作人 ElevenLabs 第二次生成；第一次四段都只有一聲悶響、沒有翻滾感，製作人退件）：
  // 第 1 版為主（破風→著地→草地摩擦最完整）7 成、第 4 版（著地最厚）3 成。剪掉開頭靜音，讓著地聲對上翻滾第 0.15 秒肩膀碰地；
  // 0.61 秒收尾（遊戲裡翻滾 0.56 秒）。後製：高通 80 Hz、2:1 壓縮、峰值 −2 dB。只用在翻滾，快閃、後跳、解除鎖定仍是原本的布料聲
  heroRoll: { gap: .2, pick: [{ file: '~/sfx/dodge_roll_a.mp3', vol: .6, w: 7, rj: .04, vj: .1 }, { file: '~/sfx/dodge_roll_b.mp3', vol: .6, w: 3, rj: .04, vj: .1 }] },
  // 12-19 第五批 A2 用劍格擋野獸攻擊（製作人 ElevenLabs；製作人選第 3、4 版）：四版都只有金屬聲、1 kHz 以下僅約 1%，缺「被重重壓住」的重量，
  // Claude 把 A1 第一次退件那批的低沉悶響（第 3 段）疊在下面，低頻拉到約 30%，製作人試聽後確認。第 4 版（打擊最紮實、0.2 秒內收乾淨）6 成、第 3 版（金屬刮擦最明顯）4 成，
  // 兩檔響度不同（−18／−15 LUFS），音量各自對齊。後製：高通 45 Hz（保留悶響）、2:1 壓縮、峰值 −2 dB。只換格擋；打到護甲（armor）仍用原本的金屬聲
  heroBlock: { gap: .08, pick: [{ file: '~/sfx/block_a.mp3', vol: .56, w: 6, rj: .03, vj: .08 }, { file: '~/sfx/block_b.mp3', offset: .023, vol: .4, w: 4, rj: .03, vj: .08 }] },
  // 12-19 第五批 A3 完美閃避（製作人 ElevenLabs 第三次；第一次「魔法鈴聲」、第二次「破風＋刀光」像斬擊，都退件）：
  // 方向改成「時間慢一拍」：往內吸的反轉音接心跳兩下，製作人選第 1、4 版，各半隨機。第一下心跳在 0.2～0.28 秒。
  // 原檔 98% 在 250 Hz 以下，筆電、手機喇叭幾乎聽不到 → 疊一點泛音（250 Hz～700 Hz），小喇叭約大 7 dB，耳機聽起來不變。
  // 後製：高通 30 Hz、2:1 壓縮、峰值 −2 dB。dry：不受 focus() 影響（其他聲音同時短暫變悶）
  // 製作人 13:35：完美閃避、精準格擋都用這一種（精準格擋另加 A2 格擋聲當碰撞聲），A4 不做
  heroPerfect: { gap: .3, dry: true, pick: [{ file: '~/sfx/perfect_a.mp3', vol: .7 }, { file: '~/sfx/perfect_b.mp3', vol: .7 }] },
  // 12-19 第五批 A5 破防（製作人 ElevenLabs 第三次「擬音：劍被打開、劍在手中晃、往後踉蹌」第 4 版；製作人：四段裡最好，但還不是很像破防 → 先暫用）
  // 原檔先有 0.2 秒漸強才「鏘」，破防是被打中的瞬間，剪掉讓「鏘」在 0.04 秒就到。後製：高通 60 Hz、2:1 壓縮、峰值 −2 dB
  heroGuardBreak: { file: '~/sfx/guard_break.mp3', vol: .5, gap: .3 },
  // 12-19 第五批 A6 重斬砸地：用 A5 第二次生成、製作人說「像重砍」並指定留作重劈備用的四段（dev/assets_src/sfx_cand/heavy_chop_*），不另外生成。
  // 第 4 段（最重、一開始就到）6 成、第 1 段（尾巴最短）4 成。用在重斬（劍砸地、地面裂開）、震地踏、審判之劍；火球爆炸維持原本的爆裂聲。
  // 後製：剪開頭靜音、高通 35 Hz、2:1 壓縮、0.9 秒收尾、峰值 −2 dB；兩檔響度差 1.1 dB，音量各自對齊
  heroSlam: { gap: .1, pick: [{ file: '~/sfx/slam_a.mp3', vol: .5, w: 6, rj: .04, vj: .08 }, { file: '~/sfx/slam_b.mp3', vol: .56, w: 4, rj: .04, vj: .08 }] },
  // 12-19 第五批 A7 主角被打中的身體撞擊聲（製作人 ElevenLabs，製作人挑第 2、3、4 版，三段隨機）。被打中才播（格擋擋下不播），人聲 heroOuch 另外疊。
  // 後製：剪開頭讓悶響在 0.03 秒內到、高通 35 Hz、疊一點泛音（小喇叭聽得到）、2:1 壓縮、0.42 秒收尾、峰值 −2 dB；三段響度不同，音量各自對齊
  heroHit: { gap: .08, pick: [{ file: '~/sfx/hero_hit_a.mp3', vol: .68, rj: .04, vj: .08 }, { file: '~/sfx/hero_hit_b.mp3', vol: .59, rj: .04, vj: .08 }, { file: '~/sfx/hero_hit_c.mp3', vol: .71, rj: .04, vj: .08 }] },
  // 12-19 第五批 A9 治癒之光（製作人 ElevenLabs，製作人指定第 1 版）：0.4 秒由下往上亮起再慢慢收，對上技能生效時光點聚集上升。
  // 原檔很小聲（−30 LUFS）且全在高頻：高通 150 Hz、拉到峰值 −2 dB、1.44 秒收尾。只用在技能；吃獸肉的回復聲（heal）不變
  skillHeal: { file: '~/sfx/skill_heal.mp3', vol: .45, gap: .5 },
  // 12-19 第五批 B1 起跳（原本沒有聲音；製作人 ElevenLabs 四段，Claude 挑第 3、4、1 版隨機）：皮靴蹬草地加裝備輕晃。
  // 剪開頭靜音、只留 0.3 秒（後面只剩底噪）、高通 60 Hz、峰值 −2 dB；音量比照草地腳步，略大一點
  heroJump: { gap: .2, pick: [{ file: '~/sfx/jump_a.mp3', vol: .38, rj: .04, vj: .1 }, { file: '~/sfx/jump_b.mp3', vol: .43, rj: .04, vj: .1 }, { file: '~/sfx/jump_c.mp3', vol: .55, rj: .04, vj: .1 }] },
  // 12-19 第五批 B2 落地（原本沒有聲音；製作人 ElevenLabs 四段，Claude 挑第 4、1、3 版隨機）：雙腳著地一聲悶響。
  // 剪開頭靜音、0.32 秒收尾、高通 35 Hz、疊一點泛音（小喇叭聽得到）、峰值 −2 dB；音量比草地腳步大約 2 dB，三段各自對齊
  heroLand: { gap: .25, pick: [{ file: '~/sfx/land_a.mp3', vol: .47, rj: .04, vj: .08 }, { file: '~/sfx/land_b.mp3', vol: .75, rj: .04, vj: .08 }, { file: '~/sfx/land_c.mp3', vol: .44, rj: .04, vj: .08 }] },
  // 12-19 第五批 C1 採礦（製作人 ElevenLabs，製作人指定第 1 版）：礦鎬敲礦脈一下「喀鏘」，接幾顆碎石掉落；每次採礦敲兩下，每下播一次（音高已隨機 ±6%）。
  // 高通 80 Hz、2:1 壓縮、0.65 秒收尾、峰值 −2 dB
  'mine/hit': { file: '~/sfx/mine_hit.mp3', vol: .65, gap: .12 },
  // 12-19 第五批 D1 按鈕點擊（每顆按鈕都會響，開面板的按鈕除外；製作人 ElevenLabs 四段，Claude 挑第 4、1 版各半）：木頭輕敲「嗒」，0.05 秒內結束。
  // 第 2 版太低沉（小喇叭聽不到）、第 3 版幾乎只有直流偏移。高通 120 Hz（去直流與悶聲）、剪成 0.12 秒、峰值 −2 dB；呼叫端已是 .4
  click: { gap: .03, pick: [{ file: '~/sfx/ui_click_a.mp3', vol: .6, rj: .03, vj: .06 }, { file: '~/sfx/ui_click_b.mp3', vol: .6, rj: .03, vj: .06 }] },
  // 12-19 第五批 D2 準備好提示音（鎖定／切換目標、蓄力到滿、配點完成；原本借用任務提示的短旋律，鎖定時太長）：
  // 製作人 ElevenLabs 四段都是約 6 kHz 的小「叮」；Claude 挑第 4 版（一開始就響、0.085 秒結束、帶一點低頻比較不刺）。只用一版，讓玩家聽熟。
  // 高通 150 Hz、剪成 0.15 秒、峰值 −2 dB（高頻小聲就很明顯，音量壓低）
  heroReady: { file: '~/sfx/ready_ping.mp3', vol: .45, gap: .08 },
  // 12-19 第五批 D4 戰吼（原本借野獸低吼＋擊殺提示音）。ElevenLabs 一句寫「先戰鼓、再跺腳鎧甲」只做出鼓聲 → 拆成兩次生成，Claude 混音、製作人確認：
  // 第一次第 2 段的戰鼓（鼓皮打擊最清楚）在 0 秒，第二次第 4 段的「一群人跺腳＋鎧甲震動」在 0.15 秒接上（濾掉 150 Hz 以下，低音留給鼓），1.35 秒、峰值 −2 dB。不含人聲（之後男女角各自的吶喊另外做）
  heroWarcry: { file: '~/sfx/warcry.mp3', vol: .6, gap: 1 },
  // 12-17 21:00 第二批（製作人 ElevenLabs，製作人指定 OK 的版本，隨機播）：
  // 普通揮劍＝#1、#4；重揮劍＝#1、#3（#3 原本晚 0.1 秒才出聲，已剪掉開頭靜音）。覆蓋音效庫的 swing、swing/strong（技能共用揮劍聲也一起換新）
  swing: { gap: .06, pick: [{ file: '~/sfx/swing_a.mp3', vol: .55 }, { file: '~/sfx/swing_b.mp3', vol: .55 }] },
  'swing/strong': { gap: .08, pick: [{ file: '~/sfx/swingh_a.mp3', vol: .56 }, { file: '~/sfx/swingh_b.mp3', vol: .56 }] },
  // 飛撲只留低一些的破風，不佔用主角重揮的間隔。礦鎬拿收用背帶摩擦聲。
  beastLeap: { file: '~/sfx/dash_whoosh.mp3', rate: .76, vol: .55, gap: .12 },
  pickHandle: { g: 'cloth', n: 1, vol: .75, gap: .25 },
  // 拔劍＝#1、#2；收劍＝#1、#3（原本沒有聲音）。拔劍開始、收劍開始各播一次
  swordDraw: { gap: .4, pick: [{ file: '~/sfx/draw_a.mp3', vol: .6 }, { file: '~/sfx/draw_b.mp3', vol: .6 }] },
  swordSheathe: { gap: .4, pick: [{ file: '~/sfx/sheathe_a.mp3', vol: .6 }, { file: '~/sfx/sheathe_b.mp3', vol: .6 }] },
  // 野獸倒下＝#1（原本是擊殺提示的叮咚聲）
  beastDown: { file: '~/sfx/beast_down.mp3', vol: .8, gap: .15 },
  // 野豬衝撞＝四版隨機（四版長度、音色接近，製作人選不出來；輪流隨機反而不會每次一樣）
  boarCharge: { gap: .5, pick: [1, 2, 3, 4].map(i => ({ file: `~/sfx/boar_charge_${i}.mp3`, vol: .8 })) },
  // 12-17 21:00 最後一批（製作人 ElevenLabs，製作人指定版本）：
  // 石板腳步＝#2、木橋腳步＝#4：3 秒素材實際各 5 步，切成 5 個單步（每步 0.36 秒、尾端淡出），響度對齊草地腳步，隨機播＋音高音量微抖。
  // 覆蓋音效庫的 step/stone（艾柏城石板）、step/plank（木橋、棧道）
  'step/stone': { gap: .08, pick: [1, 2, 3, 4, 5].map(i => ({ file: `~/sfx/step_stone_${i}.mp3`, vol: .42, rj: .05, vj: .12 })) },
  'step/plank': { gap: .08, pick: [1, 2, 3, 4, 5].map(i => ({ file: `~/sfx/step_plank_${i}.mp3`, vol: .45, rj: .05, vj: .12 })) },
  // 敲舊郵筒＝#2（空心鐵皮的悶響；原檔很小聲，已拉到和其他音效一致），主線敲三下、每下間隔 0.45 秒
  mailKnock: { ...knock, gap: .3, layers: [.45, .9].map(delay => ({ ...knock, delay })) },
  // 觀測台被夜鉤猞撞斷＝#4（木頭斷裂＋倒塌，1.4 秒）
  obsBreak: { file: '~/sfx/obs_break.mp3', vol: .95, gap: 2 },
  // 12-17 製作人選的介面音（ElevenLabs 做不準音高的，改用 Claude 程式合成）：
  // 組隊邀請＝ElevenLabs 豎琴撥弦第 2 版（D4、G4 兩音，製作人生成）；有人入隊＝合成木琴兩個上行音（C5→G5）；低潮到了＝合成退水聲＋豎琴三個下行音（G5→E5→C5）
  partyInvite: { file: '~/sfx/party_invite.mp3', vol: .9, gap: 1 },
  partyJoin: { file: '~/sfx/party_join.mp3', vol: .9, gap: 1 },
  lowTide: { file: '~/sfx/low_tide.mp3', vol: .9, gap: 2 },
  // 12-20 第五批 E1 漲潮（潮位往上換時播；原本剪舊環境音的浪聲片段）：製作人 ElevenLabs 四段都是「一道浪湧上礁石再退回」。
  // Claude 挑第 3 版（浪頭最大、1.3～1.9 秒最滿）、第 4 版（連續三小波）隨機。高通 60 Hz、0.5 秒淡出、兩檔響度不同各自對齊
  risingTide: { gap: 4, pick: [{ file: '~/sfx/tide_rise_a.mp3', vol: .46 }, { file: '~/sfx/tide_rise_b.mp3', vol: .66 }] },
  // 12-18 01:03 製作人 ElevenLabs 第三批（製作人指定版本；Claude 後製：去開頭靜音、高通 80 Hz、2:1 壓縮、峰值 −2 dB）：
  // 涉水腳步＝四段全用隨機（覆蓋音效庫原本壓低的沙地腳步代替音）
  'step/water': { gap: .08, pick: [1, 2, 3, 4].map(i => ({ file: `~/sfx/step_water_${i}.mp3`, vol: .4, rj: .05, vj: .12 })) },
  // 野豬發現玩家、出招預備＝四段（覆蓋音效庫原本的家豬錄音）
  'growl/boar': { gap: 1.2, pick: [1, 2, 3, 4].map(i => ({ file: `~/sfx/boar_alert_${i}.mp3`, vol: .7, rj: .04 })) },
  // 受傷叫聲：灰狼 #1～#3（製作人說尾端有低沉悶吼 → 各剪在主叫聲結束處 0.42／0.47／0.52 秒、尾端 60 ms 淡出）；野豬、野鹿、夜鉤猞四段全用
  'voice/hurt/wolf': { gap: .3, pick: [1, 2, 3].map(i => ({ file: `~/sfx/wolf_hurt_${i}.mp3`, vol: .62, rj: .05 })) },
  'voice/hurt/boar': { gap: .3, pick: [1, 2, 3, 4].map(i => ({ file: `~/sfx/boar_hurt_${i}.mp3`, vol: .6, rj: .04 })) },
  'voice/hurt/deer': { gap: .3, pick: [1, 2, 3, 4].map(i => ({ file: `~/sfx/deer_hurt_${i}.mp3`, vol: .58, rj: .04 })) },
  'voice/hurt/tiger': { gap: .4, pick: [1, 2, 3, 4].map(i => ({ file: `~/sfx/lynx_hurt_${i}.mp3`, vol: .68, rj: .03 })) },
  // 倒下：野豬 #2、#4
  'voice/die/boar': { gap: .3, pick: [1, 2].map(i => ({ file: `~/sfx/boar_die_${i}.mp3`, vol: .7 })) },
  // 01:08 製作人補：灰狼倒下＝重做版 #2（犬科嗚咽倒地）；夜鉤猞倒下＝第一版 #1 ＋重做版裡確實有「叫聲→嘶聲→倒地悶響」的 #2、#3（#1 只有嘶聲沒有倒地聲、#4 悶響在最前面，順序不對，不用）
  'voice/die/wolf': { file: '~/sfx/wolf_die.mp3', vol: .75, gap: .3 },
  'voice/die/tiger': { gap: 1, pick: [1, 2, 3].map(i => ({ file: `~/sfx/lynx_die_${i}.mp3`, vol: .85 })) },
  // 女角受傷＝第二版四段隨機（「克制、偏動畫遊戲風」的短促吃痛聲）
  // 12-18 08:49 製作人選男角受擊 #1。後製比照女角（去開頭靜音、高通 80 Hz、2:1 壓縮），響度對齊女角平均約 −17.5 LUFS；只有一段，用小幅音高變化避免重複感
  'voice/hurt/m': { file: '~/sfx/hurt_m_1.mp3', vol: .6, rj: .05, gap: .5 },
  'voice/hurt/f': { gap: .5, pick: [1, 2, 3, 4].map(i => ({ file: `~/sfx/hurt_f_${i}.mp3`, vol: .6, rj: .03 })) },
  // 野鹿受驚逃跑的警戒叫聲＝四段全用
  'voice/flee/deer': { gap: .6, pick: [1, 2, 3, 4].map(i => ({ file: `~/sfx/deer_alarm_${i}.mp3`, vol: .62, rj: .04 })) },
  // 12-18 01:16 製作人 ElevenLabs 第四批「取代萬獸原野舊音效」（製作人指定版本）：
  // 草地、泥土路腳步：各四段 3 秒連續腳步全用，Claude 偵測每一步起點切成單步（0.36 秒內、尾端淡出、去 80 Hz 以下），
  // 響度不一致的步子（偏離中位數一倍以上）不收，草地留 12 步、泥土路 13 步，響度對齊石板腳步（約 −23 dB RMS），隨機播＋音高音量微抖。
  // 泥土路覆蓋 step/gravel（艾柏環道等土石路），草地覆蓋 step/grass（城外大部分地面）
  'step/grass': { gap: .08, pick: Array.from({ length: 12 }, (_, i) => ({ file: `~/sfx/step_grass_${i + 1}.mp3`, vol: .42, rj: .05, vj: .12 })) },
  'step/gravel': { gap: .08, pick: Array.from({ length: 13 }, (_, i) => ({ file: `~/sfx/step_dirt_${i + 1}.mp3`, vol: .42, rj: .05, vj: .12 })) },
  // 升級＝#1（製作人：最簡潔又好聽）；接任務＝#4；完成任務＝#4；撿到金幣／拾取＝製作人改名指定的一段
  levelup: { file: '~/sfx/levelup.mp3', vol: .75, gap: 1 },
  'quest/accept': { file: '~/sfx/quest_accept.mp3', vol: .7, gap: .6 },
  'quest/done': { file: '~/sfx/quest_done.mp3', vol: .75, gap: .6 },
  loot: { file: '~/sfx/coin_pickup.mp3', vol: .6, gap: .12 },
  // 開背包＝#2、#4；關背包＝#1、#3、#4（皮革背包扣環與翻蓋）。背包、裝備、商店面板用，其他面板照舊
  bagOpen: { gap: .12, pick: [1, 2].map(i => ({ file: `~/sfx/bag_open_${i}.mp3`, vol: .6, rj: .03 })) },
  bagClose: { gap: .12, pick: [1, 2, 3].map(i => ({ file: `~/sfx/bag_close_${i}.mp3`, vol: .6, rj: .03 })) },
  // 12-19 第五批 A8 喝藥水（製作人 ElevenLabs 四段，Claude 分析後挑）：治療藥水＝第 3 版（拔塞子、兩口咕嘟、0.6 秒瓶子輕碰，四段裡最分得清），
  // 開始喝就播、長度對上 1 秒喝藥動作；速效藥水＝第 2 版（瓶子碰聲最清楚），兩種藥水聽得出不同。
  // 後製：剪開頭靜音、高通 60 Hz、3:1 壓縮（把咕嘟聲拉起來，不被拔塞子蓋過）、峰值 −2 dB
  qpot: { file: '~/sfx/potion_b.mp3', vol: .62, gap: .4 },
  potion: { file: '~/sfx/potion_a.mp3', vol: .55, gap: .6 },
  // 12-19 第五批 C2 打造（製作人 ElevenLabs 四段，Claude 挑第 1 版用；第二次「三下敲打＋淬火」重生成仍只有一下長餘音，不換，四段存 dev/assets_src/sfx_cand/anvil_ring_*）：四段都只有一下「鏘」加約 1 秒餘音，提示詞要的三下敲打和淬火嘶聲沒做出來
  // （淬火聲比敲擊小約 50 dB，聽不到）。第 1 版餘音收得最乾淨，當「整備完成」的回饋夠用。剪成 1.3 秒、後 0.4 秒淡出、峰值 −2 dB
  forge: { file: '~/sfx/forge.mp3', vol: .7, gap: .55 },
  bagReturn: { file: '~/sfx/coin_pickup.mp3', vol: .66, gap: .3 },   // 12-18 撿回錢袋改用製作人挑的新金幣聲
  // 12-18 17:04 雷聲（製作人 ElevenLabs 四段，去掉前段靜音、−20 LUFS）：暴雨閃電後依距離延遲播放（weather.mjs → index.html onBolt）
  /* 12-18 製作人 ElevenLabs：第二幕開水門（齒輪、鐵鍊、石頭摩擦）。第 1 段較厚重為主、第 3 段帶低頻摩擦為變化；等第二幕主線接上觸發 */
  gate_open: { gap: 4, pick: [1, 2].map(i => ({ file: `~/sfx/gate_open_${i}.mp3`, vol: .85 })) },
  thunder: { gap: 1.5, pick: [1, 2, 3, 4].map(i => ({ file: `~/sfx/thunder_${i}.mp3`, vol: .9 })) },
  // 12-19 第五批 D5 技能窗、能力值窗、任務日誌的開與關（製作人 ElevenLabs 開、關各四段，製作人要多種輪流以免聽膩 → 四段都用、隨機播）：
  // 開＝皮革書封輕響＋翻一頁，關＝厚書闔上一聲悶響。剪掉開頭 0.08 秒靜音、高通 100 Hz、2:1 壓縮、0.5 秒收尾、峰值 −2 dB；開的四段響度不同，音量各自對齊
  panelOpen: { gap: .12, pick: [[1, .8], [2, .72], [3, .95], [4, .65]].map(([i, v]) => ({ file: `~/sfx/panel_open_${i}.mp3`, vol: v, rj: .03 })) },
  panelClose: { gap: .12, pick: [1, 2, 3, 4].map(i => ({ file: `~/sfx/panel_close_${i}.mp3`, vol: .6, rj: .03 })) },
  // 12-19 第五批 D3 主角倒下（製作人 ElevenLabs，製作人指定第 4 版）：低沉鼓聲接大提琴、豎琴往下走，2.5 秒，一開始就響。
  // 高通 35 Hz、結尾 0.23 秒淡出、峰值 −2 dB
  heroDown: { file: '~/sfx/hero_down.mp3', vol: .55, gap: 2 },
}
