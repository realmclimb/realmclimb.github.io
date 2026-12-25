// 僅留 CPU 範本，避免六人同一格重算相同網格。GPU 緩衝仍各自擁有、各自釋放。
const planes=new WeakMap()
export function sheet020(T,w=1,h=1,x=1,y=1){
  let bank=planes.get(T)
  if(!bank)planes.set(T,bank=new Map())
  const key=[w,h,x,y].join(',')
  if(!bank.has(key))bank.set(key,new T.PlaneGeometry(w,h,x,y))
  return new T.BufferGeometry().copy(bank.get(key))
}
