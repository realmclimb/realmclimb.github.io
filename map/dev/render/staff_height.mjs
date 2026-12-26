// 世界座標。只讀取已選中的對象，不能用特效重新選目標。
export function bodyPoint(out,m,ground,base){
  const x=m.X-600,z=550-m.Y
  const foot=m.g?.position.y??m.y??ground?.(x,z)??base
  return out.set(x,foot+(m.cb?.h||.6),z)
}

// 依地表剖面求最小拱高。高檔筆刷用正弦，折線版按折點兩側各自的斜率。
export function crest(a,b,ground,knee=0){
  if(!ground)return 0
  const dx=b.x-a.x,dz=b.z-a.z,n=Math.ceil(Math.hypot(dx,dz)/.25)
  let rise=0
  for(let i=1;i<n;i++){
    const t=i/n,h=ground(a.x+t*dx,a.z+t*dz)
    const w=knee?(t<knee?t/knee:(1-t)/(1-knee)):Math.sin(Math.PI*t)
    const deficit=h+.22+Math.min(.44,w*.85)-(a.y+(b.y-a.y)*t)
    if(deficit>0)rise=Math.max(rise,deficit/w)
  }
  return rise
}
