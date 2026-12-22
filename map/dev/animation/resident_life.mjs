// 個人保有自己的時鐘，僅共用唯讀的等距取樣。離家演出、對話、路線行進由原混合器接管。
import clips from './resident_clips.mjs'

const FPS = 24
const PHASE = 0, BLEND = 1, TURN = 2, DEBT = 3
const tables = new Map()
const clamp = (x) => Math.min(1, Math.max(0, x))
const fade = (x) => x * x * (3 - 2 * x)

function table(T, id) {
  if (tables.has(id)) return tables.get(id)
  const list = clips[id].map((c) => T.AnimationClip.parse(c))
  const names = list[0].tracks.map((t) => t.name.split('.')[0])
  const stride = names.length * 4,
    length = Math.round(list[0].duration * FPS)
  const rows = list.map((clip) => {
    const data = new Float32Array((length + 1) * stride)
    clip.tracks.forEach((tr, k) => {
      const q = tr.createInterpolant()
      for (let i = 0; i <= length; i++)
        data.set(q.evaluate(i / FPS), i * stride + k * 4)
    })
    return data
  })
  const out = { names, rows, stride, length }
  tables.set(id, out)
  return out
}

export function resident(T, id, group, key) {
  if (!Object.hasOwn(clips, id)) return null
  const { names, rows, stride, length } = table(T, id)
  const bones = names.map((name) => group.getObjectByName(name)?.quaternion)
  if (bones.some((b) => !b || !('_w' in b))) return null
  const neck = names.indexOf('mixamorigNeck'),
    head = names.indexOf('mixamorigHead')
  // 對應 Three r128 的 Quaternion.fromBufferAttribute 寫法，直接更新四元數分量。
  // 只在渲染前疊姿勢，場景矩陣與蒙皮都直接讀四元數。
  // Euler 保留原混合器姿勢，下一格還原後兩者重新一致，省去每人反覆轉換角度。
  const saved = new Float64Array(stride)
  const support = names.indexOf('mixamorigLeftArm')
  const rest = rows[0]
  // 只繞 Y 軸，不建暫存四元數。
  function turn(q, half) {
    const s = Math.sin(half),
      c = Math.cos(half)
    const x = q._x,
      y = q._y,
      z = q._z,
      w = q._w
    q._x = x * c - z * s
    q._y = y * c + w * s
    q._z = z * c + x * s
    q._w = w * c - y * s
  }
  let hash = 2166136261
  for (const ch of id + key) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619)
  // 相鄰攤位的末一碼也要影響高位，否則同款居民會一起起手。
  hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d)
  hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b)
  hash ^= hash >>> 16
  const seed = (hash >>> 0) / 4294967296
  const speed = (0.86 + 0.26 * ((hash & 65535) / 65536)) * FPS
  // V8 會把閉包裡反覆寫回的小數包成新物件。相位、混合、轉頭、待補時間
  // 共用載入時配置的雙精度儲存空間，保持原本的計算精度。
  const clock = new Float64Array(4)
  clock[PHASE] = seed * 2 * length
  let looking = false,
    owned = false,
    first = 0,
    end = bones.length
  return {
    slot: 0,
    clock,
    held: null,
    // 先復原再更新原始 Idle。混合器可能略過兩格完全相同的鍵。
    restore() {
      if (!owned) return
      for (let i = first; i < end; i++) {
        const q = bones[i],
          j = 4 * i
        q._x = saved[j]
        q._y = saved[j + 1]
        q._z = saved[j + 2]
        q._w = saved[j + 3]
      }
      owned = false
    },
    step(dt, player, at, dist, busy) {
      if (!group.visible || busy) {
        clock[BLEND] = clock[TURN] = 0
        looking = false
        return
      }
      looking = dist < (looking ? 3.6 : 2.8)
      const time = Math.min(dt, 0.15)
      const blend = clock[BLEND] = clamp(clock[BLEND] + time * (looking ? -4.6 : 2.75))
      const weight = fade(blend)
      const phase = clock[PHASE] = (clock[PHASE] + time * speed * weight) % (2 * length)
      const row = rows[phase >= length ? 1 : 0],
        f = phase % length,
        frame = f | 0,
        u = f - frame
      // 格點之間只做短弧正規化插值，無每人每格配置。
      // 持物的左手回到 Blender 擺好的提貨姿勢，不能垂回腿側。
      const holding = this.held?.visible && support >= 0
      const a = 1 - u
      first = weight === 0 ? Math.min(neck, head) : 0
      end = weight === 0 && !holding ? Math.max(neck, head) + 1 : bones.length
      for (
        let i = first, j = frame * stride + first * 4;
        i < end;
        i++, j += 4
      ) {
        const q = bones[i]
        const offset = i * 4
        saved[offset] = q._x
        saved[offset + 1] = q._y
        saved[offset + 2] = q._z
        saved[offset + 3] = q._w
        if (weight === 1) {
          // 工作循環穩定後不再混入 Idle。取樣已歸一化，插值後再做一次正規化。
          const b = j + stride
          const x = row[j] * a + row[b] * u
          const y = row[j+1] * a + row[b+1] * u
          const z = row[j+2] * a + row[b+2] * u
          const w = row[j+3] * a + row[b+3] * u
          const inv = 1 / Math.sqrt(x*x + y*y + z*z + w*w)
          q._x = x * inv
          q._y = y * inv
          q._z = z * inv
          q._w = w * inv
          continue
        }
        if (weight === 0) {
          if (holding && i >= support) {
            q._x = rest[offset]
            q._y = rest[offset+1]
            q._z = rest[offset+2]
            q._w = rest[offset+3]
          }
          continue
        }
        const b = j + stride
        let x = row[j] * a + row[b] * u,
          y = row[j + 1] * a + row[b + 1] * u
        let z = row[j + 2] * a + row[b + 2] * u,
          w = row[j + 3] * a + row[b + 3] * u
        if (weight < 1) {
          const from = holding && i >= support ? rest : saved
          const base = (1 - weight) * (from[offset] * x + from[offset+1] * y +
            from[offset+2] * z + from[offset+3] * w < 0 ? -1 : 1)
          x = x * weight + base * from[offset]
          y = y * weight + base * from[offset+1]
          z = z * weight + base * from[offset+2]
          w = w * weight + base * from[offset+3]
        }
        const scale = 1 / Math.sqrt(x * x + y * y + z * z + w * w)
        q._x = x * scale
        q._y = y * scale
        q._z = z * scale
        q._w = w * scale
      }
      let target = 0
      if (looking) {
        const diff = Math.atan2(player.X - at.X, at.Y - player.Y) - group.rotation.y
        target = Math.max(
          -0.95,
          Math.min(0.95, Math.atan2(Math.sin(diff), Math.cos(diff))),
        )
      }
      const angle = clock[TURN] = clock[TURN] + (target - clock[TURN]) * (1 - Math.exp(-time * 9))
      if (Math.abs(angle) > 0.001) {
        turn(bones[neck], 0.19 * angle)
        turn(bones[head], 0.31 * angle)
      }
      owned = true
    },
  }
}

