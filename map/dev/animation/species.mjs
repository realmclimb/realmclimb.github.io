// 靜止姿勢朝 +Z，左側為 +X。骨名使用 r128 載入後的名稱，承重窗以趾骨名為鍵。
// 腕預設為趾的父骨，後肢反解到腕的父骨。可逐腳指定 wrist、link、knee、hip。
function feet() {
  return {
    frontLeft: { toe: 'frontToeL' },
    frontRight: { toe: 'frontToeR' },
    rearLeft: { toe: 'rearToeL' },
    rearRight: { toe: 'rearToeR' },
  }
}

export const wolf = {
  feet: feet(),
  neck: ['neck1', 'neck2', 'head'],
  // 掌面與根節點高度均為套用外層縮放後的公尺值。
  pads: { maxY: -0.52, thickness: 0.045, clearance: 0.003, swing: 0.056 },
  height: { idle: 0.767, offset: 0.07, walkOffset: 0.12, runOffset: 0.15, runLift: 0.052 },
  clips: {
    idle: 'M_wolf_idle',
    calm: 'M_wolf_rest', // 沒有敵意時：站直、四腳平均承重。低伏的 idle 只給備戰用
    walk: 'M_wolf_walk_forward',
    fight: 'M_wolf_walk_fight_forward',
    trot: 'wolf_trot',
    run: 'M_wolf_run_fight_forward',
  },
  // 僅依碰撞後的實移選擇動畫，不控制角色移速。
  gait: {
    walkIn: 0.3,
    walkOut: 0.13,
    trotIn: 2.25,
    trotOut: 2,
    runIn: 5.1,
    runOut: 4.5,
    blend: 0.2,
    walkMin: 0.84,
    walkRange: 0.16,
    walkSpeed: 1.5,
    runSpeed: 6.6,
    runRange: 1.98,
    cadence: 0.75,
    cadenceRange: 0.1,
  },
  shoulder: { span: 0.17, reach: 0.8, glide: 0.105, angle: 0.115 },
  // 動作片段來自兩批，根骨前後差 0.328（遊戲裡 52 公分）：站立、走、奔跑、撲咬在前，小跑、受擊、短咬、倒地、退縮在後。
  // 沒對齊時，站→走→小跑→出招每次換手整隻身體都滑半公尺，腿跟著亂掃。把後面那批往前對齊（根骨局部單位）。
  align: { clips: /^wolf_|_rest$|_sesuo$|_[LR]$/, z: 0.328 },
}

// 依現有 map/g 模型建立的靜姿設定。取得各自的動作及承重校正後再補 clips、height、gait。
// 野豬前肢的肩胛上方是共用胸骨，不能套用灰狼的肩胛滑移。
export const boarRig = {
  feet: feet(),
  neck: ['neck_01', 'neck1', 'head'],
  pads: { maxY: -0.6, thickness: 0.04, clearance: 0.003, swing: 0.05 },
  shoulder: null,
}
export const lynxRig = {
  fixedLegs: true,
  feet: feet(),
  neck: ['neck_01', 'neck1', 'head'],
  pads: { maxY: -0.32, thickness: 0.025, clearance: 0.003, swing: 0.03 },
  shoulder: null,
}

export function bone(root, name) {
  const node = root.getObjectByName(name)
  if (!node?.isBone) throw Error(`找不到骨頭：${name}`)
  return node
}
