// 每次掛載角色、每種獎勵各有自己的憑證。公開介面沒有簽發能力。
// 隱藏任務拿到的私有入口只在目前角色、可寫入的正式存檔生效。
export function rewardReceiver(cid, current, has, write) {
  const key = Symbol()
  const valid = () => !!cid && current() === cid
  const api = Object.freeze({
    has: id => valid() && has(id),
    grant: (id, proof) => proof === key && valid() && write(id) === true,
  })
  return {
    api,
    forCharacter: owner => owner === cid && valid()
      ? { has: api.has, grant: id => api.grant(id, key) }
      : null,
  }
}
