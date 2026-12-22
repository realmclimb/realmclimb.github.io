// 個人保有自己的時鐘，僅共用唯讀的等距取樣。離家演出、對話、路線行進由原混合器接管。
import clips from './resident_clips.mjs'

const FPS = 24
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
  const tmp = new T.Quaternion(),
    yaw = new T.Quaternion(),
    turn = new T.Vector3(0, 1, 0)
  let hash = 2166136261
  for (const ch of id + key) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619)
  // 相鄰攤位的末一碼也要影響高位，否則同款居民會一起起手。
  hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d)
  hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b)
  hash ^= hash >>> 16
  const seed = (hash >>> 0) / 4294967296
  const speed = (0.86 + 0.26 * ((hash & 65535) / 65536)) * FPS
  let phase = seed * 2 * length,
    blend = 0,
    looking = false,
    angle = 0,
    owned = false,
    first = 0,
    end = bones.length
  return {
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
    step(dt, dx, dz, dist, busy) {
      if (!group.visible || busy) {
        blend = 0
        angle = 0
        looking = false
        return
      }
      looking = dist < (looking ? 3.6 : 2.8)
      const time = Math.min(dt, 0.08)
      blend = clamp(blend + time * (looking ? -4.6 : 2.75))
      const weight = fade(blend)
      phase = (phase + time * speed * weight) % (2 * length)
      const row = rows[phase >= length ? 1 : 0],
        f = phase % length,
        frame = f | 0,
        u = f - frame
      // 格點之間只做短弧正規化插值，無每人每格配置。
      // 停手後只備份、還原頭頸，其他骨骼交還 Idle。
      first = weight === 0 ? Math.min(neck, head) : 0
      end = weight === 0 ? Math.max(neck, head) + 1 : bones.length
      for (let i = first, j = frame * stride + first * 4; i < end; i++, j += 4) {
        const q = bones[i]
        const offset = i * 4
        saved[offset] = q._x
        saved[offset + 1] = q._y
        saved[offset + 2] = q._z
        saved[offset + 3] = q._w
        if (weight === 0) continue
        const a = 1 - u,
          b = j + stride
        let x = row[j] * a + row[b] * u,
          y = row[j + 1] * a + row[b + 1] * u
        let z = row[j + 2] * a + row[b + 2] * u,
          w = row[j + 3] * a + row[b + 3] * u
        if (weight < 1) {
          const base =
            (1 - weight) * (q.x * x + q.y * y + q.z * z + q.w * w < 0 ? -1 : 1)
          x = x * weight + base * q.x
          y = y * weight + base * q.y
          z = z * weight + base * q.z
          w = w * weight + base * q.w
        }
        const scale = 1 / Math.sqrt(x * x + y * y + z * z + w * w)
        q._x = x * scale
        q._y = y * scale
        q._z = z * scale
        q._w = w * scale
      }
      let target = 0
      if (looking) {
        const diff = Math.atan2(dx, dz) - group.rotation.y
        target = Math.max(
          -0.95,
          Math.min(0.95, Math.atan2(Math.sin(diff), Math.cos(diff))),
        )
      }
      angle += (target - angle) * (1 - Math.exp(-time * 9))
      if (Math.abs(angle) > 0.001) {
        tmp.copy(bones[neck]).multiply(yaw.setFromAxisAngle(turn, 0.38 * angle))
        bones[neck]._x = tmp.x
        bones[neck]._y = tmp.y
        bones[neck]._z = tmp.z
        bones[neck]._w = tmp.w
        tmp.copy(bones[head]).multiply(yaw.setFromAxisAngle(turn, 0.62 * angle))
        bones[head]._x = tmp.x
        bones[head]._y = tmp.y
        bones[head]._z = tmp.z
        bones[head]._w = tmp.w
      }
      owned = true
    },
  }
}

// 相機矩陣每格只算一次。沿用原本的 LOD 和混合器更新頻率。
export function residentLife(T) {
  const frustum = new T.Frustum(),
    vp = new T.Matrix4(),
    sphere = new T.Sphere(new T.Vector3(), 1.38)
  return {
    prepare(n) {
      if (n.lifeId && n.life === undefined)
        n.life = resident(T, n.lifeId, n.g, n.X + ',' + n.Y)
    },
    begin(camera) {
      frustum.setFromProjectionMatrix(
        vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      )
    },
    after(n, dt, player, d, talk) {
      if (!n.lifeId || d >= 45 || !n.g.visible || n.life === null) return
      sphere.center.copy(n.g.position)
      sphere.center.y += 1
      if (!frustum.intersectsSphere(sphere)) return
      if (n.life === undefined) this.prepare(n)
      n.life?.step(
        dt,
        player.X - n.X,
        n.Y - player.Y,
        d,
        talk === n || (!!n.route && n.route.cur !== 'Idle'),
      )
    },
  }
}
