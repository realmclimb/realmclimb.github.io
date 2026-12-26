// B 組共用主播放器的粒子池和曲面，不佔用劍身取樣的時間軸。
export function createMagic(T, emit, rand, vertex, height, finishTier) {
  const tau = Math.PI * 2, white = new T.Color(0xfff8ec)
  const palette = {
    wall: new T.Color(0xffc449), blade: new T.Color(0x80caff), fire: new T.Color(0xff6316),
    heal: new T.Color(0x50ffbf), warcry: new T.Color(0xff502d), blink: new T.Color(0xbd6afa),
    missile: new T.Color(0x737bff),
  }
  const pulses = Array.from({length:12}, () => ({x:0,y:0,z:0,t:0,life:0,id:'',r:0}))
  const flights = Array.from({length:12}, () => ({x:0,y:0,z:0,t:0,id:''}))
  let cursor = 0, flying = 0, pending = false, wall = 0, cry = 0, clock = 0, low = false, ember = 0
  function reset() {
    for (let i = 0; i < pulses.length; i++) pulses[i].life = 0
    cursor = flying = wall = cry = clock = ember = 0
    pending = false
  }
  function sparks(id,x,y,z,total,speed) {
    const num = low ? Math.ceil(total*0.48) : total
    for (let i = 0; i < num; i++) {
      const a = tau*(i+rand())/num, s = speed*(0.3+rand()*0.7)
      emit(0,x,y,z,s,0.18+rand()*0.3,0.12+rand()*0.24,i%4 ? palette[id] : white,a,s*(rand()-0.1),1)
    }
  }
  function cast(id,x,y,z,r) {
    const p = pulses[cursor]
    cursor = (cursor+1)%pulses.length
    p.x=x; p.y=y; p.z=z; p.id=id; p.t=0; p.r=r
    p.life = id==='heal' ? 0.88 : id==='blink' ? 0.39 : 0.6
    pending = true
    if (id==='fire') {
      sparks(id,x,y+0.56,z,38,6.5)
      emit(1,x,y+0.6,z,0,0.23,2.7,palette.fire,0,0,1.2,'burst')
      for (let i=0; i<(low?7:15); i++) emit(4,x,y+0.15,z,rand()*3,0.42,0.75,palette.fire,i*2.4,rand()*2,1,true)
    } else if (id==='warcry') {
      emit(1,x,y+0.86,z,0,0.32,2.35,palette.warcry,0,0.35,1.35)
      sparks(id,x,y+0.32,z,32,4.2)
      for(let j=0;j<(low?8:16);j++)
        emit(0,x,y+0.12,z,1.8,0.48,0.44,palette.warcry,j*2.4,3+rand()*2,1.25)
    } else if (id==='blink') sparks(id,x,y+0.88,z,19,3)
    else if (id!=='heal') sparks(id,x,y+0.2,z,21,3.4)
  }
  function blink(x,y,z,bx,by,bz) {
    cast('blink',x,y,z,1.05)
    cast('blink',bx,by,bz,1.05)
    const n = low ? 18 : 36
    for (let i=0;i<=n;i++) {
      const f=i/n
      emit(1,x+(bx-x)*f,y+(by-y)*f+0.68+Math.sin(f*13)*0.24,z+(bz-z)*f,
        0,0.16+0.19*f,0.46,palette.blink,0,0.42,0.75)
    }
  }
  function fly(q,dt) {
    const id=q.kind, x=q.x-600, z=550-q.y, y=q.h, col=palette[id]
    const fire=id==='fire', blade=id==='blade', size=fire?1.15:blade?0.58:0.75
    if (flying<flights.length) {
      const f=flights[flying++]
      f.x=x; f.y=y; f.z=z; f.t=q.t; f.id=id
    }
    // 依行進距離補點，低幀率下仍保持連續。停頓時不重複堆光。
    q.fxDist += q.S.speed*dt
    const gap=low?0.28:0.16
    for (let i=0; q.fxDist>=gap && i<10; i++) {
      q.fxDist-=gap
      const d=q.fxDist
      emit(fire?4:1,x-q.vx*d,y,z+q.vy*d,0.12,fire?0.24:0.14,size*0.58,col,rand()*tau,fire?0.72:0,0.86,fire)
      if (!low || fire) emit(0,x,y,z,1.1,0.24,0.15,col,rand()*tau,rand(),1)
    }
  }
  function impact(id,p,grade,blocked) {
    emit(1,p.x,p.y,p.z,0,0.13,blocked?0.55:1.04,palette[id],0,0,1.15,id==='fire')
    sparks(id,p.x,p.y,p.z,blocked?5:9+4*grade,4.2)
  }
  // 畫有漸層的圓環、護盾片、螺旋或雙刃。每段六點。
  function band(x,y,z,r,width,col,opacity,start,span,rise=0,drop=0,ground=false,clearance=.06) {
    const count=Math.max(4,Math.ceil(Math.abs(span)*(low?4:7)))
    let ax=0,ay=0,az=0,bx=0,by=0,bz=0
    for(let i=0;i<=count;i++){
      const f=i/count,a=start+span*f,c=Math.cos(a),s=Math.sin(a)
      const inner=r-width*(span<tau?Math.sin(Math.PI*f):1)
      const cx=x+inner*c,cz=z+inner*s,dx=x+r*c,dz=z+r*s
      const cy=(ground&&height?height(cx,cz)+clearance:y)+rise*f-drop
      const dy=(ground&&height?height(dx,dz)+clearance:y)+rise*f
      if(i){
        vertex(ax,ay,az,col,0); vertex(bx,by,bz,col,opacity); vertex(dx,dy,dz,col,opacity)
        vertex(ax,ay,az,col,0); vertex(dx,dy,dz,col,opacity); vertex(cx,cy,cz,col,0)
      }
      ax=cx; ay=cy; az=cz; bx=dx; by=dy; bz=dz
    }
  }
  function update(dt,root) {
    clock+=dt
    pending=false
    const x=root.x,y=root.y,z=root.z
    if (wall>0) {
      const k=Math.min(1,wall*3)
      for(let j=0;j<8;j++){
        const a=j*tau/8+clock*0.46
        band(x,y+1.53,z,1.05,0,palette.wall,0.34*k,a,0.7,0,1.38)
        band(x,y+1.54,z,1.05,0.09,palette.wall,k,a,0.7)
      }
      band(x,y+0.13,z,1.08,0.13,palette.wall,k,0,tau)
    }
    if(cry>0){
      ember+=dt*(low?9:19)
      while(ember>=1){
        ember--
        const a=rand()*tau
        emit(0,x+Math.cos(a)*0.57,y+0.19,z+Math.sin(a)*0.57,0.1,0.5,0.28,palette.warcry,a,3.8,1)
      }
    }
    for(let i=0;i<flying;i++){
      const f=flights[i], col=palette[f.id], blade=f.id==='blade', fire=f.id==='fire'
      for(let j=0;j<2;j++){
        const a=f.t*24+j*Math.PI
        band(f.x,f.y-(blade?0.08:0.16),f.z,blade?0.86:fire?0.32:0.22,
          blade?0.32:0.15,col,1,a,blade?2.5:4,blade?0.16:0.32)
      }
      // 核心只亮一格，拖尾按距離發射。
      emit(1,f.x,f.y,f.z,0,dt*2,fire?1.6:blade?0.65:0.98,col,0,0,2,fire)
      emit(1,f.x,f.y,f.z,0,dt*2,fire?0.74:0.46,white,0,0,2,fire)
    }
    // 最後一枚離場後還需一幀清空曲面。
    pending=flying>0
    flying=0
    for(let i=0;i<pulses.length;i++){
      const p=pulses[i]
      if(!p.life)continue
      const u=p.t/p.life,k=1-u,col=palette[p.id]
      p.t+=dt
      if(u>=1){p.life=0;continue}
      pending=true
      if(p.id==='heal'||p.id==='blink'){
        const heal=p.id==='heal', r=heal?0.9-0.42*u:0.95*k
        for(let j=0;j<3;j++){
          const a=u*7+j*tau/3
          band(p.x,p.y+0.04+u*1.85,p.z,r,0.16,col,k,a,3.8,0.95,0.22)
        }
        band(p.x,p.y+0.07,p.z,1.3,0.24,col,k,0,tau)
        if(heal)band(p.x,p.y+0.08,p.z,1.08,0.05,white,k,0,tau)
      }else{
        // 鐵壁嘲諷邊界用短刻度貼地標示。戰吼只強化自身，衝擊波留在腳邊。
        if(p.id==='wall'){
          for(let j=0;j<16;j++)band(p.x,p.y,p.z,p.r,0.22,col,0.42*k,j*tau/16,0.19,0,0,true)
        }
        const r=(p.id==='fire'?p.r:p.id==='wall'?1.48:2.85)*(1-k*k*k)
        const clearance=p.id==='fire' && finishTier?.value ? .15 : .06
        band(p.x,p.y+0.06,p.z,r,Math.min(r,0.48),col,k,0,tau,0,0,true,clearance)
        band(p.x,p.y+0.06,p.z,r*0.87,Math.min(r*0.5,0.09),col,k,0,tau,0,0,true,clearance)
        if(p.id==='warcry'){
          for(let j=0;j<3;j++)
            band(p.x,p.y+0.37+u*1.15,p.z,0.82+0.25*u,0.19,col,k,2.094*j+5*u,1.88,0.72,0.53)
          band(p.x,p.y,p.z,1.35,0.34,white,0.8*k,0,tau,0,0,true)
        }
      }
    }
  }
  return {cast,blink,fly,impact,reset,update,
    buffs(w,c){wall=w;cry=c},
    quality(v){low=v},
    get active(){return pending||flying>0||wall>0||cry>0},
  }
}
