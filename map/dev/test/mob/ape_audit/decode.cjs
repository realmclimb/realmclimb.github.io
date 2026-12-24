// 僅解開蒙皮量測所需的七個 bufferView，不讀貼圖。
const fs = require('node:fs')
const decoder = require('../../../../cc/meshopt_decoder.js')
const gltf = require('../../../../g/ape.json')
const bytes = fs.readFileSync(require.resolve('../../../../g/ape.bin'))
decoder.ready.then(() => {
  const prim = gltf.meshes[0].primitives[0]
  const ids = [
    ...['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].map((n) => prim.attributes[n]),
    prim.indices,
    gltf.skins[0].inverseBindMatrices,
  ]
  ids.forEach((index, i) => {
    const a = gltf.accessors[index],
      v = gltf.bufferViews[a.bufferView],
      c = v.extensions?.EXT_meshopt_compression
    const src = c || v,
      offset = src.byteOffset || 0
    if (
      src.buffer !== 0 ||
      a.byteOffset ||
      a.componentType !== [5126, 5126, 5126, 5121, 5121, 5123, 5126][i] ||
      v.byteLength !== a.count * [12, 12, 8, 4, 4, 2, 64][i]
    )
      throw Error('果脊猴網格格式改變，請核對 ' + index)
    const data = bytes.subarray(offset, offset + src.byteLength)
    const out = c ? new Uint8Array(v.byteLength) : data
    if (c) decoder.decodeGltfBuffer(out, c.count, c.byteStride, data, c.mode, c.filter)
    fs.writeFileSync('buf' + i, out)
  })
})
