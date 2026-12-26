// 離線檢查 Pages 成品。工作樹提供待測內容，Git 索引提供大小寫，避免本機檔案系統代為修正。
import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, existsSync, statSync, openSync, readSync, closeSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { cues } from '../game/cues.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
process.chdir(root)
const files = new Map(),
  lower = new Map(),
  errors = new Set(),
  checked = new Set(),
  versions = new Map()
const local = new Set()
const fail = (src, msg) => errors.add(src + ' → ' + msg)
for (const f of execFileSync('git', ['ls-files', '-z', 'map', 'js', 'assets'], { encoding: 'utf8' }).split(
  '\0',
)) {
  if (!f || /^map\/dev\/(docs|test|out)\//.test(f)) continue
  const p = '/' + f.replace(/^map\//, '')
  if (files.has(p)) fail(f, '網站路徑衝突 ' + p)
  files.set(p, f)
  lower.set(p.toLowerCase(), p)
}
const text = (p) => readFileSync(files.get(p), 'utf8')
const json = (p) => JSON.parse(text(p))
const hash = (p, algo, n) =>
  createHash(algo)
    .update(readFileSync(files.get(p)))
    .digest('hex')
    .slice(0, n)
const origin = 'https://realmclimb.github.io'
function check(src, raw, base = src) {
  if (!raw || /^(?:data:|blob:|#)/i.test(raw)) return
  const url = new URL(raw, origin + base)
  if (url.origin !== origin) return
  const p = decodeURIComponent(url.pathname),
    f = files.get(p)
  if (src.startsWith('/dev/lab/') && /^\/dev\/lab\/(three|assets)\//.test(p) && !f) {
    local.add(p)
    return
  }
  if (!f || !existsSync(f) || !statSync(f).isFile()) {
    const alt = lower.get(p.toLowerCase())
    fail(src, alt && alt !== p ? '大小寫錯誤 ' + p + '，應為 ' + alt : '缺檔 ' + p)
    return
  }
  checked.add(p)
  const v = url.searchParams.get('v')
  if (v !== null) {
    if (versions.has(p) && versions.get(p) !== v) fail(src, '同檔混版 ' + p)
    versions.set(p, v)
    if (!/^[a-f0-9]{10}$/.test(v) || ![hash(p, 'md5', 10), hash(p, 'sha256', 10)].includes(v))
      fail(src, '版本與內容不符 ' + raw)
  }
  return p
}
const home = '/index.html',
  html = text(home)
const aliases = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports
const stamped = new Set()
for (const [key, value] of Object.entries(aliases)) {
  const p = check(home, value)
  if (!p || check(home, key) !== p || !versions.has(p)) fail(home, '模組對照不一致 ' + key)
  stamped.add(p)
}
// import、new URL 相對來源模組。普通 fetch、圖像和動態載入器相對網頁。
const modules = new Set()
function scan(p, doc, game) {
  if (!p || modules.has(doc + ' ' + p)) return
  if (!check(home, p)) return
  modules.add(doc + ' ' + p)
  // Supabase 已打包，內含文件範例與字串，並無需另抓的模組。
  if (p === '/js/sb/vendor/supabase.js') return
  if (p === '/dev/fx/bridge.js') doc = home // 工作台將它嵌回遊戲的 srcdoc
  let s = text(p)
    .replace(/<!--[^]*?-->/g, '')
    .replace(/\/\*[^]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
  if (p.endsWith('.html')) s = s.replace(/<script type="importmap">[^]*?<\/script>/g, '')
  for (const [source, x] of s.matchAll(/\b(?:(?<![\x22\x27])from\s*|import\s*(?:\(\s*)?|importScripts\(\s*)['"]([^'"]+)['"]/g)) {
    if (p === '/js/sb/client.js' && x === '../../test/fake-supabase/client.js') {
      local.add('/test/fake-supabase/client.js')
      continue
    }
    if (p.startsWith('/dev/lab/') && x.startsWith('three')) {
      check(
        p,
        x === 'three' ? './three/build/three.module.js' : x.replace('three/addons/', './three/examples/jsm/'),
      )
      continue
    }
    if (!x.startsWith('.') && !x.startsWith('/') && !x.startsWith('https:')) {
      fail(p, '未解析的模組 ' + x)
      continue
    }
    const dep = check(p, x, p === '/dev/fx/bridge.js' ? home : p)
    if (dep && !/\.(?:m?js|json)$/.test(dep)) fail(p, '不可作為指令碼匯入 ' + dep)
    // 傳統 Worker 不走頁面的 importmap，直接檢查每次 importScripts 的網址版本。
    if (dep && game && source.startsWith('importScripts(')) {
      if (!new URL(x, origin + p).searchParams.has('v')) fail(p, 'importScripts 缺版本 ' + dep)
    } else if (dep && game && !stamped.has(dep) && !p.includes('/basis/')) fail(p, 'importmap 缺少 ' + dep)
    if (dep && /\.m?js$/.test(dep)) scan(dep, doc, game)
  }
  for (const [, x] of s.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g)) {
    if (x.includes('${') || !/\.[\w]+(?:\?|#|$)/.test(x) || x.includes('<')) continue
    const dep = check(p, x, doc)
    if (dep && /\.(?:m?js|css)$/.test(dep)) scan(dep, doc, game)
  }
  for (const [, x] of s.matchAll(/\burl\(\s*['"]?([^'"()\s]+)['"]?\s*\)/g)) {
    if (/\.\w+(?:[?#]|$)/.test(x) && !x.endsWith('.url') && !x.includes('$'))
      check(p, x, p.endsWith('.css') || p === '/dev/render/bridge_base.mjs' ? p : doc)
  }
  for (const m of s.matchAll(
    /(['"`])((?:[\w.~%+@-]+\/)*[\w%+@-]+\.(?:m?js|json|png|webp|jpe?g|gif|svg|bin|glb|wasm|ogg|mp3|wav|ktx2|woff2?|dat|css|md|html)(?:\?[^'"\s`]*)?)\1/gi,
  )) {
    const x = m[2],
      before = s.slice(Math.max(0, m.index - 60), m.index)
    if (/(?:from|import(?:Scripts)?\s*\(?|src\s*=|href\s*=|\+)\s*$/.test(before)) continue
    if (x.startsWith('~/')) {
      check(p, x.slice(2), home)
      continue
    }
    // 材質副檔名判斷不發請求。橋底用 url(f) 以模組為基準讀材質和幾何。
    if (/\.endsWith\(\s*$/.test(before)) continue
    const bridgeAsset = p === '/dev/render/bridge_base.mjs' && /^bridge_(stone|timber)(_n)?\.(bin|webp)$/.test(x)
    const relative = bridgeAsset || /new URL\((?:assetPath\()?\s*$/.test(before)
    if (relative && s.slice(m.index + m[0].length).match(/^,\s*base\)/)) continue
    const base = p.startsWith('/dev/render/basis/')
      ? p
      : p.endsWith('/cues.mjs')
        ? '/assets/audio/'
        : relative
          ? p
          : doc
    // primeEntry 的第二個參數由函式統一加上 m/。
    const prime = p === home && /primeEntry\([^;]*$/.test(s.slice(Math.max(0,m.index-550),m.index)) && !x.includes('/')
    const dep = check(p, prime ? 'm/'+x : x, base)
    if (dep && /\.(?:m?js|css)$/.test(dep)) scan(dep, doc, game)
  }
}
scan(home, home, true)
scan('/privacy.html', '/privacy.html', false)
scan('/dev/fx/workbench.html', '/dev/fx/workbench.html', false)
for (const page of ['/dev/lab/lab.html', '/dev/lab/human.html']) {
  scan(page, page, false)
  const model = text(page).match(/const SPC = .*?\|\| '(\w+)'/)[1]
  check(page, 'assets/' + model + '_rig_2k.glb')
}
const manifest = '/dev/render/model_versions.json',
  table = json(manifest)
for (const [k, v] of Object.entries(table)) {
  const p = check(manifest, k, home)
  if (p && hash(p, 'sha256', 16) !== v) fail(manifest, '模型版本不符 ' + k)
}
let gltf = 0
for (const p of files.keys()) {
  if (!/^\/(m|g|cc)\/.*\.json$/.test(p) || !existsSync(files.get(p))) continue
  const j = json(p)
  if (!j.asset) continue
  gltf++
  for (const a of [...(j.buffers || []), ...(j.images || [])]) {
    const dep = check(p, a.uri)
    if (dep && /^\/(m|g)\//.test(p) && !table[dep.slice(1)]) fail(p, '模型依賴未蓋章 ' + dep)
    if (dep && a.byteLength && statSync(files.get(dep)).size !== a.byteLength) fail(p, '緩衝長度不符 ' + dep)
  }
}
for (const n of json('/m/hq/index.json')) check('/m/hq/index.json', n + '.json')
for (const [file, imgs] of Object.entries(json('/m/low/index.json'))) {
  const p = check('/m/low/index.json', file, home)
  for (const x of Object.values(imgs)) if (p) check(p, x)
}
for (const [k, v] of Object.entries(json('/m/ktx/index.json'))) {
  check('/m/ktx/index.json', k, '/m/')
  check('/m/ktx/index.json', v + '.ktx2')
}
// 檢查索引加載路徑本身（讀取版本表不代表遊戲會實際請求該模型）。
for (const p of ['/m/low/index.json', '/m/ktx/index.json', '/m/hq/index.json']) check(home, p)
const strings = (s) => Array.from(s.matchAll(/['"]([\w-]+)['"]/g), (m) => m[1])
const near = '/dev/render/hqx.mjs'
const hqxBase = group(/const url = '([^']+)' \+ path/, text(near))
if (hqxBase !== 'm/hqx/') fail(near, '錯誤的近景目錄 ' + hqxBase)
const names = strings(text(near).match(/const originals = new Set\(\[([^\]]+)/)[1])
for (const name of names) {
  for (const level of ['u', 'x']) {
    const key = name + '_' + level
    const url = check(near, '/m/hqx/' + key + '.json')
    if (!url) continue
    const doc = json(url)
    if (
      doc.buffers[0].uri !== key + '.bin' ||
      doc.images[0].uri !== name + '_c.jpg' ||
      doc.images[1].uri !== name + '_n.jpg'
    )
      fail(near, '高模與共用貼圖不符 ' + key)
  }
  for (const suffix of ['_u.json', '_x.json', '_c.jpg', '_n.jpg']) {
    const k = 'm/hqx/' + name + suffix
    check(near, k, home)
    if (!table[k]) fail(near, '無版本 ' + k)
  }
}
const audioModule = '/dev/game/audio.mjs',
  audioSource = text(audioModule)
const audioRoot = group(/const BASE = new URL\('([^']+)'/, audioSource)
const audio = check(audioModule, audioRoot + group(/fetch\(BASE \+ '([^']+)'/, audioSource))
const idx = json(audio)
for (const a of [...Object.values(idx.sprites), ...Object.values(idx.music.tracks)]) check(audio, a.file)
function cue(x, key) {
  if (!x || typeof x !== 'object') return
  if (x.file) check(key, x.file.replace(/^~\//, '/'), audio)
  if (x.g) {
    const sound = idx.sounds[x.g]
    if (!sound || !idx.sprites[sound.sp] || (x.n != null && !sound.segs[x.n]))
      fail(key, '音效片段不存在 ' + x.g + ' ' + x.n)
  }
  for (const a of Object.values(x)) cue(a, key)
}
for (const [k, v] of Object.entries(cues)) cue(v, '/dev/game/cues.mjs ' + k)
for (const [, ids, prefix] of text('/dev/game/audio.mjs').matchAll(
  /\[([\d, ]+)\]\.map\(i => `~\/([^$`]+)\$\{i\}\.mp3/g,
))
  for (const i of ids.split(',')) check(home, prefix + i.trim() + '.mp3')
// 展開程式中組合的資源。若來源格式改動，讓檢查失敗，不能默默略過整組。
function group(pattern, source = html) {
  const match = source.match(pattern)
  if (!match) throw Error('找不到動態資源清單 ' + pattern)
  return match[1]
}
const hook = group(/game\.indexOf\('([^']+)'\)/, text('/dev/fx/loader.mjs'))
if (!html.includes(hook)) fail('/dev/fx/loader.mjs', '招式預覽找不到啟動位置 ' + hook)
const entries = html.includes('./dev/render/entry_models.json') ? json('/dev/render/entry_models.json') : null
for (const key of ['ACT_MODELS', 'TOWN_MODELS']) {
  const names = strings(group(new RegExp('const ' + key + '=\\[([^\\]]+)'), html))
  for (const n of names) {
    const path = 'm/' + n + '.json',
      p = check(home, path)
    if (entries && p && entries[table[path]] !== text(p))
      fail('/dev/render/entry_models.json', '進場描述不符 ' + path)
  }
}
// 限定直接交給 loadGLB 的模型清單。其他 Promise.all 內也可能有陣列（例如伺服器日期）。
const batches = [...html.matchAll(/Promise\.all\(\s*\[([^\[\]]+)\]\s*\.map\(\s*k\s*=>\s*loadGLB\(/g)]
for (const kind of ['TW1', 'BR1', 'DK1', 'WL1'])
  if (!batches.some(([, list]) => strings(list).join() === [kind + 'n', kind, kind + 'f'].join()))
    fail(home, '找不到完整的三段模型 ' + kind)
for (const [, list] of batches)
  for (const n of strings(list)) check(home, 'm/' + n + '.json')
// 直接以 mdl 載入的字串常值清單也要走版本表檢查。
for (const [, list] of html.matchAll(/Promise\.all\(\s*\[((?:\s*['"][\w-]+['"]\s*,?)+)\]\.map\(mdl\)/g))
  for (const n of strings(list)) check(home, 'm/' + n + '.json')
for (const [, name] of html.matchAll(/\bmdl\('([\w]+)'\)/g)) check(home, 'm/' + name + '.json')
for (const n of [
  'MTN',
  'DT1',
  'DT1f',
  ...['TA', 'FR', 'SB', 'HT', 'FE'].flatMap((k) => ['c', 'n', '', 'f'].map((s) => k + s)),
])
  check(home, 'm/' + n + '.json')
for (const [, name] of html.matchAll(/f:'(tree_\w+)'/g)) check(home, 'g/' + name + '.json')
for (const [, name] of group(/const NPCS=(\[[^]*?\]);/).matchAll(/\['(\w+)',/g))
  check(home, 'g/npc_' + name + '.json')
const beasts = group(/\nSPEC=\{([^]*?)\};/)
for (const [, n] of beasts.matchAll(/(\w+):\{(?:len|hgt):/g)) {
  check(home, 'g/' + n + '.json')
  check(home, 'c/' + n + '.json')
}
for (const [, n] of beasts.matchAll(/cbx:'(\w+)'/g)) check(home, 'c/' + n + '.json')
for (const n of strings(group(/function loadGroundTex[^]*?names=\[([^\]]+)/)))
  check(home, 'tex/' + n + (n.startsWith('mtn') ? '.png' : '.jpg'))
for (const [, n] of group(/const SZ=\{([^}]+)\};const L=/).matchAll(/(\w+):/g))
  check(home, 'tex/veg_' + n + '.png')
for (let i = 1; i <= Number(group(/const loadingPicture=1\+Math.floor\(Math.random\(\)\*(\d+)\)/)); i++)
  check(home, 'ui/load' + i + '.jpg')
for (const [, id] of group(/const HAIRS=(.*?);window.HAIRS/, text('/cc/cc.js')).matchAll(/\[(\d+),/g)) {
  if (id === '0') continue
  if (id !== '201') check(home, 'cc/h/h' + id + '.json')
}
for (const [, f] of text('/dev/game/creator_cards.mjs').matchAll(/"file":"([^"]+)"/g)) check('/dev/game/creator_cards.mjs', f)   // 創角圖卡
const cloak = '/dev/game/cloak_shapes.mjs'
for (const sex of ['m', 'f']) {
  const v = group(new RegExp(sex + ": '([^']+)'"), text(cloak))
  check(cloak, '../../m/wolf_' + sex + '.dat?v=' + v)
}
// 副檔名只能預測靜態主機的類型。離線驗檔頭，不能宣稱已讀到實際回應標頭。
const signatures = {
  jpg: 'ffd8ff',
  jpeg: 'ffd8ff',
  png: '89504e470d0a1a0a',
  woff2: '774f4632',
  wasm: '0061736d01000000',
  ogg: '4f676753',
  glb: '676c544602000000',
  ktx2: 'ab4b5458203230bb0d0a1a0a',
}
const types = {
  mjs: 'JavaScript',
  js: 'JavaScript',
  html: 'text/html',
  css: 'text/css',
  json: 'application/json',
  bin: 'application/octet-stream',
  dat: 'application/octet-stream',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  ogg: 'audio/ogg',
  mp3: 'audio/mpeg',
  woff2: 'font/woff2',
  wasm: 'application/wasm',
  ktx2: 'image/ktx2 或二進位',
  glb: 'model/gltf-binary 或二進位',
  md: '純文字讀取',
}
const counts = {}
for (const p of ['/dev/game/cloak_fit.wasm', '/dev/render/basis/basis_transcoder.wasm'])
  if (!versions.has(p)) fail(p, 'WASM 缺少版本章')
for (const p of checked)
  if (/^\/(m|g)\/.*\.(json|bin|jpg|ktx2|png|webp)$/.test(p) && !table[p.slice(1)]) fail(p, '未列入模型版本表')
for (const p of checked) {
  const ext = p.split('.').pop()
  if (!Object.hasOwn(types, ext)) fail(p, '未分類副檔名 ' + ext)
  counts[ext] = (counts[ext] || 0) + 1
  const fd = openSync(files.get(p), 'r'),
    b = Buffer.alloc(64)
  try {
    if (!readSync(fd, b)) fail(p, '空檔')
  } finally {
    closeSync(fd)
  }
  const magic = b.toString('hex')
  if (signatures[ext] && !magic.startsWith(signatures[ext])) fail(p, '檔頭不符 ' + ext)
  if (ext === 'webp' && (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP'))
    fail(p, 'WebP 檔頭錯誤')
  if (ext === 'mp3' && !magic.startsWith('494433') && !(b[0] === 255 && (b[1] & 224) === 224))
    fail(p, 'MP3 檔頭錯誤')
  if (ext !== 'html' && /^\s*<(?:!doctype|html)/i.test(b.toString())) fail(p, '資源內容是 HTML')
  if (ext === 'json') json(p)
  if (ext === 'wasm' && !WebAssembly.validate(readFileSync(files.get(p)))) fail(p, '無效的 WASM')
}
for (const [ext, n] of Object.entries(counts)) console.log(ext, n, types[ext])
console.log('僅供本機開發，正式遊戲不依賴', [...local])
console.log({
  modules: modules.size,
  checked: checked.size,
  versions: versions.size,
  models: Object.keys(table).length,
  gltf,
  hqx: names.length,
  cues: Object.keys(cues).length,
})
for (const e of errors) console.error(e)
if (errors.size) process.exitCode = 1

// 稽核同一實檔的不同入口。未透過版本網址讀取時，一律不能靠副檔名或目錄推論長快取。
if (process.argv.includes('--inventory') && !errors.size) {
  const music = JSON.parse(html.match(/const rcMusicVersions=(.*)/)[1])
  const rows = ['網站實檔\t靜態引用\t查詢版本章\t模型內容章\t配樂內容章\t位元組']
  for (const path of [...files.keys()].sort()) {
    const rel = path.slice(1)
    rows.push([path, checked.has(path) ? '是' : '', versions.get(path), table[rel], music[rel], statSync(files.get(path)).size].join('\t'))
  }
  writeFileSync('map/dev/docs/t191/assets.tsv', rows.join('\n')+'\n')
}
