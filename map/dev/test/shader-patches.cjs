// NODE_PATH 指向含 acorn 8、three 0.128.0、playwright 的 node_modules。
// flock /tmp/rc_browser.lock node map/dev/test/shader-patches.cjs [版本]
// 只讀可信任的版本。以語法樹抽出正式回呼，避免複製 GLSL 或啟動整個地圖。
const { readFileSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { resolve, posix } = require('node:path')
const { parse } = require('acorn')
const { chromium } = require('playwright')
const cwd = resolve(__dirname, '../..')
const args = process.argv.slice(2)
const ref = args.find((a) => !a.startsWith('--'))
if (ref && !/^[a-zA-Z0-9_][a-zA-Z0-9_./-]*$/.test(ref)) throw Error('版本格式錯誤')
// 正反對照共用同一套嚴格檢查。故障必須出現在指定路徑，其他失敗不能代替。
if (args.includes('--prove')) {
  const assert = require('node:assert/strict')
  const { spawnSync } = require('node:child_process')
  for (const broken of [false, true]) {
    const flags = broken
      ? ['--break-cross', '--break-module', '--break-helper', '--break-gl', '--break-plain']
      : ['--helper', '--plain']
    const run = spawnSync(process.execPath, [__filename, '--json', ...flags], { encoding: 'utf8' })
    assert.equal(run.status, Number(broken), run.stderr || run.stdout)
    const { errors, total, hits } = JSON.parse(run.stdout)
    if (!broken) {
      assert.equal(total, hits)
      console.log('正常轉呼叫與一般字串通過', hits)
      continue
    }
    assert.equal(total - hits, 4)
    for (const pattern of [
      /new_patch.mjs:.*全部未命中/,
      /external_patch.mjs:.*全部未命中.*NEVER_CROSS/,
      /index.html:.*全部未命中.*NEVER_PRESENT/,
      /surfaces.mjs:.*全部未命中.*fragmentShader/,
    ]) {
      const match = errors.find((e) => pattern.test(e))
      assert.ok(match, String(pattern))
      console.log(match)
    }
    for (const [name, token] of [
      ['碼頭深度', 'badDepth'],
      ['地形無斜率', 'badSlope'],
      ['地形八貼圖', 'badTexture'],
    ]) {
      for (const q of ['low', 'mid', 'high', 'ultra', 'extreme'])
        assert.ok(
          errors.some((e) => e.startsWith(q + '/' + name + ' 編譯失敗') && e.includes(token)),
          q + '/' + name,
        )
      console.log(name, token, '五檔均捕獲')
    }
  }
  process.exit(0)
}
// 固定版本的回歸證明獨立執行。兩個子行程都要走完整嚴格檢查且回傳失敗。
if (args.includes('--verify')) {
  const assert = require('node:assert/strict')
  const { spawnSync } = require('node:child_process')
  for (const [version, broken] of [
    ['7b211b73', false],
    ['fb504ea4', true],
  ]) {
    const start = performance.now()
    const run = spawnSync(process.execPath, [__filename, version, '--json'], { encoding: 'utf8' })
    assert.equal(run.status, 1, run.stderr)
    const { counts, hits, errors, total } = JSON.parse(run.stdout)
    assert.deepEqual(counts, { low: 50, mid: 50, high: 50, ultra: 50, extreme: 50 })
    const missing = broken ? [50, 295, 320, 321, 325, 326, 327] : [50, 326]
    assert.equal(total, 207)
    assert.equal(hits, total - missing.length)
    const actual = errors.map((message) => {
      const m = message.match(
        /^(?:(high|ultra|extreme)\/(地形(?:無斜率|八貼圖)?|水面) )?dev\/render\/surfaces.mjs:(\d+):\d+ (全部)?未命中 /,
      )
      if (m) return [m[1], m[2], m[3]].join('/')
      if (broken && /^(high|ultra|extreme)\/地形(?:無斜率|八貼圖)? (編譯|連結)失敗/.test(message))
        return message.split(' ')[0] + '/' + message.slice(message.indexOf(' ') + 1).slice(0, 2)
      assert.fail(message)
    })
    const expected = missing.map((line) => '//' + line)
    for (const q of ['high', 'ultra', 'extreme']) {
      expected.push(q + '/水面/50')
      for (const name of ['地形', '地形無斜率', '地形八貼圖']) {
        const prefix = q + '/' + name + '/'
        for (const line of missing) if (line !== 50) expected.push(prefix + line)
        if (broken) expected.push(prefix + '編譯', prefix + '連結')
      }
    }
    assert.deepEqual(actual.sort(), expected.sort())
    console.log(
      version,
      '失配行',
      missing.join('、'),
      broken ? '地形三檔編譯及連結失敗' : '全部編譯及連結成功',
      ((performance.now() - start) / 1000).toFixed(2) + ' 秒',
    )
  }
  process.exit(0)
}

const files = {},
  sites = {}
// 先建立各模組的資料流，再統一傳遞，最後才決定哪些位置要插入檢查。
const exported = new Map(),
  links = [],
  emit = [],
  shader = new WeakMap()
const resultKey = Symbol('著色器回傳值')
let marks = 0
function mark(owner, name) {
  if (!name || shader.get(owner)?.has(name)) return
  if (!shader.has(owner)) shader.set(owner, new Set())
  shader.get(owner).add(name)
  marks++
}
function collect(key, path, raw) {
  if (key === 'page' && (args.includes('--break-helper') || args.includes('--helper'))) {
    const target = args.includes('--break-helper') ? 'NEVER_PRESENT' : 'common'
    raw = raw.replace(
      'terrMat.onBeforeCompile=sh=>{',
      `function other(src){const copy=src;let again;again=copy;return again.replace('${target}','common')}
      const extracted = value=>other(value)
      terrMat.onBeforeCompile=sh=>{sh.vertexShader=extracted(sh.vertexShader);'ordinary'.replace('missing','unused');`,
    )
  }
  if (key === 'surfaces' && (args.includes('--plain') || args.includes('--break-plain'))) {
    const input = args.includes('--break-plain') ? 'sh.fragmentShader' : "'text'"
    raw += "\nfunction normal(s){return s.replace('fragmentShader','片段')}"
    raw = raw.replace('export function surfaces(sh, s, sun, kind, land, m) {', '$& normal(' + input + ');')
  }
  // 僅在記憶體破壞指定分支，確認驅動程式真的編譯到該路徑。
  if (key === 'page' && args.includes('--break-gl')) {
    raw = raw
      .replace('if(vQuayCut.z>', '#ifdef DEPTH_PACKING\\n badDepth;\\n#endif\\n if(vQuayCut.z>')
      .replace('#ifdef RC_SLOPE', '#ifndef RC_SLOPE\\n badSlope;\\n#endif\\n#ifdef RC_SLOPE')
      .replace('#define tCl2 tCl', '#define tCl2 tCl\\n badTexture;')
  }
  const out = { hooks: [], shaders: [], vars: {}, functions: {}, binds: [] }
  let registered = false
  function script(src, offset) {
    const tree = parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true })
    const nodes = []
    const scope = new WeakMap(),
      outer = new WeakMap(),
      locals = new WeakMap()
    function walk(n, owner = tree) {
      if (!n?.type) return
      if (/Function/.test(n.type)) {
        outer.set(n, owner)
        locals.set(n, new Set(n.params.map((p) => p.name)))
        owner = n
      }
      if (n.type === 'VariableDeclarator') locals.get(owner)?.add(n.id.name)
      scope.set(n, owner)
      nodes.push(n)
      for (const child of Object.values(n))
        Array.isArray(child) ? child.forEach((c) => walk(c, owner)) : walk(child, owner)
    }
    walk(tree)
    // 從右往左插入識別碼，保留鏈式替換和巢狀替換的求值次序。
    const edits = []
    // 找到著色器的讀寫、GLSL 片段與其別名，排除同檔的一般字串。
    const text = (n) => src.slice(n.start, n.end)
    // 僅看接收者。搜尋字串及替換內容即使寫著 fragmentShader，也不代表原文是 GLSL。
    const targets = new WeakMap()
    function isShader(n) {
      if (!n) return false
      switch (n.type) {
        case 'Identifier':
          for (let owner = scope.get(n); owner; owner = outer.get(owner)) {
            if (shader.get(owner)?.has(n.name)) return true
            if (locals.get(owner)?.has(n.name)) break
          }
          return false
        case 'MemberExpression':
          return (
            ['vertexShader', 'fragmentShader', 'ShaderChunk'].includes(n.property.name ?? n.property.value) ||
            isShader(n.object)
          )
        case 'CallExpression':
          return shader.get(targets.get(n))?.has(resultKey) || isShader(n.callee.object)
        case 'BinaryExpression':
          return n.operator === '+' && (isShader(n.left) || isShader(n.right))
        case 'ConditionalExpression':
          return isShader(n.consequent) || isShader(n.alternate)
        case 'Literal':
        case 'TemplateLiteral':
          return /#include\s*<|\b(?:gl_\w+|vec[234]|float\s+\w+|void\s+main|diffuseColor|texture2D|smoothstep)\b/.test(
            text(n),
          )
        default:
          return false
      }
    }
    const defs = new Map(),
      calls = [],
      aliases = [],
      imports = new Map()
    for (const n of nodes) {
      const fn = n.type === 'FunctionDeclaration' ? n : n.init?.type.endsWith('FunctionExpression') ? n.init : null
      if (fn && n.id) defs.set(n.id.name, fn)
      if (n.type === 'CallExpression' && n.callee.name) calls.push(n)
      if (n.type === 'VariableDeclarator' && n.init && !fn && n.id.name) aliases.push([n.id, n.init])
      if (n.type === 'AssignmentExpression' && n.left.name) aliases.push([n.left, n.right])
      if (n.type === 'ImportDeclaration') {
        const file = posix.join(posix.dirname(path), n.source.value.split('?')[0])
        for (const sp of n.specifiers)
          imports.set(sp.local.name, [
            file,
            sp.imported?.name ?? (sp.type === 'ImportDefaultSpecifier' ? 'default' : '*'),
          ])
      }
    }
    // 頁面透過動態載入取得水面模組，再將 fx.mirrorShader 指派給同名變數。
    if (key === 'page') imports.set('mirrorShader', ['dev/render/river_mirror.mjs', 'mirrorShader'])
    for (const n of tree.body) {
      const d = n.declaration
      if (n.type === 'ExportDefaultDeclaration') exported.set(path + ':default', defs.get(d.name) ?? d)
      if (n.type !== 'ExportNamedDeclaration') continue
      if (d?.id) exported.set(path + ':' + d.id.name, d)
      for (const v of d?.declarations ?? []) exported.set(path + ':' + v.id.name, defs.get(v.id.name))
      for (const sp of n.specifiers) exported.set(path + ':' + sp.exported.name, defs.get(sp.local.name))
    }
    // 參數與別名共用同一輪傳遞，直到沒有新標記。無替換的呼叫端也參與。
    links.push(() => {
      const pending = [],
        returns = []
      for (const c of nodes) {
        if (c.type === 'ReturnStatement') returns.push([scope.get(c), c.argument])
        if (c.type === 'ArrowFunctionExpression' && c.expression) returns.push([c, c.body])
        if (c.type !== 'CallExpression') continue
        const callee = c.callee
        const imported = imports.get(callee.name ?? callee.object?.name)
        let fn = defs.get(callee.name)
        if (imported) {
          const [file, name] = imported
          fn = exported.get(file + ':' + (name === '*' ? callee.property?.name : name))
        }
        if (fn?.params) {
          targets.set(c, fn)
          pending.push([fn, c.arguments])
        }
      }
      return () => {
        for (const [fn, value] of returns) if (isShader(value)) mark(fn, resultKey)
        for (const [id, value] of aliases) if (isShader(value)) mark(scope.get(id), id.name)
        for (const [fn, args] of pending)
          args.forEach((arg, i) => {
            if (isShader(arg)) mark(fn, fn.params[i]?.name)
          })
      }
    })
    emit.push(() => {
      // 只帶入回呼實際呼叫的具名函式，包含多層呼叫與箭頭函式。
      function withHelpers(root) {
        if (key !== 'page') return code(root)
        const helpers = new Map()
        function visit(fn) {
          for (const c of calls) {
            const name = c.callee.name,
              dep = defs.get(name)
            if (!dep || !inside(fn, c) || helpers.has(name) || inside(root, dep) || inside(dep, root)) continue
            helpers.set(name, dep)
            visit(dep)
          }
        }
        visit(root)
        const prelude = [...helpers].map(([name, fn]) => 'const ' + name + '=' + code(fn) + ';').join('\n')
        return prelude ? '(()=>{' + prelude + 'return (' + code(root) + ')})()' : code(root)
      }
      for (const n of nodes) {
        if (n.type !== 'CallExpression' || n.callee.type !== 'MemberExpression') continue
        const p = n.callee.property,
          method = p.name
        if (!['replace', 'replaceAll', 'split'].includes(method)) continue
        const arg = src.slice(n.arguments[0]?.start, n.arguments[0]?.end)
        const base = n.callee.object
        if (method === 'split' && !/\.join\s*\(/.test(src.slice(n.end, n.end + 16))) continue
        if (!isShader(base)) continue
        registered = true
        const id = path + ':' + (p.loc.start.line + offset) + ':' + (p.loc.start.column + 1)
        sites[id] = arg.slice(0, 80)
        edits.push({ pos: p.start, text: 'guard(' + JSON.stringify(id) + ').' })
      }
      edits.sort((a, b) => b.pos - a.pos)
      function code(n) {
        let s = src.slice(n.start, n.end)
        for (const { pos, text } of edits)
          if (pos >= n.start && pos < n.end) s = s.slice(0, pos - n.start) + text + s.slice(pos - n.start)
        return s
      }
      for (const n of nodes) {
        if (
          n.type === 'AssignmentExpression' &&
          n.left.property?.name === 'onBeforeCompile' &&
          n.right.type.endsWith('FunctionExpression')
        )
          out.hooks.push(withHelpers(n.right))
        if (n.type === 'NewExpression' && n.callee.property?.name === 'ShaderMaterial') {
          const props = n.arguments[0]?.properties
          if (props)
            out.shaders.push(
              ['vertexShader', 'fragmentShader'].map((k) => code(props.find((p) => p.key.name === k).value)),
            )
        }
        if (n.type === 'VariableDeclarator' && n.init) {
          if (key === 'weapon_trial' && n.id.name === 'strandGuard') out.vars.strandGuard = code(n.init)
          if (key === 'cloak_wear' && ['z', 'point', 'arm', 'patch'].includes(n.id.name))
            out.vars[n.id.name] = code(n.init)
          if (key === 'page' && n.id.name === 'shader' && /^(waterBase|waterMat.fragmentShader)$/.test(code(n.init))) out.lilySource = code(n.init)
          if (key === 'page' && n.id.name === 'noise' && code(n.init).includes('vec3 noised(')) out.padNoise = code(n.init)
          if (key === 'page' && n.id.name === 'closePaintGLSL') out.vars.closePaintGLSL = code(n.init)
          if (key === 'page' && n.id.name === 'QUAL') out.quality = code(n.init)
          if (
            key === 'look' &&
            ['hq', 'next'].includes(n.id.name) &&
            nodes.some((a) => a.id?.name === 'quality' && inside(a, n))
          )
            out.vars[n.id.name] = code(n.init)
          if (key === 'daynight' && n.id.name === 'parts')
            out.sky = n.init.elements.map((a) => ({ line: a.loc.start.line, arg: a.elements[0].value }))
        }
        if (key === 'rigging' && n.type === 'FunctionDeclaration' && ['bind','filament'].includes(n.id?.name))
          out.functions[n.id.name] = code(n)
        if (key === 'capy_motion' && n.type === 'FunctionDeclaration' && n.id?.name === 'dissolve')
          out.functions.dissolve = code(n)
        if (key === 'weapon_trial' && n.type === 'FunctionDeclaration' && n.id?.name === 'hook')
          out.functions.hook = code(n)
        if (n.type === 'FunctionDeclaration' && ['hairShade', 'bodyShader'].includes(n.id?.name))
          out.functions[n.id.name] = code(n)
        if (key === 'weather_fx' && n.callee?.name === 'bind') out.binds.push(code(n.arguments[2]))
        if (key === 'look' && n.left?.property?.name === 'apply') out.apply = code(n.right)
        if (key === 'waterfall' && n.callee?.name === 'make' && code(n).includes('.guard('))
          out.mist = n.arguments.slice(1).map(code)
        if (key === 'page' && n.left?.name === 'waterPlus' && n.operator === '??=') out.mirror = code(n.right)
      }
      if (path.startsWith('dev/render/'))
        out.source = code(tree)
          .replace(/^import .*$/gm, '')
          .replace(/^export /gm, '')
    })
  }
  if (key === 'page') {
    for (const m of raw.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (/importmap|application\/json/.test(m[1])) continue
      script(m[2], raw.slice(0, m.index + m[0].indexOf('>')).split('\n').length - 1)
    }
  } else script(raw, 0)
  emit.push(() => {
    if (key === 'page' || key === 'cloud_banks' || registered) {
      if (files[key]) throw Error('重複的著色器模組 ' + path)
      files[key] = out
    }
  })
}
function inside(a, b) {
  return a.start <= b.start && a.end >= b.end
}
// 掃正式原始碼，包含工作樹尚未提交的新檔。歷史測試直接讀指定版本。
const paths = execFileSync(
  'git',
  ref ? ['ls-tree', '-r', '--name-only', ref, '--', '.'] : ['ls-files', '-co', '--exclude-standard'],
  { cwd, encoding: 'utf8' },
)
  .split('\n')
  .filter(
    (p) =>
      /\.[cm]?js$/.test(p) &&
      !/\.test\.|^(vendor\/three-0\.128\.0\/(three\.min|GLTFLoader)\.js$|dev\/(test|lab|build|docs|tools|assets_src|mixamo|retarget|film)\/|cc\/meshopt_decoder|dev\/render\/basis\/)/.test(
        p,
      ),
  )
