// 與 three.js 版本無關，僅在背景轉碼。每次交回全部 mip，不在主執行緒重建。
// Worker 不共用頁面的網址函式。
const assetPath = path => self.location.hostname === 'realmclimb.pages.dev'
  ? path.replace(/([^/]+)\?v=([a-f0-9]{10})$/, 'rcv-$2~$1') : path
importScripts(assetPath('./basis_transcoder.js?v=48a0ef319a'))
const ready = BASIS({
  locateFile: name => name === 'basis_transcoder.wasm' ? assetPath('./basis_transcoder.wasm?v=79ae97d781') : name,
}).then((m) => {
  m.initializeBasis()
  return m
})
onmessage = async ({ data: { id, buffer, target } }) => {
  let file
  try {
    const m = await ready
    file = new m.KTX2File(new Uint8Array(buffer))
    if (!file.isValid() || !file.startTranscoding()) throw Error('KTX2 header')
    const width = file.getWidth(),
      height = file.getHeight(),
      mips = []
    for (let i = 0; i < file.getLevels(); i++) {
      const data = new Uint8Array(file.getImageTranscodedSizeInBytes(i, 0, 0, target))
      if (!file.transcodeImage(data, i, 0, 0, target, 0, -1, -1)) throw Error('KTX2 mip ' + i)
      mips.push({ data, width: Math.max(1, width >> i), height: Math.max(1, height >> i) })
    }
    postMessage(
      { id, width, height, mips },
      mips.map((x) => x.data.buffer),
    )
  } catch (e) {
    postMessage({ id, error: String(e) })
  } finally {
    if (file) {
      file.close()
      file.delete()
    }
  }
}
