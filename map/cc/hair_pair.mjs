// 每款髮型的 JSON 和 BIN 共用內容版本，檢查完成才交給 GLTFLoader，新舊快取不會配錯。
// 版本只用來辨識快取，非安全性驗證。HTTP 本機預覽也可用。
const versions = {"1":"9f47ba85","2":"671884e0","3":"ed28877b","4":"3580a3a4","5":"58c947c5","6":"25a50883","7":"f5cd658e","8":"833e813c","9":"83c6a6ae","10":"abc91084","11":"f47750f6","12":"ed4bab3c","14":"4584f87c","15":"2a565352","21":"1b592745","22":"96994ee4","23":"56f00e9b","24":"a5247a3d","25":"4cea1da8","101":"f2d3c224","131":"b3f73479"}
const ready = {}
async function read(id, ext) {
  const path = 'cc/h/h' + id + '.' + ext + '?v=' + versions[id]
  const r = await fetch(path, { signal: AbortSignal.timeout(30000) })
  if (!r.ok) throw Error(path)
  return new Uint8Array(await r.arrayBuffer())
}
async function pair(id) {
  const [json, bin] = await Promise.all([read(id, 'json'), read(id, 'bin')])
  let tag = 2166136261
  for (const data of [json, bin]) for (const byte of data) tag = Math.imul(tag ^ byte, 16777619)
  const doc = JSON.parse(new TextDecoder().decode(json))
  const buffer = doc.buffers[0]
  if ((tag >>> 0).toString(16).padStart(8, '0') !== versions[id] ||
      buffer.uri !== 'h' + id + '.bin' || buffer.byteLength !== bin.length) throw Error('髮型 h' + id + ' 版本不符')
  // 頁面生命週期內只留一份，避免解析時再次請求未帶版本的 BIN。
  buffer.uri = URL.createObjectURL(new Blob([bin]))
  return JSON.stringify(doc)
}
export async function hairPair(id = 2) {
  ready[id] ??= pair(id).catch(e => { ready[id] = null; throw e })
  return JSON.parse(await ready[id])
}
