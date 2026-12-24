// 12-21 支線抉擇留在地圖上（製作人：只有做出選擇的那個玩家自己的地圖會變，A 選了 B 看不到）。
// 由 side_game.mjs 掛上；只讀自己這個角色的支線旗標（rc_side_<角色>），不廣播、不改共用碰撞、不動野獸。
//   支線 01〈泥溝裡的黑背影〉選 seal：通往菜田那段泥溝堆一道石頭。石頭用地圖上原本散石的幾何和材質（buildRocks 的 rockLevels），
//     不另外拼形狀；只擋自己（tryMove 的 __sideCol 掛鉤），野獸、其他玩家照舊。選 keep 或還沒選：維持原樣。
//   支線 02〈風口上的巡守旗〉：遊戲裡還沒有巡守旗模型，先不擺（不放程式拼的假旗子）；模型做好後依 choiceView().flag 接上：
//     hold＝原位 (505,470)，yield＝坡邊大岩石旁（岩石約在 (487,468)，實際插旗點等模型來時在畫面上對）。
// 換角色：side_game 重新掛上時舊的這份 destroy()，新角色依自己的旗標重建，沒做這條支線的角色就是原樣。

// 泥溝從泉眼 (330,100) 往東北流到菜田 (352,112)；石堆在泉眼下游約 6 m，橫跨溝的方向排開
export const SPRING = [330, 100],
  FIELD = [352, 112]
const DIR = Math.atan2(FIELD[1] - SPRING[1], FIELD[0] - SPRING[0])
export const SEAL = { x: SPRING[0] + Math.cos(DIR) * 6, y: SPRING[1] + Math.sin(DIR) * 6, dir: DIR }
// [順著溝, 橫過溝, 大小, 用哪一款石頭 (0~2), 疊高]：底下一排擋水，上面兩顆壓著，下游再丟兩顆小的
const STONES = [
  [0, -1.75, 0.42, 0, 0],
  [0.12, -0.9, 0.55, 1, 0],
  [-0.08, 0, 0.62, 2, 0],
  [0.1, 0.88, 0.52, 0, 0],
  [0, 1.7, 0.4, 1, 0],
  [-0.05, -0.45, 0.38, 2, 0.46],
  [0.05, 0.48, 0.34, 0, 0.44],
  [0.72, -0.3, 0.28, 1, 0],
  [0.68, 0.62, 0.25, 2, 0],
]
// 世界座標（X 東、Y 北）的每一顆石頭
export function sealLayout() {
  const c = Math.cos(SEAL.dir),
    s = Math.sin(SEAL.dir)
  return STONES.map(([a, b, size, k, lift], i) => ({
    x: SEAL.x + a * c - b * s,
    y: SEAL.y + a * s + b * c,
    size,
    k,
    lift,
    rot: i * 1.73 + 0.4,
    tilt: ((i * 37) % 7) / 7 * 0.3 - 0.15,
  }))
}

// 依自己的旗標決定要擺什麼
export function choiceView(flags) {
  const f = flags || {}
  return { seal: f.s01_ditch === 'seal', flag: f.s02_flag === 'hold' || f.s02_flag === 'yield' ? f.s02_flag : null }
}

// 只擋自己的石頭碰撞：從外面走進去會被擋；剛封好時人若站在石頭裡，只准往外走（不會卡死）
export function makeBlocker(cols, where, PR = 0.35) {
  return (nx, ny, foot) => {
    const [px, py] = where()
    for (const c of cols) {
      if (foot >= c.top - 0.3) continue
      const d = Math.hypot(nx - c.x, ny - c.y)
      if (d < c.r + PR && d < Math.hypot(px - c.x, py - c.y)) return true
    }
    return false
  }
}

// ctx：THREE、scene、E、ground(X,Y)、rocks()（地圖散石 [{im}]）、where()（自己的位置）、flags()（自己的支線旗標）
export function mountChoiceProps(ctx) {
  const { THREE, scene, E, ground } = ctx
  const NEAR = 160 // 超過這個距離就不畫（石頭小，遠了也看不到）
  let seal = null
  function sealMake() {
    const R = ctx.rocks?.()
    if (!R?.length) return null
    const group = new THREE.Group()
    group.name = 'side:s01_seal'
    const cols = []
    for (const st of sealLayout()) {
      const src = R[st.k % R.length]
      const m = new THREE.Mesh(src.im.geometry, src.im.material)
      const h = ground(st.x, st.y)
      m.position.copy(E(st.x, st.y, h - st.size * 0.15 + st.lift))
      m.rotation.set(st.tilt, st.rot, -st.tilt * 0.6)
      m.scale.set(st.size * 1.05, st.size * 1.2, st.size * 0.95) // 散石本身壓扁過，這裡拉高一點，看起來是一顆顆石頭而不是一攤
      m.castShadow = m.receiveShadow = true
      m.userData.src = src
      group.add(m)
      if (!st.lift && st.size >= 0.38) cols.push({ x: st.x, y: st.y, r: st.size * 0.9, top: h + st.size * 0.7 })
    }
    scene.add(group)
    return { group, cols, blocks: makeBlocker(cols, ctx.where) }
  }
  function sync() {
    const v = choiceView(ctx.flags())
    if (v.seal && !seal) seal = sealMake()
    if (!seal) return v
    const [x, y] = ctx.where()
    seal.group.visible = v.seal && !(Math.hypot(x - SEAL.x, y - SEAL.y) > NEAR)
    // 畫質切換時地圖散石會換高低模，這裡跟著換
    for (const m of seal.group.children) {
      const src = m.userData.src, from = src.near && Math.hypot(x - SEAL.x, y - SEAL.y) < src.close() ? src.near : src.im // 和地圖散石同一套遠近
      if (m.geometry !== from.geometry) m.geometry = from.geometry
      if (m.material !== from.material) m.material = from.material
    }
    return v
  }
  return {
    sync,
    // 給 tryMove：只有自己畫面上看得到石頭時才擋
    blocks: (nx, ny, foot) => !!seal?.group.visible && seal.blocks(nx, ny, foot),
    state: () => ({ seal: !!seal?.group.visible, stones: seal ? seal.group.children.length : 0 }),
    destroy() {
      if (seal) scene.remove(seal.group)
      seal = null
    },
  }
}
