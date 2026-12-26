()=>{
window.stage=(sp,mv,dist,angle=0)=>{const az=angle,hour=12;window.take=null;
 window.cached=false;__gameTime.fix(hour)
 if(m) {qa.hideTel(m);m.hide=true;m.g.visible=false}
 d.teleport(379.38,241);P.head=angle;d.cam.yaw=az;d.cam.pitch=.349;d.cam.dist=7
 Object.assign(C,{cast:null,hs:0,lock:null,target:null,mp:999,hp:500,engagedT:500,dead:false,iframe:0})
 window.m=d.MOBS.find(o=>o.sp===sp)
 qa.mobInit(m)
 Object.assign(m,{X:379.38+dist*Math.sin(angle),Y:241+dist*Math.cos(angle),hx:379.38,hy:241,head:angle+(m.cb.moves[mv].behind?0:Math.PI),hide:false,v1:0})
 Object.assign(m.cb,{st:'stag',agg:true,t:0,stagD:9,hp:m.cb.max,immune:0,vx:0,vy:0,flash:0,cd:5})
 m.g.visible=true;m.g.rotation.y=0
 d.frame(58,1/60)
 Object.assign(C,{gcd:0,skCd:{},mp:999,lock:m,target:m});P.head=angle
 P.X=379.38;P.Y=241;window.wall=()=>s.children.find(o=>o.name==='GS_WARD'&&o.visible)
 window.f=0
 window.tick=()=>{d.frame(1,1/60);f++;let w=wall(),g=w?.children[0];return [f,C.cast?.t,m.cb.st,m.cb.t,m.X,m.Y,m.g.position.z,g?.position.z,g?.scale.z,C.cast?.r20?.blocks,C.hp,m.g.visible]}
 attack(mv); if(m.cb.moves[mv].wind>.5)d.frame(Math.round((m.cb.moves[mv].wind-(m.cb.moves[mv].shape==='leap'?.14:.5))*60),1/60)
 return [sp,m.g.visible,m.g.position.toArray(),m.cb.capF,m.cb.capW,Object.entries(m.cb.moves).map(([k,v])=>[k,v.wind,v.clip]),P.X,P.Y,__cast20.cast('gsGuard')]
}
window.attack=k=>{
 const c=m.cb,M=c.moves[k]
 Object.assign(c,{st:'wind',mv:k,t:0,wind:Math.max(.4,M.wind),hitDone:false,agg:true,atkN:(c.atkN||0)+1})
 qa.mobAnim(m,M.clip,.1,true,1,M.off||0);qa.placeTel(m,k)
}
}
