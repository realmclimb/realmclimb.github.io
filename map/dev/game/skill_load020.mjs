// 動作只在整包驗證成功後才交給本機及遠端共用。換手、預讀與進視野共用一次請求。
export function skillPacks(M, fetchPack, urls) {
  const data = {clips:{}, motion:{}}, pending = new Map()
  M.readyGuard?.()
  function request(kind) {
    if (!Object.hasOwn(urls,kind)) return Promise.resolve()
    if (!pending.has(kind)) pending.set(kind, Promise.resolve().then(async()=>{
      const [[base,...parts]] = await Promise.all([fetchPack(urls[kind]),M.loadLayers(kind)])
      if (data.parts && (base.parts.join()!==data.parts.join() || base.fps!==data.fps)) throw Error('骨架版本不合')
      for (const src of parts) {
        const name = Object.keys(src.clips)[0]
        if (name==='GS_CLEAVE') M.attachCleave(base,src)
        else if (name==='GS_LUNGE') M.attachLunge(base,src)
        else if (name==='GS_GUARD') M.attachGuard(base,src)
        else if (name==='TW_FLURRY') base.clips[name]=src.clips[name]
        else M.attachClip(base,src,name)
      }
      for (const {clip} of Object.values(M.READY)) {
        if (clip.startsWith(kind.toUpperCase()+'_') && !base.clips[clip]) throw Error('動作缺件 '+clip)
      }
      data.parts=base.parts
      data.fps=base.fps
      Object.assign(data.motion,base.motion)
      Object.assign(data.clips,base.clips)
    }).catch(err=>{pending.delete(kind);throw err}))
    return pending.get(kind)
  }
  return {data,request}
}
