// 圖片標籤的下載順位很低，會排到所有植被後面。出生點旁一定看得到的貼圖用高順位抓；抓不到再走一般載法。
export async function quickImage(T, url) {
  const load = new T.TextureLoader()
  let blob
  try {
    const r = await fetch(url, { priority: 'high' })
    if (!r.ok) throw Error(r.status)
    blob = URL.createObjectURL(await r.blob())
    return await load.loadAsync(blob)
  } catch {
    return load.loadAsync(url)
  } finally {
    if (blob) URL.revokeObjectURL(blob)
  }
}