function read(path) {
  return ref
    ? execFileSync('git', ['show', ref + ':map/' + path], { cwd, encoding: 'utf8', maxBuffer: 8e6 })
    : readFileSync(resolve(cwd, path), 'utf8')
}
collect('page', 'index.html', read('index.html'))
function scan(path, raw) {
  if (
    !/\.\s*(?:replace(?:All)?|split)\s*\(|\b(?:import|export|vertexShader|fragmentShader)\b/.test(raw) &&
    !path.endsWith('/cloud_banks.mjs')
  )
    return
  const key = path === 'cc/f1/f1sway.js' ? 'sway' : path.split('/').pop().split('.')[0]
  collect(key, path, raw)
}
for (const path of paths) {
  const raw = read(path)
  if (path === 'dev/combat/combat.js' && read('index.html').includes(raw.trim())) continue
  scan(path, raw)
}
if (args.includes('--break-module'))
  scan(
    'dev/render/new_patch.mjs',
    "export function patch(sh){sh.fragmentShader=sh.fragmentShader.replace('missing','bad')}",
  )
if (args.includes('--break-cross')) {
  // 故意先掃被呼叫端。呼叫端本身不含 replace，被呼叫端完全不含 GLSL。
  scan('dev/render/external_patch.mjs', "export function patch(src){return src.replace('NEVER_CROSS','foo')}")
  scan(
    'dev/render/external_caller.mjs',
    "import {patch as apply} from './external_patch.mjs'; export function run(sh){apply(sh.fragmentShader)}",
  )
}
const propagate = links.map((link) => link())
let previous
do {
  previous = marks
  for (const step of propagate) step()
} while (previous !== marks)
for (const finish of emit) finish()
// 清單保留同一行的多次替換。晝夜天空的迴圈另列每個目標。
if (args.includes('--list')) {
  const rows = {}
  for (const id of Object.keys(sites)) {
    const [file, line] = id.split(':')
    const lines = (rows[file] ??= [])
    if (file === 'dev/render/daynight.mjs' && sites[id] === 'a' && lines.length === 0)
      lines.push(...files.daynight.sky.map((x) => x.line))
    else lines.push(Number(line))
  }
  for (const [file, lines] of Object.entries(rows))
    console.log('| `' + file + '` | ' + lines.length + ' | ' + lines.sort((a, b) => a - b).join('、') + ' |')
  process.exit(0)
}

function check({ files: f, sites }) {
  const T = THREE,
    errors = new Set(),
    hits = new Set(),
    counts = {}
  let label, tier, material
  function optional(id, a) {
    if (!id.includes('/look.mjs:')) return false
    if (a === '#include <fog_fragment>') return ['天空', '山景'].includes(material)
    if (a === 'diffuseColor*=tx;') return !['石材', '橋'].includes(material)
    if (a instanceof RegExp && a.source.startsWith('gl_FragColor')) return material !== '角色'
    return (
      typeof a === 'string' && a.startsWith('gl_FragColor.rgb=mix(gl_FragColor.rgb,hz,') && material !== '山腳'
    )
  }
  // look 會跨材質試探移除霧、地平線、手動編碼及三向貼圖。每個位置
  // 都必須至少命中一次，專屬材質以外的試探則允許落空。
  String.prototype.guard = function (id) {
    const s = String(this)
    function run(method, a, b) {
      const hit = a instanceof RegExp ? new RegExp(a).test(s) : s.includes(a)
      if (hit) hits.add(id)
      else if (!optional(id, a)) errors.add(label + ' ' + id + ' 未命中 ' + String(a).slice(0, 100))
      return s[method](a, b)
    }
    return Object.fromEntries(['replace', 'replaceAll', 'split'].map((k) => [k, (a, b) => run(k, a, b)]))
  }
  const gl = document.createElement('canvas').getContext('webgl2')
  if (!gl) throw Error('無 WebGL2')
  const renderer = new T.WebGLRenderer({ context: gl, canvas: gl.canvas })
  renderer.outputEncoding = T.sRGBEncoding
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  const sun = new T.DirectionalLight(),
    camera = new T.PerspectiveCamera()
  sun.castShadow = true
  sun.shadow.map = new T.WebGLRenderTarget(1, 1)
  const scene = new T.Scene()
  scene.add(sun, new T.HemisphereLight())
  scene.fog = new T.FogExp2()
  const expr = (code, env = {}) => Function(...Object.keys(env), 'return (' + code + ')')(...Object.values(env))
  const library = (k, names, env = {}) =>
    Function(
      ...Object.keys(env),
      f[k].source.replaceAll('import.meta.url', 'location.href') + '\nreturn {' + names + '}',
    )(...Object.values(env))
  const surface = library('surfaces', 'surfaces,surfaceKind')
  const look = library('look', 'compile,finish,applyColor', surface)
  const day = library('daynight', 'patchSky,patchHalo,patchClouds')
  const river = library('river_mirror', 'mirrorShader')
  const weather = library('weather_fx', 'rings,land,wave,breeze')
  const character = library('character_look', 'finish')
  const meadow = library('meadow', 'head,bloom')
  const leaf = library('leaves', 'head,close')
  const card = library('impostor', 'vertexShader,fragmentShader,fade,mask')
  const ivy = library('ivy', 'head')
  const clouds = library('cloud_banks', 'domeVS,domeFS')
  const fall = library('waterfall', 'COMMON,LIGHT')
  const noop = () => {}
  const common = {
    T,
    closePaintGLSL: f.page.vars.closePaintGLSL ? expr(f.page.vars.closePaintGLSL) : undefined,
    renderer,
    TX: {},
    GT: {},
    UZONE: {},
    UT: {},
    HORIZ: {},
    U: {},
    scale: 1,
    cx: 0,
    cy: 0,
    plazaDamp: {},
    UVT: {},
    cvBand: {},
    CVP: {},
    grassBand: {},
    before: noop,
    c: {},
    TLAMP: {},
    pb: null,
    hook: noop,
    projection: {},
    band: {},
    u: {},
    base: false,
    sb: false,
  }
  const hook = (k, i = 0, env = {}) => expr(f[k].hooks[i], { ...common, ...env })
  // 花叢回呼獨立抽出，保留舊版其餘回呼的次序。
  const quayIndex = f.page.hooks.findIndex(src => src.includes('insideQuay'))
  const quay = quayIndex < 0 ? null : f.page.hooks.splice(quayIndex, 1)[0]
  const landmarkIndex = f.page.hooks.findIndex(src => src.includes('brushWeight=paintScale'))
  const landmark = landmarkIndex < 0 ? null : f.page.hooks.splice(landmarkIndex, 1)[0]
  const plazaIndex = f.page.hooks.findIndex(src => src.includes('pBand:plazaRange'))
  const plaza = plazaIndex < 0 ? null : f.page.hooks.splice(plazaIndex, 1)[0]
  const flowerIndex = f.page.hooks.findIndex(src => src.includes('lavBand'))
  const flower = flowerIndex < 0 ? null : f.page.hooks.splice(flowerIndex, 1)[0]
  const stallIndex = f.page.hooks.findIndex(src => src.includes('function stallOriginal('))
  const stall = stallIndex < 0 ? null : f.page.hooks.splice(stallIndex, 1)[0]
  const page = (i, env) => hook('page', i, env)
  const wx = (i, env) => expr(f.weather_fx.binds[i], { ...weather, u: {}, ...env })
  const texture = new T.Texture()
  const land = { ao: texture }
  const quality = expr(f.page.quality, { renderer })
  const levelFor = Function('q', 'const mode="C",world={},hq=' + f.look.vars.hq + ';return ' + f.look.vars.next)
  const hairEnv = {
    SHADE: true,
    VF: 0.3,
    isPrem: () => true,
    HDC: 2.2,
    HAO: 1.8,
    HKK: 0,
    HFA: 0.5,
    HFL: 1.5,
    HFX: -0.45,
    HFY: 0.75,
    HSP: 0.2,
    VA: [0.16, 0.46],
    VL: 0.4,
    VRW: 0,
    WHITE1: texture,
  }
  const h = { userData: {}, geometry: { attributes: {} } }
  const hairShade = expr(f.cc.functions.hairShade, hairEnv)
  const remoteHair = expr(f.avatar_parts.functions.hairShade, hairEnv)
  const body = expr(f.avatar_runtime.functions.bodyShader)
  const cloak = ({ z, point, arm, patch }, exact) =>
    Function(
      'exact',
      'const ids=Array.from({length:11},(_,i)=>i),sex="f",z=' +
        z +
        ',point=' +
        point +
        ',arm=' +
        arm +
        ';return ' +
        patch,
    )(exact)
  const custom = ([v, s], env, uniforms, fog = true) =>
    new T.ShaderMaterial({
      vertexShader: expr(v, env),
      fragmentShader: expr(s, env),
      uniforms,
      fog,
    })
  const phong = () => new T.MeshPhongMaterial({ map: texture })
  const lambert = () => new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  const standard = () => new T.MeshStandardMaterial({ map: texture, normalMap: texture })
  function test(name, m, patches = [], opts = {}) {
    material = name
    label = tier + '/' + name
    const geo = new T.BoxGeometry()
    const mesh = opts.skin
      ? new T.SkinnedMesh(geo, m)
      : opts.instance
        ? new T.InstancedMesh(geo, m, 1)
        : new T.Mesh(geo, m)
    if (opts.skin) {
      m.skinning = true
      mesh.bind(new T.Skeleton(Array.from({ length: 12 }, () => new T.Bone())))
    }
    if (opts.instance) mesh.setColorAt(0, new T.Color())
    if (opts.day && !opts.day(m)) errors.add(label + ' 晝夜貼補未命中')
    const rec = {
      levels: [],
      hook(sh, r) {
        for (const fn of patches) fn.call(this, sh, r)
      },
    }
    const level = levelFor(tier)
    m.onBeforeCompile = opts.raw
      ? rec.hook
      : expr(f.look.apply, {
          ...look,
          T,
          rec,
          level,
          mode: 'C',
          inv: {},
          rain: {},
          land,
          style: 'a',
          hero: {},
          world: {},
          sun,
          kind: opts.kind ?? surface.surfaceKind(m),
          tag: noop,
          filter: noop,
        })
    m.customProgramCacheKey = () => label
    scene.add(mesh)
    try {
      renderer.compile(scene, camera)
      // 各案例使用獨立快取鍵，直接查驅動程式狀態，避免依賴 three 的主控台訊息。
      const program = renderer.info.programs.at(-1)?.program
      if (!program) throw Error('未建立程式')
      const shaders = gl.getAttachedShaders(program)
      if (shaders.length !== 2) throw Error('未取得完整頂點和片段著色器')
      for (const shader of shaders) {
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
          errors.add(label + ' 編譯失敗 ' + gl.getShaderInfoLog(shader).split('\n').slice(0, 5).join('\n'))
      }
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        errors.add(label + ' 連結失敗 ' + gl.getProgramInfoLog(program))
      counts[tier]++
    } catch (e) {
      errors.add(label + ' ' + e.stack.split('\n').slice(0, 2).join(' '))
    } finally {
      scene.remove(mesh)
      m.dispose()
      geo.dispose()
    }
  }
  for (tier of ['low', 'mid', 'high', 'ultra', 'extreme']) {
    counts[tier] = 0
    const instance = { instance: true },
      skin = { skin: true }
    // 依正式頁面 onBeforeCompile 的宣告順序取回呼。未觸發的位置會在最後報錯。
    const terrMat = lambert(),
      grassMat = lambert()
    terrMat.defines = { RC_SLOPE: 1 }
    test('地形', terrMat, [page(0, { terrMat }), wx(0, { terrain: true })])
    // 只模擬材質決策用的硬體能力，編譯仍交給真正的 WebGL2。
    for (const small of [false, true]) {
      const fallback = lambert()
      if (small) fallback.defines = { RC_SLOPE: 1 }
      const capabilities = { maxTextures: small ? 8 : renderer.capabilities.maxTextures }
      test(small ? '地形八貼圖' : '地形無斜率', fallback, [
        page(0, { terrMat: fallback, renderer: { capabilities } }),
        wx(0, { terrain: true }),
      ])
    }
    if (f.rigging) {
      const {bind,filament}=f.rigging.functions
      for(const [name,m,fish] of [
        ['纜繩',phong(),false],
        ['繩影',new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}),false],
        ['釣線',expr(filament)(T,renderer,texture).mat,true],
      ]){
        const length=fish?8.2:11.7
        expr(bind,{fish,length,end:fish?.009:.13,frames:{value:new Float32Array(117)},run:{value:length}})(m)
        test(name,m,[m.onBeforeCompile],{raw:m.isMeshDepthMaterial})
      }
    }
    test('山腳', lambert(), [page(1)])
    test('遠山', phong(), [page(2)])
    test('石材', new T.MeshLambertMaterial({ map: texture }), [page(3), wx(0, { terrain: false })])
    test('廣場', phong(), [page(4)])
    if (plaza) for (const kind of ['Paving','Border','Weeds','Grains','Bed','BedRim']) {
      const outer = kind === 'Border' || kind === 'BedRim'
      const m = new T.MeshLambertMaterial({ map: texture })
      if (kind === 'Weeds') m.side = T.DoubleSide
      test('廣場全圈 ' + kind, m, [expr(plaza, {
        ...common, kind, outer, tile: !kind.startsWith('Bed'), small: kind === 'Weeds' || kind === 'Grains',
        plazaRange: {}, plazaMix: {}, plazaBaseHook: outer ? null : page(4),
      })])
    }
    for (const base of [true, false])
      test(base ? '石楠' : '矮灌', phong(), [page(5, { base, sb: !base }), wx(2, { type: 'cover' })], instance)
    test('草', grassMat, [page(6, { grassMat, bossPrint: {}, crackPrint: { at: {}, k: {}, n: {} } })], instance)
    if (f.reeds) test('蘆葦', lambert(), [hook('reeds', 0, { uP: {}, fade: {} }), wx(2, { type: 'reed' })], instance)
    test('野獸', standard(), [page(7)])
    if (f.capy_motion) {
      const body = { material: standard() }
      body.material.onBeforeCompile = page(7)
      expr(f.capy_motion.functions.dissolve)(T, body)(0.5)
      test('水豚溶解', body.material, [body.material.onBeforeCompile], skin)
      test('水豚陰影', body.customDepthMaterial, [body.customDepthMaterial.onBeforeCompile], { ...skin, raw: true })
    }
    test('樹皮', phong(), [page(8)], instance)
    test('燈罩', phong(), [page(9)])
    test('燈塔', phong(), [page(10)], instance)
    // 舊版頁面沒有四種近景貼補，仍可指定舊提交做回歸比對。
    if (landmark) {
      const map = texture.clone()
      map.name = 'A08_c.jpg'
      const m = new T.MeshPhongMaterial({ map, normalMap: texture })
      test('近景筆觸', m, [expr(landmark, { ...common, active: () => true })])
    }
    const detail = f.page.hooks[11].includes('houseGain')
    if (detail) {
      const gain = { value: 1 }, paint = texture, cut = texture
      test('藥草屋', standard(), [page(11, { gain, paint, cut, name: 'A18', gates: null })], instance)
      if (stall) {
        const apply = page(11, { gain, paint, cut, name: 'A18', gates: [{}, {}] })
        for (const instanced of [false, true])
          test(instanced ? '市集批次' : '市集單攤', standard(), [expr(stall, { apply })], { instance: instanced })
      }
      test('塔身', standard(), [page(14, { ink: texture, relief: texture, paint, cut })])
      for (const vertical of [true, false])
        test(vertical ? '東西石基' : '南北石基', standard(), [page(15, { atlas: texture, gain, vertical })])
      test('上牆接縫', standard(), [page(16, { L: { loc: new T.Matrix4() }, side: 3, jointAtlas: texture })])
    }
    if (flower) {
      const petals = new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, specular: 0, shininess: 0 })
      test('薰衣草與金盞花', petals, [expr(flower, { ...common, CVP: {}, band: {}, lavenderWind: {} })], instance)
    }
    test('風擺', lambert(), [page(detail ? 12 : 11)], instance)
    test('碼頭', phong(), [page(detail ? 13 : 12)], instance)
    test('碼頭深度', new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), [page(detail ? 13 : 12)], {
      instance: true,
      raw: true,
    })
    if (quay) test('碼頭塔芯 QW2', phong(), [expr(quay, { before: () => {} })], instance)
    if (f.bridge_base) {
      const bank = new T.MeshPhongMaterial({ map: texture, normalMap: texture, vertexColors: true })
      test('橋台引道', bank, [hook('bridge_base', 0, { bind: () => {} })])
    }
    const bridge = phong()
    bridge.vertexColors = true
    test('橋', bridge, [page(detail ? 17 : 13, { mats: { stone: { onBeforeCompile: page(3) } } })])
    test('角色', standard(), [page(detail ? 18 : 14)])
    const water = custom(f.page.shaders[2], {}, { tW: {} })
    const waterBase = water.fragmentShader
    if (quality[tier].plus)
      water.fragmentShader = expr(f.page.mirror, { ...river, waterBase: water.fragmentShader })
    if (f.lily) {
      const shader = expr(f.page.lilySource, {waterBase,waterMat:water})
      const noise = expr(f.page.padNoise, {shader})
      test('貝洛池浮葉', new T.MeshLambertMaterial({vertexColors:true}), [hook('lily',0,{noise,time:{value:0}})], instance)
    }
    test('水面', water, [wx(1)])
    const sky = custom(f.page.shaders[0], {}, { sd: {} }, false)
    for (const { line, arg } of f.daynight.sky)
      if (sky.fragmentShader.split(arg).length !== 2)
        errors.add(tier + '/天空 dev/render/daynight.mjs:' + line + ' 應恰好命中一次 ' + arg)
    test('天空', sky, [], { day: (m) => day.patchSky(T, m) })
    test('山景', custom(f.page.shaders[1], {}, { fogK: {} }, false))
    test('光暈', custom(f.landscape.shaders[1], {}, {}, false), [], { raw: true, day: day.patchHalo })
    test('雲帶', custom(f.cloud_banks.shaders[0], clouds, {}, false), [], {
      raw: true,
      day: (m) => day.patchClouds(T, m),
    })
    test('水霧', custom(f.waterfall.mist, fall, {}), [], { raw: true })
    test(
      '遠樹',
      custom(f.landscape.shaders[0], library('landscape', 'fogVertex,fogFragment,grain'), { atlas: {} }),
    )
    test('樹卡', custom(f.impostor.shaders[0], card, { atlas: {} }), [wx(2, { type: 'card' })], instance)
    test('草卡', lambert(), [hook('landscape')])
    for (const name of ['head', 'bloom']) {
      const m = lambert()
      m.name = name
      test(name, m, [hook('meadow', 0, { code: meadow[name], u: { turfG: {} } })])
    }
    test('藤', lambert(), [hook('ivy', 0, { ...ivy, u: { ivyMap: {} } })])
    test('葉', lambert(), [hook('leaves', 0, { ...leaf, u: { leafMap: {} } })], instance)
    test('葉影', new T.MeshDepthMaterial(), [hook('leaves', 1, { ...leaf, m: { userData: {} } })], {
      raw: true,
      instance: true,
    })
    test('樹', phong(), [hook('impostor', 0, card), wx(2, { type: 'tree' })], instance)
    for (const field of [null, texture])
      test(field ? '崖面' : '岩壁', phong(), [hook('cliff', 0, { field, near: !!field, rock: texture })], instance)
    const far = phong()
    far.userData.farProp = true
    far.rcFull = false
    test('建物', far, [hook('detail', 0, { plant: false, band: false })], instance)
    for (const kind of ['figure', 'platform', 'timber']) test(kind, phong(), [], { kind })
    // 目前頁面未設定 uPP，仍以合成旗標走到保留的樹冠分支。
    test('樹冠', phong(), [(sh) => (sh.uniforms.uPP = {})], { ...instance, kind: 'object' })
    test('披風內襯', standard(), [hook('cloak_shapes', 0, { m: {}, mat: {} })], skin)
    for (const exact of [true, false]) test('披風' + exact, standard(), [cloak(f.cloak_wear.vars, exact)], skin)
    test('背帶', new T.MeshBasicMaterial(), [hook('cosmetic_wear')], skin)
    test('臉', standard(), [hook('cc', 0, { nm: { userData: {} } })], skin)
    test('髮', standard(), [hook('cc', 1, { hairShade, h }), (sh) => character.finish(sh, 'hair', {}, [])])
    test('長髮', standard(), [hook('sway', 0, { hairShade, h, NB: 16, NCAP: 11 })])
    if (f.weapon_trial) {
      const compile = hook('cc', 1, { hairShade, h })
      const strandGuard = expr(f.weapon_trial.vars.strandGuard)
      test('武器撥髮', standard(), [expr(f.weapon_trial.functions.hook, { compile, strandGuard, to: {}, from: {}, side: {} })])
    }
    test('遠端髮', standard(), [(sh) => remoteHair(sh, h)])
    test('遠端身體', standard(), [(sh) => body(sh, {}, {})], skin)
  }
  for (const [id, arg] of Object.entries(sites)) if (!hits.has(id)) errors.add(id + ' 全部未命中 ' + arg)
  renderer.dispose()
  return { counts, hits: hits.size, errors: [...errors] }
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  try {
    const page = await browser.newPage()
    await page.addScriptTag({ path: require.resolve('three') })
    if ((await page.evaluate(() => THREE.REVISION)) !== '128') throw Error('需要 three r128')
    const result = await page.evaluate(check, { files, sites })
    if (args.includes('--json')) {
      console.log(JSON.stringify({ ...result, total: Object.keys(sites).length }))
      if (result.errors.length) process.exitCode = 1
      return
    }
    console.log('各檔程式數', result.counts, '命中位置', result.hits + '/' + Object.keys(sites).length)
    if (result.errors.length) {
      console.error(result.errors.join('\n'))
      process.exitCode = 1
    }
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