// 畫面內的中遠景分批更新，跳過的格保留整副姿勢（不能先把手還給 Idle）。
// 近景、對話和走動者每格處理，距離只控制工作時的取樣率，不改循環時間。
export function residentLife(T, load) {
  const vp = new T.Matrix4()
  // 與 r128 Frustum 相同的六個裁切平面。預先把半徑放進常數項，
  // 每人只做點積，不在每格建構或正規化 Plane 的暫存數值。
  const planes = new Float64Array(24)
  let frame = 0,
    next = 0
  // 同一批通常共用同樣的補幀間隔。只在兩個時間都相同時重用，
  // 避免每人傳給混合器與姿勢函式時重新配置相同的小數。
  let lastDebt = 0, lastDt = 0, total = 0
  function prepare(n) {
    if (!n.lifeId || n.life !== undefined) return
    const life = (n.life = resident(T, n.lifeId, n.g, n.X + ',' + n.Y))
    if (!life) return
    life.slot = next++ & 3
    if (load && props[n.lifeId])
      equip(T, n, load).catch((e) =>
        console.warn('居民道具', n.lifeId, e.message),
      )
  }
  function visible(n, d) {
    if (d >= 45 || !n.g.visible) return false
    const p = n.g.position
    for (let i = 0; i < 24; i += 4) {
      if (planes[i] * p.x + planes[i + 1] * (p.y + 1) +
          planes[i + 2] * p.z + planes[i + 3] < 0) return false
    }
    return true
  }
  return {
    prepare,
    begin(camera) {
      frame = (frame + 1) & 3
      const m = vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements
      for (let i = 0; i < 6; i++) {
        const axis = i >> 1, sign = i & 1 ? 1 : -1, k = i * 4
        const x = m[3] + sign * m[axis]
        const y = m[7] + sign * m[4 + axis]
        const z = m[11] + sign * m[8 + axis]
        planes[k] = x
        planes[k + 1] = y
        planes[k + 2] = z
        planes[k + 3] = m[15] + sign * m[12 + axis] + 1.38 * Math.sqrt(x*x + y*y + z*z)
      }
    },
    update(n, dt, player, d, talk) {
      const l = n.life
      if (!l) {
        if (d < 90) n.mx.update(dt)
        return
      }
      const active = visible(n, d)
      const busy = talk === n || (!!n.route && n.route.cur !== 'Idle')
      if (l.held) l.held.visible = active && !busy && d < 22
      if (active && !busy && d >= 9) {
        // 60 fps 時中景兩批、遠景四批。若連跳三格會碰到 65 ms 上限，
        // 遠景預先改成兩批，避免多批居民同格補算。長格仍立即回補。
        const mask = d >= 21 && dt * 3 < 0.065 ? 3 : 1
        if (((frame - l.slot) & mask) && l.clock[DEBT] + dt < 0.065) {
          l.clock[DEBT] += dt
          return
        }
      }
      const debt = l.clock[DEBT]
      if (debt) {
        if (debt !== lastDebt || dt !== lastDt) {
          lastDebt = debt
          lastDt = dt
          total = dt + debt
        }
        dt = total
        l.clock[DEBT] = 0
      }
      l.restore()
      if (d < 90) n.mx.update(dt)
      if (active || busy) {
        l.step(dt, player, n, d, busy)
      }
    },
  }
}

