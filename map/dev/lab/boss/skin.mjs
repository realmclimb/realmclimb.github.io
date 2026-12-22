// 從倉庫根目錄執行 node map/dev/lab/boss/skin.mjs 暫存目錄 [另有 #355 的 map 目錄]
import fs from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
globalThis.window = globalThis
globalThis.THREE = require('three')
require('three/examples/js/loaders/GLTFLoader.js')
const decoder = require(process.cwd() + '/map/cc/meshopt_decoder.js')
await decoder.ready
for (const sp of ['lynx', 'marsh']) {
  const root = (sp === 'lynx' ? 'map' : process.argv[3] || 'map') + '/g/'
  const j = JSON.parse(fs.readFileSync(root + sp + '.json'))
  for (const b of j.buffers)
    if (b.uri && !b.uri.startsWith('data:'))
      b.uri = 'data:application/octet-stream;base64,' + fs.readFileSync(root + b.uri).toString('base64')
  for (const k of ['textures', 'images', 'materials']) delete j[k]
  for (const m of j.meshes) for (const p of m.primitives) delete p.material
  const { scene } = await new Promise((ok, no) =>
    new THREE.GLTFLoader().setMeshoptDecoder(decoder).parse(JSON.stringify(j), '', ok, no),
  )
  scene.updateMatrixWorld(true)
  const m = scene.getObjectByProperty('isSkinnedMesh', true),
    g = m.geometry
  const bones = m.skeleton.bones.map((b) => [
    b.name,
    b.parent.isBone ? b.parent.name : null,
    b.getWorldPosition(new THREE.Vector3()).toArray(),
  ])
  const data = { bones, index: [...g.index.array] }
  for (const k of ['position', 'skinIndex', 'skinWeight']) {
    const a = g.attributes[k],
      norm = a.normalized ? (a.array instanceof Uint8Array ? 255 : 65535) : 1
    data[k] = Array.from({ length: a.count }, (_, i) =>
      [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)].slice(0, a.itemSize).map((x) => x / norm),
    )
  }
  fs.writeFileSync(process.argv[2] + '/' + sp + '.json', JSON.stringify(data))
  console.log(sp, bones.length, data.position.length)
}
