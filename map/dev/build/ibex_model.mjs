// 12-21 岩羊地圖模型重出（照野鹿 g/deer 的規格）：Meshy 原檔 → g/ibex.json＋ibex.bin＋ibex_0～2.bin（三張 1024 webp 外部貼圖）
//   1. 拿掉檔案內的動作（動作另外烤進 c/ibex.json，見 dev/animation/ibex_bake.py）
//   2. 15,635 面減到 8,000 面（同野鹿）；骨架、權重、UV 照原檔
//   3. 底色、法線、金屬粗糙三張圖縮成 1024 webp
//   4. meshopt 無損壓縮（不量化：r128 讀量化座標會出錯，野鹿也沒量化）
// 用法（需要裝了 @gltf-transform/cli 4.5 與 sharp 的資料夾，GT＝那個資料夾）：
//   GT=/home/claude/map/gt node dev/build/ibex_model.mjs <原檔.glb> <輸出資料夾>
// 原檔只讀，不會改動。輸出 ibex.json、ibex.bin、ibex_0～2.bin，確認後複製到 map/g/。
import { createRequire } from 'node:module'
import { writeFileSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const GT = process.env.GT || '/home/claude/map/gt'
const req = createRequire(join(GT, 'package.json'))
const { NodeIO } = req('@gltf-transform/core')
const { ALL_EXTENSIONS, EXTMeshoptCompression } = req('@gltf-transform/extensions')
const { prune, dedup, weld, simplify, reorder, quantize, textureCompress } = req('@gltf-transform/functions')
const { MeshoptEncoder, MeshoptSimplifier } = req('meshoptimizer')
const sharp = req('sharp')

const [src, out, faces = '8000'] = process.argv.slice(2)
if (!src || !out) throw new Error('用法：node ibex_model.mjs <原檔.glb> <輸出資料夾> [面數]')
await MeshoptEncoder.ready
await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(src)
for (const a of doc.getRoot().listAnimations()) {
  for (const c of a.listChannels()) c.dispose()
  for (const s of a.listSamplers()) { s.getInput()?.dispose(); s.getOutput()?.dispose(); s.dispose() }
  a.dispose()
}
await doc.transform(prune(), dedup(), weld())
const tris = () => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((k, p) => k + p.getIndices().getCount() / 3, 0), 0)
const before = tris(), want = +faces
// 減面：比例照面數算；誤差上限放寬到 2%（UV 接縫多，太嚴會停在 9000 多面）
await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: want / before, error: 0.02, lockBorder: false }))
const after = tris()
await doc.transform(
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 76 }),
  prune(),
  // 權重改成 8 位元（同野鹿）；位置、法線、UV 維持浮點
  quantize({ pattern: /^WEIGHTS_\d+$/, patternTargets: /^$/, quantizeWeight: 8 }),
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
)
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
mkdirSync(out, { recursive: true })
await io.write(join(out, 'ibex.gltf'), doc)
// 拆成遊戲用的檔名（同 g/deer）：ibex.json＋ibex.bin，貼圖依序 ibex_0.bin～ibex_2.bin（內容是 webp）
const j = JSON.parse(readFileSync(join(out, 'ibex.gltf'), 'utf8'))
j.images.forEach((im, i) => {
  const name = 'ibex_' + i + '.bin'
  renameSync(join(out, im.uri), join(out, name))
  im.uri = name
  delete im.name
})
writeFileSync(join(out, 'ibex.json'), JSON.stringify(j))
rmSync(join(out, 'ibex.gltf'))
console.log('面數', before, '→', after)
