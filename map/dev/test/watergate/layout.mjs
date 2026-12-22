// 僅用於本機擺放審查。中央跨 32.45 m，兩側石台內緣 X=635.775、668.225。
// 橋面採 SC1 的實際高度，保留原有棧道、地面碰撞，拱腳和墩冠交疊消除縫隙。
export function layout(plan, top) {
  if (!['A','B'].includes(plan)) throw new Error('未知水門方案')
  const separate=plan==='A', pitch=11.35, sx=separate?6.34:7.55, sy=6.8
  const center=top-.39*sy, foot=center-.507*sy, cap=foot+.28
  const base=separate?-4.2:-3.05
  return {
    arches:[-1,0,1].map(i=>({x:652+pitch*i,y:center,scale:[sx,sy,8.9]})),
    piers:[-1,1].map(i=>({x:652+pitch*i/2,y:(cap+base)/2,
      scale:[separate?7.3:5.8,(cap-base)/1.045,separate?11:7.65]})),
    // 外孔座台伸出岸牆處，用同款墩嵌入兩岸作橋台。
    ends:[-1,1].map(i=>({x:652+i*(separate?17.18:17.8),y:(cap+base)/2,
      scale:[5.7,(cap-base)/1.045,8.4]})),
    foot,cap,base
  }
}

export async function preview({THREE:T,scene,E,loadGLB,toPhong},top){
  const src=await Promise.all(['WG_ARCH','WG_PIER'].map(async name=>
    toPhong((await loadGLB('dev/test/watergate/'+name+'.json')).scene,name)))
  const root=new T.Group()
  scene.add(root)
  function show(id){
    root.clear()
    const p=layout(id,top)
    for(const [k,list] of [p.arches,[...p.piers,...p.ends]].entries()){
      for(const item of list){
        const g=src[k].clone()
        g.position.copy(E(item.x,592,item.y))
        g.rotation.y=k?Math.PI/2:0
        g.scale.fromArray(item.scale)
        root.add(g)
      }
    }
    root.updateMatrixWorld(true)
    return p
  }
  return {show,root}
}