// 取現有木桶、麻繩捲與束口袋。左手拿貨，右手可繼續招呼。
// 各角色掌心沿手骨的偏移不同（公尺）；垂掛物保留重力方向，不跟著手腕翻倒。
const props = {
  fishv: ['P15', 0.32, 0.012, 0.201, 0.038, 0.96],
  ropev: ['P19', 0.135, 0.006, 0.146, 0.028, 0.93],
  vegv: ['P33', 0.226, -0.016, 0.115, 0.032, 0.82],
  selene: ['P33', 0.155, -0.028, 0.11, 0.027, 0.82],
}
async function equip(T, n, load) {
  const [model, h, x, y, z, grip] = props[n.lifeId]
  const hand = n.g.getObjectByName('mixamorigLeftHand')
  if (!hand) return
  const source = await load(model)
  const item = source.clone(),
    box = source.userData.bb
  const scale = h / (box.max.y - box.min.y)
  item.scale.setScalar(scale)
  const base = new T.Group()
  base.name = 'resident_' + model
  base.visible = false
  base.add(item)
  item.position.set(
    -(box.min.x + box.max.x) * 0.5 * scale,
    -box.min.y * scale - grip * h,
    -(box.min.z + box.max.z) * 0.5 * scale,
  )
  // 原骨架 skipBareBones 關閉了整個骨骼子樹的繪製。道具放在蒙皮之後，
  // 由已算好的手骨矩陣讀取掌心，不額外遍歷骨架，也不打開骨骼的繪製。
  const palm = new T.Vector3()
  const axis = new T.Vector3()
  hand.getWorldScale(axis)
  const local = new T.Vector3(x / axis.x, y / axis.y, z / axis.z)
  // 道具本身不變形。把所有固定的子節點變換攤平一次，遊戲裡只接上掌心。
  item.updateMatrixWorld(true)
  const nodes = []
  item.traverse(o => {
    o.matrixAutoUpdate = false
    nodes.push({ world: o.matrixWorld, offset: o.matrixWorld.clone() })
  })
  base.matrixAutoUpdate = false
  let ready = false
  base.updateMatrixWorld = function () {
    if (!this.visible) {
      ready = false
      return
    }
    // 攤位固定時，子網格只需平移。角色轉身、換位置或縮放時重算相對矩陣。
    const a = n.g.matrixWorld.elements, b = this.matrixWorld.elements
    const same = ready && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] &&
      a[4] === b[4] && a[5] === b[5] && a[6] === b[6] &&
      a[8] === b[8] && a[9] === b[9] && a[10] === b[10]
    palm.copy(local).applyMatrix4(hand.matrixWorld)
    const dx = palm.x - b[12], dy = palm.y - b[13], dz = palm.z - b[14]
    if (same && !dx && !dy && !dz) return
    this.matrixWorld.copy(n.g.matrixWorld).setPosition(palm)
    for (let i = 0; i < nodes.length; ++i) {
      const node = nodes[i]
      if (same) {
        const e = node.world.elements
        e[12] += dx
        e[13] += dy
        e[14] += dz
      } else node.world.multiplyMatrices(this.matrixWorld, node.offset)
    }
    ready = true
  }
  n.g.add(base)
  n.life.held = base
}
