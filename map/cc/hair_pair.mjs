// 女角預設髮型。兩個網址共用內容版本，檢查完成才交給 GLTFLoader。
// 版本只用來辨識快取，非安全性驗證。HTTP 本機預覽也可用。
const version = '671884e0'
let ready
async function read(ext) {
  const path = 'cc/h/h2.' + ext + '?v=' + version
  const r = await fetch(path, { signal: AbortSignal.timeout(30000) })
  if (!r.ok) throw Error(path)
  return new Uint8Array(await r.arrayBuffer())
}
async function pair() {
  const [json, bin] = await Promise.all([read('json'), read('bin')])
  let tag = 2166136261
  for (const data of [json, bin]) for (const byte of data) tag = Math.imul(tag ^ byte, 16777619)
  const doc = JSON.parse(new TextDecoder().decode(json))
  const buffer = doc.buffers[0]
  if ((tag >>> 0).toString(16).padStart(8, '0') !== version ||
      buffer.uri !== 'h2.bin' || buffer.byteLength !== bin.length) throw Error('髮型 h2 版本不符')
  // 頁面生命週期內只留一份，避免解析時再次請求未帶版本的 h2.bin。
  buffer.uri = URL.createObjectURL(new Blob([bin]))
  return JSON.stringify(doc)
}
export async function hairPair() {
  ready ??= pair().catch(e => { ready = null; throw e })
  return JSON.parse(await ready)
}
