/* 門口 ↔ 世界之間的一包：[文字長度 4][文字 JSON][位置位元組]。註解只用區塊註解。 */
const enc = new TextEncoder(), dec = new TextDecoder()
export function packLink(items, bin) {
  const j = items.length ? enc.encode(JSON.stringify(items)) : new Uint8Array(0), b = new Uint8Array(4 + j.length + bin.length)
  new DataView(b.buffer).setUint32(0, j.length, true); b.set(j, 4); b.set(bin, 4 + j.length); return b
}
export function openLink(data) {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data), n = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(0, true)
  return [n ? JSON.parse(dec.decode(b.subarray(4, 4 + n))) : [], b.subarray(4 + n)]
}
