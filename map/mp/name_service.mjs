/* 角色名字：問伺服器有沒有人用、建立角色時登記。伺服器程式在 dev/creator/install.sql。
   回傳 {state, free}：free＝沒人用（claim 時＝已登記）｜taken｜reserved｜bad｜off＝查不到（還沒安裝、沒連上、逾時），off 一律不擋人。 */
export function nameService({ client, wait = 4000, log = () => {} }) {
  let missing = false
  async function call(fn, args) {
    const c = client()
    if (!c || missing) return { state: 'off' }
    let t
    try {
      const r = await Promise.race([c.rpc(fn, args), new Promise((_, no) => { t = setTimeout(() => no(Error('timeout')), wait) })])
      if (r?.error) { if (['PGRST202', '42883'].includes(r.error.code)) missing = true; throw Error(r.error.code || r.error.message) }
      const d = r?.data
      return d && typeof d.state === 'string' ? { state: d.state, free: Array.isArray(d.free) ? d.free.filter((x) => typeof x === 'string') : [] } : { state: 'off' }
    } catch (e) { log(fn, e.message); return { state: 'off' } } finally { clearTimeout(t) }
  }
  const ask = (fn) => (name, more = []) => call(fn, { p_name: name, p_more: more.slice(0, 4) })
  return { check: ask('name_check'), claim: ask('name_claim') }
}
