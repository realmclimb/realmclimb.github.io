// 只看瀏覽器的實際主機。正式站與自訂網域即使帶 dev 也不能試穿或試戴稱號。
export function appearanceDemo(kind, search = globalThis.location?.search, hostname = globalThis.location?.hostname) {
  const host = (hostname || '').toLowerCase()
  const allowed = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host) ||
    /^[a-z0-9-]+\.realmclimb\.pages\.dev$/.test(host)
  return allowed && new URLSearchParams(search).get(kind) === 'demo'
}
